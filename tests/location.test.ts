import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { FlightClock } from '../server/flight-clock.js';
import { flight, initialDemo } from '../server/demo.js';
import { selectedAircraft, fleetAircraft } from '../server/fleet.js';
import { readCareer, saveCareer } from '../server/career.js';
import { airports } from '../shared/airports.js';
import type { Telemetry } from '../shared/model.js';

const sample = (at: number, code = 'SBAC', patch: Partial<Telemetry> = {}): Telemetry => ({
    ...initialDemo(null, at), ...airports.find(a => a.code === code)!, ...patch,
});
function park(engine: Engine, start: number, seconds = 15, code = 'SBAC') {
    for (let i = 0; i <= seconds; i++) engine.ingest(sample(start + i * 1000, code), true, start + i * 1000);
}

test('após missão concluída, voo livre muda carreira e aeronave e libera contratos do novo aeroporto', () => {
    const store = new Store(':memory:'), engine = new Engine(store), clock = new FlightClock(store);
    try {
        store.chooseBase('SNIG');
        engine.accept('CE-002');
        const m = store.active()!, start = initialDemo(m, 1000000);
        engine.start(start, true, start.at);
        let at = start.at;
        for (const f of flight(m, 'normal', at + 1000)) {
            at = f.t.at;
            clock.ingest(f.t, f.connected, at);
            engine.ingest(f.t, f.connected, at);
        }
        assert.equal(store.get(m.id).status, 'completed');
        assert.equal(store.career().locationAirportCode, 'SBJU');
        const ledger = store.ledger(), missions = store.missions(), profile = store.career(), seconds = store.flightSeconds();
        for (const f of flight({ ...m, origin: m.destination, destination: m.origin }, 'normal', at + 1000)) {
            at = f.t.at;
            clock.ingest(f.t, f.connected, at);
            engine.ingest(f.t, f.connected, at);
        }
        assert.equal(store.career().locationAirportCode, 'SNIG');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SNIG');
        assert.equal(store.career().baseAirportCode, 'SNIG');
        assert.equal(store.career().xp, profile.xp);
        assert.equal(store.career().reputation, profile.reputation);
        assert.deepEqual(store.ledger(), ledger);
        assert.deepEqual(store.missions(), missions);
        assert.ok(store.flightSeconds() > seconds);
        engine.accept('CE-005');
        assert.equal(store.active()!.origin.code, 'SNIG');
    } finally { store.close(); }
});

test('localização exige 15 segundos contínuos e ignora amostras duplicadas ou fora de ordem', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SBFZ');
        park(engine, 1000000, 14);
        for (let i = 0; i < 20; i++) engine.ingest(sample(1014000), true, 1014000);
        engine.ingest(sample(1013500), true, 1014000);
        assert.equal(store.career().locationAirportCode, 'SBFZ');
        engine.ingest(sample(1015000), true, 1015000);
        assert.equal(store.career().locationAirportCode, 'SBAC');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SBAC');
    } finally { store.close(); }
});

test('interrupções, movimento, dados inválidos e troca de aeroporto reiniciam estacionamento livre', () => {
    const interruptions = [
        'pause', 'replay', 'disconnect', 'stale', 'gap', 'suspend', 'air', 'taxi', 'outside', 'airport', 'missing', 'model',
    ] as const;
    for (const kind of interruptions) {
        const store = new Store(':memory:'), engine = new Engine(store);
        try {
            store.chooseBase('SBFZ');
            park(engine, 1000000, 14);
            const patch: Partial<Telemetry> = kind === 'pause' ? { paused: true }
                : kind === 'replay' ? { replay: true } : kind === 'air' ? { onGround: false }
                : kind === 'taxi' ? { speedMps: 2 / 1.943844492 } : kind === 'outside' ? { lat: 0, lon: 0 }
                : kind === 'missing' ? { speedMps: null } : kind === 'model' ? { aircraftPath: 'Aircraft/Baron_58.acf' } : {};
            if (kind === 'suspend') engine.suspend();
            else if (kind !== 'gap') {
                engine.ingest(sample(kind === 'stale' ? 1005000 : 1015000, kind === 'airport' ? 'SNIG' : 'SBAC', patch), kind !== 'disconnect', 1015000);
            }
            const restart = kind === 'gap' ? 1030000 : 1016000;
            park(engine, restart, 14);
            assert.equal(store.career().locationAirportCode, 'SBFZ', kind);
            engine.ingest(sample(restart + 15000), true, restart + 15000);
            assert.equal(store.career().locationAirportCode, 'SBAC', kind);
        } finally { store.close(); }
    }
});

test('base ativa é necessária e localização desconhecida pode ser recuperada automaticamente', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        park(engine, 1000000);
        assert.equal(store.career().locationAirportCode, null);
        assert.equal(selectedAircraft(store.db).locationAirportCode, null);
        store.chooseBase('SBFZ');
        engine.accept('CE-001');
        const m = store.active()!;
        m.runtime.started = true;
        store.settle(m, true);
        assert.equal(store.career().locationAirportCode, null);
        park(engine, 2000000);
        assert.equal(store.career().locationAirportCode, 'SBAC');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SBAC');
    } finally { store.close(); }
});

test('missões ativas, passageiros pendentes e sequências impedem sincronização livre', () => {
    for (const kind of ['mission', 'boarded', 'removal_pending', 'journey'] as const) {
        const store = new Store(':memory:'), engine = new Engine(store);
        try {
            store.chooseBase('SBFZ');
            if (kind === 'journey') {
                saveCareer(store.db, { ...readCareer(store.db), xp: 650, reputation: 90 });
                store.startJourney(store.operations().journeyOffers.find(o => o.type === 'cargo')!.id);
            } else engine.accept('CE-001');
            if (kind !== 'mission') {
                const m = store.active()!;
                Object.assign(m.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
                store.settle(m);
                if (kind !== 'journey') {
                    const manifest = store.manifest(m.id)!;
                    manifest.status = kind;
                    store.saveManifest(manifest);
                }
            }
            const profile = store.career(), fleet = selectedAircraft(store.db);
            park(engine, 1000000, 30);
            assert.deepEqual(store.career(), profile, kind);
            assert.deepEqual(selectedAircraft(store.db), fleet, kind);
        } finally { store.close(); }
    }
});

test('sincronização move somente o exemplar selecionado e exige sua identificação', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SBFZ');
        store.fleetAction('rent', 'c172');
        const rented = fleetAircraft(store.db).find(a => a.ownership === 'rented')!;
        park(engine, 1000000, 14);
        store.fleetAction('select', rented.id);
        park(engine, 1015000, 14);
        assert.equal(store.career().locationAirportCode, 'SBFZ');
        engine.ingest(sample(1030000), true, 1030000);
        assert.equal(store.career().locationAirportCode, 'SBAC');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SBAC');
        assert.equal(fleetAircraft(store.db).find(a => a.id === 'starter-c172')!.locationAirportCode, 'SBFZ');
        for (let i = 0; i <= 20; i++) engine.ingest(sample(1040000 + i * 1000, 'SNIG', { aircraftPath: null }), true, 1040000 + i * 1000);
        assert.equal(store.career().locationAirportCode, 'SBAC');
    } finally { store.close(); }
});

test('reinício recomeça estacionamento e recupera posição atual sem precisar observar o voo anterior', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-location-')), path = join(dir, 'career.sqlite');
    let store = new Store(path), engine = new Engine(store);
    try {
        store.chooseBase('SBFZ');
        park(engine, 1000000, 14);
        store.close();
        store = new Store(path); engine = new Engine(store);
        park(engine, 2000000, 14);
        assert.equal(store.career().locationAirportCode, 'SBFZ');
        engine.ingest(sample(2015000), true, 2015000);
        assert.equal(store.career().locationAirportCode, 'SBAC');
        store.close();
        store = new Store(path);
        assert.equal(store.career().locationAirportCode, 'SBAC');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SBAC');
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('falha na gravação da frota reverte também a localização da carreira', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SBFZ');
        store.db.exec("CREATE TRIGGER fail_location BEFORE UPDATE ON fleet_aircraft BEGIN SELECT RAISE(ABORT,'frota indisponivel'); END");
        park(engine, 1000000, 14);
        assert.throws(() => engine.ingest(sample(1015000), true, 1015000), /frota indisponivel/);
        assert.equal(store.career().locationAirportCode, 'SBFZ');
        assert.equal(selectedAircraft(store.db).locationAirportCode, 'SBFZ');
    } finally { store.close(); }
});
