import { categoryOf, type MissionCategory } from './career.js';
import type { Mission } from './model.js';
import { alignSimulatorTime } from './sim-time.js';

// Prazos máximos de aceite no relógio do jogo; a saída prevista pode encerrar antes.
const validityMinutes: Record<MissionCategory, number> = {
    air_taxi: 90, light_cargo: 120, regional_supply: 180, sightseeing: 120,
    express_cargo: 45, executive: 60, reposition: 120,
};
export const offerValidityMinutes = (mission: Mission) => validityMinutes[categoryOf(mission)];
export const offerExpiryLabels = { validity: 'Prazo de aceite encerrado', departure: 'Horário de saída alcançado', renewed: 'Substituída ao renovar ofertas' } as const;

export function offerTime(mission: Mission, at: number): number {
    return mission.offer?.timeBasis === 'simulator' ? alignSimulatorTime(at, mission.offer.publishedAt) : at;
}
export function offerExpired(mission: Mission, at: number): boolean {
    return !!mission.offer && offerTime(mission, at) >= mission.offer.expiresAt;
}
