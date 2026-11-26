import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FlightClock } from '../server/flight-clock.js';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { flight } from '../server/demo.js';
import type { Telemetry } from '../shared/model.js';

const sample = (at: number, patch: Partial<Telemetry> = {}): Telemetry => ({
    at, lat: -6.055530512203163, lon: -39.24123925414697,
    speedMps: 37.08362, onGround: false, paused: false, replay: false,
    fuelKg: 89.21424, ...patch,
});

test('conta voo geral ao conectar já no ar, sem missão e sem creditar dinheiro', () => {
    const store = new Store(':memory:');
    const clock = new FlightClock(store);
    for (let i = 0; i <= 10; i++) clock.ingest(sample(1000000 + i * 500), true, 1000000 + i * 500);
    assert.equal(store.flightSeconds(), 5);
    assert.equal(clock.snapshot(true, 1005000).status, 'counting');
    assert.equal(store.active(), null);
    assert.equal(store.balance(), 500000);
    assert.equal(store.ledger().length, 1);
    store.close();
});

test('missão apenas aceita não impede tempo geral nem valida início/decolagem automaticamente', () => {
    const store = new Store(':memory:');
    const engine = new Engine(store), clock = new FlightClock(store);
    engine.accept('CE-001');
    for (let i = 0; i <= 5; i++) {
        const t = sample(1000000 + i * 1000);
        clock.ingest(t, true, t.at);
        engine.ingest(t, true, t.at);
    }
    assert.equal(store.flightSeconds(), 5);
    assert.equal(store.active()!.runtime.airSeconds, 0);
    assert.equal(store.active()!.runtime.started, false);
    assert.equal(store.active()!.runtime.tookOff, false);
    assert.throws(() => engine.start(sample(1005000), true, 1005000), /embarque|solo/);
    assert.equal(store.ledger().length, 1);
    store.close();
});

test('solo, pausa, replay, falhas, atraso e dados essenciais ausentes interrompem contagem geral', () => {
    for (const kind of ['ground', 'paused', 'replay', 'disconnect', 'stale', 'missing'] as const) {
        const store = new Store(':memory:'), clock = new FlightClock(store);
        clock.ingest(sample(1000000), true, 1000000);
        clock.ingest(sample(1001000), true, 1001000);
        assert.equal(store.flightSeconds(), 1);
        const patch: Partial<Telemetry> = kind === 'ground' ? { onGround: true }
            : kind === 'paused' ? { paused: true } : kind === 'replay' ? { replay: true }
            : kind === 'missing' ? { paused: null } : {};
        const at = kind === 'stale' ? 990000 : 1002000;
        clock.ingest(sample(at, patch), kind !== 'disconnect', 1002000);
        assert.equal(store.flightSeconds(), 1, kind);
        clock.ingest(sample(1020000), true, 1020000);
        assert.equal(store.flightSeconds(), 1, kind);
        clock.ingest(sample(1021000), true, 1021000);
        assert.equal(store.flightSeconds(), 2, kind);
        store.close();
    }
});

test('amostras duplicadas, fora de ordem e lacunas não geram tempo retroativo', () => {
    const store = new Store(':memory:'), clock = new FlightClock(store);
    clock.ingest(sample(1000000), true, 1000000);
    clock.ingest(sample(1001000), true, 1001000);
    for (let i = 0; i < 20; i++) clock.ingest(sample(1001000), true, 1001000);
    clock.ingest(sample(1000500), true, 1001000);
    assert.equal(store.flightSeconds(), 1);
    clock.ingest(sample(1030000), true, 1030000);
    assert.equal(store.flightSeconds(), 1);
    clock.ingest(sample(1031000), true, 1031000);
    assert.equal(store.flightSeconds(), 2);
    assert.equal(clock.snapshot(true, 1040000).status, 'stale');
    clock.suspend();
    assert.equal(clock.snapshot(false, 1040000).status, 'disconnected');
    store.close();
});

test('tempo geral persiste após reinício sem somar o intervalo em que o backend esteve parado', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-flight-time-')), path = join(dir, 'career.sqlite');
    try {
        let store = new Store(path), clock = new FlightClock(store);
        clock.ingest(sample(1000000), true, 1000000);
        clock.ingest(sample(1001500), true, 1001500);
        store.close();
        store = new Store(path); clock = new FlightClock(store);
        assert.equal(clock.snapshot(false).totalSeconds, 1.5);
        clock.ingest(sample(2000000), true, 2000000);
        assert.equal(store.flightSeconds(), 1.5);
        clock.ingest(sample(2001000), true, 2001000);
        assert.equal(store.flightSeconds(), 2.5);
        store.close();
    } finally { rmSync(dir, { recursive: true }); }
});

test('migração preserva uma única vez o tempo antigo das missões e o extrato', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-time-migration-')), path = join(dir, 'career.sqlite');
    try {
        let store = new Store(path); const engine = new Engine(store);
        engine.accept('CE-002'); const m = store.active()!;
        const t = sample(1000000, { lat: m.origin.lat, lon: m.origin.lon, onGround: true, speedMps: 0 });
        engine.start(t, true, t.at); let now = t.at;
        for (const f of flight(m, 'normal', now + 1000)) { now += 1000; engine.ingest(f.t, f.connected, now); }
        const seconds = store.get(m.id).runtime.airSeconds, balance = store.balance(), ledger = store.ledger();
        assert.equal(store.get(m.id).status, 'completed');
        store.db.exec('DROP TABLE flight_time'); store.close();
        store = new Store(path);
        assert.equal(store.flightSeconds(), seconds);
        assert.equal(store.balance(), balance);
        assert.deepEqual(store.ledger(), ledger);
        store.addFlightSeconds(10); store.close();
        store = new Store(path);
        assert.equal(store.flightSeconds(), seconds + 10);
        assert.equal(store.balance(), balance);
        store.close();
    } finally { rmSync(dir, { recursive: true }); }
});
