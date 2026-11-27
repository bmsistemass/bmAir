import type { Airport, Mission, Settings } from './model.js';
import type { MissionSchedule } from './schedule.js';

export const aircraftCatalog = {
    c172: { name: 'Cessna 172 SP', level: 1, purchaseCents: 4500000, rentalFeeCents: 60000, rentalHourlyCents: 6500, serviceHours: 20, serviceBaseCents: 50000,
        pathSuffix: '/Cessna_172SP.acf', profile: { seats: 4, emptyKg: 780.63, maxTakeoffKg: 1160.3, maxFuelKg: 158.76, plannedFuelKg: 100, maxCargoKg: 90, hourlyCost: 220, maxSpeedMps: 100 } },
    baron58: { name: 'Beechcraft Baron B58', level: 3, purchaseCents: 18000000, rentalFeeCents: 180000, rentalHourlyCents: 22000, serviceHours: 15, serviceBaseCents: 100000,
        pathSuffix: '/Baron_58.acf', profile: { seats: 6, emptyKg: 1828, maxTakeoffKg: 2495, maxFuelKg: 528, plannedFuelKg: 200, maxCargoKg: 300, hourlyCost: 680, maxSpeedMps: 150 } },
} as const;
export type AircraftModel = keyof typeof aircraftCatalog;
export type AircraftProfile = Pick<Settings, 'seats' | 'emptyKg' | 'maxTakeoffKg' | 'maxFuelKg' | 'plannedFuelKg' | 'maxCargoKg' | 'hourlyCost' | 'maxSpeedMps'>;
export const profileKeys = ['seats','emptyKg','maxTakeoffKg','maxFuelKg','plannedFuelKg','maxCargoKg','hourlyCost','maxSpeedMps'] as const;
export interface FleetAircraft {
    id: string; model: AircraftModel; ownership: 'owned' | 'rented'; profile: AircraftProfile;
    locationAirportCode: string | null; totalSeconds: number; serviceSeconds: number; acquiredAt: number;
}
export interface FleetView { aircraft: FleetAircraft[]; activeId: string; maintenanceDue: boolean; maintenanceCents: number }
export interface FleetAssignment { aircraftId: string; model: AircraftModel; rentalHourlyCents: number; usageAtAccept: number; requireIdentity: boolean }
export interface DemandQuote { period: number; multiplier: number; destination: string }
export interface AirportDemand { airportCode: string; passengers: number; cargo: number }
export interface DemandView { period: number; startsAt: number; endsAt: number; airports: AirportDemand[] }
export interface QualityRuntime { gSeconds: number; roughSeconds: number; landingSinkMps: number | null; touchdowns: number }
export interface FlightEvaluation {
    score: number | null; landingScore: number | null; comfortScore: number | null;
    landingSinkMps: number | null; comfortCoverage: number; touchdowns: number;
}
export interface JourneyOffer { id: string; airports: Airport[]; type: 'passengers' | 'cargo'; quantity: number; schedules?: MissionSchedule[] }
export interface Journey {
    id: string; status: 'active' | 'completed' | 'cancelled'; legs: Mission[]; currentLeg: number;
    bonusCents: number; bonusPaidCents: number; createdAt: number; finishedAt: number | null;
}
export interface AchievementView { id: string; title: string; description: string; target: number; value: number; unlockedAt: number | null }
export interface OperationsView { fleet: FleetView; demand: DemandView; journeys: Journey[]; journeyOffers: JourneyOffer[]; achievements: AchievementView[] }

export function maintenanceDue(aircraft: FleetAircraft) { return aircraft.serviceSeconds >= aircraftCatalog[aircraft.model].serviceHours * 3600; }
export function maintenancePrice(aircraft: FleetAircraft) { return aircraftCatalog[aircraft.model].serviceBaseCents + Math.ceil(aircraft.serviceSeconds / 3600 * 12000); }
