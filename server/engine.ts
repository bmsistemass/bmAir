import { distance, newRuntime, type Telemetry, type Mission, type ScheduleClock } from '../shared/model.js';
import { missionTime } from '../shared/sim-time.js';
import { offerTime } from '../shared/contract-market.js';
import { contractAccessError } from '../shared/career.js';
import { airports } from './airports.js';
import { fleetAssignment, selectedAircraft } from './fleet.js';
import { aircraftCatalog } from '../shared/operations.js';
import { observeQuality } from './rating.js';
import { airportDelayReasons, airportPhase, observeAirportWait, resetAirportObservation, type AirportDelayReason } from '../shared/schedule.js';
import { Store, quote, loadError } from './store.js';
import { legacyResumeReviewRecoverable } from './resume-review.js';
import { observeRentalFlight } from './rental-minimum.js';
export function valid(t: Telemetry | null, now: number, staleMs: number): t is Telemetry & {
    lat: number;
    lon: number;
    speedMps: number;
    onGround: boolean;
    paused: false;
} {
    return !!t && now >= t.at && now - t.at <= staleMs && t.lat !== null && Number.isFinite(t.lat) && Math.abs(t.lat) <= 90 && t.lon !== null && Number.isFinite(t.lon) && Math.abs(t.lon) <= 180 && t.speedMps !== null && Number.isFinite(t.speedMps) && t.speedMps >= 0 && typeof t.onGround === 'boolean' && t.paused === false && t.replay !== true;
}
export class Engine {
    private locationObservation: { airportCode: string; aircraftId: string; at: number; seconds: number } | null = null;
    constructor(public store: Store) { }
    private observeLocation(t: Telemetry, connected: boolean, now: number) {
        const s = this.store.settings();
        if (!connected || !valid(t, now, s.staleMs) || !t.onGround || t.speedMps * 1.943844492 >= 2 ||
            this.store.active() || this.store.occupiedManifest() || this.store.journey() || !this.store.career().baseAirportCode) {
            this.locationObservation = null;
            return;
        }
        const aircraft = selectedAircraft(this.store.db);
        const expected = aircraftCatalog[aircraft.model];
        if ((t.aircraftPath && !t.aircraftPath.endsWith(expected.pathSuffix)) || (!t.aircraftPath && aircraft.id !== 'starter-c172')) {
            this.locationObservation = null;
            return;
        }
        const nearby = airports.map(airport => ({ airport, km: distance(t, airport) })).sort((a, b) => a.km - b.km)[0];
        if (!nearby || nearby.km > s.proximityKm) {
            this.locationObservation = null;
            return;
        }
        const p = this.locationObservation;
        if (p && t.at <= p.at) return;
        const continuous = p && p.airportCode === nearby.airport.code && p.aircraftId === aircraft.id && t.at - p.at <= s.staleMs;
        this.locationObservation = { airportCode: nearby.airport.code, aircraftId: aircraft.id, at: t.at,
            seconds: continuous ? p.seconds + (t.at - p.at) / 1000 : 0 };
        if (this.locationObservation.seconds >= 15) this.store.observeLocation(nearby.airport.code);
    }
    accept(id: string, now = Date.now(), clock?: ScheduleClock) { if (clock) this.store.refreshContracts(clock, now); this.store.transaction(() => { if (clock && (clock.at === null || !Number.isFinite(clock.at))) throw Error('Conecte ao X-Plane e aguarde o relógio do simulador antes de aceitar.'); if (this.store.journey()) throw Error('Conclua ou cancele a sequência antes de aceitar outro contrato.'); if (this.store.active())
        throw Error('Já existe uma missão ativa.'); if(this.store.occupiedManifest()) throw Error('Desembarque os passageiros anteriores antes de aceitar outra missão.'); const m = this.store.get(id); if (m.status === 'expired') throw Error('Esta oferta expirou. Atualize o quadro e escolha uma das novas missões.'); if (m.status !== 'available')
        throw Error('Este contrato já foi utilizado.'); if (m.offer && !clock) throw Error('Use o relógio da oferta para aceitar esta missão.'); const s = this.store.settings(); const error = contractAccessError(m, this.store.career()) ?? loadError(m, s); if (error)
        throw Error(error); Object.assign(m, quote(m, s, now, clock), { acceptedSimulatorAt: clock?.basis === 'simulator' ? offerTime(m, clock.at!) : undefined, fleet: fleetAssignment(this.store.db), rules: s, status: 'accepted', acceptedAt: now }); this.store.save(m); this.store.createManifest(m); this.store.event(id, 'Contrato aceito; regras e tarifas fixadas. Receita por hora usa o tempo observado quando essa modalidade estiver contratada.'); }); }
    reposition(destinationCode: string, clock?: ScheduleClock) {
        this.store.transaction(() => {
            if (this.store.journey()) throw Error('Conclua ou cancele a sequência antes de reposicionar.');
            if (this.store.active() || this.store.occupiedManifest()) throw Error('Conclua a missão e desembarque antes de reposicionar.');
            if (clock?.at === null) throw Error('Conecte ao X-Plane e aguarde o relógio do simulador antes de reposicionar.');
            const profile = this.store.career();
            if (!profile.baseAirportCode || !profile.locationAirportCode) throw Error('Defina a base e confirme a localização da aeronave primeiro.');
            const origin = airports.find(a => a.code === profile.locationAirportCode), destination = airports.find(a => a.code === destinationCode);
            if (!origin || !destination || origin.code === destination.code) throw Error('Escolha outro aeroporto da malha para reposicionar.');
            const km = distance(origin, destination);
            if (km > 450) throw Error('Reposicionamento limitado a 450 km por trecho. Faça uma parada intermediária.');
            const sequence = this.store.missions().reduce((max, m) => Math.max(max, Number(/^RP-(\d+)$/.exec(m.id)?.[1] ?? 0)), 0) + 1;
            const settings = this.store.settings();
            const mission: Mission = { id: `RP-${String(sequence).padStart(3, '0')}`, origin, destination, distanceKm: km, type: 'reposition', category: 'reposition', passengers: 0, cargoKg: 0,
                payCents: 0, costCents: 0, loadKg: 0, totalKg: 0, runtime: newRuntime(), status: 'accepted', rules: settings, acceptedAt: Date.now(), departureAt: null, arrivalAt: null, finishedAt: null };
            Object.assign(mission, quote(mission, settings), { fleet: fleetAssignment(this.store.db) });
            if (clock) { mission.timeBasis = clock.basis; if (clock.basis === 'simulator') mission.acceptedSimulatorAt = clock.at!; }
            const error = loadError(mission, settings);
            if (error) throw Error(error);
            this.store.save(mission);
            this.store.event(mission.id, 'Reposicionamento aceito: sem receita, com custo por tempo de voo observado.');
        });
    }
    confirmLocation(t: Telemetry | null, connected: boolean, now = Date.now()) {
        if (!connected || !valid(t, now, this.store.settings().staleMs) || !t.onGround || t.speedMps * 1.943844492 >= 2)
            throw Error('Confirme a localização parado no solo, com telemetria válida, sem pausa ou replay.');
        const nearby = airports.map(airport => ({ airport, km: distance(t, airport) })).sort((a, b) => a.km - b.km)[0];
        if (nearby.km > this.store.settings().proximityKm) throw Error('A aeronave precisa estar próxima de um aeroporto da malha.');
        this.store.confirmLocation(nearby.airport.code);
    }
    private startReason(m: Mission, t: Telemetry | null, connected: boolean, now: number): string | null {
        const s = m.rules!;
        const manifest = this.store.manifest(m.id);
        if (m.type === 'passengers' && (!manifest || (manifest.required && manifest.status !== 'boarded'))) return 'Registre o embarque dos passageiros antes de iniciar a missão.';
        if (m.runtime.started)
            return 'A missão já foi iniciada.';
        if (!connected || !valid(t, now, s.staleMs))
            return 'Aguarde telemetria válida, sem pausa, antes de iniciar.';
        if (!t.onGround || distance(t, m.origin) > s.proximityKm)
            return 'Inicie no solo, próximo da origem.';
        if (m.fleet?.requireIdentity) {
            const expected = aircraftCatalog[m.fleet.model];
            if (!t.aircraftPath || !t.aircraftPath.endsWith(expected.pathSuffix)) return `Carregue ${expected.name} no simulador e aguarde a identificação da aeronave.`;
        }
        if (t.fuelKg !== null && s.emptyKg + s.pilotKg + m.loadKg + t.fuelKg > s.maxTakeoffKg)
            return 'Combustível observado excede o peso máximo com este transporte. Ajuste manualmente no simulador.';
        if (missionTime(m, t) === null) return 'Aguarde o relógio do X-Plane antes de iniciar.';
        return null;
    }
    private begin(m: Mission, t: Telemetry, automatic = false) {
        this.store.transaction(() => {
            m.runtime.started = true;
            delete m.runtime.departureBlockReason;
            observeAirportWait(m, t);
            if (m.airportWait) m.airportWait.departureOriginSeconds = m.airportWait.originSeconds;
            m.departureAt = missionTime(m, t);
            m.runtime.previous = t;
            m.runtime.anchor = t;
            this.store.save(m);
            observeRentalFlight(this.store.db, m, m.departureAt);
            this.store.event(m.id, automatic
                ? 'Saída automática validada: embarque confirmado e movimento a partir de 2 nós no solo da origem.'
                : 'Início no solo da origem validado.');
        });
    }
    start(t: Telemetry | null, connected: boolean, now = Date.now()) {
        const m = this.required(), reason = this.startReason(m, t, connected, now);
        if (reason) throw Error(reason);
        this.begin(m, t!);
    }
    private observeDeparture(m: Mission, t: Telemetry, now: number) {
        // O embarque validado habilita a saída; ainda é necessário observar o solo da origem.
        const manifest = this.store.manifest(m.id);
        if (m.type !== 'passengers' || manifest?.status !== 'boarded' ||
            (manifest.boardedAt !== null && t.at < manifest.boardedAt)) return;
        const reason = this.startReason(m, t, true, now);
        if (m.runtime.departureBlockReason !== (reason ?? undefined)) {
            if (reason) m.runtime.departureBlockReason = reason;
            else delete m.runtime.departureBlockReason;
            this.store.save(m);
            if (reason) this.store.event(m.id, `Saída automática aguardando validação: ${reason}`);
        }
        if (!reason && t.speedMps! * 1.943844492 >= 2) this.begin(m, t, true);
    }
    required() { const m = this.store.active(); if (!m)
        throw Error('Nenhuma missão ativa.'); return m; }
    airportWait(enabled: boolean, reason: AirportDelayReason, t: Telemetry | null, connected: boolean, now = Date.now()) {
        this.store.transaction(() => {
            const m = this.required();
            if (!m.schedule) throw Error('Este contrato antigo não tem programação nem multa por horário.');
            if (!enabled) {
                if (!m.airportWait?.active) return;
                if (connected && valid(t,now,m.rules!.staleMs)) observeAirportWait(m,t);
                m.airportWait.active=false;
                resetAirportObservation(m);
                m.runtime.parkedSeconds=0;
                this.store.save(m);
                this.store.event(m.id,'Espera aeroportuária encerrada; somente os segundos observados serão tolerados.');
                return;
            }
            if (!Object.hasOwn(airportDelayReasons,reason)) throw Error('Informe um motivo válido para a espera aeroportuária.');
            if (!connected || !valid(t,now,m.rules!.staleMs) || !airportPhase(m,t) || m.runtime.needsResume) throw Error('Registre a espera parado na origem ou no destino, com telemetria válida e missão revalidada.');
            if (m.airportWait?.active) return;
            const wait = m.airportWait ?? { active:false,reason,originSeconds:0,destinationSeconds:0,departureOriginSeconds:null,previousAt:null,previousPhase:null };
            Object.assign(wait,{ active:true,reason,previousAt:t.at,previousSimulatorAt:t.simulatorAt ?? null,previousPhase:airportPhase(m,t) });
            m.airportWait=wait;
            m.runtime.parkedSeconds=0;
            this.store.save(m);
            this.store.event(m.id,`Espera aeroportuária registrada: ${airportDelayReasons[reason]}.`);
        });
    }
    suspend() {
        this.locationObservation = null;
        const m=this.store.active(); if (!m) return;
        const waitChanged=resetAirportObservation(m), r=m.runtime;
        if (!r.started || (!r.previous && r.takeoffSeconds===0 && r.parkedSeconds===0)) { if(waitChanged)this.store.save(m);return; }
        r.previous=null;r.takeoffSeconds=0;r.parkedSeconds=0;this.store.save(m);
    }
    checkJump(m: Mission, t: Telemetry) {
        const a = m.runtime.anchor;
        if (!a || a.lat === null || a.lon === null || t.lat === null || t.lon === null)
            return;
        const dt = Math.max(0, (t.at - a.at) / 1000);
        const km = distance({ lat: a.lat, lon: a.lon }, { lat: t.lat, lon: t.lon });
        if (km > (m.rules!.maxSpeedMps * dt / 1000 + 0.15)) {
            m.runtime.review = `Salto de posição: ${km.toFixed(1)} km em ${dt.toFixed(1)} s. Pagamento automático bloqueado.`;
            m.runtime.reviewEvidence = { kind: 'position_jump', seconds: dt, distanceKm: km, from: a, to: t };
            this.store.event(m.id, m.runtime.review);
        }
    }
    canRecoverResumeReview(m: Mission | null = this.store.active()): boolean {
        return !!m && legacyResumeReviewRecoverable(m, this.store.auditEvents(m.id));
    }
    resume(t: Telemetry | null, connected: boolean, now = Date.now()) {
        return this.store.transaction(() => {
            const m = this.required(), r = m.runtime;
            if (!r.needsResume && !this.canRecoverResumeReview(m))
                throw Error('A missão não precisa de retomada.');
            if (!connected || !valid(t, now, m.rules!.staleMs))
                throw Error('Telemetria atual válida é necessária para retomar.');
            if (!r.tookOff && (!t.onGround || distance(t, m.origin) > m.rules!.proximityKm))
                throw Error('Sem decolagem registrada: retorne ao solo da origem antes de retomar.');
            this.checkJump(m, t);
            if (this.canRecoverResumeReview(m)) {
                const original = r.review;
                r.review = null;
                delete r.reviewEvidence;
                this.store.event(m.id, `Alerta antigo de retomada corrigido: limite indevido de 30 s; trecho sem observação não somado ao tempo de voo. Alerta original: ${original}`);
            }
            const anchor = r.anchor;
            if (anchor && t.at - anchor.at > m.rules!.staleMs) {
                this.store.event(m.id, `Intervalo sem telemetria de ${((t.at - anchor.at) / 1000).toFixed(1)} s revalidado pelo jogador; sem crédito de tempo durante a interrupção.`);
            }
            r.needsResume = false;
            r.previous = null;
            r.anchor = t;
            r.parkedSeconds = 0;
            r.takeoffSeconds = 0;
            resetAirportObservation(m);
            this.store.save(m);
            this.store.event(m.id, 'Retomada revalidada; contadores contínuos reiniciados.');
        });
    }
    ingest(t: Telemetry, connected = true, now = Date.now()) {
        this.observeLocation(t, connected, now);
        const m = this.store.active();
        if (!m)
            return;
        const r = m.runtime, s = m.rules!;
        if (!connected || !valid(t, now, s.staleMs)) {
            this.suspend();
            return;
        }
        if (r.needsResume)
            return;
        if (r.anchor && t.at <= r.anchor.at)
            return;
        const wasWaiting=m.airportWait?.active;
        const waitChanged=observeAirportWait(m,t);
        if (wasWaiting && !m.airportWait?.active) this.store.event(m.id,'Espera aeroportuária encerrada ao movimentar a aeronave ou sair da área permitida.');
        if (!r.started) {
            if (waitChanged) this.store.save(m);
            this.observeDeparture(m, t, now);
            return;
        }
        this.checkJump(m, t);
        const p = r.previous;
        const dt = p && (t.at > p.at) && (t.at - p.at <= s.staleMs) ? (t.at - p.at) / 1000 : 0;
        if (p && dt === 0) {
            r.takeoffSeconds = 0;
            r.parkedSeconds = 0;
        }
        if (!t.onGround) {
            if (!r.tookOff) {
                r.takeoffSeconds += p && !p.onGround ? dt : 0;
                if (r.takeoffSeconds >= 3) {
                    r.tookOff = true;
                    m.status = 'in_progress';
                    this.store.event(m.id, 'Decolagem confirmada após 3 s consistentes em voo.');
                }
            }
            if (p && !p.onGround)
                r.airSeconds += dt;
        }
        else
            r.takeoffSeconds = 0;
        observeQuality(m, p, t, dt);
        const flightAt = missionTime(m, t);
        const parked = flightAt !== null && !m.airportWait?.active && t.onGround && t.speedMps * 1.943844492 < 2 && distance(t, m.destination) <= s.proximityKm;
        const previousParked = missionTime(m,p) !== null && p?.onGround && p.speedMps !== null && p.speedMps * 1.943844492 < 2 && p.lat !== null && p.lon !== null && distance({ lat: p.lat, lon: p.lon }, m.destination) <= s.proximityKm;
        r.parkedSeconds = parked && r.tookOff && r.airSeconds >= 10 ? (previousParked ? r.parkedSeconds + dt : 0) : 0;
        r.previous = t;
        r.anchor = t;
        this.store.observeRentalFlight(m, flightAt, p && !p.onGround && !t.onGround ? dt : 0, missionTime(m, p));
        if (!r.review && r.parkedSeconds >= 15)
            this.store.settle(m, false, t.at, flightAt);
        else
            this.store.save(m);
    }
    cancel(now = Date.now(), simulatorAt?: number | null) { const m = this.required(); this.store.settle(m, true, now, simulatorAt ?? missionTime(m, m.runtime.anchor)); }
}
