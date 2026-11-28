import { distance, type Mission, type Settings, type Telemetry, type TimeBasis } from './model.js';
import { alignSimulatorTime } from './sim-time.js';

export interface MissionSchedule {
    timeBasis?: TimeBasis;
    departureAt: number;
    arrivalAt: number;
    durationSeconds: number;
    graceSeconds: number;
    carriedAirportSeconds: number;
    penaltyBlockSeconds: number;
    moneyPercentPerBlock: number;
    maxMoneyPercent: number;
    xpPerBlock: number;
    maxXpPenalty: number;
}
export const airportDelayReasons = { atc: 'Liberação da torre ou da pista', apron: 'Pátio ou posição de estacionamento', ground_service: 'Serviço de solo do aeroporto' } as const;
export type AirportDelayReason = keyof typeof airportDelayReasons;
export interface AirportWait {
    previousSimulatorAt?: number | null;
    active: boolean;
    reason: AirportDelayReason;
    originSeconds: number;
    destinationSeconds: number;
    departureOriginSeconds: number | null;
    previousAt: number | null;
    previousPhase: 'origin' | 'destination' | null;
}
export interface Punctuality {
    departureDelaySeconds: number;
    arrivalDelaySeconds: number;
    chargeableSeconds: number;
    airportSeconds: number;
    late: boolean;
    fineCents: number;
    xpPenalty: number;
}

export function createSchedule(mission: Pick<Mission,'id'|'distanceKm'>, settings: Settings, at = Date.now(), timeBasis: TimeBasis = 'system'): MissionSchedule {
    const slot = 15 * 60 * 1000;
    const offset = [...mission.id].reduce((sum,c) => sum+c.charCodeAt(0),0)%3 * 5 * 60 * 1000;
    const departureAt = Math.ceil((at + 15*60*1000)/slot)*slot+offset;
    const cruiseKmh = settings.seats > 4 ? 280 : 180;
    const durationSeconds = Math.ceil((mission.distanceKm/cruiseKmh*3600+15*60)/60)*60;
    return { timeBasis, departureAt, arrivalAt: departureAt+durationSeconds*1000, durationSeconds, graceSeconds: 30*60, carriedAirportSeconds: 0,
        penaltyBlockSeconds: 5*60, moneyPercentPerBlock: 5, maxMoneyPercent: 50, xpPerBlock: 10, maxXpPenalty: 100 };
}
export function airportPhase(mission: Mission, telemetry: Telemetry): 'origin' | 'destination' | null {
    if (!telemetry.onGround || telemetry.paused !== false || telemetry.replay === true || telemetry.speedMps == null || telemetry.speedMps*1.943844492 >= 2 || telemetry.lat == null || telemetry.lon == null) return null;
    const point = { lat: telemetry.lat, lon: telemetry.lon }, radius = mission.rules?.proximityKm ?? 2;
    if (!mission.runtime.tookOff && distance(point,mission.origin)<=radius) return 'origin';
    if (mission.runtime.tookOff && distance(point,mission.destination)<=radius) return 'destination';
    return null;
}
export function observeAirportWait(mission: Mission, telemetry: Telemetry): boolean {
    const wait = mission.airportWait;
    if (!wait?.active) return false;
    if (wait.previousAt !== null && telemetry.at <= wait.previousAt) return false;
    const phase = airportPhase(mission,telemetry);
    const seconds = wait.previousAt === null ? 0 : (telemetry.at-wait.previousAt)/1000;
    if (phase && wait.previousPhase===phase && seconds>0 && seconds*1000 <= (mission.rules?.staleMs ?? 2500)) {
        const simulated = mission.timeBasis === 'simulator';
        const gameSeconds = telemetry.simulatorAt != null && wait.previousSimulatorAt != null ? (alignSimulatorTime(telemetry.simulatorAt,wait.previousSimulatorAt)-wait.previousSimulatorAt)/1000 : 0;
        const credit = simulated ? Math.max(0, gameSeconds) : seconds;
        if (phase==='origin') wait.originSeconds+=credit;
        else wait.destinationSeconds+=credit;
    }
    wait.previousAt=telemetry.at;
    wait.previousSimulatorAt=telemetry.simulatorAt ?? null;
    wait.previousPhase=phase;
    if (!phase) wait.active=false;
    return true;
}
export function resetAirportObservation(mission: Mission): boolean {
    if (!mission.airportWait || mission.airportWait.previousAt===null) return false;
    mission.airportWait.previousAt=null;
    mission.airportWait.previousSimulatorAt=null;
    mission.airportWait.previousPhase=null;
    return true;
}
export function assessPunctuality(mission: Mission, at: number, xpBalance = Number.MAX_SAFE_INTEGER): Punctuality | null {
    const schedule=mission.schedule;
    if (!schedule || mission.type==='reposition') return null;
    const wait=mission.airportWait, origin=wait?.originSeconds ?? 0, destination=wait?.destinationSeconds ?? 0;
    const departureCredit=mission.departureAt===null ? origin : (wait?.departureOriginSeconds ?? 0);
    // Normaliza créditos em milissegundos para evitar multa na borda por erro de ponto flutuante.
    const departureDelaySeconds=Math.max(0,(mission.departureAt ?? at)-schedule.departureAt-Math.round((schedule.carriedAirportSeconds+departureCredit)*1000))/1000;
    const arrivalDelaySeconds=Math.max(0,(mission.arrivalAt ?? at)-schedule.arrivalAt-Math.round((schedule.carriedAirportSeconds+origin+destination)*1000))/1000;
    const chargeableSeconds=Math.max(0,Math.round(Math.max(departureDelaySeconds,arrivalDelaySeconds)*1000)-schedule.graceSeconds*1000)/1000;
    const blocks=Math.ceil(chargeableSeconds/schedule.penaltyBlockSeconds);
    const percent=Math.min(schedule.maxMoneyPercent,blocks*schedule.moneyPercentPerBlock);
    const basePay=mission.terms?.basePayCents ?? mission.payCents;
    return { departureDelaySeconds,arrivalDelaySeconds,chargeableSeconds,airportSeconds:origin+destination+schedule.carriedAirportSeconds,late:blocks>0,
        fineCents:Math.round(basePay*percent/100),xpPenalty:Math.min(Math.max(0,xpBalance),schedule.maxXpPenalty,blocks*schedule.xpPerBlock) };
}
