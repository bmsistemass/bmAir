import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { FlightClock } from '../server/flight-clock.js';
import { initialDemo, flight } from '../server/demo.js';
import type { Telemetry } from '../shared/model.js';

function setup(path = ':memory:') {
    const store = new Store(path), engine = new Engine(store), boarding = new Boarding(store);
    engine.accept('CE-001');
    const m = store.active()!, t = initialDemo(m, 1000000);
    return { store, engine, boarding, m, t };
}
const moving = (t: Telemetry, patch: Partial<Telemetry> = {}) => ({ ...t, at: t.at + 1000, speedMps: 2 / 1.943844492, ...patch });

test('embarque e movimento na origem iniciam e concluem o voo sem comando manual de início', () => {
    const c = setup(), clock = new FlightClock(c.store);
    try {
        c.boarding.board(c.t, true, c.t.at);
        c.engine.ingest(c.t, true, c.t.at);
        assert.equal(c.store.active()!.runtime.started, false);
        assert.equal(c.store.active()!.departureAt, null);
        const taxi = moving(c.t);
        c.engine.ingest(taxi, true, taxi.at);
        const started = c.store.active()!;
        assert.equal(started.runtime.started, true);
        assert.equal(started.runtime.tookOff, false);
        assert.equal(started.departureAt, taxi.at);
        assert.equal(started.runtime.airSeconds, 0);
        let last = taxi;
        for (const { t, connected } of flight(c.m, 'normal', taxi.at + 1000)) {
            last = t;
            clock.ingest(t, connected, t.at);
            c.engine.ingest(t, connected, t.at);
        }
        const done = c.store.get(c.m.id);
        assert.equal(done.status, 'completed');
        assert.equal(done.runtime.tookOff, true);
        assert.ok(done.runtime.airSeconds >= 10);
        assert.ok(done.arrivalAt! > done.departureAt!);
        assert.equal(done.departureAt, taxi.at);
        assert.equal(done.runtime.review, null);
        assert.equal(c.store.ledger().filter(l => l.kind === 'revenue').length, 1);
        assert.equal(c.store.events(done.id).filter(e => String(e.message).startsWith('Saída automática validada')).length, 1);
        c.boarding.disembark(last, true, last.at);
        const balance = c.store.balance();
        c.engine.ingest({ ...last, at: last.at + 1000 }, true, last.at + 1000);
        assert.equal(c.store.settle(done), false);
        assert.equal(c.store.balance(), balance);
    } finally { c.store.close(); }
});

test('embarque parado aguarda movimento; ausência de embarque e observação somente no destino não validam saída', () => {
    const c = setup();
    try {
        c.engine.ingest(moving(c.t), true, c.t.at + 1000);
        assert.equal(c.store.active()!.runtime.started, false);
        c.boarding.board(c.t, true, c.t.at);
        c.engine.ingest(moving(c.t, { speedMps: 1.99 / 1.943844492 }), true, c.t.at + 1000);
        assert.equal(c.store.active()!.runtime.started, false);
        for (let i = 0; i < 20; i++) {
            const t = moving(c.t, { at: c.t.at + 2000 + i * 1000, onGround: false, speedMps: 55 });
            c.engine.ingest(t, true, t.at);
        }
        for (let i = 0; i < 20; i++) {
            const t = moving(c.t, { at: c.t.at + 30000 + i * 1000, lat: c.m.destination.lat, lon: c.m.destination.lon });
            c.engine.ingest(t, true, t.at);
        }
        const active = c.store.active()!;
        assert.equal(active.runtime.started, false);
        assert.equal(active.departureAt, null);
        assert.equal(active.runtime.tookOff, false);
        assert.equal(active.runtime.airSeconds, 0);
        assert.match(active.runtime.departureBlockReason!, /origem/);
        assert.equal(c.store.ledger().filter(l => l.kind === 'revenue').length, 0);
    } finally { c.store.close(); }
});

test('saída automática ignora desconexão, pausa, replay, amostras antigas e dados inválidos', () => {
    const c = setup();
    try {
        c.boarding.board(c.t, true, c.t.at);
        for (const patch of [{ paused: true }, { replay: true }, { lat: null }, { speedMps: null }, { onGround: null }, { paused: null }]) {
            const t = moving(c.t, patch);
            c.engine.ingest(t, true, t.at);
            assert.equal(c.store.active()!.runtime.started, false);
        }
        const taxi = moving(c.t);
        c.engine.ingest(taxi, false, taxi.at);
        c.engine.ingest(taxi, true, taxi.at + 10000);
        assert.equal(c.store.active()!.runtime.started, false);
        c.engine.ingest(taxi, true, taxi.at);
        assert.equal(c.store.active()!.runtime.started, true);
        const airborne = { ...taxi, at: taxi.at + 1000, onGround: false };
        for (let i = 0; i < 20; i++) c.engine.ingest(airborne, true, airborne.at);
        assert.equal(c.store.active()!.runtime.tookOff, false);
        assert.equal(c.store.active()!.runtime.airSeconds, 0);
    } finally { c.store.close(); }
});

test('saída automática mantém validação de aeronave, peso e relógio e explica o impedimento', () => {
    const c = setup();
    try {
        const m = c.store.active()!;
        const simulatorAt = Date.UTC(2001, 10, 28, 12);
        m.fleet!.requireIdentity = true;
        m.timeBasis = 'simulator';
        m.acceptedSimulatorAt = simulatorAt;
        c.store.save(m);
        c.boarding.board(c.t, true, c.t.at);
        const taxi = moving(c.t, { simulatorAt, aircraftPath: 'Aircraft/Outro.acf' });
        c.engine.ingest(taxi, true, taxi.at);
        assert.match(c.store.active()!.runtime.departureBlockReason!, /Carregue/);
        c.engine.ingest(taxi, true, taxi.at);
        assert.equal(c.store.events(m.id).filter(e => String(e.message).includes('aguardando validação')).length, 1);
        const heavy = { ...taxi, aircraftPath: c.t.aircraftPath, fuelKg: 1000, at: taxi.at + 1000 };
        c.engine.ingest(heavy, true, heavy.at);
        assert.match(c.store.active()!.runtime.departureBlockReason!, /peso máximo/);
        const noClock = { ...heavy, fuelKg: 100, simulatorAt: null, at: heavy.at + 1000 };
        c.engine.ingest(noClock, true, noClock.at);
        assert.match(c.store.active()!.runtime.departureBlockReason!, /relógio/);
        assert.equal(c.store.active()!.runtime.started, false);
        const valid = { ...noClock, simulatorAt, at: noClock.at + 1000 };
        c.engine.ingest(valid, true, valid.at);
        assert.equal(c.store.active()!.runtime.started, true);
        assert.equal(c.store.active()!.departureAt, simulatorAt);
        assert.equal(c.store.active()!.runtime.departureBlockReason, undefined);
    } finally { c.store.close(); }
});

test('reinício preserva embarque pendente; após a saída continua exigindo retomada explícita', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-auto-departure-')), path = join(dir, 'career.sqlite');
    let store: Store | undefined;
    try {
        const c = setup(path);
        store = c.store;
        c.boarding.board(c.t, true, c.t.at);
        store.close(); store = new Store(path);
        let engine = new Engine(store);
        const taxi = moving(c.t);
        engine.ingest(taxi, true, taxi.at);
        assert.equal(store.active()!.runtime.started, true);
        const departureAt = store.active()!.departureAt;
        store.close(); store = new Store(path); engine = new Engine(store);
        assert.equal(store.active()!.runtime.needsResume, true);
        engine.ingest({ ...taxi, at: taxi.at + 1000 }, true, taxi.at + 1000);
        assert.equal(store.active()!.runtime.needsResume, true);
        engine.resume({ ...taxi, at: taxi.at + 2000 }, true, taxi.at + 2000);
        assert.equal(store.active()!.departureAt, departureAt);
        assert.equal(store.active()!.runtime.needsResume, false);
    } finally { if (store?.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('falha ao registrar evento reverte o início automático e permite nova tentativa', () => {
    const c = setup();
    try {
        c.boarding.board(c.t, true, c.t.at);
        c.store.db.exec("CREATE TRIGGER fail_departure BEFORE INSERT ON events WHEN NEW.message LIKE 'Saída automática validada%' BEGIN SELECT RAISE(ABORT,'evento indisponivel'); END");
        const taxi = moving(c.t);
        assert.throws(() => c.engine.ingest(taxi, true, taxi.at), /evento indisponivel/);
        assert.equal(c.store.active()!.runtime.started, false);
        assert.equal(c.store.active()!.departureAt, null);
        c.store.db.exec('DROP TRIGGER fail_departure');
        c.engine.ingest(taxi, true, taxi.at);
        assert.equal(c.store.active()!.runtime.started, true);
    } finally { c.store.close(); }
});
