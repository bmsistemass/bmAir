import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { PassengerPlugin } from '../server/passenger-plugin.js';
import { readCareer, saveCareer } from '../server/career.js';
import { aircraftCatalog } from '../shared/operations.js';
import { visualAircraftProfiles, visualProfileForPath, type VisualAircraftProfile } from '../shared/passengers.js';

function prepare(profile: VisualAircraftProfile, path = ':memory:') {
    const model = profile.id;
    const store = new Store(path, { [model]: { ...aircraftCatalog.bonanza36, name: profile.id,
        installedPath: profile.path, pathSuffix: '/' + profile.path } });
    store.chooseBase('SBFZ');
    saveCareer(store.db, { ...readCareer(store.db), xp: 100 });
    store.fleetAction('rent', model);
    const aircraft = store.operations().fleet.aircraft.find(a => a.model === model)!;
    store.fleetAction('select', aircraft.id);
    store.configure({ ...store.settings(), plannedFuelKg: 20, baggageKg: 0 });
    const offer = store.get('CE-001'); offer.passengers = 5; store.save(offer);
    new Engine(store).accept(offer.id);
    const mission = store.active()!;
    const telemetry = { at: 1000000, lat: mission.origin.lat, lon: mission.origin.lon, onGround: true,
        speedMps: 0, paused: false, replay: false, fuelKg: 20, aircraftPath: profile.path };
    new Boarding(store).board(telemetry, true, telemetry.at);
    store.setVisualConfig({ enabled: true, limit: 5 });
    return { store, telemetry, mission };
}

function hello(plugin: PassengerPlugin, profile: VisualAircraftProfile, mask = plugin.desired().visualMask, status = 'confirmed', overrides: Record<number, string> = {}) {
    const d = plugin.desired();
    const parts = ['HELLO', '1', 'abcdef1234567890', d.career, String(d.revision),
        Buffer.from(d.mission).toString('hex') || '-', profile.id,
        Buffer.from(profile.path).toString('hex'), profile.hash, String(mask), status];
    for (const [index, value] of Object.entries(overrides)) parts[Number(index)] = value;
    return Buffer.from(parts.join(' '));
}

for (const profile of visualAircraftProfiles.filter(profile => profile.id.startsWith('bonanza-'))) {
    test(`3D ${profile.id}: cinco assentos, ACK, limites, desembarque e isolamento de perfil`, () => {
        const { store, telemetry, mission } = prepare(profile), plugin = new PassengerPlugin(store, false);
        try {
            assert.equal(plugin.desired().mask, 31);
            assert.equal(plugin.desired().profile!.id, profile.id);
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'disconnected');
            const response = plugin.handle(hello(plugin, profile, 0, 'waiting'), '127.0.0.1', telemetry.at)!.split(' ');
            assert.equal(response[6], profile.id);
            assert.equal(Buffer.from(response[7], 'hex').toString(), profile.path);
            assert.equal(response[8], profile.hash);
            assert.equal(response[9], '31');
            assert.equal(response[11], '5');
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'syncing');
            plugin.handle(hello(plugin, profile), '127.0.0.1', telemetry.at);
            const view = plugin.view(telemetry, telemetry.at);
            assert.equal(view.status, 'confirmed');
            assert.equal(view.maxPassengers, 5);
            assert.deepEqual(view.renderedSeats, ['front-right', 'rear-left', 'rear-right', 'aft-left', 'aft-right']);
            assert.equal(plugin.handle(hello(plugin, profile, 32), '127.0.0.1'), null);
            assert.equal(plugin.handle(hello(plugin, profile), '192.168.1.10'), null);
            const other = visualAircraftProfiles.find(candidate => candidate.id.startsWith('bonanza-') && candidate.id !== profile.id)!;
            plugin.handle(hello(plugin, other), '127.0.0.1', telemetry.at);
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'incompatible');
            plugin.handle(hello(plugin, profile, 31, 'confirmed', { 8: '0'.repeat(64) }), '127.0.0.1', telemetry.at);
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'incompatible');
            store.setVisualConfig({ enabled: true, limit: 3 });
            assert.equal(plugin.desired().mask, 31);
            assert.equal(plugin.desired().visualMask, 7);
            plugin.handle(hello(plugin, profile), '127.0.0.1', telemetry.at);
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'confirmed');
            assert.equal(plugin.view(telemetry, telemetry.at).renderedSeats.length, 3);
            store.setVisualConfig({ enabled: true, limit: 1 });
            assert.equal(plugin.desired().visualMask, 1);
            store.setVisualConfig({ enabled: true, limit: 5 });
            const updated = store.active()!;
            Object.assign(updated.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
            store.settle(updated);
            assert.equal(plugin.desired().mask, 31);
            new Boarding(store).disembark({ ...telemetry, lat: mission.destination.lat, lon: mission.destination.lon }, true, telemetry.at);
            assert.equal(plugin.desired().mask, 0);
            plugin.handle(hello(plugin, profile), '127.0.0.1', telemetry.at);
            assert.equal(plugin.view(telemetry, telemetry.at).status, 'confirmed');
            assert.deepEqual(plugin.view(telemetry, telemetry.at).renderedSeats, []);
        } finally { plugin.close(); store.close(); }
    });
}

test('limite visual de cinco persiste; C172 mantém três assentos e variantes desconhecidas são recusadas', () => {
    const profile = visualAircraftProfiles.find(profile => profile.id === 'bonanza-a36')!;
    const dir = mkdtempSync(join(tmpdir(), 'bm-bonanza-3d-')), path = join(dir, 'career.sqlite');
    const setup = prepare(profile, path);
    setup.store.close();
    const store = new Store(path), plugin = new PassengerPlugin(store, false);
    try {
        assert.equal(store.visualConfig().limit, 5);
        assert.equal(plugin.desired().visualMask, 31);
        assert.equal(visualProfileForPath('C:\\X-Plane 12\\' + profile.path.replaceAll('/', '\\'))?.id, profile.id);
        assert.equal(visualProfileForPath('Aircraft/Other/MP_A36.acf'), null);
        assert.equal(plugin.view({ ...setup.telemetry, aircraftPath: 'Aircraft/Other/MP_A36.acf' }).status, 'incompatible');
    } finally { plugin.close(); store.close(); rmSync(dir, { recursive: true }); }
    const c172 = new Store(':memory:'), c172Plugin = new PassengerPlugin(c172, false);
    try {
        c172.setVisualConfig({ enabled: true, limit: 5 });
        assert.equal(c172Plugin.desired().limit, 3);
        assert.equal(c172Plugin.desired().profile!.seats.length, 3);
    } finally { c172Plugin.close(); c172.close(); }
});
