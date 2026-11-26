import type { FlightTime, FlightTimeStatus, Telemetry } from '../shared/model.js';
import { valid } from './engine.js';
import type { Store } from './store.js';

// Tempo geral observado: independe de aceitar/iniciar uma missão e não altera a economia.
export class FlightClock {
    private previous: Telemetry | null = null;
    private lastUpdate: number | null = null;
    private status: FlightTimeStatus = 'disconnected';

    constructor(private store: Store) {}

    suspend(status: FlightTimeStatus = 'disconnected') {
        this.previous = null;
        this.status = status;
    }

    ingest(t: Telemetry, connected = true, now = Date.now()) {
        const staleMs = this.store.settings().staleMs;
        if (!connected || !valid(t, now, staleMs)) {
            const reason: FlightTimeStatus = !connected ? 'disconnected'
                : now < t.at || now - t.at > staleMs ? 'stale'
                : t.paused === true ? 'paused'
                : t.replay === true ? 'replay' : 'unavailable';
            this.suspend(reason);
            if (Number.isFinite(t.at) && t.at <= now) {
                this.lastUpdate = Math.max(this.lastUpdate ?? t.at, t.at);
            }
            return;
        }
        if (this.lastUpdate !== null && t.at <= this.lastUpdate) return;

        const p = this.previous;
        const elapsed = p ? t.at - p.at : 0;
        if (!t.onGround && p?.onGround === false && elapsed > 0 && elapsed <= staleMs) {
            this.store.addFlightSeconds(elapsed / 1000);
        }
        this.previous = t;
        this.lastUpdate = t.at;
        this.status = t.onGround ? 'on_ground' : 'counting';
    }

    snapshot(connected: boolean, now = Date.now()): FlightTime {
        const status = !connected ? 'disconnected'
            : this.lastUpdate !== null && now - this.lastUpdate > this.store.settings().staleMs ? 'stale'
            : this.status;
        return { totalSeconds: this.store.flightSeconds(), status, lastUpdate: this.lastUpdate };
    }
}
