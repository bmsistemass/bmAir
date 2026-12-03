import type { DatabaseSync } from 'node:sqlite';
import { demandView } from '../shared/demand.js';
import { storedAircraftCatalog, initializeAircraftCatalog } from './aircraft-catalog.js';
import type { AircraftSpec, OperationsView } from '../shared/operations.js';
import type { ScheduleClock } from '../shared/model.js';
import { initializeFleet, fleetView } from './fleet.js';
import { initializeJourneys, journeys, journeyOffers } from './journeys.js';
import { initializeAchievements, achievementsView } from './achievements.js';
import { initializeRentalMinimum, rentalDaysView } from './rental-minimum.js';

export function initializeOperations(db: DatabaseSync, catalog: Record<string, AircraftSpec> = {}) {
    initializeAircraftCatalog(db, catalog);
    initializeFleet(db);
    initializeJourneys(db);
    initializeRentalMinimum(db);
    initializeAchievements(db);
}
export function operationsView(db: DatabaseSync, at = Date.now(), clock?: ScheduleClock): OperationsView {
    return { aircraftCatalog: storedAircraftCatalog(db), fleet: fleetView(db), demand: demandView(at), journeys: journeys(db), journeyOffers: journeyOffers(db,at,clock), achievements: achievementsView(db), rentalDays: rentalDaysView(db) };
}
