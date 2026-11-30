import type { DatabaseSync } from 'node:sqlite';
import type { Mission, ScheduleClock } from '../shared/model.js';
import { flightTimeCost } from '../shared/flight-costs.js';
import { alignSimulatorTime } from '../shared/sim-time.js';
import { aircraftCatalog, rentalHourlyPrice, rentalMinimumDailyHours, type FleetAircraft, type Journey, type RentalDayView, type RentalMinimumShare } from '../shared/operations.js';

const dayMs = 86400000;
interface Day { key: string; aircraftId: string; model: FleetAircraft['model']; basis: string; day: string; minimumHours: number; hourlyCents: number; minimumCents: number; freeSeconds: number; freeCents: number }
interface Usage { missionId: string; seconds: number; cents: number; body: string; status: string; position: number }
const validClock = (clock: ScheduleClock) => (clock.basis === 'simulator' || clock.basis === 'demo') && clock.at !== null && Number.isFinite(clock.at);
const saveMission = (db: DatabaseSync, m: Mission) => db.prepare('UPDATE missions SET body=? WHERE id=?').run(JSON.stringify(m), m.id);

export function initializeRentalMinimum(db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS rental_days(key TEXT PRIMARY KEY,aircraftId TEXT NOT NULL,model TEXT NOT NULL,basis TEXT NOT NULL,day TEXT NOT NULL,minimumHours REAL NOT NULL,hourlyCents INTEGER NOT NULL,minimumCents INTEGER NOT NULL,freeSeconds REAL NOT NULL DEFAULT 0,freeCents INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS rental_day_usage(dayKey TEXT NOT NULL REFERENCES rental_days(key),missionId TEXT NOT NULL REFERENCES missions(id),seconds REAL NOT NULL DEFAULT 0,cents INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(dayKey,missionId));
        CREATE TABLE IF NOT EXISTS rental_day_ledger(dayKey TEXT NOT NULL REFERENCES rental_days(key),kind TEXT NOT NULL,ledgerId INTEGER NOT NULL REFERENCES ledger(id),PRIMARY KEY(dayKey,kind));
        CREATE TABLE IF NOT EXISTS rental_clock(basis TEXT PRIMARY KEY,at REAL NOT NULL,previousAt REAL,valid INTEGER NOT NULL DEFAULT 1);`);
    const dayColumns = new Set(db.prepare('PRAGMA table_info(rental_days)').all().map(row => row.name));
    if (!dayColumns.has('freeSeconds')) db.exec('ALTER TABLE rental_days ADD COLUMN freeSeconds REAL NOT NULL DEFAULT 0');
    if (!dayColumns.has('freeCents')) db.exec('ALTER TABLE rental_days ADD COLUMN freeCents INTEGER NOT NULL DEFAULT 0');
    if (!db.prepare('PRAGMA table_info(rental_clock)').all().some(row => row.name === 'previousAt')) db.exec('ALTER TABLE rental_clock ADD COLUMN previousAt REAL');
    if (!db.prepare('PRAGMA table_info(rental_clock)').all().some(row => row.name === 'valid')) db.exec('ALTER TABLE rental_clock ADD COLUMN valid INTEGER NOT NULL DEFAULT 1');
    // Somente contratos em andamento passam à nova regra. Nenhum débito é criado na migração.
    const upgrade = (m: Mission) => {
        if (m.fleet && m.fleet.rentalHourlyCents > 0 && m.fleet.rentalMinimumDailyHours === undefined) {
            m.fleet.rentalMinimumDailyHours = rentalMinimumDailyHours;
            m.fleet.rentalMinimumBaselineSeconds = m.runtime.airSeconds;
        }
    };
    for (const row of db.prepare("SELECT body FROM missions WHERE status IN ('accepted','in_progress')").all()) {
        const m = JSON.parse(row.body as string) as Mission; upgrade(m); saveMission(db, m);
    }
    for (const row of db.prepare("SELECT id,body FROM journeys WHERE status='active'").all()) {
        const j = JSON.parse(row.body as string) as Journey;
        for (const m of j.legs) if (m.status !== 'completed' && m.status !== 'cancelled') upgrade(m);
        db.prepare('UPDATE journeys SET body=? WHERE id=?').run(JSON.stringify(j), row.id as string);
    }
}

function normalizedClock(db: DatabaseSync, clock: ScheduleClock): ScheduleClock {
    const row = db.prepare('SELECT at FROM rental_clock WHERE basis=?').get(clock.basis);
    return clock.basis === 'simulator' && clock.at !== null && row ? { ...clock, at: alignSimulatorTime(clock.at, Number(row.at)) } : clock;
}

function dayLedger(db: DatabaseSync, day: Day, kind: string, amount: number, description: string) {
    const row = db.prepare('SELECT ledgerId FROM rental_day_ledger WHERE dayKey=? AND kind=?').get(day.key, kind);
    if (row) db.prepare('UPDATE ledger SET amountCents=?,description=? WHERE id=?').run(amount, description, Number(row.ledgerId));
    else if (amount !== 0) {
        const result = db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(NULL,?,?,?,?)').run(kind, amount, Date.now(), description);
        db.prepare('INSERT INTO rental_day_ledger VALUES(?,?,?)').run(day.key, kind, Number(result.lastInsertRowid));
    }
}

function ensureDay(db: DatabaseSync, aircraft: FleetAircraft, clock: ScheduleClock): Day | null {
    if (!validClock(clock) || aircraft.ownership !== 'rented') return null;
    clock = normalizedClock(db, clock);
    const minimumHours = aircraft.rentalTerms?.minimumDailyHours ?? rentalMinimumDailyHours;
    if (minimumHours <= 0) return null;
    db.prepare('INSERT OR IGNORE INTO rental_clock(basis,at,previousAt) VALUES(?,?,NULL)').run(clock.basis, clock.at!);
    const date = new Date(clock.at!).toISOString().slice(0, 10), key = JSON.stringify([aircraft.id, clock.basis, date]);
    const found = db.prepare('SELECT * FROM rental_days WHERE key=?').get(key);
    if (found) return found as unknown as Day;
    const hourlyCents = rentalHourlyPrice(aircraft), minimumCents = flightTimeCost(minimumHours * 3600, hourlyCents);
    const day: Day = { key, aircraftId: aircraft.id, model: aircraft.model, basis: clock.basis, day: date, minimumHours, hourlyCents, minimumCents, freeSeconds: 0, freeCents: 0 };
    db.prepare('INSERT INTO rental_days VALUES(?,?,?,?,?,?,?,?,0,0)').run(key, aircraft.id, aircraft.model, clock.basis, date, minimumHours, hourlyCents, minimumCents);
    dayLedger(db, day, 'rental_minimum', -minimumCents, `Mínimo de aluguel ${minimumHours} h · ${aircraftCatalog[aircraft.model].name} · ${date.slice(5)} (${clock.basis === 'simulator' ? 'X-Plane' : 'Demo'})`);
    return day;
}

export function observeRentalClock(db: DatabaseSync, clock: ScheduleClock) {
    if (!validClock(clock)) { db.prepare('UPDATE rental_clock SET valid=0 WHERE basis=? AND valid<>0').run(clock.basis); return; }
    clock = normalizedClock(db, clock);
    db.prepare('INSERT INTO rental_clock(basis,at,previousAt) VALUES(?,?,NULL) ON CONFLICT(basis) DO UPDATE SET previousAt=CASE WHEN valid=1 THEN at ELSE NULL END,at=excluded.at,valid=1').run(clock.basis, clock.at!);
    for (const row of db.prepare('SELECT body FROM fleet_aircraft').all()) ensureDay(db, JSON.parse(row.body as string), clock);
}

export function observeIdleRentalDays(db: DatabaseSync) {
    const clock = db.prepare('SELECT basis,at FROM rental_clock WHERE valid=1 ORDER BY rowid DESC LIMIT 1').get();
    if (clock) for (const row of db.prepare('SELECT body FROM fleet_aircraft').all()) ensureDay(db, JSON.parse(row.body as string), { basis: clock.basis as ScheduleClock['basis'], at: Number(clock.at) });
}

export function observeFreeRentalFlight(db: DatabaseSync, aircraft: FleetAircraft, seconds: number) {
    if (aircraft.ownership !== 'rented') return;
    const clock = db.prepare('SELECT * FROM rental_clock WHERE valid=1 ORDER BY rowid DESC LIMIT 1').get();
    if (!clock) return;
    const at = Number(clock.at), previousAt = clock.previousAt === null ? at : Number(clock.previousAt);
    const add = (stamp: number, duration: number) => {
        const day = ensureDay(db, aircraft, { basis: clock.basis as ScheduleClock['basis'], at: stamp });
        if (!day) return;
        day.freeSeconds += duration; day.freeCents = flightTimeCost(day.freeSeconds, day.hourlyCents);
        db.prepare('UPDATE rental_days SET freeSeconds=?,freeCents=? WHERE key=?').run(day.freeSeconds, day.freeCents, day.key);
        dayLedger(db, day, 'rental_freeflight', -day.freeCents, `Aluguel por horas de voo livre · ${aircraftCatalog[day.model].name} · ${day.day.slice(5)}`);
        rebalanceDay(db, day);
    };
    if (at > previousAt) {
        for (let cursor = previousAt; cursor < at;) {
            const end = Math.min(at, (Math.floor(cursor / dayMs) + 1) * dayMs);
            add(cursor, seconds * (end - cursor) / (at - previousAt)); cursor = end;
        }
    } else add(at, seconds);
}

function aircraftFor(db: DatabaseSync, m: Mission): FleetAircraft | null {
    if (!m.fleet || !(m.fleet.rentalMinimumDailyHours! > 0)) return null;
    const row = db.prepare('SELECT body FROM fleet_aircraft WHERE id=?').get(m.fleet.aircraftId);
    return row ? JSON.parse(row.body as string) : null;
}

export function observeRentalFlight(db: DatabaseSync, m: Mission, at: number | null, seconds = 0, previousAt: number | null = null) {
    if (!m.runtime.started || at === null) return;
    const aircraft = aircraftFor(db, m), basis = m.timeBasis ?? 'system';
    if (!aircraft || !validClock({ at, basis })) return;
    const add = (stamp: number, amount: number) => {
        const day = ensureDay(db, aircraft, { at: stamp, basis });
        if (day) db.prepare('INSERT INTO rental_day_usage(dayKey,missionId,seconds) VALUES(?,?,?) ON CONFLICT(dayKey,missionId) DO UPDATE SET seconds=seconds+excluded.seconds').run(day.key, m.id, amount);
    };
    // Dividir o tempo observado entre os dias locais do jogo, inclusive na virada de meia-noite.
    if (seconds > 0 && previousAt !== null && at > previousAt) {
        const span = at - previousAt;
        for (let cursor = previousAt; cursor < at;) {
            const end = Math.min(at, (Math.floor(cursor / dayMs) + 1) * dayMs);
            add(cursor, seconds * (end - cursor) / span); cursor = end;
        }
    } else add(at, Math.max(0, seconds));
    add(at, 0);
}

function usages(db: DatabaseSync, key: string): Usage[] {
    return db.prepare(`SELECT u.missionId,u.seconds,u.cents,m.body,m.status,m.rowid AS position FROM rental_day_usage u JOIN missions m ON m.id=u.missionId WHERE u.dayKey=? ORDER BY m.rowid`).all(key) as unknown as Usage[];
}

function syncJourneyCosts(db: DatabaseSync, m: Mission) {
    if (!m.journeyId) return;
    const row = db.prepare('SELECT body FROM journeys WHERE id=?').get(m.journeyId);
    if (!row) return;
    const j = JSON.parse(row.body as string) as Journey, index = j.legs.findIndex(leg => leg.id === m.id);
    if (index >= 0) { j.legs[index] = m; db.prepare('UPDATE journeys SET body=? WHERE id=?').run(JSON.stringify(j), j.id); }
}

function rebalanceDay(db: DatabaseSync, day: Day) {
    const ended = usages(db, day.key).filter(u => u.status === 'completed' || u.status === 'cancelled');
    const hourly = day.freeCents + ended.reduce((sum, u) => sum + u.cents, 0), extra = Math.max(0, day.minimumCents - hourly);
    dayLedger(db, day, 'rental_minimum_used', Math.min(day.minimumCents, hourly), `Horas de voo abatidas do mínimo · ${day.day.slice(5)}`);
    dayLedger(db, day, 'rental_minimum_distributed', ended.length ? extra : 0, `Compensação do rateio do mínimo · ${day.day.slice(5)}`);
    for (const [index, u] of ended.entries()) {
        const m = JSON.parse(u.body) as Mission;
        const shareCents = Math.floor(extra / ended.length) + (index < extra % ended.length ? 1 : 0);
        m.rentalMinimumDays = (m.rentalMinimumDays ?? []).filter(d => d.key !== day.key);
        m.rentalMinimumDays.push({ key: day.key, day: day.day, minimumCents: day.minimumCents, flights: ended.length, shareCents });
        const totalShare = m.rentalMinimumDays.reduce((sum, d) => sum + d.shareCents, 0);
        const old = db.prepare("SELECT amountCents FROM ledger WHERE missionId=? AND kind='rental_minimum_share'").get(m.id);
        m.costCents += totalShare + Number(old?.amountCents ?? 0);
        db.prepare(`INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(?,'rental_minimum_share',?,?,?) ON CONFLICT(missionId,kind) DO UPDATE SET amountCents=excluded.amountCents`).run(m.id, -totalShare, Date.now(), `Complemento mínimo de aluguel rateado · ${m.id}`);
        saveMission(db, m); syncJourneyCosts(db, m);
    }
}

export function settleRentalMinimum(db: DatabaseSync, m: Mission, at: number) {
    if (!aircraftFor(db, m) || (m.timeBasis !== 'simulator' && m.timeBasis !== 'demo')) return;
    let rows = db.prepare('SELECT dayKey,seconds FROM rental_day_usage WHERE missionId=? ORDER BY dayKey').all(m.id);
    const known = rows.reduce((sum, row) => sum + Number(row.seconds), 0);
    const baseline = m.fleet?.rentalMinimumBaselineSeconds ?? 0, eligibleSeconds = Math.max(0, m.runtime.airSeconds - baseline);
    // Aceites anteriores à atualização não tinham distribuição diária de segundos.
    if (eligibleSeconds > known || (m.runtime.started && !rows.length)) {
        const atStart = baseline > 0 ? at : m.departureAt ?? at;
        observeRentalFlight(db, { ...m, runtime: { ...m.runtime, started: true } }, atStart, Math.max(0, eligibleSeconds - known));
        rows = db.prepare('SELECT dayKey,seconds FROM rental_day_usage WHERE missionId=? ORDER BY dayKey').all(m.id);
    }
    const totalSeconds = rows.reduce((sum, row) => sum + Number(row.seconds), 0), hourly = flightTimeCost(m.runtime.airSeconds, m.fleet!.rentalHourlyCents) - flightTimeCost(baseline, m.fleet!.rentalHourlyCents);
    // Arredondamento cumulativo conserva exatamente o débito horário do voo entre vários dias.
    let accumulated = 0, centsAssigned = 0;
    for (const row of rows) {
        accumulated += Number(row.seconds);
        const cents = totalSeconds > 0 ? Math.round(hourly * accumulated / totalSeconds) : 0;
        db.prepare('UPDATE rental_day_usage SET cents=? WHERE dayKey=? AND missionId=?').run(cents - centsAssigned, row.dayKey as string, m.id);
        centsAssigned = cents;
    }
    for (const row of rows) rebalanceDay(db, db.prepare('SELECT * FROM rental_days WHERE key=?').get(row.dayKey as string) as unknown as Day);
    const saved = db.prepare('SELECT body FROM missions WHERE id=?').get(m.id);
    if (saved) Object.assign(m, JSON.parse(saved.body as string));
}

export function projectRentalMinimum(db: DatabaseSync, m: Mission, clock?: ScheduleClock): Mission {
    if (!m.fleet?.rentalMinimumDailyHours || (m.timeBasis !== 'simulator' && m.timeBasis !== 'demo') || (m.status !== 'accepted' && m.status !== 'in_progress')) return m;
    if (clock && validClock(clock)) clock = normalizedClock(db, clock);
    const aircraft = aircraftFor(db, m);
    if (!aircraft) return m;
    const baseline = m.fleet.rentalMinimumBaselineSeconds ?? 0;
    const rows = db.prepare('SELECT d.*,u.seconds FROM rental_days d JOIN rental_day_usage u ON d.key=u.dayKey WHERE u.missionId=?').all(m.id);
    const projected = rows.map(row => ({ day: row as unknown as Day, seconds: Number(row.seconds) }));
    if (!projected.length && clock && validClock(clock)) {
        const date = new Date(clock.at!).toISOString().slice(0, 10), hourlyCents = m.fleet.rentalHourlyCents;
        const key = JSON.stringify([aircraft.id, clock.basis, date]);
        const existing = db.prepare('SELECT * FROM rental_days WHERE key=?').get(key) as unknown as Day | undefined;
        projected.push({ day: existing ?? { key, aircraftId: aircraft.id, model: aircraft.model, basis: clock.basis, day: date, minimumHours: m.fleet.rentalMinimumDailyHours, hourlyCents, minimumCents: flightTimeCost(m.fleet.rentalMinimumDailyHours * 3600, hourlyCents), freeSeconds: 0, freeCents: 0 }, seconds: Math.max(0,m.runtime.airSeconds-baseline) });
    }
    const sumSeconds = projected.reduce((sum, p) => sum + p.seconds, 0), hourly = flightTimeCost(m.runtime.airSeconds, m.fleet.rentalHourlyCents) - flightTimeCost(baseline, m.fleet.rentalHourlyCents);
    let accumulated = 0, assigned = 0;
    const shares: RentalMinimumShare[] = projected.map(({ day, seconds }, index) => {
        accumulated += seconds;
        const cents = sumSeconds > 0 ? Math.round(hourly * accumulated / sumSeconds) : index === 0 ? hourly : 0;
        const ownCents = cents - assigned; assigned = cents;
        const others = usages(db, day.key).filter(u => u.missionId !== m.id && (u.status === 'completed' || u.status === 'cancelled'));
        const position = Number(db.prepare('SELECT rowid AS position FROM missions WHERE id=?').get(m.id)!.position);
        const shareIndex = others.filter(u => u.position < position).length;
        const remaining = Math.max(0, day.minimumCents - day.freeCents - ownCents - others.reduce((sum, u) => sum + u.cents, 0)), count = others.length + 1;
        return { key: day.key, day: day.day, minimumCents: day.minimumCents, flights: count, shareCents: Math.floor(remaining / count) + (shareIndex < remaining % count ? 1 : 0) };
    });
    return { ...m, rentalMinimumDays: shares };
}

export function rentalDaysView(db: DatabaseSync): RentalDayView[] {
    return (db.prepare('SELECT * FROM rental_days ORDER BY day DESC,rowid DESC LIMIT 30').all() as unknown as Day[]).map(day => {
        const ended = usages(db, day.key).filter(u => u.status === 'completed' || u.status === 'cancelled');
        const hourlyCentsCharged = day.freeCents + ended.reduce((sum, u) => sum + u.cents, 0);
        return { aircraftId: day.aircraftId, model: day.model, day: day.day, minimumHours: day.minimumHours, hourlyCents: day.hourlyCents, flightSeconds: day.freeSeconds + ended.reduce((sum, u) => sum + u.seconds, 0), flights: ended.length, hourlyCentsCharged, minimumExtraCents: Math.max(0, day.minimumCents - hourlyCentsCharged), totalCents: Math.max(day.minimumCents, hourlyCentsCharged) };
    });
}
