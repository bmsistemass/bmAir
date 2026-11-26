import { distance, type Telemetry } from '../shared/model.js';
import type { BoardingView, Manifest } from '../shared/passengers.js';
import { valid } from './engine.js';
import { Store } from './store.js';
export class Boarding {
    constructor(private store: Store) {}
    groundReason(t: Telemetry | null, connected: boolean, now: number, staleMs = this.store.settings().staleMs): string | null {
        if (!connected) return 'Sem conexão com o simulador.';
        if (!valid(t, now, staleMs)) return 'Telemetria inválida, desatualizada, em pausa ou replay.';
        if (!t.onGround) return 'A aeronave precisa estar no solo.';
        if (t.speedMps * 1.943844492 >= 2) return 'Pare a aeronave: velocidade deve ser inferior a 2 nós.';
        return null;
    }
    view(t: Telemetry | null, connected: boolean, now = Date.now()): BoardingView {
        const active = this.store.active();
        const manifest = active?.type === 'passengers' ? this.store.manifest(active.id) : this.store.occupiedManifest() ?? (!active ? this.store.latestManifest() : null);
        const mission = manifest ? this.store.get(manifest.missionId) : active;
        let boardReason: string | null = null, disembarkReason: string | null = null;
        if (!mission || mission.type !== 'passengers' || !manifest) boardReason = disembarkReason = 'Este voo não possui manifesto de passageiros.';
        else {
            boardReason = mission.status !== 'accepted' || mission.runtime.started ? 'O embarque exige missão aceita e ainda não iniciada.'
                : manifest.status !== 'not_boarded' ? 'O embarque já foi registrado.'
                : this.groundReason(t, connected, now, mission.rules!.staleMs);
            if (!boardReason && t?.lat != null && t.lon != null && distance({ lat: t.lat, lon: t.lon }, mission.origin) > mission.rules!.proximityKm) boardReason = `Esteja próximo da origem ${mission.origin.code}.`;
            disembarkReason = manifest.status === 'disembarked' ? 'O desembarque já foi registrado.'
                : manifest.status === 'not_boarded' ? 'Os passageiros ainda não embarcaram.'
                : mission.status !== 'completed' && mission.status !== 'cancelled' ? 'Conclua a missão no destino antes de desembarcar.'
                : this.groundReason(t, connected, now, mission.rules!.staleMs);
            if (!disembarkReason && mission.status === 'completed' && t?.lat != null && t.lon != null && distance({ lat: t.lat, lon: t.lon }, mission.destination) > mission.rules!.proximityKm) disembarkReason = `Esteja no destino ${mission.destination.code}.`;
        }
        return { manifest, mission: mission ?? null, boardReason, disembarkReason };
    }
    board(t: Telemetry | null, connected: boolean, now = Date.now()) {
        return this.store.transaction(() => {
            const active = this.store.active();
            if (active?.type !== 'passengers') throw Error('A missão ativa não transporta passageiros.');
            const manifest = this.store.manifest(active.id);
            if (manifest?.status === 'boarded') return manifest;
            const view = this.view(t, connected, now);
            if (view.boardReason || !manifest) throw Error(view.boardReason ?? 'Manifesto ausente.');
            manifest.status = 'boarded'; manifest.boardedAt = now; this.store.saveManifest(manifest);
            this.store.event(active.id, 'Embarque registrado no jogo; confirmação 3D é independente.'); return manifest;
        });
    }
    disembark(t: Telemetry | null, connected: boolean, now = Date.now()) {
        return this.store.transaction(() => {
            const view = this.view(t, connected, now), manifest = view.manifest;
            if (manifest?.status === 'disembarked') return manifest;
            if (view.disembarkReason || !manifest) throw Error(view.disembarkReason ?? 'Manifesto ausente.');
            return this.remove(manifest, now);
        });
    }
    private remove(manifest: Manifest, now: number) {
        manifest.status = 'disembarked'; manifest.disembarkedAt = now; this.store.saveManifest(manifest);
        this.store.event(manifest.missionId, 'Desembarque registrado; remoção 3D solicitada.'); return manifest;
    }
    processPending(t: Telemetry | null, connected: boolean, now = Date.now()) {
        const manifest = this.store.occupiedManifest();
        if (manifest?.status !== 'removal_pending') return;
        const mission = this.store.get(manifest.missionId);
        if (this.groundReason(t, connected, now, mission.rules!.staleMs)) return;
        this.store.transaction(() => this.remove(manifest, now));
    }
}
