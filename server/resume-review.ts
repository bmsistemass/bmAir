import type { Mission } from '../shared/model.js';
export interface AuditEvent { id: number; at: number; message: string }
const oldJump = /^Salto de posição: (\d+(?:\.\d+)?) km em (\d+(?:\.\d+)?) s\. Pagamento automático bloqueado\.$/;
// Only the old, identifiable 30-second cap error can be recovered automatically.
// All jump events are checked so an earlier genuine jump cannot be concealed.
export function legacyResumeReviewRecoverable(m: Mission | null, events: AuditEvent[]): boolean {
    if (!m?.rules || !m.runtime.review || m.runtime.reviewEvidence || !m.runtime.started || !m.runtime.tookOff || (m.status !== 'accepted' && m.status !== 'in_progress')) return false;
    const jumps = events.filter(e => e.message.startsWith('Salto de posição:'));
    if (!jumps.length || jumps.at(-1)!.message !== m.runtime.review) return false;
    return jumps.every(e => {
        const match = oldJump.exec(e.message);
        if (!match) return false;
        const km = Number(match[1]), seconds = Number(match[2]);
        // Messages were rounded to one decimal; require conservative margins.
        return Number.isFinite(km) && Number.isFinite(seconds) && seconds > 30
            && km - 0.05 > m.rules!.maxSpeedMps * 30 / 1000 + 0.15
            && km + 0.05 <= m.rules!.maxSpeedMps * Math.max(0, seconds - 0.05) / 1000 + 0.15;
    });
}
