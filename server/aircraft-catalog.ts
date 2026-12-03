import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { aircraftCatalog, type AircraftSpec } from '../shared/operations.js';

// Planning presets for the game, including the pilot. Unknown layouts start
// with only the pilot until the user configures their installed variant.
const seatPresets: Record<string, number> = {
    BE36: 6, BE58: 6, C172: 4, SR22: 4, RV10: 4, EVOT: 4,
    BE9L: 7, SF50: 7, C750: 7, B738: 7, MD82: 7, A333: 7, S76: 7,
    R22: 2, PA18: 2, L5: 2, AS21: 2,
};
const kg = (pounds: number) => Math.round(pounds * 0.45359237 * 100) / 100;

export function parseAircraft(text: string, installedPath: string): AircraftSpec | null {
    const fields = new Map([...text.matchAll(/^P acf\/(\S+)[ \t]+([^\r\n]*)/gm)].map(m => [m[1], m[2].trim()]));
    const number = (key: string) => Number(fields.get(key));
    const emptyKg = kg(number('_m_empty')), maxTakeoffKg = kg(number('_m_max')), maxFuelKg = kg(number('_m_fuel_max_tot'));
    if (![emptyKg, maxTakeoffKg, maxFuelKg].every(Number.isFinite) || emptyKg < 50 || maxTakeoffKg < emptyKg + 80 || maxFuelKg < 0) return null;
    const base = Object.values(aircraftCatalog).find(spec => installedPath.endsWith(spec.pathSuffix));
    const seats = base?.profile.seats ?? seatPresets[fields.get('_ICAO') ?? ''] ?? 1;
    const payload = maxTakeoffKg - emptyKg - 80;
    const plannedFuelKg = Math.max(0, Math.floor(Math.min(base?.profile.plannedFuelKg ?? maxFuelKg * 0.35, maxFuelKg, payload * 0.5)));
    const hourlyCost = base?.profile.hourlyCost ?? Math.round(Math.max(150, Math.sqrt(maxTakeoffKg) * 12));
    const name = base?.name ?? fields.get('_name') ?? fields.get('_descrip') ?? basename(installedPath, '.acf');
    return {
        name, level: base?.level ?? (maxTakeoffKg < 1800 ? 1 : maxTakeoffKg < 3500 ? 2 : maxTakeoffKg < 8000 ? 3 : 4),
        purchaseCents: base?.purchaseCents ?? Math.round(maxTakeoffKg * 8000),
        rentalFeeCents: base?.rentalFeeCents ?? Math.round(hourlyCost * 250),
        rentalHourlyCents: base?.rentalHourlyCents ?? Math.round(hourlyCost * 40),
        serviceHours: base?.serviceHours ?? 20, serviceBaseCents: base?.serviceBaseCents ?? Math.round(hourlyCost * 180),
        pathSuffix: '/' + installedPath, installedPath, profileNeedsReview: !base,
        profile: { seats, emptyKg, maxTakeoffKg, maxFuelKg, plannedFuelKg,
            maxCargoKg: Math.floor(Math.max(0, payload - plannedFuelKg)), hourlyCost,
            maxSpeedMps: Math.min(500, Math.max(100, (number('_Vne_kts') || 200) * 0.514444 * 1.3)) },
    };
}

export function discoverAircraft(root: string | null): Record<string, AircraftSpec> {
    const result: Record<string, AircraftSpec> = {};
    if (!root) return result;
    function scan(directory: string) {
        let entries;
        try { entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)); } catch { return; }
        for (const entry of entries) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) { scan(path); continue; }
            if (!entry.isFile() || !/\.acf$/i.test(entry.name)) continue;
            try {
                const installedPath = relative(root!, path).replaceAll('\\', '/');
                const spec = parseAircraft(readFileSync(path, 'utf8'), installedPath);
                if (!spec) continue;
                // Keep existing fleet model IDs for the standard installed files.
                const known = Object.entries(aircraftCatalog).find(([, base]) => installedPath.endsWith(base.pathSuffix));
                const id = known && !result[known[0]] ? known[0] : 'installed-' + createHash('sha256').update(installedPath).digest('hex').slice(0, 20);
                result[id] = spec;
            } catch { /* One unreadable or damaged add-on must not hide others. */ }
        }
    }
    scan(join(root, 'Aircraft'));
    return result;
}

export function initializeAircraftCatalog(db: DatabaseSync, discovered: Record<string, AircraftSpec>) {
    db.exec('CREATE TABLE IF NOT EXISTS aircraft_catalog(model TEXT PRIMARY KEY,body TEXT NOT NULL)');
    const save = db.prepare('INSERT INTO aircraft_catalog VALUES(?,?) ON CONFLICT(model) DO UPDATE SET body=excluded.body');
    for (const [model, spec] of Object.entries(discovered)) save.run(model, JSON.stringify(spec));
}

export function storedAircraftCatalog(db: DatabaseSync): Record<string, AircraftSpec> {
    // Retain profiles when an installation is temporarily unavailable, so saved
    // fleet members and flight history remain usable after a restart.
    return { ...aircraftCatalog, ...Object.fromEntries(db.prepare('SELECT model,body FROM aircraft_catalog ORDER BY model').all().map(row => [row.model, JSON.parse(row.body as string)])) };
}
