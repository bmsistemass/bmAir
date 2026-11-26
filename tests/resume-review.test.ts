import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { initialDemo } from '../server/demo.js';
import type { Telemetry } from '../shared/model.js';
const legacy = 'Salto de posição: 86.3 km em 39177.1 s. Pagamento automático bloqueado.';
function setup(path = ':memory:') {
    const store = new Store(path), engine = new Engine(store);
    engine.accept('CE-002');
    const m = store.active()!, t = initialDemo(m, 1000000);
    engine.start(t, true, t.at);
    for (let i = 1; i <= 12; i++) engine.ingest({ ...t, at: t.at + i * 1000, onGround: false, speedMps: 40 }, true, t.at + i * 1000);
    assert.equal(store.active()!.runtime.tookOff, true);
    return { store, engine, m, t };
}
function markLegacy(c: ReturnType<typeof setup>) {
    const m = c.store.active()!; m.runtime.review = legacy;
    c.store.save(m); c.store.event(m.id, legacy); c.store.event(m.id, 'Retomada revalidada; contadores contínuos reiniciados.');
}
test('retomada após quase onze horas não usa limite artificial de trinta segundos', () => {
    const c = setup(), before = c.store.active()!, seconds = before.runtime.airSeconds;
    const now = before.runtime.anchor!.at + 39177100;
    const atDestination: Telemetry = { ...c.t, at: now, lat: c.m.destination.lat, lon: c.m.destination.lon, onGround: true, speedMps: 0 };
    before.runtime.needsResume = true; c.store.save(before);
    c.engine.resume(atDestination, true, now);
    assert.equal(c.store.active()!.runtime.review, null);
    assert.equal(c.store.active()!.runtime.airSeconds, seconds);
    assert.equal(c.store.active()!.runtime.parkedSeconds, 0);
    for (let i = 1; i <= 16; i++) c.engine.ingest({ ...atDestination, at: now + i * 1000 }, true, now + i * 1000);
    assert.equal(c.store.get(c.m.id).status, 'completed');
    assert.equal(c.store.get(c.m.id).runtime.airSeconds, seconds);
    assert.equal(c.store.ledger().filter(l => l.kind === 'revenue').length, 1); c.store.close();
});
test('reconexão longa sem reiniciar não credita tempo ausente nem causa falso salto', () => {
    const c = setup(), before = c.store.active()!, now = before.runtime.anchor!.at + 39177100;
    c.engine.suspend();
    c.engine.ingest({ ...c.t, at: now, lat: c.m.destination.lat, lon: c.m.destination.lon, onGround: true }, true, now);
    assert.equal(c.store.active()!.runtime.review, null);
    assert.equal(c.store.active()!.runtime.airSeconds, before.runtime.airSeconds);
    assert.equal(c.store.active()!.runtime.parkedSeconds, 0); c.store.close();
});
test('alerta antigo auditável é recuperado com dados atuais e novos quinze segundos; pagamento único', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-old-resume-')), path = join(dir, 'career.sqlite');
    try {
        const c = setup(path); markLegacy(c);
        let m = c.store.active()!;
        m.runtime.parkedSeconds = 22; m.runtime.anchor = { ...c.t, at: 2000000, lat: m.destination.lat, lon: m.destination.lon, speedMps: 0, onGround: true }; c.store.save(m);
        const air = m.runtime.airSeconds; c.store.close();
        const store = new Store(path), engine = new Engine(store);
        assert.equal(store.active()!.runtime.needsResume, true);
        assert.equal(engine.canRecoverResumeReview(), true);
        const now = 3000000, t = { ...store.active()!.runtime.anchor!, at: now };
        assert.throws(() => engine.resume(t, false, now), /Telemetria/);
        assert.throws(() => engine.resume({ ...t, paused: true }, true, now), /Telemetria/);
        assert.equal(store.active()!.runtime.review, legacy);
        engine.resume(t, true, now);
        assert.equal(store.active()!.runtime.review, null);
        assert.equal(store.active()!.runtime.airSeconds, air);
        assert.equal(store.active()!.runtime.parkedSeconds, 0);
        assert.equal(store.ledger().length, 1);
        for (let i = 1; i <= 15; i++) engine.ingest({ ...t, at: now + i * 1000 }, true, now + i * 1000);
        assert.equal(store.get(m.id).status, 'in_progress');
        engine.ingest({ ...t, at: now + 16000 }, true, now + 16000);
        m = store.get(m.id); assert.equal(m.status, 'completed');
        assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 1);
        assert.equal(store.ledger().filter(l => l.kind === 'operation').length, 1);
        const balance = store.balance(); assert.equal(store.settle(m), false); assert.equal(store.balance(), balance);
        assert.ok(store.auditEvents(m.id).some(e => e.message.startsWith('Alerta antigo de retomada corrigido:')));
        assert.ok(store.auditEvents(m.id).some(e => e.message === legacy)); store.close();
    } finally { rmSync(dir, { recursive: true }); }
});
test('não limpa revisão genuína anterior, alerta sem auditoria ou evidência nova de salto', () => {
    for (const kind of ['earlier-jump', 'missing-audit', 'new-evidence'] as const) {
        const c = setup();
        if (kind === 'earlier-jump') c.store.event(c.m.id, 'Salto de posição: 100.0 km em 1.0 s. Pagamento automático bloqueado.');
        markLegacy(c); const m = c.store.active()!;
        if (kind === 'missing-audit') c.store.db.prepare("DELETE FROM events WHERE missionId=? AND message LIKE 'Salto de posição:%'").run(m.id);
        if (kind === 'new-evidence') m.runtime.reviewEvidence = { kind: 'position_jump', seconds: 1, distanceKm: 100, from: c.t, to: c.t };
        m.runtime.needsResume = true; c.store.save(m);
        assert.equal(c.engine.canRecoverResumeReview(), false, kind);
        const now = m.runtime.anchor!.at + 1000;
        c.engine.resume({ ...m.runtime.anchor!, at: now }, true, now);
        assert.equal(c.store.active()!.runtime.review, legacy, kind);
        assert.equal(c.store.ledger().length, 1); c.store.close();
    }
});
test('salto fisicamente impossível mesmo durante interrupção continua bloqueado', () => {
    const c = setup(), m = c.store.active()!, now = m.runtime.anchor!.at + 60000;
    m.runtime.needsResume = true; c.store.save(m);
    c.engine.resume({ ...c.t, at: now, lat: 0, lon: 0, onGround: false }, true, now);
    assert.match(c.store.active()!.runtime.review!, /Salto/);
    assert.equal(c.store.active()!.runtime.reviewEvidence?.kind, 'position_jump');
    assert.equal(c.engine.canRecoverResumeReview(), false); c.store.close();
});
test('revalidação não remove necessidade de iniciar no solo da origem sem decolagem comprovada', () => {
    const store = new Store(':memory:'), engine = new Engine(store); engine.accept('CE-002');
    const m = store.active()!, t = initialDemo(m, 1000000); engine.start(t, true, t.at);
    const pending = store.active()!; pending.runtime.needsResume = true; pending.runtime.review = legacy; store.save(pending); store.event(m.id, legacy);
    assert.equal(engine.canRecoverResumeReview(), false);
    assert.throws(() => engine.resume({ ...t, at: t.at + 39177100, onGround: false }, true, t.at + 39177100), /origem/);
    assert.equal(store.active()!.runtime.review, legacy); store.close();
});
