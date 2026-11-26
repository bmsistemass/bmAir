import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { PassengerPlugin } from '../server/passenger-plugin.js';
import { aircraftProfile, passengerSeats } from '../shared/passengers.js';
import { defaults, type Telemetry } from '../shared/model.js';
import { flight } from '../server/demo.js';

function setup(path = ':memory:') {
    const store = new Store(path), engine = new Engine(store), boarding = new Boarding(store);
    engine.accept('CE-001');
    const m = store.active()!;
    const t: Telemetry = { at: 1000000, lat: m.origin.lat, lon: m.origin.lon, onGround: true, speedMps: 0, paused: false, replay: false, fuelKg: 100, aircraftPath: aircraftProfile.path };
    return { store, engine, boarding, m, t };
}
test('novo contrato exige embarque; manifesto congela pessoas, bagagem, massa e assento reservado', () => {
    const c = setup();
    assert.equal(c.store.manifest(c.m.id)!.required, true);
    assert.throws(() => c.engine.start(c.t, true, c.t.at), /embarque/);
    const manifest = c.boarding.board(c.t, true, c.t.at);
    assert.equal(manifest.passengers.length, 1);
    assert.equal(manifest.passengers[0].seat, 'front-right');
    assert.equal(manifest.passengers[0].bodyKg, defaults.passengerKg);
    c.store.configure({ ...defaults, passengerKg: 100, baggageKg: 20 });
    assert.equal(c.store.manifest(c.m.id)!.passengers[0].baggageKg, 10);
    const revision = manifest.revision;
    assert.equal(c.boarding.board(c.t, true, c.t.at).revision, revision);
    c.engine.start(c.t, true, c.t.at);
    assert.equal(c.store.active()!.runtime.started, true);
    assert.equal(c.store.ledger().length, 1);
    c.store.close();
});
test('embarque bloqueado por origem, velocidade, voo, pausa, replay, dados antigos e conexão', () => {
    const c = setup();
    for (const [patch, connected, now] of [
        [{ lat: 0 }, true, c.t.at], [{ speedMps: 2 / 1.943844492 }, true, c.t.at],
        [{ onGround: false }, true, c.t.at], [{ paused: true }, true, c.t.at],
        [{ replay: true }, true, c.t.at], [{ paused: null }, true, c.t.at],
        [{}, false, c.t.at], [{}, true, c.t.at + 10000],
    ] as [Partial<Telemetry>, boolean, number][]) {
        assert.throws(() => c.boarding.board({ ...c.t, ...patch }, connected, now));
        assert.equal(c.store.manifest(c.m.id)!.status, 'not_boarded');
    }
    c.store.close();
});
test('três passageiros usam somente assentos de passageiro; quatro são recusados', () => {
    const store = new Store(':memory:');
    store.configure({ ...defaults, plannedFuelKg: 10 });
    const m = store.get('CE-001'); m.passengers = 3; store.save(m);
    const engine = new Engine(store); engine.accept(m.id);
    assert.deepEqual(store.manifest(m.id)!.passengers.map(p => p.seat), [...passengerSeats]);
    engine.cancel();
    const next = store.get('CE-003'); next.passengers = 4; store.save(next);
    assert.throws(() => engine.accept(next.id), /assentos|passageiros/);
    assert.equal(store.active(), null); store.close();
});
test('carga não cria manifesto nem personagens e inicia sem embarque', () => {
    const store = new Store(':memory:'), engine = new Engine(store), boarding = new Boarding(store);
    engine.accept('CE-002'); const m = store.active()!;
    const t: Telemetry = { at: 1000000, lat: m.origin.lat, lon: m.origin.lon, speedMps: 0, onGround: true, paused: false, replay: false, fuelKg: 100 };
    assert.equal(store.manifest(m.id), null);
    assert.throws(() => boarding.board(t, true, t.at), /não transporta/);
    engine.start(t, true, t.at);
    store.setVisualConfig({ enabled: true, limit: 3 });
    assert.equal(new PassengerPlugin(store, false).desired().mask, 0);
    store.close();
});
test('conclusão exige estacionamento; desembarque só no destino e não duplica crédito', () => {
    const c = setup(); c.boarding.board(c.t, true, c.t.at); c.engine.start(c.t, true, c.t.at);
    assert.throws(() => c.boarding.disembark(c.t, true, c.t.at), /Conclua/);
    let now = c.t.at, last = c.t;
    for (const f of flight(c.m, 'normal', now + 1000)) { now += 1000; last = f.t; c.engine.ingest(last, true, now); }
    assert.equal(c.store.get(c.m.id).status, 'completed');
    const balance = c.store.balance(), ledger = c.store.ledger();
    assert.throws(() => c.engine.accept('CE-002'), /Desembarque/);
    assert.throws(() => c.boarding.disembark({ ...last, lat: c.m.origin.lat, lon: c.m.origin.lon }, true, now), /destino/);
    c.boarding.disembark(last, true, now); const revision = c.store.manifest(c.m.id)!.revision;
    c.boarding.disembark(last, true, now);
    assert.equal(c.store.manifest(c.m.id)!.revision, revision);
    assert.equal(c.store.balance(), balance); assert.deepEqual(c.store.ledger(), ledger);
    c.engine.accept('CE-002'); assert.equal(c.store.active()!.id, 'CE-002'); c.store.close();
});
test('cancelamento no ar mantém ocupação e só remove quando parado no solo', () => {
    const c = setup(); c.boarding.board(c.t, true, c.t.at); c.engine.start(c.t, true, c.t.at);
    c.store.setVisualConfig({ enabled: true, limit: 1 }); const plugin = new PassengerPlugin(c.store, false);
    c.engine.cancel(); c.boarding.processPending({ ...c.t, onGround: false }, true, c.t.at);
    assert.equal(c.store.manifest(c.m.id)!.status, 'removal_pending'); assert.equal(plugin.desired().mask, 1);
    c.boarding.processPending({ ...c.t, speedMps: 10 }, true, c.t.at);
    assert.equal(plugin.desired().mask, 1);
    c.boarding.processPending(c.t, false, c.t.at); assert.equal(plugin.desired().mask, 1);
    c.boarding.processPending(c.t, true, c.t.at); assert.equal(plugin.desired().mask, 0);
    assert.equal(c.store.manifest(c.m.id)!.status, 'disembarked');
    assert.equal(c.store.ledger().filter(l => l.kind === 'revenue').length, 0);
    assert.equal(c.store.ledger().filter(l => l.kind === 'operation').length, 1); c.store.close();
});
test('reinício persiste embarque e ressincroniza; migração não bloqueia missão legada em andamento', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-boarding-')), path = join(dir, 'career.sqlite');
    try {
        const c = setup(path); c.boarding.board(c.t, true, c.t.at); c.engine.start(c.t, true, c.t.at);
        c.store.setVisualConfig({ enabled: true, limit: 1 }); const before = c.store.manifest(c.m.id)!; c.store.close();
        let store = new Store(path); assert.deepEqual(store.manifest(c.m.id), before);
        assert.equal(new PassengerPlugin(store, false).desired().mask, 1);
        // Simula o banco de uma versão anterior à etapa de embarque.
        store.db.exec('DROP TABLE boarding'); const m = store.get(c.m.id); m.runtime.tookOff = true; m.status = 'in_progress'; store.save(m); store.close();
        store = new Store(path); const migrated = store.manifest(c.m.id)!;
        assert.equal(migrated.legacy, true); assert.equal(migrated.required, false); assert.equal(migrated.status, 'boarded');
        const engine = new Engine(store); engine.resume({ ...c.t, at: c.t.at + 1000, onGround: false }, true, c.t.at + 1000);
        assert.equal(store.active()!.runtime.needsResume, false);
        assert.equal(store.balance(), 500000); store.close();
    } finally { rmSync(dir, { recursive: true }); }
});
function hello(store: Store, status = 'waiting', overrides: Record<number, string> = {}) {
    const d = new PassengerPlugin(store, false).desired();
    const p = ['HELLO', '1', 'abcdef1234567890', d.career, String(d.revision), d.mission ? Buffer.from(d.mission).toString('hex') : '-', aircraftProfile.id, Buffer.from(aircraftProfile.path).toString('hex'), aircraftProfile.hash, String(d.visualMask), status];
    for (const [i, value] of Object.entries(overrides)) p[Number(i)] = value;
    return Buffer.from(p.join(' '));
}
test('plugin só confirma ACK da revisão e aeronave corretas; ressincroniza sem duplicar embarque', () => {
    const c = setup(); c.boarding.board(c.t, true, c.t.at); c.store.setVisualConfig({ enabled: true, limit: 1 });
    const plugin = new PassengerPlugin(c.store, false);
    assert.equal(plugin.view(c.t, 1000000).status, 'disconnected');
    const response = plugin.handle(hello(c.store), '127.0.0.1', 1000000);
    assert.ok(response?.startsWith('STATE 1 ')); assert.equal(plugin.view(c.t, 1000000).status, 'syncing');
    plugin.handle(hello(c.store, 'confirmed'), '127.0.0.1', 1000000);
    assert.equal(plugin.view(c.t, 1000000).status, 'confirmed');
    assert.deepEqual(plugin.view(c.t, 1000000).renderedSeats, ['front-right']);
    const rev = c.store.visualConfig().revision; plugin.handle(hello(c.store, 'confirmed'), '127.0.0.1', 1000000);
    assert.equal(c.store.visualConfig().revision, rev);
    assert.equal(plugin.view(c.t, 1004000).status, 'disconnected');
    // Plugin reiniciado anuncia zero instâncias/revisão; recebe snapshot completo.
    assert.ok(plugin.handle(hello(c.store, 'waiting', { 3: '-', 4: '0', 5: '-', 9: '0' }), '127.0.0.1', 1005000));
    assert.equal(plugin.view(c.t, 1005000).status, 'syncing');
    assert.equal(plugin.view({ ...c.t, aircraftPath: 'Aircraft/SR22/SR22.acf' }, 1005000).status, 'incompatible');
    plugin.handle(hello(c.store, 'incompatible', { 7: Buffer.from('Aircraft/Other.acf').toString('hex') }), '127.0.0.1', 1005000);
    assert.equal(plugin.view(c.t, 1005000).status, 'incompatible');
    assert.equal(plugin.handle(hello(c.store), '192.168.1.10'), null);
    assert.equal(plugin.handle(Buffer.from('HELLO 99 nope'), '127.0.0.1'), null);
    assert.equal(plugin.handle(hello(c.store, 'confirmed', { 9: '8' }), '127.0.0.1'), null);
    c.store.close();
});
test('objeto próprio tem cabeçalho OBJ8, índices válidos, escala humana sentada e textura licenciada', () => {
    const lines = readFileSync('plugin/assets/seated-passenger.obj', 'utf8').split('\n');
    assert.deepEqual(lines.slice(0, 3), ['A', '800', 'OBJ']);
    const vertices = lines.filter(l => l.startsWith('VT ')).map(l => l.split(/\s+/).slice(1).map(Number));
    const indices: number[] = [];
    for (const l of lines) {
        if (l.startsWith('IDX10 ')) { const row = l.split(/\s+/).slice(1).map(Number); assert.equal(row.length, 10); indices.push(...row); }
        else if (l.startsWith('IDX ')) { const row = l.split(/\s+/).slice(1).map(Number); assert.equal(row.length, 1); indices.push(...row); }
    }
    assert.ok(vertices.length > 100); assert.ok(vertices.every(v => v.length === 8 && v.every(Number.isFinite)));
    assert.ok(indices.every(i => Number.isInteger(i) && i >= 0 && i < vertices.length)); assert.equal(indices.length % 3, 0);
    assert.ok(Math.max(...vertices.map(v => v[1])) > .7); assert.ok(Math.min(...vertices.map(v => v[1])) < -.35);
    assert.match(readFileSync('plugin/assets/LICENSE.txt', 'utf8'), /CC0-1.0/);
    const png = readFileSync('plugin/assets/passenger-palette.png'); assert.equal(png.subarray(1, 4).toString(), 'PNG');
});
