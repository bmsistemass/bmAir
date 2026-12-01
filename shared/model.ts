import type { BoardingView, VisualState } from './passengers.js';
import type { CareerView, MissionCategory, MissionTerms } from './career.js';
import type { FleetAssignment, FlightEvaluation, OperationsView, QualityRuntime, RentalMinimumShare } from './operations.js';
import type { AirportWait, MissionSchedule, Punctuality } from './schedule.js';
export type Mode = 'career' | 'demo';
export type TimeBasis = 'system' | 'simulator' | 'demo';
export interface ScheduleClock { at: number | null; basis: TimeBasis }
export interface Airport {
    code: string;
    name: string;
    city: string;
    lat: number;
    lon: number;
    source: string;
}
export interface Settings {
    host: string;
    port: number;
    initialBalance: number;
    fixedPay: number;
    perKm: number;
    perPassenger: number;
    perBaggageKg: number;
    noPassengerBilling: 'cargo' | 'hourly';
    hourlyPay: number;
    perCargoKg: number;
    hourlyCost: number;
    proximityKm: number;
    staleMs: number;
    maxSpeedMps: number;
    pilotKg: number;
    passengerKg: number;
    baggageKg: number;
    seats: number;
    emptyKg: number;
    maxTakeoffKg: number;
    plannedFuelKg: number;
    maxFuelKg: number;
    maxCargoKg: number;
}
export const defaults: Settings = { host: '127.0.0.1', port: 8086, initialBalance: 5000, fixedPay: 180, perKm: 2.5, perPassenger: 90, perBaggageKg: 2, noPassengerBilling: 'cargo', hourlyPay: 650, perCargoKg: 2, hourlyCost: 220,
    proximityKm: 2, staleMs: 2500, maxSpeedMps: 100, pilotKg: 80, passengerKg: 85, baggageKg: 10, seats: 4, emptyKg: 780.63, maxTakeoffKg: 1160.3, plannedFuelKg: 100, maxFuelKg: 158.76, maxCargoKg: 90 };
export interface Telemetry {
    simulatorAt?: number | null;
    verticalSpeedMps?: number | null;
    normalG?: number | null;
    aircraftPath?: string | null;
    at: number;
    lat: number | null;
    lon: number | null;
    speedMps: number | null;
    onGround: boolean | null;
    paused: boolean | null;
    fuelKg: number | null;
    replay: boolean | null;
}
export interface Connection {
    connected: boolean;
    lastUpdate: number | null;
    error: string | null;
    version: string | null;
    api: string | null;
    unavailable: string[];
    ids: Record<string, number>;
    capabilities: unknown;
}
export interface Runtime {
    departureBlockReason?: string;
    quality?: QualityRuntime;
    started: boolean;
    tookOff: boolean;
    airSeconds: number;
    takeoffSeconds: number;
    parkedSeconds: number;
    review: string | null;
    reviewEvidence?: { kind: 'position_jump'; seconds: number; distanceKm: number; from: Telemetry; to: Telemetry };
    needsResume: boolean;
    anchor: Telemetry | null;
    previous: Telemetry | null;
}
export type Status = 'available' | 'accepted' | 'in_progress' | 'completed' | 'cancelled' | 'expired';
export interface ContractOffer {
    publishedAt: number;
    validUntil: number;
    expiresAt: number;
    timeBasis: TimeBasis;
    expiredAt?: number;
    expiryReason?: 'validity' | 'departure' | 'renewed';
}
export interface Mission {
    offer?: ContractOffer;
    timeBasis?: TimeBasis;
    acceptedSimulatorAt?: number;
    schedule?: MissionSchedule;
    airportWait?: AirportWait;
    punctuality?: Punctuality;
    fleet?: FleetAssignment;
    rentalMinimumDays?: RentalMinimumShare[];
    evaluation?: FlightEvaluation;
    journeyId?: string;
    journeyLeg?: number;
    id: string;
    origin: Airport;
    destination: Airport;
    type: 'passengers' | 'cargo' | 'reposition';
    category?: MissionCategory;
    terms?: MissionTerms;
    passengers: number;
    cargoKg: number;
    distanceKm: number;
    payCents: number;
    status: Status;
    runtime: Runtime;
    rules: Settings | null;
    acceptedAt: number | null;
    departureAt: number | null;
    arrivalAt: number | null;
    finishedAt: number | null;
    costCents: number;
    loadKg: number;
    totalKg: number;
}
export interface Ledger {
    id: number;
    missionId: string | null;
    kind: string;
    amountCents: number;
    at: number;
    description: string;
}
export type FlightTimeStatus = 'counting' | 'on_ground' | 'paused' | 'replay' | 'stale' | 'unavailable' | 'disconnected';
export interface FlightTime {
    totalSeconds: number;
    status: FlightTimeStatus;
    lastUpdate: number | null;
}
export interface State {
    contractMarket?: { error: string | null };
    simulatorNow?: number | null;
    now: number;
    operations: OperationsView;
    career: CareerView;
    resumeReviewRecoverable: boolean;
    boarding: BoardingView;
    passengers3d: VisualState;
    flightTime: FlightTime;
    mode: Mode;
    settings: Settings;
    connection: Connection & {
        stale: boolean;
    };
    telemetry: Telemetry | null;
    missions: Mission[];
    active: Mission | null;
    ledger: Ledger[];
    balanceCents: number;
    demoRunning: boolean;
}
export const newRuntime = (): Runtime => ({ started: false, tookOff: false, airSeconds: 0, takeoffSeconds: 0, parkedSeconds: 0, review: null, needsResume: false, anchor: null, previous: null });
export function distance(a: {
    lat: number;
    lon: number;
}, b: {
    lat: number;
    lon: number;
}) { const r = Math.PI / 180, dlat = (b.lat - a.lat) * r, dlon = (b.lon - a.lon) * r; const h = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlon / 2) ** 2; return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h))); }
export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
export const statusLabel: Record<Status, string> = { available: 'Disponível', accepted: 'Aceita', in_progress: 'Em andamento', completed: 'Concluída', cancelled: 'Cancelada', expired: 'Oferta expirada' };
