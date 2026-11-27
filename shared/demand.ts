import { airports } from './airports.js';
import type { DemandQuote, DemandView } from './operations.js';
const periodMs = 6 * 3600 * 1000;
export function demandView(at = Date.now()): DemandView {
    const period = Math.floor(at / periodMs);
    const levels = [0.85, 1, 1.15, 1.3, 1.45];
    return { period, startsAt: period * periodMs, endsAt: (period + 1) * periodMs, airports: airports.map((airport, i) => ({
        airportCode: airport.code, passengers: levels[((period + i * 3) % levels.length + levels.length) % levels.length],
        cargo: levels[((period * 2 + i + 2) % levels.length + levels.length) % levels.length],
    })) };
}
export function demandQuote(destination: string, type: 'passengers' | 'cargo' | 'reposition', at = Date.now()): DemandQuote {
    const demand = demandView(at), airport = demand.airports.find(a => a.airportCode === destination);
    return { period: demand.period, destination, multiplier: type === 'reposition' ? 1 : (airport?.[type] ?? 1) };
}
