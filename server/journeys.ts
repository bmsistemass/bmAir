import { passengerCapacity } from '../shared/passengers.js';
import type { DatabaseSync } from 'node:sqlite';
import { airports } from '../shared/airports.js';
import { careerView } from '../shared/career.js';
import { distance, newRuntime, type Mission, type Settings, type ScheduleClock } from '../shared/model.js';
import type { Journey, JourneyOffer } from '../shared/operations.js';
import { readCareer } from './career.js';
import { fleetAssignment } from './fleet.js';
import { createSchedule } from '../shared/schedule.js';

export function initializeJourneys(db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS journeys(id TEXT PRIMARY KEY,status TEXT NOT NULL,body TEXT NOT NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS one_journey ON journeys((1)) WHERE status='active';`);
}
export function journeys(db: DatabaseSync): Journey[] { return db.prepare('SELECT body FROM journeys ORDER BY rowid DESC').all().map(row => JSON.parse(row.body as string)); }
export function activeJourney(db: DatabaseSync) { return journeys(db).find(j => j.status === 'active') ?? null; }
function saveJourney(db: DatabaseSync, journey: Journey) {
    db.prepare('INSERT INTO journeys VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,body=excluded.body').run(journey.id, journey.status, JSON.stringify(journey));
}
export function journeyOffers(db: DatabaseSync, at = Date.now(), clock?: ScheduleClock): JourneyOffer[] {
    const profile = readCareer(db), origin = airports.find(a => a.code === profile.locationAirportCode) ?? airports[0];
    const settings = JSON.parse(db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string) as Settings;
    const payload = settings.maxTakeoffKg - settings.emptyKg - settings.pilotKg - settings.plannedFuelKg;
    const passengers = Math.min(passengerCapacity(settings.seats), Math.floor(payload / (settings.passengerKg + settings.baggageKg)));
    const cargo = Math.min(35, Math.floor(payload), settings.maxCargoKg);
    const nextSequence=journeys(db).reduce((max,j)=>Math.max(max,Number(j.id.slice(3))||0),0)+1;
    const nextId=`JN-${String(nextSequence).padStart(3,'0')}`;
    const nearby = airports.filter(a => a.code !== origin.code && distance(origin, a) <= 450).sort((a,b) => distance(origin,a)-distance(origin,b));
    return nearby.slice(0,3).flatMap((middle, i) => {
        const end = airports.filter(a => a.code !== origin.code && a.code !== middle.code && distance(middle,a) <= 450).sort((a,b) => distance(middle,a)-distance(middle,b))[i % 2];
        if (!end) return [];
        const route = [origin,middle,end];
        if (i === 2) {
            const final = airports.find(a => !route.some(p => p.code === a.code) && distance(end,a) <= 450);
            if (final) route.push(final);
        }
        const type = passengers > 0 && (i % 2 === 0 || cargo < 1) ? 'passengers' as const : 'cargo' as const;
        const quantity = type === 'passengers' ? passengers : cargo;
        const schedules=clock?.at === null ? [] : route.slice(0,-1).map((origin,index)=>createSchedule({id:`${nextId}-L${index+1}`,distanceKm:distance(origin,route[index+1])},settings,clock?.at ?? at,clock?.basis));
        for(let index=1;index<schedules.length;index++) {
            schedules[index].departureAt=schedules[index-1].arrivalAt+15*60*1000;
            schedules[index].arrivalAt=schedules[index].departureAt+schedules[index].durationSeconds*1000;
        }
        return quantity >= 1 ? [{ id: `${route.map(a => a.code).join('-')}-${type}`, airports: route, type, quantity, schedules }] : [];
    });
}
export function startJourney(db: DatabaseSync, offerId: string, quote: (mission: Mission, settings: Settings, at?: number, clock?: ScheduleClock) => Mission, now = Date.now(), clock?: ScheduleClock): Journey {
    if (clock?.at === null) throw Error('Conecte ao X-Plane e aguarde o relógio do simulador antes de aceitar a sequência.');
    const profile = careerView(readCareer(db));
    if (!profile.baseAirportCode || !profile.locationAirportCode) throw Error('Defina a base e confirme a localização para aceitar uma sequência.');
    if (profile.level < 2 || profile.reputation < 45) throw Error('Contratos com etapas exigem nível 2 e reputação 45.');
    if (activeJourney(db)) throw Error('Já existe um contrato com etapas em andamento.');
    const offer = journeyOffers(db,now,clock).find(o => o.id === offerId);
    if (!offer) throw Error('Sequência indisponível; atualize as ofertas do aeroporto atual.');
    const settings = JSON.parse(db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string) as Settings;
    const assignment = fleetAssignment(db);
    const sequence = journeys(db).reduce((max,j) => Math.max(max, Number(j.id.slice(3)) || 0),0)+1;
    const id = `JN-${String(sequence).padStart(3,'0')}`;
    let nextDeparture: number | null = null;
    const legs = offer.airports.slice(0,-1).map((origin,i): Mission => {
        const destination = offer.airports[i+1];
        const mission = quote({ id: `${id}-L${i+1}`, journeyId: id, journeyLeg: i, origin, destination, distanceKm: distance(origin,destination), type: offer.type,
            category: offer.type === 'passengers' ? 'air_taxi' : 'light_cargo', passengers: offer.type === 'passengers' ? offer.quantity : 0, cargoKg: offer.type === 'cargo' ? offer.quantity : 0,
            fleet: { ...assignment }, runtime: newRuntime(), status: i===0?'accepted':'available', rules: { ...settings }, acceptedAt: now,
            timeBasis: clock?.basis, acceptedSimulatorAt: clock?.basis === 'simulator' ? clock.at! : undefined,
            departureAt: null, arrivalAt: null, finishedAt: null, payCents: 0, costCents: 0, loadKg: 0, totalKg: 0 }, settings, now, clock);
        mission.schedule = offer.schedules?.[i] ?? mission.schedule ?? createSchedule(mission,settings,now);
        if (nextDeparture !== null) { mission.schedule.departureAt=nextDeparture;mission.schedule.arrivalAt=nextDeparture+mission.schedule.durationSeconds*1000; }
        nextDeparture=mission.schedule.arrivalAt+15*60*1000;
        return mission;
    });
    const journey: Journey = { id, status: 'active', legs, currentLeg: 0, bonusCents: Math.round(legs.reduce((sum,m)=>sum+m.payCents,0)*0.15), bonusPaidCents: 0, createdAt: now, finishedAt: null };
    saveJourney(db,journey);
    db.prepare('INSERT INTO missions VALUES(?,?,?)').run(legs[0].id,legs[0].status,JSON.stringify(legs[0]));
    return journey;
}
export function nextJourneyLeg(db: DatabaseSync, now = Date.now()): Mission {
    const journey = activeJourney(db);
    if (!journey || journey.legs[journey.currentLeg].status !== 'completed') throw Error('Conclua a etapa atual antes de continuar.');
    const index = journey.currentLeg+1, mission = journey.legs[index];
    if (!mission) throw Error('Todas as etapas já foram concluídas.');
    const assignment = fleetAssignment(db);
    if (assignment.aircraftId !== mission.fleet!.aircraftId) throw Error('Continue a sequência com a aeronave reservada.');
    if (readCareer(db).locationAirportCode !== mission.origin.code) throw Error('A aeronave precisa estar na origem da próxima etapa.');
    mission.fleet!.usageAtAccept = assignment.usageAtAccept;
    mission.status = 'accepted';
    mission.acceptedAt = now;
    journey.currentLeg = index;
    saveJourney(db,journey);
    db.prepare('INSERT INTO missions VALUES(?,?,?)').run(mission.id,mission.status,JSON.stringify(mission));
    return mission;
}
export function finishJourneyLeg(db: DatabaseSync, mission: Mission) {
    if (!mission.journeyId) return;
    const journey = journeys(db).find(j => j.id === mission.journeyId);
    if (!journey || journey.status !== 'active' || journey.currentLeg !== mission.journeyLeg) throw Error('Etapa não corresponde à sequência ativa.');
    journey.legs[journey.currentLeg] = { ...mission };
    if (journey.legs.some(leg => leg.terms?.pricing?.mode === 'hourly')) journey.bonusCents = Math.round(journey.legs.reduce((sum, leg) => sum + leg.payCents, 0) * 0.15);
    const airportCredit=(mission.airportWait?.originSeconds ?? 0)+(mission.airportWait?.destinationSeconds ?? 0);
    if(mission.status==='completed' && airportCredit>0) for(const future of journey.legs.slice(journey.currentLeg+1)) if(future.schedule) future.schedule.carriedAirportSeconds+=airportCredit;
    if (mission.status === 'cancelled') journey.status = 'cancelled';
    else if (journey.currentLeg === journey.legs.length-1) {
        journey.status = 'completed';
        journey.bonusPaidCents = journey.bonusCents;
        db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(?,?,?,?,?)').run(mission.id,'journey_bonus',journey.bonusCents,Date.now(),`Bônus da sequência ${journey.id}`);
    }
    if (journey.status !== 'active') journey.finishedAt = Date.now();
    saveJourney(db,journey);
}
export function cancelJourney(db: DatabaseSync) {
    const journey = activeJourney(db);
    if (!journey) return;
    journey.status = 'cancelled'; journey.finishedAt = Date.now(); saveJourney(db,journey);
}
