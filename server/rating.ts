import type { Mission, Telemetry } from '../shared/model.js';
import type { FlightEvaluation } from '../shared/operations.js';
import { distance } from '../shared/model.js';

export function observeQuality(mission: Mission, previous: Telemetry | null, current: Telemetry, seconds: number) {
    const quality = mission.runtime.quality ??= { gSeconds: 0, roughSeconds: 0, landingSinkMps: null, touchdowns: 0 };
    if (!previous || seconds <= 0 || mission.runtime.review) return;
    if (!current.onGround && current.normalG != null && Number.isFinite(current.normalG) && current.normalG >= -5 && current.normalG <= 10) {
        quality.gSeconds += seconds;
        if (current.normalG < 0.7 || current.normalG > 1.3) quality.roughSeconds += seconds;
    }
    if (previous.onGround === false && current.onGround && mission.runtime.tookOff && distance({ lat: current.lat!, lon: current.lon! }, mission.destination) <= mission.rules!.proximityKm) {
        quality.touchdowns++;
        const vertical = previous.verticalSpeedMps;
        if (vertical != null && Number.isFinite(vertical) && Math.abs(vertical) <= 100) quality.landingSinkMps = Math.max(quality.landingSinkMps ?? 0, Math.max(0, -vertical));
    }
}
export function evaluateFlight(mission: Mission): FlightEvaluation {
    const quality = mission.runtime.quality;
    const comfortCoverage = Math.min(1, (quality?.gSeconds ?? 0) / Math.max(1, mission.runtime.airSeconds));
    const landingSinkMps = quality?.landingSinkMps ?? null;
    const landingScore = landingSinkMps === null ? null : Math.round(Math.max(0, 100 - Math.max(0, landingSinkMps - 0.5) * 20));
    const comfortScore = comfortCoverage < 0.5 ? null : Math.round(Math.max(0, 100 - quality!.roughSeconds / Math.max(1, quality!.gSeconds) * 100));
    return { score: landingScore === null || comfortScore === null ? null : Math.round(landingScore * 0.6 + comfortScore * 0.4), landingScore, comfortScore,
        landingSinkMps, comfortCoverage, touchdowns: quality?.touchdowns ?? 0 };
}
