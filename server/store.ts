import { randomUUID } from 'node:crypto';
import { passengerCapacity, roster, type Manifest, type VisualPreferences } from '../shared/passengers.js';
import { DatabaseSync } from 'node:sqlite';
import { defaults, distance, newRuntime, type Mission, type Settings, type Ledger, type ScheduleClock } from '../shared/model.js';
import { airports } from './airports.js';
import { appendGeneratedContracts, upgradeAvailableCategories, refreshContractMarket } from './contracts.js';
import { initializeCareer, readCareer, saveCareer, snapshotCareer, recordCareerResult, missionXp } from './career.js';
import { categoryOf, missionCategories } from '../shared/career.js';
import { demandQuote } from '../shared/demand.js';
import { profileKeys, type AircraftModel, type AircraftSpec } from '../shared/operations.js';
import { initializeOperations, operationsView } from './operations.js';
import { acquireAircraft, addFleetSeconds, recordFleetUsage, returnAircraft, saveSelectedProfile, selectAircraft, selectedAircraft, sellAircraft, serviceAircraft, syncFleetLocation, tradeAircraft } from './fleet.js';
import { activeJourney, cancelJourney, finishJourneyLeg, nextJourneyLeg, startJourney } from './journeys.js';
import { checkAchievements } from './achievements.js';
import { evaluateFlight } from './rating.js';
import { assessPunctuality, createSchedule, resetAirportObservation } from '../shared/schedule.js';
import { missionTime } from '../shared/sim-time.js';
import { flightTimeCost } from '../shared/flight-costs.js';
import { observedHourlyPay, quotePricing, pricingBasePay } from '../shared/revenue.js';
import { observeRentalClock, observeRentalFlight, observeFreeRentalFlight, observeIdleRentalDays, projectRentalMinimum, settleRentalMinimum } from './rental-minimum.js';
export class Store {
    db: DatabaseSync;
    constructor(path: string, catalog: Record<string, AircraftSpec> = {}) {
        this.db = new DatabaseSync(path);
        this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
   CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS missions(id TEXT PRIMARY KEY,status TEXT NOT NULL,body TEXT NOT NULL);
   CREATE UNIQUE INDEX IF NOT EXISTS one_active ON missions((1)) WHERE status IN ('accepted','in_progress');
   CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,missionId TEXT REFERENCES missions(id),kind TEXT NOT NULL,amountCents INTEGER NOT NULL,at INTEGER NOT NULL,description TEXT NOT NULL,UNIQUE(missionId,kind));
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,missionId TEXT NOT NULL,at INTEGER NOT NULL,message TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS boarding(missionId TEXT PRIMARY KEY REFERENCES missions(id),body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS passenger_visual(id INTEGER PRIMARY KEY CHECK(id=1),career TEXT NOT NULL,revision INTEGER NOT NULL,enabled INTEGER NOT NULL,visualLimit INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS flight_time(id INTEGER PRIMARY KEY CHECK(id=1),seconds REAL NOT NULL CHECK(seconds>=0));`);
        if (!this.db.prepare('SELECT id FROM config').get()) {
            this.db.prepare('INSERT INTO config VALUES(1,?)').run(JSON.stringify(defaults));
            this.db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(NULL,?,?,?,?)').run('opening', defaults.initialBalance * 100, Date.now(), 'Saldo inicial fictício');
            const routes = [[0, 2, 'passengers', 1], [2, 1, 'cargo', 45], [0, 1, 'passengers', 2], [1, 2, 'passengers', 1], [2, 0, 'cargo', 65], [1, 0, 'cargo', 80]] as const;
            routes.forEach(([a, b, type, quantity], i) => { if (!airports[a] || !airports[b])
                return; const m: Mission = { id: `CE-${String(i + 1).padStart(3, '0')}`, origin: airports[a], destination: airports[b], type, passengers: type === 'passengers' ? quantity : 0, cargoKg: type === 'cargo' ? quantity : 0, distanceKm: distance(airports[a], airports[b]), payCents: 0, status: 'available', runtime: newRuntime(), rules: null, acceptedAt: null, departureAt: null, arrivalAt: null, finishedAt: null, costCents: 0, loadKg: 0, totalKg: 0 }; this.save(m); });
        }
        const config = JSON.parse(this.db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string) as Partial<Settings>;
        if (config.perBaggageKg === undefined || config.noPassengerBilling === undefined || config.hourlyPay === undefined) {
            const migrated = { ...defaults, ...config, perBaggageKg: config.perBaggageKg ?? config.perCargoKg ?? defaults.perBaggageKg };
            this.db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(migrated));
        }
        if (!this.db.prepare('SELECT id FROM passenger_visual WHERE id=1').get()) {
            this.db.prepare('INSERT INTO passenger_visual VALUES(1,?,0,0,1)').run(randomUUID().replaceAll('-', ''));
        }
        for (const m of this.missions()) {
            if (m.status !== 'available' && m.status !== 'expired' && m.type === 'passengers' && !this.manifest(m.id)) {
                const inFlight = (m.status === 'accepted' || m.status === 'in_progress') && m.runtime.started;
                this.createManifest(m, !inFlight, true, inFlight ? 'boarded' : m.status === 'completed' || m.status === 'cancelled' ? 'disembarked' : 'not_boarded');
            }
        }
        // Migração: preservar o total de missões que o painel já exibia, uma única vez.
        if (!this.db.prepare('SELECT id FROM flight_time WHERE id=1').get()) {
            const seconds = this.missions().reduce((sum, m) => sum + m.runtime.airSeconds, 0);
            this.db.prepare('INSERT INTO flight_time(id,seconds) VALUES(1,?)').run(seconds);
        }
        // Nunca reutilizar o intervalo anterior ao reinício.
        for (const m of this.missions())
            if (m.status === 'accepted' || m.status === 'in_progress') {
                m.runtime.needsResume = m.runtime.started;
                m.runtime.previous = null;
                m.runtime.parkedSeconds = 0;
                m.runtime.takeoffSeconds = 0;
                resetAirportObservation(m);
                this.save(m);
            }
        this.transaction(() => {
            initializeCareer(this.db);
            initializeOperations(this.db, catalog);
            upgradeAvailableCategories(this.db);
            this.replenishContracts();
        });
    }
    private replenishContracts() {
        appendGeneratedContracts(this.db);
    }
    refreshContracts(clock: ScheduleClock, now = Date.now(), renew = false) {
        return this.transaction(() => refreshContractMarket(this.db, clock, now, renew));
    }
    career() { return snapshotCareer(this.db); }
    operations(at = Date.now(), clock?: ScheduleClock) { return operationsView(this.db,at,clock); }
    observeRentalClock(clock: ScheduleClock) { this.transaction(() => observeRentalClock(this.db, clock)); }
    rentalProjection(m: Mission, clock: ScheduleClock) { return projectRentalMinimum(this.db, m, clock); }
    observeRentalFlight(m: Mission, at: number | null, seconds: number, previousAt: number | null) {
        if (!m.fleet?.rentalMinimumDailyHours || (m.timeBasis !== 'simulator' && m.timeBasis !== 'demo')) return;
        this.transaction(() => { observeRentalFlight(this.db, m, at, seconds, previousAt); this.save(m); });
    }
    journey() { return activeJourney(this.db); }
    private requireIdle(includeJourney = true) {
        if (this.active() || this.occupiedManifest()) throw Error('Conclua a missão e o desembarque antes desta operação.');
        if (includeJourney && this.journey()) throw Error('Conclua ou cancele a sequência antes desta operação.');
    }
    fleetAction(action: 'buy' | 'rent' | 'select' | 'return' | 'service' | 'sell' | 'trade', target = '', tradeInId = '') {
        this.transaction(() => {
            this.requireIdle(action !== 'service');
            if (action === 'buy' || action === 'rent') acquireAircraft(this.db, target as AircraftModel, action === 'buy' ? 'owned' : 'rented');
            else if (action === 'select') selectAircraft(this.db, target);
            else if (action === 'return') returnAircraft(this.db, target);
            else if (action === 'sell') sellAircraft(this.db, target);
            else if (action === 'trade') tradeAircraft(this.db, tradeInId, target as AircraftModel);
            else if (action === 'service') serviceAircraft(this.db);
            else throw Error('Operação de frota inválida.');
            observeIdleRentalDays(this.db);
            checkAchievements(this.db);
        });
    }
    startJourney(offerId: string, now = Date.now(), clock?: ScheduleClock) {
        this.transaction(() => {
            this.requireIdle();
            const journey = startJourney(this.db, offerId, quote, now, clock), first = journey.legs[0];
            this.createManifest(first);
            this.event(first.id, `Sequência ${journey.id} aceita; tarifas, aeronave e bônus fixados.`);
        });
    }
    nextJourneyLeg(now = Date.now()) {
        this.transaction(() => {
            this.requireIdle(false);
            const mission = nextJourneyLeg(this.db, now);
            this.createManifest(mission);
            this.event(mission.id, 'Próxima etapa aceita após concluir a parada e o desembarque anteriores.');
        });
    }
    cancelJourney() {
        this.transaction(() => {
            if (this.active()) throw Error('Cancele o voo ativo para encerrar a sequência.');
            cancelJourney(this.db);
            checkAchievements(this.db);
        });
    }
    chooseBase(code: string) {
        this.transaction(() => {
            const airport = airports.find(a => a.code === code);
            if (!airport) throw Error('Escolha uma base da malha regional.');
            const profile = readCareer(this.db);
            if (profile.baseAirportCode === code) return;
            if (profile.baseAirportCode) throw Error('A base já foi definida. Use um voo de reposicionamento para deslocar a aeronave.');
            if (this.active() || this.occupiedManifest()) throw Error('Conclua a missão e o desembarque antes de definir a base.');
            const lastPosition = this.missions().filter(m => m.status === 'completed' || (m.status === 'cancelled' && m.runtime.started))
                .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0];
            profile.baseAirportCode = code;
            profile.locationAirportCode = lastPosition ? (lastPosition.status === 'completed' ? lastPosition.destination.code : null) : code;
            saveCareer(this.db, profile);
            syncFleetLocation(this.db, profile.locationAirportCode);
            this.replenishContracts();
        });
    }
    confirmLocation(code: string) {
        this.transaction(() => {
            const profile = readCareer(this.db);
            if (!profile.baseAirportCode) throw Error('Defina sua base operacional primeiro.');
            if (this.active() || this.occupiedManifest()) throw Error('Conclua a missão e o desembarque antes de confirmar a localização.');
            if (profile.locationAirportCode && profile.locationAirportCode !== code) throw Error('Use um voo de reposicionamento para mudar a localização registrada.');
            if (!airports.some(a => a.code === code)) throw Error('Aeroporto fora da malha regional.');
            profile.locationAirportCode = code;
            saveCareer(this.db, profile);
            syncFleetLocation(this.db, code);
            this.replenishContracts();
        });
    }
    // Chamado somente após observação contínua de estacionamento pelo Engine.
    observeLocation(code: string) {
        const profile = readCareer(this.db);
        if (!profile.baseAirportCode || (profile.locationAirportCode === code && selectedAircraft(this.db).locationAirportCode === code)) return;
        this.transaction(() => {
            this.requireIdle();
            if (!airports.some(a => a.code === code)) throw Error('Aeroporto fora da malha regional.');
            profile.locationAirportCode = code;
            saveCareer(this.db, profile);
            syncFleetLocation(this.db, code);
            this.replenishContracts();
        });
    }
    settings(): Settings { return JSON.parse((this.db.prepare('SELECT body FROM config WHERE id=1').get() as {
        body: string;
    }).body); }
    configure(s: Settings) {
        this.transaction(() => {
            const old = this.settings();
            if (this.journey() && profileKeys.some(key => old[key] !== s[key])) throw Error('Mantenha o perfil da aeronave até concluir ou cancelar a sequência.');
            if (s.initialBalance !== old.initialBalance) {
                if (this.missions().some(m => m.status !== 'available' && m.status !== 'expired'))
                    throw Error('Saldo inicial só pode mudar antes do primeiro contrato.');
                this.db.prepare("UPDATE ledger SET amountCents=? WHERE kind='opening'").run(Math.round(s.initialBalance * 100));
            }
            this.db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(s));
            saveSelectedProfile(this.db, s);
            this.replenishContracts();
        });
    }
    missions(): Mission[] { return this.db.prepare('SELECT body FROM missions ORDER BY rowid').all().map(r => ({ departureAt: null, arrivalAt: null, ...JSON.parse(r.body as string) })); }
    get(id: string) { const m = this.missions().find(m => m.id === id); if (!m)
        throw Error('Contrato não encontrado.'); return m; }
    active() { return this.missions().find(m => m.status === 'accepted' || m.status === 'in_progress') ?? null; }
    save(m: Mission) { this.db.prepare('INSERT INTO missions VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,body=excluded.body').run(m.id, m.status, JSON.stringify(m)); }
    ledger(): Ledger[] { return this.db.prepare('SELECT * FROM ledger ORDER BY id DESC').all() as unknown as Ledger[]; }
    balance() { return (this.db.prepare('SELECT COALESCE(SUM(amountCents),0) AS n FROM ledger').get() as {
        n: number;
    }).n; }
    transaction<T>(fn: () => T): T { this.db.exec('BEGIN IMMEDIATE'); try {
        const result = fn();
        this.db.exec('COMMIT');
        return result;
    }
    catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
    } }
    event(id: string, message: string) { this.db.prepare('INSERT INTO events(missionId,at,message) VALUES(?,?,?)').run(id, Date.now(), message); }
    events(id: string) { return this.db.prepare('SELECT at,message FROM events WHERE missionId=? ORDER BY id DESC LIMIT 80').all(id); }
    auditEvents(id: string): { id: number; at: number; message: string }[] {
        return this.db.prepare('SELECT id,at,message FROM events WHERE missionId=? ORDER BY id').all(id) as unknown as { id: number; at: number; message: string }[];
    }
    settle(m: Mission, cancel = false, observedAt = Date.now(), simulatorAt?: number | null) {
        return this.transaction(() => {
            const current = this.get(m.id);
            if (current.status === 'expired') throw Error('Uma oferta expirada não pode ser concluída nem cancelada.');
            if (current.status === 'completed' || current.status === 'cancelled')
                return false;
            if (!cancel && (!m.runtime.tookOff || m.runtime.airSeconds < 10 || m.runtime.parkedSeconds < 15 || m.runtime.review || m.runtime.needsResume))
                throw Error('Condições de conclusão não atendidas.');
            const flightAt = m.timeBasis === 'simulator' ? simulatorAt ?? missionTime(m,m.runtime.anchor) ?? m.departureAt ?? m.acceptedSimulatorAt : observedAt;
            if (m.timeBasis === 'simulator' && (flightAt == null || !Number.isFinite(flightAt))) throw Error('Aguarde o relógio do X-Plane antes de finalizar a missão.');
            m.status = cancel ? 'cancelled' : 'completed';
            m.finishedAt = Date.now();
            m.arrivalAt = cancel ? null : flightAt!;
            const hourlyPay = observedHourlyPay(m);
            if (!cancel && hourlyPay) {
                Object.assign(m.terms!, hourlyPay);
                m.payCents = hourlyPay.basePayCents + hourlyPay.bonusPayCents;
            }
            const punctuality = assessPunctuality(m,flightAt!,readCareer(this.db).xp);
            if (punctuality) m.punctuality=punctuality;
            if (m.airportWait) { m.airportWait.active=false;resetAirportObservation(m); }
            if (!cancel && (m.punctuality?.late || (!m.schedule && m.terms?.timeLimitSeconds != null && m.runtime.airSeconds > m.terms.timeLimitSeconds)))
                m.payCents = m.terms?.basePayCents ?? m.payCents;
            const operationCents = flightTimeCost(m.runtime.airSeconds, (m.rules?.hourlyCost ?? 0) * 100);
            const rentalCents = recordFleetUsage(this.db, m);
            const lateFineCents = punctuality?.fineCents ?? 0;
            m.costCents = operationCents + rentalCents + lateFineCents;
            if (!cancel) m.evaluation = evaluateFlight(m);
            const insert = this.db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(?,?,?,?,?)');
            if (!cancel && m.type !== 'reposition')
                insert.run(m.id, 'revenue', m.payCents, m.finishedAt, `Receita ${m.id}`);
            insert.run(m.id, 'operation', -operationCents, m.finishedAt, `Operação ${m.id}${cancel ? ' (cancelada)' : ''}`);
            if (rentalCents > 0) insert.run(m.id, 'rental', -rentalCents, m.finishedAt, `Aluguel por tempo de missão ${m.id}`);
            if (lateFineCents > 0) insert.run(m.id,'late_fee',-lateFineCents,m.finishedAt,`Multa por atraso além da tolerância ${m.id}`);
            this.save(m);
            settleRentalMinimum(this.db, m, flightAt!);
            recordCareerResult(this.db, m);
            finishJourneyLeg(this.db, m);
            if (cancel) { const manifest = this.manifest(m.id); if (manifest?.status === 'boarded' || manifest?.status === 'not_boarded') { manifest.status = manifest.status === 'boarded' ? 'removal_pending' : 'disembarked'; if (manifest.status === 'disembarked') manifest.disembarkedAt = m.finishedAt; this.saveManifest(manifest); } }
            this.event(m.id, cancel ? 'Missão cancelada; custo observado lançado.' : 'Chegada validada e pagamento registrado.');
            this.replenishContracts();
            checkAchievements(this.db);
            return true;
        });
    }
    manifest(id: string): Manifest | null {
        const row = this.db.prepare('SELECT body FROM boarding WHERE missionId=?').get(id);
        return row ? JSON.parse(row.body as string) : null;
    }
    occupiedManifest(): Manifest | null {
        for (const row of this.db.prepare('SELECT body FROM boarding ORDER BY rowid DESC').all()) {
            const manifest: Manifest = JSON.parse(row.body as string);
            if (manifest.status === 'boarded' || manifest.status === 'removal_pending') return manifest;
        }
        return null;
    }
    latestManifest(): Manifest | null {
        const row = this.db.prepare('SELECT body FROM boarding ORDER BY rowid DESC LIMIT 1').get();
        return row ? JSON.parse(row.body as string) : null;
    }
    createManifest(m: Mission, required = true, legacy = false, status: Manifest['status'] = 'not_boarded') {
        if (m.type !== 'passengers') return null;
        const existing = this.manifest(m.id); if (existing) return existing;
        const manifest: Manifest = { missionId: m.id, required, legacy, status, revision: 0, passengers: roster(m), boardedAt: status === 'boarded' ? m.acceptedAt : null, disembarkedAt: null };
        this.saveManifest(manifest); return manifest;
    }
    saveManifest(manifest: Manifest) {
        manifest.revision++;
        this.db.prepare('INSERT INTO boarding VALUES(?,?) ON CONFLICT(missionId) DO UPDATE SET body=excluded.body').run(manifest.missionId, JSON.stringify(manifest));
        this.db.prepare('UPDATE passenger_visual SET revision=revision+1 WHERE id=1').run();
    }
    visualConfig(): VisualPreferences & { career: string; revision: number } {
        const row = this.db.prepare('SELECT * FROM passenger_visual WHERE id=1').get()!;
        return { career: row.career as string, revision: row.revision as number, enabled: !!row.enabled, limit: row.visualLimit as VisualPreferences['limit'] };
    }
    setVisualConfig(p: VisualPreferences) {
        this.db.prepare('UPDATE passenger_visual SET enabled=?,visualLimit=?,revision=revision+1 WHERE id=1 AND (enabled<>? OR visualLimit<>?)').run(+p.enabled, p.limit, +p.enabled, p.limit);
    }
    flightSeconds(): number {
        return (this.db.prepare('SELECT seconds FROM flight_time WHERE id=1').get() as { seconds: number }).seconds;
    }
    addFlightSeconds(seconds: number) {
        if (!Number.isFinite(seconds) || seconds <= 0) return;
        this.transaction(() => {
            const after = Number(this.db.prepare('UPDATE flight_time SET seconds=seconds+? WHERE id=1 RETURNING seconds').get(seconds)!.seconds);
            addFleetSeconds(this.db, seconds);
            const active = this.active();
            if (!active?.runtime.started || active.runtime.needsResume) observeFreeRentalFlight(this.db, selectedAircraft(this.db), seconds);
            if (Math.floor(after/3600) !== Math.floor((after-seconds)/3600)) checkAchievements(this.db);
        });
    }
    close() { this.db.close(); }
}
export function quote(m: Mission, s: Settings, at = Date.now(), clock?: ScheduleClock): Mission {
    const category = categoryOf(m), spec = missionCategories[category];
    const loadKg = m.passengers * (s.passengerKg + s.baggageKg) + m.cargoKg;
    const demand = demandQuote(m.destination.code, m.type, at);
    const pricing = quotePricing(m, s, spec.multiplier * demand.multiplier);
    const basePayCents = pricingBasePay(pricing);
    const bonusPayCents = category === 'express_cargo' ? Math.round(basePayCents * 0.25) : 0;
    const schedule=m.status==='available' && clock ? (clock.at === null || m.type === 'reposition' ? undefined : m.offer && m.offer.timeBasis===clock.basis ? m.schedule : createSchedule(m,s,clock.at,clock.basis))
        : m.schedule ?? (m.status==='available' && m.type!=='reposition' ? createSchedule(m,s,at) : undefined);
    return { ...m, timeBasis: m.status==='available' && clock ? clock.basis : m.timeBasis, schedule, loadKg, totalKg: s.emptyKg + s.pilotKg + s.plannedFuelKg + loadKg, payCents: basePayCents + bonusPayCents,
        terms: { category, demand, pricing, basePayCents, bonusPayCents, timeLimitSeconds: category === 'express_cargo' && !schedule ? Math.ceil(m.distanceKm / 160 * 3600 + 900) : null, xpReward: missionXp(m) } };
}
export function loadError(m: Mission, s: Settings) { if (m.passengers > passengerCapacity(s.seats))
    return 'Sem assentos suficientes, considerando o piloto.'; if (m.cargoKg > s.maxCargoKg)
    return 'Carga acima do limite do perfil.'; if (quote(m, s).totalKg > s.maxTakeoffKg)
    return 'Peso planejado acima do máximo do perfil. Reduza combustível planejado ou escolha outro contrato.'; return null; }
