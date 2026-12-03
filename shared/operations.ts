import type { Airport, Mission, Settings } from './model.js';
import type { MissionSchedule } from './schedule.js';

export interface AircraftSpec {
    name: string; level: number; purchaseCents: number; rentalFeeCents: number; rentalHourlyCents: number;
    serviceHours: number; serviceBaseCents: number; pathSuffix: string; profile: AircraftProfile;
    installedPath?: string; profileNeedsReview?: boolean;
}
export const aircraftCatalog: Record<string, AircraftSpec> = {
    c172: { name: 'Cessna 172 SP', level: 1, purchaseCents: 4500000, rentalFeeCents: 60000, rentalHourlyCents: 6500, serviceHours: 20, serviceBaseCents: 50000,
        pathSuffix: '/Cessna_172SP.acf', profile: { seats: 4, emptyKg: 780.63, maxTakeoffKg: 1160.3, maxFuelKg: 158.76, plannedFuelKg: 100, maxCargoKg: 90, hourlyCost: 220, maxSpeedMps: 100 } },
    c172g1000: { name: 'Cessna 172 SP G1000', level: 1, purchaseCents: 5500000, rentalFeeCents: 70000, rentalHourlyCents: 8000, serviceHours: 20, serviceBaseCents: 55000,
        pathSuffix: '/Cessna_172SP_G1000.acf', profile: { seats: 4, emptyKg: 780.63, maxTakeoffKg: 1160.29, maxFuelKg: 158.76, plannedFuelKg: 100, maxCargoKg: 90, hourlyCost: 240, maxSpeedMps: 100 } },
    rv10: { name: "Van's RV-10", level: 2, purchaseCents: 8000000, rentalFeeCents: 90000, rentalHourlyCents: 11000, serviceHours: 20, serviceBaseCents: 65000,
        pathSuffix: '/RV-10.acf', profile: { seats: 4, emptyKg: 771.11, maxTakeoffKg: 1224.7, maxFuelKg: 172.37, plannedFuelKg: 100, maxCargoKg: 120, hourlyCost: 300, maxSpeedMps: 130 } },
    sr22: { name: 'Cirrus SR22', level: 2, purchaseCents: 12000000, rentalFeeCents: 120000, rentalHourlyCents: 15000, serviceHours: 20, serviceBaseCents: 80000,
        pathSuffix: '/Cirrus SR22.acf', profile: { seats: 4, emptyKg: 1043.26, maxTakeoffKg: 1632.93, maxFuelKg: 251.61, plannedFuelKg: 150, maxCargoKg: 180, hourlyCost: 420, maxSpeedMps: 140 } },
    baron58: { name: 'Beechcraft Baron B58', level: 3, purchaseCents: 18000000, rentalFeeCents: 180000, rentalHourlyCents: 22000, serviceHours: 15, serviceBaseCents: 100000,
        pathSuffix: '/Baron_58.acf', profile: { seats: 6, emptyKg: 1828, maxTakeoffKg: 2495, maxFuelKg: 528, plannedFuelKg: 200, maxCargoKg: 300, hourlyCost: 680, maxSpeedMps: 150 } },
    lancair: { name: 'Lancair Evolution', level: 4, purchaseCents: 28000000, rentalFeeCents: 250000, rentalHourlyCents: 32000, serviceHours: 15, serviceBaseCents: 130000,
        pathSuffix: '/N844X.acf', profile: { seats: 4, emptyKg: 1088.62, maxTakeoffKg: 1950.45, maxFuelKg: 524.35, plannedFuelKg: 250, maxCargoKg: 240, hourlyCost: 850, maxSpeedMps: 180 } },
    bonanza36: { name: 'Beechcraft Bonanza A36', level: 2, purchaseCents: 14000000, rentalFeeCents: 140000, rentalHourlyCents: 18000, serviceHours: 20, serviceBaseCents: 85000,
        pathSuffix: '/MP_A36.acf', profile: { seats: 6, emptyKg: 1088.62, maxTakeoffKg: 1638.37, maxFuelKg: 199.58, plannedFuelKg: 100, maxCargoKg: 180, hourlyCost: 480, maxSpeedMps: 130 } },
};
export type AircraftModel = string;
export type AircraftProfile = Pick<Settings, 'seats' | 'emptyKg' | 'maxTakeoffKg' | 'maxFuelKg' | 'plannedFuelKg' | 'maxCargoKg' | 'hourlyCost' | 'maxSpeedMps'>;
export const profileKeys = ['seats','emptyKg','maxTakeoffKg','maxFuelKg','plannedFuelKg','maxCargoKg','hourlyCost','maxSpeedMps'] as const;
export const rentalMinimumDailyHours = 3;
export const aircraftResalePercent = 80;
export interface FleetAircraft {
    id: string; model: AircraftModel; spec?: AircraftSpec; ownership: 'owned' | 'rented'; profile: AircraftProfile;
    locationAirportCode: string | null; totalSeconds: number; serviceSeconds: number; acquiredAt: number;
    rentalTerms?: { feeCents: number; hourlyCents: number; minimumDailyHours?: number };
}
export interface FleetView { aircraft: FleetAircraft[]; activeId: string; maintenanceDue: boolean; maintenanceCents: number }
export interface FleetAssignment { aircraftId: string; model: AircraftModel; spec?: AircraftSpec; ownership?: 'owned' | 'rented'; rentalHourlyCents: number; rentalMinimumDailyHours?: number; rentalMinimumBaselineSeconds?: number; usageAtAccept: number; requireIdentity: boolean }
export interface RentalMinimumShare { key: string; day: string; minimumCents: number; flights: number; shareCents: number }
export interface RentalDayView { aircraftId: string; model: AircraftModel; day: string; minimumHours: number; hourlyCents: number; flightSeconds: number; flights: number; hourlyCentsCharged: number; minimumExtraCents: number; totalCents: number }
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
export interface OperationsView { aircraftCatalog?: Record<string, AircraftSpec>; fleet: FleetView; demand: DemandView; journeys: Journey[]; journeyOffers: JourneyOffer[]; achievements: AchievementView[]; rentalDays?: RentalDayView[] }

export function aircraftSpec(aircraft: { model: AircraftModel; spec?: AircraftSpec }): AircraftSpec { return aircraft.spec ?? aircraftCatalog[aircraft.model]; }
export function matchesAircraft(path: string, spec: AircraftSpec) {
    const normalized = path.replaceAll('\\', '/');
    return spec.installedPath ? normalized === spec.installedPath || normalized.endsWith('/' + spec.installedPath) : normalized.endsWith(spec.pathSuffix);
}
export function maintenanceDue(aircraft: FleetAircraft) { return aircraft.serviceSeconds >= aircraftSpec(aircraft).serviceHours * 3600; }
export function aircraftSalePrice(aircraft: FleetAircraft) {
    return aircraft.ownership === 'owned' ? Math.round(aircraftSpec(aircraft).purchaseCents * aircraftResalePercent / 100) : 0;
}
export function maintenancePrice(aircraft: FleetAircraft) { return aircraftSpec(aircraft).serviceBaseCents + Math.ceil(aircraft.serviceSeconds / 3600 * 12000); }
export function rentalHourlyPrice(aircraft: FleetAircraft) {
    return aircraft.ownership === 'rented' ? aircraft.rentalTerms?.hourlyCents ?? aircraftSpec(aircraft).rentalHourlyCents : 0;
}
