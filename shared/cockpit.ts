// Versioned, compact presentation contract for the native X-Plane client.
// The backend continues to own mission rules, money and persistence.
export const cockpitTabs = [
    ['resumo', 'Resumo'], ['contratos', 'Contratos'], ['voo', 'Meu voo'], ['carreira', 'Carreira'],
    ['frota', 'Frota'], ['sequencias', 'Conexoes'], ['historico', 'Historico'], ['ajustes', 'Ajustes'],
] as const;
export type CockpitTab = typeof cockpitTabs[number][0];
export interface CockpitAction { label: string; token: string; enabled: boolean; confirm: string }
export interface CockpitRow {
    id: string; title: string; lines: string[]; actions: CockpitAction[];
    field?: { value: string; maxLength: number };
}
export interface CockpitView {
    protocol: 1; tab: CockpitTab; page: number; pages: number; total: number;
    tabs: { id: CockpitTab; label: string }[]; title: string; summary: string; connection: string;
    rows: CockpitRow[];
}
