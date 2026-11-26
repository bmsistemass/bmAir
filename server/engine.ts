import { distance, type Telemetry, type Mission } from '../shared/model.js';
import { Store, quote, loadError } from './store.js';
import { legacyResumeReviewRecoverable } from './resume-review.js';
export function valid(t: Telemetry | null, now: number, staleMs: number): t is Telemetry & {
    lat: number;
    lon: number;
    speedMps: number;
    onGround: boolean;
    paused: false;
} {
    return !!t && now >= t.at && now - t.at <= staleMs && t.lat !== null && Number.isFinite(t.lat) && Math.abs(t.lat) <= 90 && t.lon !== null && Number.isFinite(t.lon) && Math.abs(t.lon) <= 180 && t.speedMps !== null && Number.isFinite(t.speedMps) && t.speedMps >= 0 && typeof t.onGround === 'boolean' && t.paused === false && t.replay !== true;
}
export class Engine {
    constructor(public store: Store) { }
    accept(id: string) { this.store.transaction(() => { if (this.store.active())
        throw Error('Já existe uma missão ativa.'); if(this.store.occupiedManifest()) throw Error('Desembarque os passageiros anteriores antes de aceitar outra missão.'); const m = this.store.get(id); if (m.status !== 'available')
        throw Error('Este contrato já foi utilizado.'); const s = this.store.settings(); const error = loadError(m, s); if (error)
        throw Error(error); Object.assign(m, quote(m, s), { rules: s, status: 'accepted', acceptedAt: Date.now() }); this.store.save(m); this.store.createManifest(m); this.store.event(id, 'Contrato aceito; regras e pagamento fixados.'); }); }
    start(t: Telemetry | null, connected: boolean, now = Date.now()) {
        const m = this.required(), s = m.rules!;
        const manifest = this.store.manifest(m.id);
        if (m.type === 'passengers' && (!manifest || (manifest.required && manifest.status !== 'boarded'))) throw Error('Registre o embarque dos passageiros antes de iniciar a missão.');
        if (m.runtime.started)
            throw Error('A missão já foi iniciada.');
        if (!connected || !valid(t, now, s.staleMs))
            throw Error('Aguarde telemetria válida, sem pausa, antes de iniciar.');
        if (!t.onGround || distance(t, m.origin) > s.proximityKm)
            throw Error('Inicie no solo, próximo da origem.');
        if (t.fuelKg !== null && s.emptyKg + s.pilotKg + m.loadKg + t.fuelKg > s.maxTakeoffKg)
            throw Error('Combustível observado excede o peso máximo com este transporte. Ajuste manualmente no simulador.');
        m.runtime.started = true;
        m.departureAt = t.at;
        m.runtime.previous = t;
        m.runtime.anchor = t;
        this.store.save(m);
        this.store.event(m.id, 'Início no solo da origem validado.');
    }
    required() { const m = this.store.active(); if (!m)
        throw Error('Nenhuma missão ativa.'); return m; }
    suspend() { const m = this.store.active(); if (!m || !m.runtime.started)
        return; const r = m.runtime; if (!r.previous && r.takeoffSeconds === 0 && r.parkedSeconds === 0)
        return; r.previous = null; r.takeoffSeconds = 0; r.parkedSeconds = 0; this.store.save(m); }
    checkJump(m: Mission, t: Telemetry) {
        const a = m.runtime.anchor;
        if (!a || a.lat === null || a.lon === null || t.lat === null || t.lon === null)
            return;
        const dt = Math.max(0, (t.at - a.at) / 1000);
        const km = distance({ lat: a.lat, lon: a.lon }, { lat: t.lat, lon: t.lon });
        if (km > (m.rules!.maxSpeedMps * dt / 1000 + 0.15)) {
            m.runtime.review = `Salto de posição: ${km.toFixed(1)} km em ${dt.toFixed(1)} s. Pagamento automático bloqueado.`;
            m.runtime.reviewEvidence = { kind: 'position_jump', seconds: dt, distanceKm: km, from: a, to: t };
            this.store.event(m.id, m.runtime.review);
        }
    }
    canRecoverResumeReview(m: Mission | null = this.store.active()): boolean {
        return !!m && legacyResumeReviewRecoverable(m, this.store.auditEvents(m.id));
    }
    resume(t: Telemetry | null, connected: boolean, now = Date.now()) {
        return this.store.transaction(() => {
            const m = this.required(), r = m.runtime;
            if (!r.needsResume && !this.canRecoverResumeReview(m))
                throw Error('A missão não precisa de retomada.');
            if (!connected || !valid(t, now, m.rules!.staleMs))
                throw Error('Telemetria atual válida é necessária para retomar.');
            if (!r.tookOff && (!t.onGround || distance(t, m.origin) > m.rules!.proximityKm))
                throw Error('Sem decolagem registrada: retorne ao solo da origem antes de retomar.');
            this.checkJump(m, t);
            if (this.canRecoverResumeReview(m)) {
                const original = r.review;
                r.review = null;
                delete r.reviewEvidence;
                this.store.event(m.id, `Alerta antigo de retomada corrigido: limite indevido de 30 s; trecho sem observação não somado ao tempo de voo. Alerta original: ${original}`);
            }
            const anchor = r.anchor;
            if (anchor && t.at - anchor.at > m.rules!.staleMs) {
                this.store.event(m.id, `Intervalo sem telemetria de ${((t.at - anchor.at) / 1000).toFixed(1)} s revalidado pelo jogador; sem crédito de tempo durante a interrupção.`);
            }
            r.needsResume = false;
            r.previous = null;
            r.anchor = t;
            r.parkedSeconds = 0;
            r.takeoffSeconds = 0;
            this.store.save(m);
            this.store.event(m.id, 'Retomada revalidada; contadores contínuos reiniciados.');
        });
    }
    ingest(t: Telemetry, connected = true, now = Date.now()) {
        const m = this.store.active();
        if (!m || !m.runtime.started)
            return;
        const r = m.runtime, s = m.rules!;
        if (!connected || !valid(t, now, s.staleMs)) {
            this.suspend();
            return;
        }
        if (r.needsResume)
            return;
        if (r.anchor && t.at <= r.anchor.at)
            return;
        this.checkJump(m, t);
        const p = r.previous;
        const dt = p && (t.at > p.at) && (t.at - p.at <= s.staleMs) ? (t.at - p.at) / 1000 : 0;
        if (p && dt === 0) {
            r.takeoffSeconds = 0;
            r.parkedSeconds = 0;
        }
        if (!t.onGround) {
            if (!r.tookOff) {
                r.takeoffSeconds += p && !p.onGround ? dt : 0;
                if (r.takeoffSeconds >= 3) {
                    r.tookOff = true;
                    m.status = 'in_progress';
                    this.store.event(m.id, 'Decolagem confirmada após 3 s consistentes em voo.');
                }
            }
            if (p && !p.onGround)
                r.airSeconds += dt;
        }
        else
            r.takeoffSeconds = 0;
        const parked = t.onGround && t.speedMps * 1.943844492 < 2 && distance(t, m.destination) <= s.proximityKm;
        const previousParked = p?.onGround && p.speedMps !== null && p.speedMps * 1.943844492 < 2 && p.lat !== null && p.lon !== null && distance({ lat: p.lat, lon: p.lon }, m.destination) <= s.proximityKm;
        r.parkedSeconds = parked && r.tookOff && r.airSeconds >= 10 ? (previousParked ? r.parkedSeconds + dt : 0) : 0;
        r.previous = t;
        r.anchor = t;
        if (!r.review && r.parkedSeconds >= 15)
            this.store.settle(m, false, t.at);
        else
            this.store.save(m);
    }
    cancel() { this.store.settle(this.required(), true); }
}
