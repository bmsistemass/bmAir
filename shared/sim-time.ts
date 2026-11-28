import type { Mission, State, Telemetry } from './model.js';

// X-Plane fornece dia do ano e hora local, sem ano. 2001 serve apenas
// de referência interna; a interface mostra dia/mês, sem inventar um ano.
export function simulatorTimestamp(day: number | null | undefined, seconds: number | null | undefined): number | null {
    if (day == null || seconds == null || !Number.isInteger(day) || day < 0 || day > 364 ||
        !Number.isFinite(seconds) || seconds < 0 || seconds >= 86400) return null;
    return Date.UTC(2001, 0, 1 + day) + Math.round(seconds * 1000);
}

export function alignSimulatorTime(at: number, reference?: number): number {
    if (reference === undefined) return at;
    const year = new Date(reference).getUTCFullYear();
    const candidates = [-1, 0, 1].map(offset => {
        const date = new Date(at);
        date.setUTCFullYear(year + offset);
        return date.getTime();
    });
    return candidates.sort((a, b) => Math.abs(a - reference) - Math.abs(b - reference))[0];
}

export function missionTime(mission: Mission, telemetry: Telemetry | null): number | null {
    if (mission.timeBasis !== 'simulator') return telemetry?.at ?? null;
    const at = telemetry?.simulatorAt;
    return at == null || !Number.isFinite(at) ? null : alignSimulatorTime(at, mission.acceptedSimulatorAt ?? mission.departureAt ?? mission.schedule?.departureAt);
}

export function punctualityTime(mission: Mission, state: State): number {
    if (mission.timeBasis !== 'simulator') return state.now;
    const last = missionTime(mission, state.telemetry);
    const at = state.simulatorNow;
    return at != null ? alignSimulatorTime(at, mission.acceptedSimulatorAt ?? mission.schedule?.departureAt)
        : last ?? missionTime(mission, mission.runtime.anchor) ?? mission.departureAt ?? mission.acceptedSimulatorAt ?? mission.schedule?.departureAt ?? 0;
}
