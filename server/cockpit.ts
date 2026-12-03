import { passengerCapacity } from '../shared/passengers.js';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cockpitTabs, type CockpitAction, type CockpitRow, type CockpitTab, type CockpitView } from '../shared/cockpit.js';
import { distance, money, statusLabel, type Mission, type Settings, type State } from '../shared/model.js';
import { airports } from '../shared/airports.js';
import { categoryOf, contractAccessError, missionCategories } from '../shared/career.js';
import { aircraftCatalog as defaultAircraftCatalog, aircraftResalePercent, aircraftSalePrice, maintenancePrice, rentalHourlyPrice, type AircraftModel } from '../shared/operations.js';
import { boardingLabels, seatLabels } from '../shared/passengers.js';
import { airportDelayReasons, assessPunctuality } from '../shared/schedule.js';
import { punctualityTime } from '../shared/sim-time.js';
import { estimatedMissionRevenue } from '../shared/revenue.js';
import { estimateFlightCosts, recordedFlightCosts } from '../shared/flight-costs.js';
import { loadError } from './store.js';

export const cockpitText = (text: string) => text.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
const hours = (seconds: number) => `${(seconds / 3600).toFixed(2)} h`;
const stamp = (at: number | null | undefined, simulator = true) => at == null ? '--:--' : new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', ...(simulator ? { timeZone: 'UTC' } : {}) });
const route = (m: Mission) => `${m.origin.code} -> ${m.destination.code}`;
const timetable = (m: Mission) => `Previsto ${stamp(m.schedule?.departureAt, m.schedule?.timeBasis !== 'system')} / ${stamp(m.schedule?.arrivalAt, m.schedule?.timeBasis !== 'system')} | Real ${stamp(m.departureAt, m.timeBasis !== 'system')} / ${stamp(m.arrivalAt, m.timeBasis !== 'system')}`;
const settingLabels: Record<keyof Settings, string> = {
    host: 'Host do X-Plane', port: 'Porta API do X-Plane', initialBalance: 'Saldo inicial (R$)',
    fixedPay: 'Tarifa fixa (R$)', perKm: 'Tarifa por km (R$)', perPassenger: 'Passagem por pessoa (R$)',
    perBaggageKg: 'Bagagem por kg (R$)', noPassengerBilling: 'Carga: cargo ou hourly', hourlyPay: 'Receita por hora (R$)',
    perCargoKg: 'Carga por kg (R$)', hourlyCost: 'Custo operacional por hora (R$)', proximityKm: 'Raio do aeroporto (km)',
    staleMs: 'Validade da telemetria (ms)', maxSpeedMps: 'Limite de velocidade (m/s)', pilotKg: 'Peso do piloto (kg)',
    passengerKg: 'Peso por passageiro (kg)', baggageKg: 'Bagagem por pessoa (kg)', seats: 'Assentos, incluindo piloto',
    emptyKg: 'Peso vazio (kg)', maxTakeoffKg: 'Peso maximo (kg)', plannedFuelKg: 'Combustivel planejado (kg)',
    maxFuelKg: 'Capacidade de combustivel (kg)', maxCargoKg: 'Limite de carga (kg)',
};
interface Command {
    action: string; input: Record<string, unknown>; guard: string; expires: number; nonce: string;
    tab: CockpitTab; page: number; next?: CockpitTab; field?: keyof Settings;
}
function guard(s: State): string {
    // Exclude moving clocks/telemetry so valid buttons survive normal polling.
    // Include shared operation context so tablet changes cannot target another flight.
    return createHash('sha256').update(JSON.stringify({
        active: s.active && [s.active.id, s.active.status, s.active.runtime.started, s.active.runtime.needsResume, s.active.runtime.review],
        manifest: s.boarding.manifest && [s.boarding.manifest.missionId, s.boarding.manifest.revision, s.boarding.manifest.status],
        career: s.career, fleet: s.operations.fleet.aircraft.map(a => [a.id, a.model, a.ownership, a.locationAirportCode, maintenancePrice(a)]),
        selected: s.operations.fleet.activeId, journeys: s.operations.journeys.map(j => [j.id, j.status, j.currentLeg]),
        visual: [s.passengers3d.enabled, s.passengers3d.limit], settings: s.settings,
    })).digest('hex');
}
export class Cockpit {
    private secret = randomBytes(32);
    private consumed = new Map<string, number>();
    constructor(private now: () => number = Date.now) {}
    private sign(payload: string) { return createHmac('sha256', this.secret).update(payload).digest('base64url'); }
    consume(raw: unknown, s: State) {
        if (!raw || typeof raw !== 'object') throw Error('Comando do painel invalido.');
        const { token, value } = raw as { token?: unknown; value?: unknown };
        if (typeof token !== 'string' || token.length > 12000) throw Error('Comando do painel invalido.');
        const parts = token.split('.');
        if (parts.length !== 2) throw Error('Comando do painel invalido.');
        const signature = Buffer.from(parts[1], 'base64url'), expected = Buffer.from(this.sign(parts[0]), 'base64url');
        if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) throw Error('Comando do painel invalido.');
        const command = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as Command;
        const now = this.now();
        for (const [key, expires] of this.consumed) if (expires < now) this.consumed.delete(key);
        if (command.expires < now || command.guard !== guard(s)) throw Error('A operacao mudou ou o botao expirou. Atualize o painel e tente novamente.');
        if (this.consumed.has(command.nonce)) throw Error('Este comando ja foi recebido. Confira o estado atualizado.');
        // Reserve before dispatch. POSTs are never replayed after uncertain timeouts.
        this.consumed.set(command.nonce, command.expires);
        if (command.field) {
            if (typeof value !== 'string' || value.length > 253 || !Object.hasOwn(settingLabels, command.field)) throw Error('Valor de configuracao invalido.');
            const old = s.settings[command.field];
            const parsed = typeof old === 'number' ? (value.trim() ? Number(value.trim().replace(',', '.')) : NaN) : value.trim();
            if (typeof parsed === 'number' && !Number.isFinite(parsed)) throw Error('Informe um numero valido.');
            command.input = { ...s.settings, [command.field]: parsed };
        }
        return command;
    }
    view(s: State, params: URLSearchParams, events: (id: string) => { message: string }[] = () => []): CockpitView {
        if (s.mode !== 'career') throw Error('O painel nativo opera somente a carreira real.');
        const aircraftCatalog = s.operations.aircraftCatalog ?? defaultAircraftCatalog;
        const requested = params.get('tab') ?? 'resumo';
        if (!cockpitTabs.some(([id]) => id === requested)) throw Error('Aba do painel invalida.');
        const tab = requested as CockpitTab;
        const rawPage = params.get('page') ?? '0';
        if (!/^\d{1,6}$/.test(rawPage)) throw Error('Pagina invalida.');
        const requestedPage = Number(rawPage), rows: CockpitRow[] = [], snapshot = guard(s);
        const fresh = s.connection.connected && !s.connection.stale && s.telemetry?.paused === false && s.telemetry.replay === false;
        const occupied = s.boarding.manifest?.status === 'boarded' || s.boarding.manifest?.status === 'removal_pending';
        const journey = s.operations.journeys.find(j => j.status === 'active');
        const blocked = !!s.active || occupied;
        const parked = !s.connection.connected || (!!s.telemetry?.onGround && s.telemetry.speedMps != null && s.telemetry.speedMps * 1.943844492 < 2);
        const add = (id: string, title: string, lines: string[], actions: CockpitAction[] = [], field?: CockpitRow['field']) => rows.push({ id, title: cockpitText(title), lines: lines.map(cockpitText), actions, ...(field ? { field } : {}) });
        const act = (label: string, action: string, input: Record<string, unknown> = {}, enabled = true, confirm = '', next?: CockpitTab, field?: keyof Settings): CockpitAction => {
            const command: Command = { action, input, guard: snapshot, expires: this.now() + 120000, nonce: randomBytes(12).toString('hex'), tab, page: requestedPage, next, field };
            const payload = Buffer.from(JSON.stringify(command)).toString('base64url');
            return { label: cockpitText(label), enabled, confirm: cockpitText(confirm), token: enabled ? `${payload}.${this.sign(payload)}` : '' };
        };
        const missionRow = (m: Mission, history = false) => {
            const costs = history ? (recordedFlightCosts(m, s.ledger)?.totalCents ?? m.costCents) : estimateFlightCosts(m).totalCents;
            add(m.id, `${m.id} | ${route(m)} | ${statusLabel[m.status]}`, [
                `${missionCategories[categoryOf(m)].label} | ${m.passengers ? `${m.passengers} passageiros` : `${m.cargoKg} kg carga`} | ${m.distanceKm.toFixed(0)} km`,
                timetable(m), `Receita ${money(history && m.status !== 'completed' ? 0 : m.payCents)} | Custo ${money(costs)} | Voo ${hours(m.runtime.airSeconds)}`,
                history ? `Lucro ${money((m.status === 'completed' ? m.payCents : 0) - costs)} | Nota ${m.evaluation?.score ?? '--'}/100${m.runtime.review ? ' | Em revisao' : ''}` : `Carga ${m.loadKg.toFixed(1)} kg | Total planejado ${m.totalKg.toFixed(1)} kg`,
            ]);
        };
        if (tab === 'resumo') {
            add('overview', `Nivel ${s.career.level} | ${s.career.rank}`, [
                `${s.career.xp} XP | Reputacao ${s.career.reputation}/100 | Saldo ${money(s.balanceCents)}`,
                `Base ${s.career.baseAirportCode ?? 'nao definida'} | Local ${s.career.locationAirportCode ?? 'a confirmar'} | Voo observado ${hours(s.flightTime.totalSeconds)}`,
                s.active ? `Em andamento: ${s.active.id} | ${route(s.active)}` : 'Nenhuma missao ativa. Escolha um contrato na aba Contratos.',
            ], [act('Reconectar X-Plane', 'connect')]);
            if (s.active) missionRow(s.active);
            const latest = s.missions.filter(m => m.status === 'completed' || m.status === 'cancelled').sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0];
            if (latest) missionRow(latest, true);
            add('help', 'Sua operacao dentro do X-Plane', ['Use as abas e as paginas para gerenciar a carreira.', 'O servidor BM Air deve estar ligado; navegador e tablet sao opcionais.', 'Pesos, combustivel e troca de aeronave continuam manuais no simulador.']);
        } else if (tab === 'contratos') {
            add('market', 'Mercado de contratos', [s.contractMarket?.error ?? 'Ofertas expiram na hora do jogo; reposicao automatica.', 'Saidas na localizacao registrada aparecem primeiro.', blocked ? 'Conclua a missao e o desembarque antes de aceitar outro contrato.' : 'Aceite um contrato para abrir o acompanhamento em Meu voo.'],
                [act('Renovar ofertas', 'contracts-refresh', {}, true, 'Renovar apenas as ofertas disponiveis? Contratos aceitos permanecem.')]);
            const offers = s.missions.filter(m => m.status === 'available').sort((a, b) => Number(b.origin.code === s.career.locationAirportCode) - Number(a.origin.code === s.career.locationAirportCode));
            for (const m of offers) {
                const reason = contractAccessError(m, s.career) ?? loadError(m, s.settings);
                add(m.id, `${route(m)} | ${missionCategories[categoryOf(m)].label}`, [
                    `${m.id} | ${m.passengers ? `${m.passengers} passageiros` : `${m.cargoKg} kg carga`} | ${m.distanceKm.toFixed(0)} km | ${money(m.payCents)}`,
                    timetable(m), `Aceitar ate ${stamp(m.offer?.expiresAt)} | Peso ${m.totalKg.toFixed(1)} kg`,
                    reason ?? (blocked ? 'Conclua o voo e o desembarque atual.' : 'Disponivel para sua operacao.'),
                ], [act('Aceitar contrato', 'accept', { id: m.id }, !blocked && !reason && !journey, `Aceitar ${m.id}, ${route(m)}, receita ${money(m.payCents)}?`, 'voo')]);
            }
        } else if (tab === 'voo') {
            const m = s.active, manifest = s.boarding.manifest;
            if (m) {
                missionRow(m);
                const r = m.runtime, remaining = s.telemetry?.lat != null && s.telemetry.lon != null ? distance(s.telemetry as { lat: number; lon: number }, m.destination) : null;
                add('progress', 'Acompanhamento e validacao', [
                    `Origem ${r.started ? 'OK' : 'pendente'} | Decolagem ${r.tookOff ? 'OK' : 'pendente'} | Voo ${hours(r.airSeconds)} | Estacionamento ${r.parkedSeconds.toFixed(0)}/15 s`,
                    `Restam ${remaining?.toFixed(1) ?? '--'} km | Velocidade ${s.telemetry?.speedMps == null ? '--' : (s.telemetry.speedMps * 1.943844492).toFixed(1)} nos | Combustivel ${s.telemetry?.fuelKg?.toFixed(1) ?? '--'} kg`,
                    r.review ?? r.departureBlockReason ?? (r.needsResume ? 'Retomada pendente apos reinicio.' : m.type === 'passengers' && !r.started ? 'Embarque parado; a saida e automatica a partir de 2 nos na origem.' : 'Chegada e pagamento automaticos apos validacao do voo e estacionamento.'),
                    `Prepare manualmente piloto ${m.rules?.pilotKg} kg, carga ${m.loadKg.toFixed(1)} kg e combustivel ${m.rules?.plannedFuelKg} kg.`,
                ], [
                    ...(!r.started ? [act('Validar origem / iniciar', 'start', {}, fresh)] : []),
                    ...(r.needsResume || s.resumeReviewRecoverable ? [act('Revalidar / retomar', 'resume', {}, fresh)] : []),
                    act('Cancelar missao', 'cancel', {}, true, `Cancelar ${m.id}? Custos observados e eventuais perdas serao lancados, sem receita.`),
                ]);
                const punctuality = assessPunctuality(m, punctualityTime(m, s), s.career.xp), costs = estimateFlightCosts(m, punctuality?.fineCents ?? 0), revenue = estimatedMissionRevenue(m, punctuality?.late ?? false);
                add('costs', 'Resultado estimado deste voo', [
                    `Receita ${money(revenue)} | Despesa ${money(costs.totalCents)} | Lucro ${money(revenue - costs.totalCents)}`,
                    `Operacao ${money(costs.operationCents)} | Aluguel e minimo ${money(costs.rentalCents)} | Multa ${money(costs.lateFineCents)}`,
                    `Espera aeroportuaria: ${m.airportWait?.active ? 'registrando' : 'inativa'} | Tolerancia e espera seguem as regras do contrato.`,
                ], m.airportWait?.active ? [act('Encerrar espera', 'airport-wait', { missionId: m.id, enabled: false }, fresh)] : Object.entries(airportDelayReasons).map(([reason, label]) => act(label, 'airport-wait', { missionId: m.id, enabled: true, reason }, fresh)));
            } else add('empty', 'Nenhuma missao ativa', ['Escolha um contrato ou prepare a proxima etapa de uma conexao.', 'Passageiros pendentes continuam disponiveis para desembarque abaixo.']);
            if (manifest) {
                add('manifest', `Manifesto | ${boardingLabels[manifest.status]}`, [
                    `${manifest.missionId} | ${manifest.passengers.length} pessoas | Bagagem ${manifest.passengers.reduce((n, p) => n + p.baggageKg, 0)} kg`,
                    s.boarding.boardReason ?? 'Embarque disponivel.', s.boarding.disembarkReason ?? 'Desembarque disponivel.',
                ], [act('Embarcar', 'board', { missionId: manifest.missionId }, !s.boarding.boardReason), act('Desembarcar', 'disembark', { missionId: manifest.missionId }, !s.boarding.disembarkReason)]);
                for (const p of manifest.passengers) add(p.id, p.name, [seatLabels[p.seat], `Pessoa ${p.bodyKg} kg | Bagagem ${p.baggageKg} kg`]);
            }
            add('visual', `Passageiros 3D | ${s.passengers3d.status}`, [s.passengers3d.message, `Limite ${s.passengers3d.limit} | Plugin BMAirPassengers necessario.`], [
                act(s.passengers3d.enabled ? 'Desativar 3D' : 'Ativar 3D', 'passengers3d', { enabled: !s.passengers3d.enabled, limit: s.passengers3d.limit }),
                act((s.passengers3d.maxPassengers ?? 3) >= 5 ? 'Alternar limite 1 / 3 / 5' : 'Alternar limite 1 / 3', 'passengers3d', { enabled: s.passengers3d.enabled, limit: s.passengers3d.limit === 1 ? 3 : s.passengers3d.limit === 3 && (s.passengers3d.maxPassengers ?? 3) >= 5 ? 5 : 1 }),
            ]);
            if (m) for (const [i, event] of events(m.id).slice(-15).reverse().entries()) add(`event-${i}`, 'Registro da missao', [event.message]);
        } else if (tab === 'carreira') {
            add('career', `Nivel ${s.career.level} | ${s.career.rank}`, [`${s.career.xp} XP | Reputacao ${s.career.reputation}/100`, `Proximo nivel: ${s.career.nextLevelXp == null ? 'maximo atingido' : `${s.career.nextLevelXp - s.career.xp} XP`}`, `Base ${s.career.baseAirportCode ?? 'nao definida'} | Local ${s.career.locationAirportCode ?? 'a confirmar'}`], [act('Confirmar localizacao', 'confirm-location', {}, !blocked && fresh)]);
            for (const a of airports) {
                const local = airports.find(a => a.code === s.career.locationAirportCode);
                const destination = !!local && local.code !== a.code && distance(local, a) <= 450;
                add(a.code, `${a.code} | ${a.city}`, [a.name, s.career.baseAirportCode ? 'Reposicionamento sem receita, com custos normais de voo.' : 'Escolher a base nao transporta a aeronave no simulador.'], [
                    ...(!s.career.baseAirportCode ? [act('Definir base', 'base', { airportCode: a.code }, !blocked, `Definir ${a.code} como base da operacao?`)] : []),
                    ...(destination ? [act('Preparar reposicionamento', 'reposition', { destination: a.code }, !blocked && !journey, `Preparar voo sem receita para ${a.code}?`, 'voo')] : []),
                ]);
            }
            for (const [id, spec] of Object.entries(missionCategories)) add(id, spec.label, [spec.description, `Nivel ${spec.level} | Reputacao ${spec.reputation} | ${s.career.unlockedCategories.includes(id as ReturnType<typeof categoryOf>) ? 'Liberada' : 'Bloqueada'}`]);
            for (const a of s.operations.achievements) add(a.id, a.title, [a.description, `${a.value}/${a.target} | ${a.unlockedAt ? 'Conquistado' : 'Em andamento'}`]);
            for (const a of s.operations.demand.airports) add(`demand-${a.airportCode}`, `Demanda | ${a.airportCode}`, [`Passageiros ${a.passengers.toFixed(2)}x | Carga ${a.cargo.toFixed(2)}x`, `Periodo ate ${stamp(s.operations.demand.endsAt, false)}`]);
        } else if (tab === 'frota') {
            const fleet = s.operations.fleet;
            const selected = fleet.aircraft.find(a => a.id === fleet.activeId)!;
            const sale = aircraftSalePrice(selected);
            for (const a of fleet.aircraft) {
                const current = fleet.activeId === a.id, spec = aircraftCatalog[a.model], local = a.locationAirportCode === s.career.locationAirportCode;
                const replacement = fleet.aircraft.find(other => other.id !== a.id && other.locationAirportCode === a.locationAirportCode);
                add(a.id, `${spec.name} | ${current ? 'EM USO' : a.ownership === 'owned' ? 'Propria' : 'Alugada'}`, [
                    `Local ${a.locationAirportCode ?? 'a confirmar'} | ${a.profile.seats} assentos | Voo ${hours(a.totalSeconds)}`,
                    `Desde revisao ${hours(a.serviceSeconds)} / ${spec.serviceHours} h | Revisao ${money(maintenancePrice(a))}`,
                    a.ownership === 'rented' ? `Aluguel ${money(rentalHourlyPrice(a))}/h | Minimo ${a.rentalTerms?.minimumDailyHours ?? 3} h/dia do jogo, inclusive parado.` : `Venda ${money(aircraftSalePrice(a))} (${aircraftResalePercent}% do catalogo). Carregue o modelo manualmente no X-Plane.`,
                    ...(current && !replacement ? ['Para substituir a unica aeronave no aeroporto, use Vender atual e comprar no mercado.'] : []),
                ], [
                    ...(!current ? [act('Usar aeronave', 'fleet', { action: 'select', aircraftId: a.id }, !blocked && !journey && parked && local)] : []),
                    ...(current ? [act('Revisar', 'fleet', { action: 'service' }, !blocked && parked && a.serviceSeconds > 0 && s.balanceCents >= maintenancePrice(a), `Pagar ${money(maintenancePrice(a))} pela revisao?`)] : []),
                    ...(a.ownership === 'rented' && !current ? [act('Devolver aluguel', 'fleet', { action: 'return', aircraftId: a.id }, !blocked && !journey && parked && local, `Devolver ${spec.name}? A taxa inicial nao e reembolsavel.`)] : []),
                    ...(a.ownership === 'owned' ? [act('Vender aeronave', 'fleet', { action: 'sell', aircraftId: a.id }, !blocked && !journey && parked && local && !!s.career.baseAirportCode && !!s.career.locationAirportCode && (!current || !!replacement), `Vender ${spec.name} por ${money(aircraftSalePrice(a))}? Saldo final ${money(s.balanceCents + aircraftSalePrice(a))}.${current && replacement ? ` Ficara em uso: ${aircraftCatalog[replacement.model].name}.` : ''}`)] : []),
                ]);
            }
            for (const [model, spec] of Object.entries(aircraftCatalog) as [AircraftModel, typeof aircraftCatalog[AircraftModel]][]) {
                const eligible = !blocked && !journey && parked && !!s.career.baseAirportCode && !!s.career.locationAirportCode && s.career.level >= spec.level;
                add(model, `${spec.name} | Mercado | Nivel ${spec.level}`, [
                    `Alugar ${money(spec.rentalFeeCents)} inicial + ${money(spec.rentalHourlyCents)}/h | Comprar ${money(spec.purchaseCents)}`,
                    `Minimo 3 h/dia = ${money(spec.rentalHourlyCents * 3)}, inclusive parado; horas voadas abatem o minimo.`,
                    `Operacao ${money(spec.profile.hourlyCost * 100)}/h | ${passengerCapacity(spec.profile.seats)} passageiros | Carga ate ${spec.profile.maxCargoKg} kg`,
                    ...(spec.installedPath ? [`Arquivo: ${spec.installedPath}`] : []),
                    ...(spec.profileNeedsReview ? ['Confira assentos, pesos e combustivel em Configuracoes apos selecionar; layout desconhecido comeca apenas com o piloto.'] : []),
                    eligible ? 'Selecione na frota apos comprar/alugar e carregue o modelo no X-Plane.' : 'Requer base, local confirmado, nivel e operacao livre/parada.',
                ], [act('Alugar', 'fleet', { action: 'rent', model }, eligible && s.balanceCents >= spec.rentalFeeCents, `Alugar ${spec.name}: ${money(spec.rentalFeeCents)} inicial, ${money(spec.rentalHourlyCents)}/h e minimo 3 h/dia inclusive parado?`), act('Comprar', 'fleet', { action: 'buy', model }, eligible && s.balanceCents >= spec.purchaseCents, `Comprar ${spec.name} por ${money(spec.purchaseCents)}?`),
                    ...(selected.ownership === 'owned' ? [act('Vender atual e comprar', 'fleet', { action: 'trade', model, aircraftId: selected.id }, eligible && selected.locationAirportCode === s.career.locationAirportCode && s.balanceCents + sale >= spec.purchaseCents, `Vender ${aircraftCatalog[selected.model].name} por ${money(sale)} e comprar ${spec.name} por ${money(spec.purchaseCents)}? Saldo final ${money(s.balanceCents + sale - spec.purchaseCents)}. A nova ficara em uso.`)] : []),
                ]);
            }
            for (const day of s.operations.rentalDays ?? []) add(`${day.aircraftId}-${day.day}`, `Aluguel | ${day.day} | ${aircraftCatalog[day.model].name}`, [`Voado ${hours(day.flightSeconds)} | Minimo ${day.minimumHours} h`, `Horas ${money(day.hourlyCentsCharged)} | Complemento ${money(day.minimumExtraCents)} | Total ${money(day.totalCents)}`]);
        } else if (tab === 'sequencias') {
            add('journey-help', 'Conexoes de dois ou tres trechos', ['Bonus de 15% ao concluir todos os trechos.', 'Requer base, local confirmado, nivel 2 e reputacao 45.', 'Embarque e desembarque em cada parada; a frota permanece reservada.']);
            if (journey) {
                add(journey.id, `${journey.id} | Etapa ${journey.currentLeg + 1}/${journey.legs.length}`, [journey.legs.map(route).join(' | '), `Bonus ${money(journey.bonusCents)}`], [act('Proxima etapa', 'journey-next', {}, !blocked, '', 'voo'), act('Encerrar conexao', 'journey-cancel', {}, !s.active, 'Encerrar a conexao sem receber o bonus?')]);
                for (const leg of journey.legs) missionRow(leg, leg.status === 'completed');
            } else for (const offer of s.operations.journeyOffers) add(offer.id, offer.airports.map(a => a.code).join(' -> '), [`${offer.id} | ${offer.type === 'passengers' ? `${offer.quantity} passageiros` : `${offer.quantity} kg carga`} por trecho`, `Saida ${stamp(offer.schedules?.[0]?.departureAt)} | Bonus de 15%`], [act('Aceitar conexao', 'journey-start', { id: offer.id }, !blocked && !!s.career.baseAirportCode && !!s.career.locationAirportCode && s.career.level >= 2 && s.career.reputation >= 45 && s.simulatorNow != null, 'Aceitar a conexao e reservar a frota para todos os trechos?', 'voo')]);
            for (const j of s.operations.journeys.filter(j => j.status !== 'active').slice(-10)) add(j.id, `${j.id} | ${j.status}`, [`Bonus pago ${money(j.bonusPaidCents)}`, j.legs.map(route).join(' | ')]);
        } else if (tab === 'historico') {
            for (const m of s.missions.filter(m => m.status !== 'available' && m.status !== 'expired').sort((a, b) => (b.acceptedAt ?? 0) - (a.acceptedAt ?? 0))) missionRow(m, m.status === 'completed' || m.status === 'cancelled');
            for (const l of [...s.ledger].sort((a, b) => b.id - a.id)) add(`ledger-${l.id}`, `${l.amountCents < 0 ? 'Despesa' : 'Credito'} | ${money(l.amountCents)}`, [l.description, `${l.missionId ?? 'Operacao'} | ${new Date(l.at).toLocaleString('pt-BR')}`]);
            if (!rows.length) add('empty', 'Sem historico', ['Os voos e lancamentos aparecerao aqui.']);
        } else if (tab === 'ajustes') {
            add('settings-help', 'Configuracao compartilhada', ['Clique no valor, edite e use Salvar. Numeros aceitam ponto ou virgula decimal.', 'As mudancas afetam novos contratos; voos aceitos conservam as regras.', 'A API do X-Plane usa a porta abaixo; a porta deste painel e a do backend BM Air.']);
            for (const key of Object.keys(settingLabels) as (keyof Settings)[]) add(key, settingLabels[key], [key === 'initialBalance' ? 'Nao redefine saldo de uma carreira existente.' : key === 'noPassengerBilling' ? 'Digite cargo (por kg) ou hourly (por hora), apenas para contratos sem passageiros.' : 'Valor compartilhado com navegador e tablet.'], [act('Salvar valor', 'settings', {}, true, `Salvar ${settingLabels[key]}?`, undefined, key)], { value: String(s.settings[key]), maxLength: key === 'host' ? 253 : 24 });
        }
        if (tab === 'voo') {
            const order = [s.active?.id, 'manifest', 'progress', 'costs', 'visual'];
            rows.sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 10) - (order.includes(b.id) ? order.indexOf(b.id) : 10));
        }
        const pages = Math.max(1, Math.ceil(rows.length / 3)), page = Math.min(requestedPage, pages - 1);
        const connection = !s.connection.connected ? 'X-Plane desconectado' : s.connection.stale ? 'Telemetria desatualizada' : s.telemetry?.paused ? 'X-Plane pausado' : s.telemetry?.replay ? 'Replay: validacao suspensa' : 'X-Plane conectado';
        return { protocol: 1, tab, page, pages, total: rows.length, tabs: cockpitTabs.map(([id, label]) => ({ id, label })), title: 'BM Air | Central de missoes', summary: cockpitText(`${money(s.balanceCents)} | Nivel ${s.career.level} | ${s.career.xp} XP | ${s.career.locationAirportCode ?? 'Local a confirmar'} | ${stamp(s.simulatorNow)} no jogo`), connection, rows: rows.slice(page * 3, page * 3 + 3) };
    }
}
