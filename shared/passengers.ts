import type { Mission, Telemetry } from './model.js';
export const passengerSeats = ['front-right', 'rear-left', 'rear-right'] as const;
const manifestSeats = [...passengerSeats, 'aft-left', 'aft-right', 'cabin-extra'] as const;
export const maxMissionPassengers = manifestSeats.length;
export const passengerCapacity = (seats: number) => Math.max(0, Math.min(maxMissionPassengers, seats - 1));
export type PassengerSeat = typeof manifestSeats[number];
export interface Passenger { id: string; name: string; seat: PassengerSeat; bodyKg: number; baggageKg: number }
export type BoardingStatus = 'not_boarded' | 'boarded' | 'removal_pending' | 'disembarked';
export interface Manifest { missionId: string; required: boolean; legacy: boolean; status: BoardingStatus; revision: number; passengers: Passenger[]; boardedAt: number | null; disembarkedAt: number | null }
export interface BoardingView { manifest: Manifest | null; mission: Mission | null; boardReason: string | null; disembarkReason: string | null }
export interface VisualPreferences { enabled: boolean; limit: 1 | 3 | 5 }
export type VisualStatus = 'disabled' | 'disconnected' | 'incompatible' | 'syncing' | 'confirmed' | 'error';
export interface VisualState { status: VisualStatus; message: string; enabled: boolean; limit: 1 | 3 | 5; aircraftPath: string | null; lastSeen: number | null; maxPassengers?: number; renderedSeats: PassengerSeat[]; revision: number | null }
export { aircraftProfile, visualAircraftProfiles } from './aircraft-profile.js';
import { visualAircraftProfiles } from './aircraft-profile.js';
export type VisualAircraftProfile = typeof visualAircraftProfiles[number];
export function visualProfileForPath(path: string | null | undefined): VisualAircraftProfile | null {
    const normalized = path?.replaceAll('\\', '/');
    return visualAircraftProfiles.find(profile => normalized === profile.path || normalized?.endsWith('/' + profile.path)) ?? null;
}
export function roster(m: Mission): Passenger[] {
    if (m.type !== 'passengers') return [];
    const max = passengerCapacity(m.rules?.seats ?? 4);
    if (!Number.isInteger(m.passengers) || m.passengers < 1 || m.passengers > max) throw Error('Quantidade inválida de passageiros para os assentos disponíveis, reservando o piloto.');
    return manifestSeats.slice(0, m.passengers).map((seat, i) => ({ id: `${m.id}-P${i + 1}`, name: `Passageiro ${i + 1}`, seat, bodyKg: m.rules!.passengerKg, baggageKg: m.rules!.baggageKg }));
}
export const boardingLabels: Record<BoardingStatus, string> = { not_boarded: 'Aguardando embarque', boarded: 'Embarque registrado', removal_pending: 'Remoção adiada até parar no solo', disembarked: 'Desembarque registrado' };
export const seatLabels: Record<PassengerSeat, string> = { 'front-right': 'Dianteiro direito', 'rear-left': 'Traseiro esquerdo', 'rear-right': 'Traseiro direito', 'aft-left': 'Última fileira esquerda', 'aft-right': 'Última fileira direita', 'cabin-extra': 'Assento adicional da cabine' };
