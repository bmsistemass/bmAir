import type { DatabaseSync } from 'node:sqlite';
import { demandView } from '../shared/demand.js';
import type { OperationsView } from '../shared/operations.js';
import type { ScheduleClock } from '../shared/model.js';
import { initializeFleet, fleetView } from './fleet.js';
import { initializeJourneys, journeys, journeyOffers } from './journeys.js';
import { initializeAchievements, achievementsView } from './achievements.js';
import { initializeRentalMinimum, rentalDaysView } from './rental-minimum.js';

export function initializeOperations(db: DatabaseSync) {
    initializeFleet(db);
    initializeJourneys(db);
    initializeRentalMinimum(db);
    initializeAchievements(db);
}
export function operationsView(db: DatabaseSync, at = Date.now(), clock?: ScheduleClock): OperationsView {
    return { fleet: fleetView(db), demand: demandView(at), journeys: journeys(db), journeyOffers: journeyOffers(db,at,clock), achievements: achievementsView(db), rentalDays: rentalDaysView(db) };
}
