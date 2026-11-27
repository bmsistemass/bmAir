import { airports } from './airports.js';
import type { DatabaseSync } from 'node:sqlite';
import { distance, newRuntime, type Mission, type Settings } from '../shared/model.js';
import { categoryOf, careerView, missionCategories, type CareerProfile, type MissionCategory } from '../shared/career.js';
import { readCareer } from './career.js';
import { demandQuote } from '../shared/demand.js';

export const availableContractTarget = 12;
const routeKey = (m: Pick<Mission, 'origin' | 'destination'>) => `${m.origin.code}/${m.destination.code}`;
const connectionKey = (m: Pick<Mission, 'origin' | 'destination'>) => [m.origin.code, m.destination.code].sort().join('/');

// Reposição usa histórico salvo e demanda do período, sem sorteio volátil.
// Cada oferta tem um ID novo; contratos utilizados nunca são reabertos.
export function chooseCategory(mission: Pick<Mission, 'type' | 'passengers' | 'destination' | 'distanceKm'>, history: Mission[], profile: CareerProfile): MissionCategory {
    const unlocked = careerView(profile).unlockedCategories;
    const categories = unlocked.filter(id => {
        const spec = missionCategories[id];
        return spec.type === mission.type && id !== 'reposition'
            && (id !== 'sightseeing' || mission.distanceKm <= 180)
            && (id !== 'executive' || mission.passengers === 1)
            && (id !== 'regional_supply' || ['SNIG', 'SNWS', 'SNWC'].includes(mission.destination.code));
    });
    categories.sort((a, b) => history.filter(m => m.status === 'available' && categoryOf(m) === a).length - history.filter(m => m.status === 'available' && categoryOf(m) === b).length
        || history.filter(m => categoryOf(m) === a).length - history.filter(m => categoryOf(m) === b).length);
    return categories[0] ?? (mission.type === 'passengers' ? 'air_taxi' : 'light_cargo');
}

export function generateContracts(history: Mission[], settings: Settings, profile: CareerProfile = { xp: 0, reputation: 50, baseAirportCode: null, locationAirportCode: null }, at = Date.now()): Mission[] {
    const open = history.filter(m => m.status === 'available' || m.status === 'accepted' || m.status === 'in_progress');
    const available = history.filter(m => m.status === 'available').length;
    const payload = settings.maxTakeoffKg - settings.emptyKg - settings.pilotKg - settings.plannedFuelKg;
    const passengerLimit = Math.max(0, Math.min(5, settings.seats - 1, Math.floor(payload / (settings.passengerKg + settings.baggageKg))));
    const cargoLimit = Math.max(0, Math.floor(Math.min(payload, settings.maxCargoKg)));
    if (available >= availableContractTarget || (passengerLimit === 0 && cargoLimit === 0)) return [];

    let sequence = history.reduce((max, m) => Math.max(max, Number(/^CE-(\d+)$/.exec(m.id)?.[1] ?? 0)), 0);
    const routes = airports.flatMap(origin => airports.filter(destination => origin.code !== destination.code).map(destination => ({ origin, destination, distanceKm: distance(origin, destination) })))
        .filter(route => route.distanceKm >= 35 && route.distanceKm <= 450);
    const result: Mission[] = [];
    const all = [...history];
    while (available + result.length < availableContractTarget) {
        const occupied = new Set(open.map(routeKey));
        const candidates = routes.filter(route => !occupied.has(routeKey(route)));
        if (candidates.length === 0) break;
        // Distribui origens, prefere conexões pouco usadas e alterna faixas de distância.
        const desiredBand = sequence % 3;
        const plannedPassengers = passengerLimit > 0 && (cargoLimit === 0 || (sequence+1)%2===1) ? 1 + Math.floor((sequence+1)/2)%passengerLimit : 0;
        const plannedType = plannedPassengers > 0 ? 'passengers' as const : 'cargo' as const;
        const categoryAvailability = (route: typeof routes[number]) => {
            const id = chooseCategory({ ...route, type: plannedType, passengers: plannedPassengers }, all, profile);
            return open.filter(m => m.status === 'available' && categoryOf(m) === id).length;
        };
        const score = (route: typeof routes[number]) => [
            profile.baseAirportCode && profile.locationAirportCode && open.filter(m => m.origin.code === profile.locationAirportCode).length < 2
                ? (route.origin.code === profile.locationAirportCode ? 0 : 1) : 0,
            open.filter(m => m.origin.code === route.origin.code).length,
            categoryAvailability(route),
            all.filter(m => connectionKey(m) === connectionKey(route)).length,
            open.filter(m => m.destination.code === route.destination.code).length,
            Math.floor(Math.min(2, route.distanceKm / 150)) === desiredBand ? 0 : 1,
            -demandQuote(route.destination.code, passengerLimit > 0 && (cargoLimit === 0 || (sequence+1)%2===1) ? 'passengers' : 'cargo', at).multiplier,
            all.filter(m => routeKey(m) === routeKey(route)).length,
        ];
        const ranked = candidates.map(route => ({ route, score: score(route) }));
        ranked.sort((a, b) => {
            for (let i = 0; i < a.score.length; i++) {
                const difference = a.score[i] - b.score[i];
                if (difference) return difference;
            }
            return routeKey(a.route).localeCompare(routeKey(b.route));
        });
        const route = ranked[0].route;
        sequence++;
        const passengers = plannedPassengers;
        const cargoKg = passengers > 0 ? 0 : Math.min(cargoLimit, [20, 35, 50, 65, 80, 90][Math.floor(sequence / 2) % 6]);
        const mission: Mission = {
            ...route, id: `CE-${String(sequence).padStart(3, '0')}`, type: passengers > 0 ? 'passengers' : 'cargo', passengers, cargoKg,
            status: 'available', runtime: newRuntime(), rules: null, acceptedAt: null, departureAt: null, arrivalAt: null,
            finishedAt: null, payCents: 0, costCents: 0, loadKg: 0, totalKg: 0,
        };
        mission.category = chooseCategory(mission, all, profile);
        result.push(mission);
        open.push(mission);
        all.push(mission);
    }
    return result;
}

// O chamador mantém a transação para que conclusão/pagamento e reposição
// sejam atômicos. INSERT simples impede sobrescrever qualquer contrato existente.
export function appendGeneratedContracts(db: DatabaseSync): Mission[] {
    const history = db.prepare('SELECT body FROM missions ORDER BY rowid').all().map(row => JSON.parse(row.body as string) as Mission);
    const settings = JSON.parse(db.prepare('SELECT body FROM config WHERE id=1').get()!.body as string) as Settings;
    const added = generateContracts(history, settings, readCareer(db));
    const insert = db.prepare('INSERT INTO missions(id,status,body) VALUES(?,?,?)');
    for (const mission of added) insert.run(mission.id, mission.status, JSON.stringify(mission));
    return added;
}

// Acrescenta categoria às ofertas antigas, preservando contratos aceitos e históricos.
export function upgradeAvailableCategories(db: DatabaseSync) {
    const history = db.prepare('SELECT body FROM missions ORDER BY rowid').all().map(row => JSON.parse(row.body as string) as Mission);
    const profile = readCareer(db);
    const update = db.prepare("UPDATE missions SET body=? WHERE id=? AND status='available'");
    let changed = 0;
    for (const mission of history) {
        if (mission.status === 'available' && !mission.category) {
            mission.category = chooseCategory(mission, history, profile);
            update.run(JSON.stringify(mission), mission.id);
            changed++;
        }
    }
    return changed;
}
