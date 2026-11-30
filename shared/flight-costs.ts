import type { Ledger, Mission } from './model.js';

export interface FlightCosts {
    operationCents: number;
    rentalCents: number;
    lateFineCents: number;
    otherCents: number;
    totalCents: number;
}

export const flightTimeCost = (seconds: number, hourlyCents: number) => Math.round(seconds / 3600 * hourlyCents);

// Cada parcela é arredondada como seu lançamento individual no extrato.
export function estimateFlightCosts(mission: Mission, lateFineCents = mission.punctuality?.fineCents ?? 0): FlightCosts {
    const operationCents = flightTimeCost(mission.runtime.airSeconds, (mission.rules?.hourlyCost ?? 0) * 100);
    const rentalCents = flightTimeCost(mission.runtime.airSeconds, mission.fleet?.rentalHourlyCents ?? 0) + (mission.rentalMinimumDays ?? []).reduce((sum, day) => sum + day.shareCents, 0);
    return { operationCents, rentalCents, lateFineCents, otherCents: 0, totalCents: operationCents + rentalCents + lateFineCents };
}

// O histórico usa os lançamentos efetivos, sem recalcular voos antigos pelo catálogo atual.
export function recordedFlightCosts(mission: Mission, ledger: Ledger[]): FlightCosts | null {
    const entries = ledger.filter(entry => entry.missionId === mission.id);
    if (!entries.some(entry => entry.kind === 'operation')) return null;
    const cost = (kind: string) => -entries.filter(entry => entry.kind === kind).reduce((sum, entry) => sum + entry.amountCents, 0) || 0;
    const operationCents = cost('operation'), rentalCents = cost('rental') + cost('rental_minimum_share'), lateFineCents = cost('late_fee');
    return { operationCents, rentalCents, lateFineCents, otherCents: mission.costCents - operationCents - rentalCents - lateFineCents, totalCents: mission.costCents };
}

export const rentedFlight = (mission: Mission) => mission.fleet?.ownership === 'rented' ||
    (!mission.fleet?.ownership && (mission.fleet?.rentalHourlyCents ?? 0) > 0);
