import { storedAircraftCatalog } from './aircraft-catalog.js';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Mission, Settings } from '../shared/model.js';
import { aircraftSpec, aircraftSalePrice, maintenanceDue, maintenancePrice, profileKeys, rentalHourlyPrice, rentalMinimumDailyHours, type AircraftModel, type FleetAircraft, type FleetAssignment } from '../shared/operations.js';
import { careerView } from '../shared/career.js';
import { flightTimeCost } from '../shared/flight-costs.js';
import { readCareer, saveCareer } from './career.js';

export function fleetAircraft(db: DatabaseSync): FleetAircraft[] {
    return db.prepare('SELECT body FROM fleet_aircraft ORDER BY rowid').all().map(row => JSON.parse(row.body as string));
}
export function saveAircraft(db: DatabaseSync, aircraft: FleetAircraft) { db.prepare('UPDATE fleet_aircraft SET body=? WHERE id=?').run(JSON.stringify(aircraft), aircraft.id); }
export function selectedAircraft(db: DatabaseSync): FleetAircraft {
    const id = db.prepare('SELECT activeId FROM fleet_state WHERE id=1').get()!.activeId as string;
    return fleetAircraft(db).find(a => a.id === id)!;
}
export function initializeFleet(db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS fleet_aircraft(id TEXT PRIMARY KEY,body TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS fleet_state(id INTEGER PRIMARY KEY CHECK(id=1),activeId TEXT NOT NULL REFERENCES fleet_aircraft(id));
        CREATE TABLE IF NOT EXISTS fleet_usage(missionId TEXT PRIMARY KEY REFERENCES missions(id),seconds REAL NOT NULL);`);
    // Fixar também a tarifa dos aluguéis anteriores à introdução dos termos persistidos.
    for (const aircraft of fleetAircraft(db)) {
        if (aircraft.ownership === 'rented' && !aircraft.rentalTerms) {
            const spec = aircraftSpec(aircraft);
            aircraft.rentalTerms = { feeCents: spec.rentalFeeCents, hourlyCents: spec.rentalHourlyCents };
            saveAircraft(db, aircraft);
        }
    }
    if (db.prepare('SELECT id FROM fleet_state WHERE id=1').get()) return;
    const settings = JSON.parse(db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string) as Settings;
    const aircraft: FleetAircraft = { id: 'starter-c172', model: 'c172', ownership: 'owned', profile: Object.fromEntries(profileKeys.map(key => [key, settings[key]])) as FleetAircraft['profile'],
        locationAirportCode: readCareer(db).locationAirportCode, totalSeconds: Number(db.prepare('SELECT seconds FROM flight_time WHERE id=1').get()!.seconds), serviceSeconds: 0, acquiredAt: Date.now() };
    db.prepare('INSERT INTO fleet_aircraft VALUES(?,?)').run(aircraft.id, JSON.stringify(aircraft));
    db.prepare('INSERT INTO fleet_state VALUES(1,?)').run(aircraft.id);
}
export function fleetView(db: DatabaseSync) {
    const selected = selectedAircraft(db);
    return { aircraft: fleetAircraft(db), activeId: selected.id, maintenanceDue: maintenanceDue(selected), maintenanceCents: maintenancePrice(selected) };
}
function debit(db: DatabaseSync, cents: number, kind: string, description: string) {
    const balance = Number(db.prepare('SELECT COALESCE(SUM(amountCents),0) AS n FROM ledger').get()!.n);
    if (balance < cents) throw Error('Saldo insuficiente para esta operação de frota.');
    db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(NULL,?,?,?,?)').run(kind, -cents, Date.now(), description);
}
export function acquireAircraft(db: DatabaseSync, model: AircraftModel, ownership: 'owned' | 'rented') {
    const aircraftCatalog = storedAircraftCatalog(db);
    if (!Object.hasOwn(aircraftCatalog, model)) throw Error('Modelo de aeronave inválido.');
    const spec = aircraftCatalog[model];
    if (!spec) throw Error('Modelo de aeronave inválido.');
    const profile = readCareer(db);
    if (!profile.baseAirportCode || !profile.locationAirportCode) throw Error('Defina a base e confirme a localização antes de adquirir uma aeronave.');
    // Nível calculado a partir do perfil persistido, não de dados enviados pelo cliente.
    if (careerView(profile).level < spec.level) throw Error(`Este modelo exige nível ${spec.level}.`);
    debit(db, ownership === 'owned' ? spec.purchaseCents : spec.rentalFeeCents, ownership === 'owned' ? 'aircraft_purchase' : 'rental_fee', `${ownership === 'owned' ? 'Compra' : 'Taxa de aluguel'} · ${spec.name}`);
    const aircraft: FleetAircraft = { id: `AC-${randomUUID()}`, model, spec: structuredClone(spec), ownership, profile: { ...spec.profile }, locationAirportCode: profile.locationAirportCode, totalSeconds: 0, serviceSeconds: 0, acquiredAt: Date.now() };
    if (ownership === 'rented') aircraft.rentalTerms = { feeCents: spec.rentalFeeCents, hourlyCents: spec.rentalHourlyCents, minimumDailyHours: rentalMinimumDailyHours };
    db.prepare('INSERT INTO fleet_aircraft VALUES(?,?)').run(aircraft.id, JSON.stringify(aircraft));
    return aircraft;
}
export function selectAircraft(db: DatabaseSync, id: string) {
    const aircraft = fleetAircraft(db).find(a => a.id === id);
    if (!aircraft) throw Error('Aeronave não encontrada na frota.');
    const profile = readCareer(db);
    if (profile.baseAirportCode && (!profile.locationAirportCode || aircraft.locationAirportCode !== profile.locationAirportCode)) throw Error('A aeronave escolhida precisa estar no mesmo aeroporto da sua operação.');
    db.prepare('UPDATE fleet_state SET activeId=? WHERE id=1').run(id);
    const settings = JSON.parse(db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string);
    db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify({ ...settings, ...aircraft.profile }));
    if (profile.baseAirportCode) { profile.locationAirportCode = aircraft.locationAirportCode; saveCareer(db, profile); }
}
export function returnAircraft(db: DatabaseSync, id: string) {
    const aircraft = fleetAircraft(db).find(a => a.id === id);
    if (!aircraft) return;
    if (aircraft.ownership !== 'rented') throw Error('Somente aeronaves alugadas podem ser devolvidas.');
    if (selectedAircraft(db).id === id) throw Error('Selecione outra aeronave antes de devolver o aluguel.');
    const location = readCareer(db).locationAirportCode;
    if (location && aircraft.locationAirportCode !== location) throw Error('A devolução exige a aeronave no aeroporto atual.');
    db.prepare('DELETE FROM fleet_aircraft WHERE id=?').run(id);
}
function aircraftForSale(db: DatabaseSync, id: string) {
    const aircraft = fleetAircraft(db).find(a => a.id === id);
    if (!aircraft) throw Error('Aeronave não encontrada na frota.');
    if (aircraft.ownership !== 'owned') throw Error('Somente aeronaves próprias podem ser vendidas. Devolva o aluguel pela frota.');
    const career = readCareer(db);
    if (!career.baseAirportCode || !career.locationAirportCode) throw Error('Defina a base e confirme a localização antes de vender uma aeronave.');
    if (aircraft.locationAirportCode !== career.locationAirportCode) throw Error('A venda exige a aeronave no aeroporto atual.');
    return aircraft;
}
function creditAircraftSale(db: DatabaseSync, aircraft: FleetAircraft) {
    db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(NULL,?,?,?,?)')
        .run('aircraft_sale', aircraftSalePrice(aircraft), Date.now(), `Venda · ${aircraftSpec(aircraft).name} · ${aircraft.id}`);
}
export function sellAircraft(db: DatabaseSync, id: string) {
    const aircraft = aircraftForSale(db, id);
    if (selectedAircraft(db).id === id) {
        const replacement = fleetAircraft(db).find(a => a.id !== id && a.locationAirportCode === aircraft.locationAirportCode);
        if (!replacement) throw Error('Para vender a aeronave em uso, tenha outra no mesmo aeroporto ou use “Vender atual e comprar” no mercado.');
        selectAircraft(db, replacement.id);
    }
    creditAircraftSale(db, aircraft);
    db.prepare('DELETE FROM fleet_aircraft WHERE id=?').run(id);
}
// O Store executa crédito, compra, seleção e remoção na mesma transação.
export function tradeAircraft(db: DatabaseSync, id: string, model: AircraftModel) {
    if (selectedAircraft(db).id !== id) throw Error('A aeronave em uso mudou. Confira a frota antes de confirmar a troca.');
    const aircraft = aircraftForSale(db, id);
    creditAircraftSale(db, aircraft);
    const replacement = acquireAircraft(db, model, 'owned');
    selectAircraft(db, replacement.id);
    db.prepare('DELETE FROM fleet_aircraft WHERE id=?').run(id);
}
export function serviceAircraft(db: DatabaseSync) {
    const aircraft = selectedAircraft(db);
    if (aircraft.serviceSeconds <= 0) return;
    debit(db, maintenancePrice(aircraft), 'maintenance', `Manutenção fictícia · ${aircraftSpec(aircraft).name}`);
    aircraft.serviceSeconds = 0;
    saveAircraft(db, aircraft);
}
export function fleetAssignment(db: DatabaseSync): FleetAssignment {
    const aircraft = selectedAircraft(db);
    if (maintenanceDue(aircraft)) throw Error('A aeronave precisa de manutenção antes do próximo voo.');
    return { aircraftId: aircraft.id, model: aircraft.model, spec: structuredClone(aircraftSpec(aircraft)), ownership: aircraft.ownership, rentalHourlyCents: rentalHourlyPrice(aircraft),
        rentalMinimumDailyHours: aircraft.ownership === 'rented' ? aircraft.rentalTerms?.minimumDailyHours ?? rentalMinimumDailyHours : 0,
        usageAtAccept: aircraft.totalSeconds, requireIdentity: aircraft.id !== 'starter-c172' };
}
export function recordFleetUsage(db: DatabaseSync, mission: Mission) {
    if (!mission.fleet || db.prepare('SELECT missionId FROM fleet_usage WHERE missionId=?').get(mission.id)) return 0;
    const aircraft = fleetAircraft(db).find(a => a.id === mission.fleet!.aircraftId);
    if (!aircraft) throw Error('Aeronave do voo não encontrada na frota.');
    const extraSeconds = Math.max(0, mission.runtime.airSeconds - Math.max(0, aircraft.totalSeconds - mission.fleet.usageAtAccept));
    aircraft.totalSeconds += extraSeconds;
    aircraft.serviceSeconds += extraSeconds;
    if (mission.status === 'completed') aircraft.locationAirportCode = mission.destination.code;
    else if (mission.runtime.started) aircraft.locationAirportCode = null;
    saveAircraft(db, aircraft);
    db.prepare('INSERT INTO fleet_usage VALUES(?,?)').run(mission.id, mission.runtime.airSeconds);
    return flightTimeCost(mission.runtime.airSeconds, mission.fleet.rentalHourlyCents);
}
export function addFleetSeconds(db: DatabaseSync, seconds: number) {
    const aircraft = selectedAircraft(db);
    aircraft.totalSeconds += seconds;
    aircraft.serviceSeconds += seconds;
    saveAircraft(db, aircraft);
}
export function syncFleetLocation(db: DatabaseSync, code: string | null) {
    const aircraft = selectedAircraft(db); aircraft.locationAirportCode = code; saveAircraft(db, aircraft);
}
export function saveSelectedProfile(db: DatabaseSync, settings: Settings) {
    const aircraft = selectedAircraft(db);
    aircraft.profile = Object.fromEntries(profileKeys.map(key => [key, settings[key]])) as FleetAircraft['profile'];
    saveAircraft(db, aircraft);
}
