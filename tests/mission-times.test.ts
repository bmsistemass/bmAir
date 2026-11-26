import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { flight, initialDemo } from '../server/demo.js';

test('saída exige início válido e chegada usa a amostra que conclui o estacionamento', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        engine.accept('CE-002');
        const m = store.active()!, t = initialDemo(m, Date.UTC(2026, 10, 25, 23, 50));
        assert.equal(m.departureAt, null);
        assert.equal(m.arrivalAt, null);
        assert.throws(() => engine.start({ ...t, onGround: false }, true, t.at), /solo/);
        assert.equal(store.active()!.departureAt, null);
        engine.start(t, true, t.at);
        assert.equal(store.active()!.departureAt, t.at);
        assert.throws(() => engine.start({ ...t, at: t.at + 1000 }, true, t.at + 1000), /iniciada/);
        let arrival = 0;
        for (const frame of flight(m, 'normal', t.at + 1000)) {
            assert.equal(store.get(m.id).arrivalAt, null);
            engine.ingest(frame.t, frame.connected, frame.t.at);
            if (store.get(m.id).status === 'completed') {
                arrival = frame.t.at;
                break;
            }
        }
        assert.ok(arrival > t.at);
        const done = store.get(m.id);
        assert.equal(done.departureAt, t.at);
        assert.equal(done.arrivalAt, arrival);
        assert.notEqual(new Date(arrival).getUTCDate(), new Date(t.at).getUTCDate());
        engine.ingest({ ...done.runtime.anchor!, at: arrival + 1000 }, true, arrival + 1000);
        assert.equal(store.settle(done, false, arrival + 2000), false);
        assert.equal(store.get(m.id).arrivalAt, arrival);
    } finally { store.close(); }
});

test('cancelamento, destino incorreto e revisão não registram chegada', () => {
    for (const scenario of ['cancel-before-start', 'cancel-after-start', 'wrong-destination', 'jump'] as const) {
        const store = new Store(':memory:'), engine = new Engine(store);
        try {
            engine.accept('CE-002');
            const m = store.active()!, t = initialDemo(m, 1000000);
            if (scenario !== 'cancel-before-start') engine.start(t, true, t.at);
            if (scenario === 'wrong-destination' || scenario === 'jump') {
                for (const frame of flight(m, scenario, t.at + 1000)) engine.ingest(frame.t, frame.connected, frame.t.at);
                assert.equal(store.get(m.id).arrivalAt, null);
            }
            engine.cancel();
            const cancelled = store.get(m.id);
            assert.equal(cancelled.departureAt, scenario === 'cancel-before-start' ? null : t.at);
            assert.equal(cancelled.arrivalAt, null);
        } finally { store.close(); }
    }
});

test('reinício e retomada preservam saída; horários concluídos persistem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-mission-times-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        let engine = new Engine(store);
        engine.accept('CE-002');
        const m = store.active()!, t = initialDemo(m, 1000000);
        engine.start(t, true, t.at);
        store.close();
        store = new Store(path); engine = new Engine(store);
        assert.equal(store.active()!.departureAt, t.at);
        assert.equal(store.active()!.arrivalAt, null);
        engine.resume({ ...t, at: t.at + 1000 }, true, t.at + 1000);
        assert.equal(store.active()!.departureAt, t.at);
        for (const frame of flight(m, 'normal', t.at + 2000)) engine.ingest(frame.t, frame.connected, frame.t.at);
        const done = store.get(m.id);
        assert.equal(done.status, 'completed');
        assert.ok(done.arrivalAt! > t.at);
        store.close();
        store = new Store(path);
        assert.equal(store.get(m.id).departureAt, t.at);
        assert.equal(store.get(m.id).arrivalAt, done.arrivalAt);
    } finally { store.close(); rmSync(dir, { recursive: true }); }
});

test('carreira antiga mantém horários desconhecidos sem inventar saída ou chegada', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-legacy-times-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        const engine = new Engine(store);
        engine.accept('CE-002');
        const m = store.active()!, t = initialDemo(m, 1000000);
        engine.start(t, true, t.at);
        for (const frame of flight(m, 'normal', t.at + 1000)) engine.ingest(frame.t, frame.connected, frame.t.at);
        const balance = store.balance(), ledger = store.ledger();
        const legacy = { ...store.get(m.id) } as Record<string, unknown>;
        delete legacy.departureAt; delete legacy.arrivalAt;
        store.db.prepare('UPDATE missions SET body=? WHERE id=?').run(JSON.stringify(legacy), m.id);
        store.close();
        store = new Store(path);
        assert.equal(store.get(m.id).departureAt, null);
        assert.equal(store.get(m.id).arrivalAt, null);
        assert.equal(store.get(m.id).status, 'completed');
        assert.equal(store.balance(), balance);
        assert.deepEqual(store.ledger(), ledger);
    } finally { store.close(); rmSync(dir, { recursive: true }); }
});
