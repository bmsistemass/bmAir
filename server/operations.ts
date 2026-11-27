import type { DatabaseSync } from 'node:sqlite';
import { demandView } from '../shared/demand.js';
import type { OperationsView } from '../shared/operations.js';
import { initializeFleet, fleetView } from './fleet.js';
import { initializeJourneys, journeys, journeyOffers } from './journeys.js';
import { initializeAchievements, achievementsView } from './achievements.js';

export function initializeOperations(db: DatabaseSync) {
    initializeFleet(db);
    initializeJourneys(db);
    initializeAchievements(db);
}
export function operationsView(db: DatabaseSync, at = Date.now()): OperationsView {
    return { fleet: fleetView(db), demand: demandView(at), journeys: journeys(db), journeyOffers: journeyOffers(db,at), achievements: achievementsView(db) };
}
