import type { Mission } from './model.js';
import type { DemandQuote } from './operations.js';

export const missionCategories = {
    air_taxi: { label: 'Táxi aéreo', description: 'Transporte regional de passageiros.', type: 'passengers', level: 1, reputation: 0, multiplier: 1, xp: 50 },
    light_cargo: { label: 'Carga leve', description: 'Encomendas e pequenas cargas entre cidades.', type: 'cargo', level: 1, reputation: 0, multiplier: 1, xp: 45 },
    regional_supply: { label: 'Abastecimento regional', description: 'Entregas para Iguatu, Crateús e Camocim.', type: 'cargo', level: 1, reputation: 0, multiplier: 1.1, xp: 55 },
    sightseeing: { label: 'Voo panorâmico', description: 'Travessias curtas de até 180 km, com passageiros.', type: 'passengers', level: 2, reputation: 45, multiplier: 1.15, xp: 65 },
    express_cargo: { label: 'Encomenda expressa', description: 'Bônus de 25% ao cumprir a programação com a tolerância contratada.', type: 'cargo', level: 2, reputation: 55, multiplier: 1, xp: 70 },
    executive: { label: 'Transporte executivo', description: 'Transporte reservado de um passageiro, com receita maior.', type: 'passengers', level: 3, reputation: 65, multiplier: 1.55, xp: 100 },
    reposition: { label: 'Reposicionamento', description: 'Voo sem receita para deslocar a aeronave. Cobra apenas a operação.', type: 'reposition', level: 1, reputation: 0, multiplier: 0, xp: 0 },
} as const;
export type MissionCategory = keyof typeof missionCategories;
export const pilotRanks = [
    { level: 1, name: 'Piloto iniciante', xp: 0 },
    { level: 2, name: 'Piloto regional', xp: 100 },
    { level: 3, name: 'Piloto experiente', xp: 300 },
    { level: 4, name: 'Comandante', xp: 650 },
    { level: 5, name: 'Comandante sênior', xp: 1200 },
] as const;
export interface CareerProfile {
    xp: number;
    reputation: number;
    baseAirportCode: string | null;
    locationAirportCode: string | null;
}
export interface CareerResult {
    xpPenalty?: number;
    lateFineCents?: number;
    missionId: string;
    xp: number;
    reputationDelta: number;
    late: boolean;
    at: number;
}
export interface CareerView extends CareerProfile {
    level: number;
    rank: string;
    levelStartXp: number;
    nextLevelXp: number | null;
    unlockedCategories: MissionCategory[];
    recentResults: CareerResult[];
}
export interface MissionTerms {
    pricing?: MissionPricing;
    demand?: DemandQuote;
    category: MissionCategory;
    basePayCents: number;
    bonusPayCents: number;
    timeLimitSeconds: number | null;
    xpReward: number;
}
export interface MissionPricing {
    mode: 'passengers' | 'cargo' | 'hourly' | 'reposition';
    passengerCents: number;
    baggageCents: number;
    baggageKg: number;
    fixedCents: number;
    distanceCents: number;
    cargoCents: number;
    hourlyRateCents: number;
    estimatedFlightSeconds: number;
    multiplier: number;
}
export const categoryOf = (mission: Pick<Mission, 'type' | 'category'>): MissionCategory => mission.category ?? (mission.type === 'passengers' ? 'air_taxi' : mission.type === 'reposition' ? 'reposition' : 'light_cargo');
export function careerView(profile: CareerProfile, recentResults: CareerResult[] = []): CareerView {
    const rank = [...pilotRanks].reverse().find(rank => profile.xp >= rank.xp) ?? pilotRanks[0];
    return { ...profile, level: rank.level, rank: rank.name, levelStartXp: rank.xp, nextLevelXp: pilotRanks.find(r => r.level === rank.level + 1)?.xp ?? null,
        unlockedCategories: (Object.keys(missionCategories) as MissionCategory[]).filter(id => missionCategories[id].level <= rank.level && missionCategories[id].reputation <= profile.reputation), recentResults };
}
export function contractAccessError(mission: Mission, profile: CareerProfile): string | null {
    const category = missionCategories[categoryOf(mission)], career = careerView(profile);
    if (mission.status !== 'available') return null;
    if (mission.timeBasis === 'simulator' && !mission.schedule) return 'Conecte ao X-Plane e aguarde o relógio do simulador para ver os horários e aceitar.';
    if (category.level > career.level) return `Requer nível ${category.level}: ${category.label}.`;
    if (category.reputation > career.reputation) return `Requer reputação ${category.reputation}/100.`;
    if (profile.baseAirportCode && !profile.locationAirportCode) return 'Confirme a localização da aeronave, parada no solo, antes de aceitar outro voo.';
    if (profile.baseAirportCode && mission.origin.code !== profile.locationAirportCode) return `A aeronave está em ${profile.locationAirportCode}. Faça um reposicionamento até ${mission.origin.code}.`;
    return null;
}
