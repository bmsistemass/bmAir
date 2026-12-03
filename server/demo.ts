import { distance, type Telemetry, type Mission } from '../shared/model.js';
import { aircraftCatalog, aircraftSpec } from '../shared/operations.js';
const demoAircraftPath = (m: Mission | null) => {
    const spec = m?.fleet ? aircraftSpec(m.fleet) : aircraftCatalog.c172;
    return spec.installedPath ?? `Aircraft/Laminar Research${spec.pathSuffix}`;
};
export type Scenario = 'normal' | 'wrong-destination' | 'pause' | 'disconnect' | 'stale' | 'jump' | 'hard-landing';
export const scenarios: Scenario[] = ['normal', 'wrong-destination', 'pause', 'disconnect', 'stale', 'jump', 'hard-landing'];
export interface Frame {
    t: Telemetry;
    connected: boolean;
}
// Relógio virtual determinístico: 1 s por amostra, a ~55 m/s. Reutilizado por testes, CLI e interface.
export function* flight(m: Mission, scenario: Scenario = 'normal', start = Date.now()): Generator<Frame> {
    let at = start;
    const emit = (lat: number, lon: number, onGround: boolean, speedMps: number, patch: Partial<Telemetry> = {}, connected = true): Frame => { const t = { aircraftPath: demoAircraftPath(m), verticalSpeedMps: onGround ? 0 : scenario === 'hard-landing' ? -5 : -1, normalG: scenario === 'hard-landing' ? 1.6 : 1, at, lat, lon, onGround, speedMps, paused: false, fuelKg: 100, replay: false, ...patch }; at += 1000; return { t, connected }; };
    yield emit(m.origin.lat, m.origin.lon, true, 0);
    for (let i = 0; i < 4; i++)
        yield emit(m.origin.lat, m.origin.lon, true, 8);
    const steps = Math.ceil(m.distanceKm * 1000 / 55);
    for (let i = 0; i <= steps; i++) {
        const f = i / steps, lat = m.origin.lat + (m.destination.lat - m.origin.lat) * f, lon = m.origin.lon + (m.destination.lon - m.origin.lon) * f;
        if (i === Math.floor(steps / 2)) {
            if (scenario === 'pause')
                for (let j = 0; j < 20; j++)
                    yield emit(lat, lon, false, 55, { paused: true });
            if (scenario === 'disconnect')
                for (let j = 0; j < 20; j++)
                    yield emit(lat, lon, false, 55, {}, false);
            if (scenario === 'stale')
                for (let j = 0; j < 20; j++) {
                    const frame = emit(lat, lon, false, 55);
                    frame.t.at -= 10000;
                    yield frame;
                }
            if (scenario === 'jump')
                yield emit(lat + 3, lon + 3, false, 55);
        }
        yield emit(lat, lon, false, 55);
    }
    const dest = scenario === 'wrong-destination' ? m.origin : m.destination;
    // Destino incorreto: regressa por uma trajetória contínua, não por teletransporte.
    if (scenario === 'wrong-destination')
        for (let i = 1; i <= steps; i++) {
            const f = i / steps;
            yield emit(m.destination.lat + (m.origin.lat - m.destination.lat) * f, m.destination.lon + (m.origin.lon - m.destination.lon) * f, false, 55);
        }
    for (let i = 0; i < 20; i++)
        yield emit(dest.lat, dest.lon, true, i < 3 ? 6 : 0);
}
export function initialDemo(m: Mission | null, at = Date.now()): Telemetry { return { aircraftPath: demoAircraftPath(m), verticalSpeedMps: 0, normalG: 1, at, lat: m?.origin.lat ?? -3.775833333, lon: m?.origin.lon ?? -38.532222222, speedMps: 0, onGround: true, paused: false, fuelKg: 100, replay: false }; }
