import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store, loadError, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { flight, initialDemo, type Scenario } from '../server/demo.js';
import { defaults, type Telemetry } from '../shared/model.js';
function setup() { const store = new Store(':memory:'), engine = new Engine(store); engine.accept('CE-002'); const m = store.active()!, t = initialDemo(m, 1000000); engine.start(t, true, t.at); return { store, engine, m, t }; }
function run(scenario: Scenario = 'normal') { const c = setup(); let now = c.t.at; for (const f of flight(c.m, scenario, now + 1000)) {
    now += 1000;
    c.engine.ingest(f.t, f.connected, now);
} return { ...c, result: c.store.get(c.m.id) }; }
test('ciclo completo: receita e despesa persistem e repetição não paga duas vezes', () => { const { store, engine, result } = run(); assert.equal(result.status, 'completed'); assert.equal(store.active(), null); const balance = store.balance(), ledger = store.ledger(); assert.equal(ledger.filter(l => l.kind === 'revenue').length, 1); assert.equal(ledger.filter(l => l.kind === 'operation').length, 1); assert.ok(result.costCents > 0); assert.equal(balance, 500000 + result.payCents - result.costCents); assert.equal(store.settle(result), false); for (let i = 0; i < 40; i++)
    engine.ingest({ ...result.runtime.anchor!, at: result.runtime.anchor!.at + i * 1000 }, true, result.runtime.anchor!.at + i * 1000); assert.equal(store.balance(), balance); assert.equal(store.ledger().length, ledger.length); store.close(); });
test('destino incorreto e pouso intermediário não concluem', () => { const { store, result } = run('wrong-destination'); assert.equal(result.status, 'in_progress'); assert.equal(result.runtime.parkedSeconds, 0); assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 0); store.close(); });
test('pausa, desconexão e dados atrasados não somam tempo', () => { for (const scenario of ['pause', 'disconnect', 'stale'] as const) {
    const baseline = run(), c = run(scenario);
    assert.equal(c.result.status, 'completed');
    assert.ok(c.result.runtime.airSeconds <= baseline.result.runtime.airSeconds);
    assert.ok(c.result.runtime.airSeconds >= baseline.result.runtime.airSeconds - 3);
    assert.equal(c.result.runtime.review, null);
    baseline.store.close();
    c.store.close();
} });
test('interrupções zeram estacionamento contínuo, sem contar o intervalo de reconexão', () => {
    for (const kind of ['paused', 'disconnected', 'stale'] as const) {
        const c = setup();
        let now = c.t.at, last: Telemetry = c.t;
        for (const f of flight(c.m, 'normal', now + 1000)) {
            now += 1000;
            last = f.t;
            c.engine.ingest(last, true, now);
            if (c.store.get(c.m.id).runtime.parkedSeconds >= 10)
                break;
        }
        assert.equal(c.store.get(c.m.id).status, 'in_progress');
        const interrupted = { ...last, at: now + 1000, paused: kind === 'paused' };
        c.engine.ingest(interrupted, kind !== 'disconnected', kind === 'stale' ? now + 10000 : now + 1000);
        assert.equal(c.store.get(c.m.id).runtime.parkedSeconds, 0);
        now += 20000;
        for (let i = 0; i <= 14; i++)
            c.engine.ingest({ ...last, at: now + i * 1000 }, true, now + i * 1000);
        assert.equal(c.store.get(c.m.id).status, 'in_progress');
        c.engine.ingest({ ...last, at: now + 15000 }, true, now + 15000);
        assert.equal(c.store.get(c.m.id).status, 'completed');
        c.store.close();
    }
});
test('salto de posição exige revisão e bloqueia pagamento', () => { const { store, result } = run('jump'); assert.equal(result.status, 'in_progress'); assert.match(result.runtime.review!, /Salto de posição/); assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 0); assert.throws(() => store.settle(result), /Condições/); store.close(); });
test('origem errada, voo sem início e ruído no estado no solo não validam', () => { const store = new Store(':memory:'), engine = new Engine(store); engine.accept('CE-002'); const m = store.active()!, t = initialDemo(m, 1000000); assert.throws(() => engine.start({ ...t, lat: 0 }, true, t.at), /origem/); assert.throws(() => engine.start({ ...t, onGround: false }, true, t.at), /solo/); assert.throws(() => engine.start({ ...t, paused: null }, true, t.at), /telemetria/); assert.throws(() => engine.start(t, false, t.at), /telemetria/); engine.ingest({ ...t, onGround: false }, true, t.at); assert.equal(store.active()!.runtime.tookOff, false); engine.start(t, true, t.at); for (let i = 1; i < 40; i++)
    engine.ingest({ ...t, at: t.at + i * 1000, onGround: i % 3 === 0 }, true, t.at + i * 1000); assert.equal(store.active()!.runtime.tookOff, false); assert.equal(store.ledger().length, 1); store.close(); });
test('apenas uma missão ativa e perfil separa assentos de peso', () => { const c = setup(); assert.throws(() => c.engine.accept('CE-001'), /ativa/); assert.match(loadError(c.m, { ...defaults, maxTakeoffKg: 900 })!, /Peso/); assert.match(loadError({ ...c.m, passengers: 4 }, defaults)!, /assentos/); assert.equal(loadError(c.m, defaults), null); c.engine.cancel(); assert.equal(c.store.get(c.m.id).status, 'cancelled'); assert.equal(c.store.ledger().filter(l => l.kind === 'revenue').length, 0); c.engine.accept('CE-001'); assert.equal(c.store.active()!.id, 'CE-001'); c.store.close(); });
test('velocidade igual a 2 nós não satisfaz estacionamento', () => { const c = setup(); let now = c.t.at, last = c.t; for (const f of flight(c.m, 'normal', now + 1000)) {
    now += 1000;
    last = f.t;
    if (last.onGround && now > c.t.at + 10000)
        break;
    c.engine.ingest(last, true, now);
} for (let i = 1; i <= 25; i++)
    c.engine.ingest({ ...last, speedMps: 2 / 1.943844492, at: now + i * 1000 }, true, now + i * 1000); assert.equal(c.store.active()!.runtime.parkedSeconds, 0); c.store.close(); });
test('reinício preserva missão e finanças; exige retomada e revalida posição', () => { const dir = mkdtempSync(join(tmpdir(), 'bm-restart-')), path = join(dir, 'test.sqlite'); let store = new Store(path), engine = new Engine(store); engine.accept('CE-002'); const m = store.active()!, t = initialDemo(m, 1000000); engine.start(t, true, t.at); let now = t.at, last = t; for (const f of flight(m, 'normal', now + 1000)) {
    now += 1000;
    last = f.t;
    engine.ingest(last, true, now);
    if (store.get(m.id).runtime.parkedSeconds >= 10)
        break;
} const air = store.get(m.id).runtime.airSeconds; store.close(); store = new Store(path); engine = new Engine(store); assert.equal(store.active()!.runtime.needsResume, true); assert.equal(store.active()!.runtime.parkedSeconds, 0); engine.ingest({ ...last, at: now + 2000 }, true, now + 2000); assert.equal(store.active()!.runtime.parkedSeconds, 0); assert.throws(() => engine.resume({ ...last, paused: true }, true, now), /Telemetria/); now += 3000; engine.resume({ ...last, at: now }, true, now); for (let i = 1; i <= 16; i++)
    engine.ingest({ ...last, at: now + i * 1000 }, true, now + i * 1000); assert.equal(store.get(m.id).status, 'completed'); assert.equal(store.get(m.id).runtime.airSeconds, air); assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 1); store.close(); store = new Store(path); assert.equal(store.get(m.id).status, 'completed'); assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 1); store.close(); rmSync(dir, { recursive: true }); });
test('reinício com reposicionamento bloqueia crédito', () => { const c = setup(); const m = c.store.active()!; m.runtime.needsResume = true; m.runtime.tookOff = true; m.status = 'in_progress'; c.store.save(m); const now = c.t.at + 300000; c.engine.resume({ ...c.t, at: now, lat: m.destination.lat, lon: m.destination.lon }, true, now); assert.match(c.store.active()!.runtime.review!, /Salto/); c.store.close(); });
test('transação reverte conclusão se falhar o lançamento financeiro', () => { const c = setup(); const m = c.store.active()!; m.runtime.tookOff = true; m.runtime.airSeconds = 100; m.runtime.parkedSeconds = 15; c.store.db.exec("CREATE TRIGGER refuse_cost BEFORE INSERT ON ledger WHEN NEW.kind='operation' BEGIN SELECT RAISE(ABORT,'teste de falha'); END;"); assert.throws(() => c.store.settle(m), /teste de falha/); assert.equal(c.store.get(m.id).status, 'accepted'); assert.equal(c.store.balance(), 500000); assert.equal(c.store.ledger().length, 1); c.store.close(); });
test('economia fica fixada no aceite e saldo inicial não é regravado', () => { const c = setup(), old = c.m.payCents; c.store.configure({ ...defaults, perKm: 99, hourlyCost: 99 }); assert.equal(c.store.active()!.payCents, old); assert.equal(c.store.active()!.rules!.hourlyCost, defaults.hourlyCost); assert.notEqual(quote(c.m, c.store.settings()).payCents, old); assert.throws(() => c.store.configure({ ...defaults, initialBalance: 10 }), /primeiro contrato/); assert.equal(c.store.balance(), 500000); c.store.close(); });
test('amostras repetidas e dados essenciais ausentes não avançam confirmação de decolagem', () => {
    const c = setup();
    const a = { ...c.t, at: c.t.at + 1000, onGround: false };
    c.engine.ingest(a, true, a.at);
    for (let i = 0; i < 50; i++)
        c.engine.ingest(a, true, a.at);
    assert.equal(c.store.active()!.runtime.airSeconds, 0);
    c.engine.ingest({ ...a, at: a.at + 1000, lat: null }, true, a.at + 1000);
    c.engine.ingest({ ...a, at: a.at + 2000 }, true, a.at + 2000);
    assert.equal(c.store.active()!.runtime.takeoffSeconds, 0);
    assert.equal(c.store.active()!.runtime.tookOff, false);
    c.store.close();
});
