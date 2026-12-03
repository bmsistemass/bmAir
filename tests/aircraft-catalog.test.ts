import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { discoverAircraft, parseAircraft } from '../server/aircraft-catalog.js';
import { Store, loadError, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { PassengerPlugin } from '../server/passenger-plugin.js';
import { createApp } from '../server/app.js';
import { readCareer, saveCareer } from '../server/career.js';
import { selectedAircraft } from '../server/fleet.js';
import { defaults } from '../shared/model.js';
import { aircraftCatalog, matchesAircraft } from '../shared/operations.js';
import { maxMissionPassengers, roster } from '../shared/passengers.js';
import { settingsSchema } from '../server/config.js';
import { AircraftMarket, FleetPanel } from '../client/operations-panel.js';
import { FlightAircraft } from '../client/flight-costs.js';
import { Cockpit } from '../server/cockpit.js';

const acf = (name = 'Beechcraft Bonanza A36', icao = 'BE36') => `I
1200
ACF
P acf/_name ${name}
P acf/_ICAO ${icao}
P acf/_m_empty 2400
P acf/_m_max 5500
P acf/_m_fuel_max_tot 440
P acf/_Vne_kts 204
`;
function fixture() {
    const root = mkdtempSync(join(tmpdir(), 'bm-aircraft-'));
    const put = (path: string, contents: string) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), contents); };
    put('Aircraft/Mods/Bonanza/MP_A36.acf', acf());
    put('Aircraft/Mods/Bonanza/MP_A36_TN.acf', acf('Beechcraft Bonanza A36 Turbo Normalized'));
    put('Aircraft/Other variant/MP_A36_TN.acf', acf('Other Bonanza'));
    put('Aircraft/King Air/C90B.acf', acf('Beechcraft King Air', 'BE9L'));
    put('Aircraft/Unknown/custom.acf', acf('Custom plane', 'XXXX'));
    put('Aircraft/Broken/bad.acf', 'P acf/_m_max NaN');
    return root;
}

test('descoberta inclui addons, variantes e nomes ACF repetidos; converte libras e reserva o piloto', () => {
    const root = fixture();
    try {
        const catalog = discoverAircraft(root), specs = Object.values(catalog);
        assert.equal(specs.length, 5);
        assert.equal(new Set(specs.map(s => s.installedPath)).size, 5);
        assert.ok(specs.some(s => s.name === 'Beechcraft Bonanza A36'));
        assert.ok(specs.some(s => s.name.includes('Turbo Normalized')));
        const bonanza = catalog.bonanza36;
        assert.equal(bonanza.profile.emptyKg, 1088.62);
        assert.equal(bonanza.profile.maxFuelKg, 199.58);
        assert.equal(bonanza.profile.seats, 6);
        assert.equal(specs.find(s => s.name === 'Beechcraft King Air')!.profile.seats, 7);
        assert.equal(specs.find(s => s.name === 'Custom plane')!.profile.seats, 1);
        for (const spec of specs) assert.ok(settingsSchema.safeParse({ ...defaults, ...spec.profile }).success, spec.name);
        assert.equal(matchesAircraft('Aircraft/Mods/Bonanza/MP_A36_TN.acf', bonanza), false);
        assert.equal(matchesAircraft('C:\\X-Plane 12\\Aircraft\\Mods\\Bonanza\\MP_A36.acf', bonanza), true);
        assert.equal(parseAircraft('P acf/_m_empty 0', 'Aircraft/bad.acf'), null);
        assert.deepEqual(discoverAircraft(join(root, 'missing')), {});
    } finally { rmSync(root, { recursive: true }); }
});

test('catálogo chega ao tablet e cockpit; aquisição e histórico sobrevivem sem a instalação', () => {
    const root = fixture(), dir = mkdtempSync(join(tmpdir(), 'bm-aircraft-app-'));
    const app = createApp(dir, { aircraftRoot: root, pluginTransport: false });
    let reopened: Store | undefined;
    try {
        const store = app.stores.career;
        const [model, spec] = Object.entries(store.operations().aircraftCatalog!).find(([,s]) => s.name.includes('Turbo Normalized'))!;
        store.chooseBase('SBFZ');
        store.configure({ ...store.settings(), initialBalance: 1000000 });
        saveCareer(store.db, { ...readCareer(store.db), xp: 1000 });
        let state = app.state('career');
        const market = renderToStaticMarkup(React.createElement(AircraftMarket, { state, busy: false, act: async () => true }));
        assert.match(market, /Bonanza A36 Turbo Normalized/);
        assert.match(market, /Buscar aeronave/);
        const cockpit = new Cockpit();
        const first = cockpit.view(state, new URLSearchParams('tab=frota'));
        const pages = Array.from({length:first.pages}, (_,page) => cockpit.view(state, new URLSearchParams(`tab=frota&page=${page}`)));
        assert.ok(JSON.stringify(pages).includes(spec.name));
        store.fleetAction('rent', model);
        const rented = store.operations().fleet.aircraft.find(a => a.model === model)!;
        store.fleetAction('select', rented.id);
        new Engine(store).accept('CE-001');
        const mission = store.active()!;
        assert.equal(mission.fleet!.spec!.installedPath, spec.installedPath);
        assert.match(renderToStaticMarkup(React.createElement(FlightAircraft, { mission })), /Turbo Normalized/);
        state = app.state('career');
        assert.match(renderToStaticMarkup(React.createElement(FleetPanel, { state, busy: false, act: async () => true, goToFlight: () => {} })), /Turbo Normalized/);
        app.close();
        reopened = new Store(join(dir, 'career.sqlite'));
        assert.equal(reopened.operations().aircraftCatalog![model].name, spec.name);
        assert.deepEqual(selectedAircraft(reopened.db).spec, spec);
        assert.equal(reopened.active()!.fleet!.spec!.name, spec.name);
    } finally { if (app.stores.career.db.isOpen) app.close(); reopened?.close(); rmSync(root, { recursive: true }); rmSync(dir, { recursive: true }); }
});

test('seis passageiros: geração, aceite, manifesto, embarque, voo, desembarque e persistência', () => {
    const root = fixture(), dir = mkdtempSync(join(tmpdir(), 'bm-six-')), path = join(dir, 'career.sqlite');
    let store = new Store(path, discoverAircraft(root));
    try {
        const [model] = Object.entries(store.operations().aircraftCatalog!).find(([,s]) => s.name === 'Beechcraft King Air')!;
        store.configure({ ...store.settings(), initialBalance: 1000000 });
        store.chooseBase('SBFZ');
        saveCareer(store.db, { ...readCareer(store.db), xp: 1000 });
        store.fleetAction('rent', model);
        store.fleetAction('select', store.operations().fleet.aircraft.find(a => a.model === model)!.id);
        const clock = { at: Date.now(), basis: 'demo' as const };
        store.refreshContracts(clock, clock.at, true);
        const offer = store.missions().find(m => m.status === 'available' && m.passengers === 6)!;
        assert.ok(offer, 'oferta para seis passageiros');
        store.observeLocation(offer.origin.code);
        store.observeRentalClock(clock);
        store.addFlightSeconds(60);
        assert.ok(store.ledger().some(entry => entry.kind === 'rental_minimum' && entry.description.includes('King Air')));
        assert.ok(store.ledger().some(entry => entry.kind === 'rental_freeflight' && entry.description.includes('King Air')));
        assert.ok(store.operations(clock.at, clock).journeyOffers.some(offer => offer.type === 'passengers' && offer.quantity === 6));
        const engine = new Engine(store), boarding = new Boarding(store);
        engine.accept(offer.id, clock.at, clock);
        const mission = store.active()!;
        assert.equal(mission.loadKg, 6 * (defaults.passengerKg + defaults.baggageKg));
        assert.equal(new Set(store.manifest(mission.id)!.passengers.map(p => p.seat)).size, 6);
        assert.equal(loadError({ ...mission, passengers: 7 }, { ...store.settings(), seats: 20 }), 'Sem assentos suficientes, considerando o piloto.');
        const overweight = { ...store.settings(), maxTakeoffKg: 1400 };
        assert.match(loadError(mission, overweight)!, /Peso planejado/);
        assert.throws(() => roster({ ...mission, passengers: 7 }), /Quantidade inválida/);
        const aircraftPath = mission.fleet!.spec!.installedPath!;
        const telemetry = { at: clock.at, lat: mission.origin.lat, lon: mission.origin.lon, onGround: true, speedMps: 0, paused: false, replay: false, fuelKg: mission.rules!.plannedFuelKg, aircraftPath };
        boarding.board(telemetry, true, telemetry.at);
        const plugin = new PassengerPlugin(store, false);
        store.setVisualConfig({ enabled: true, limit: 3 });
        assert.equal(plugin.desired().mask, 0);
        assert.equal(plugin.view(telemetry).status, 'incompatible');
        assert.throws(() => engine.start({ ...telemetry, aircraftPath: 'Aircraft/Other/C90B.acf' }, true, telemetry.at), /Carregue/);
        engine.start(telemetry, true, telemetry.at);
        const started = store.active()!;
        Object.assign(started.runtime, { tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
        store.settle(started);
        boarding.disembark({ ...telemetry, lat: mission.destination.lat, lon: mission.destination.lon }, true, telemetry.at);
        assert.equal(store.manifest(mission.id)!.status, 'disembarked');
        const ledger = store.ledger();
        store.close(); store = new Store(path);
        assert.equal(store.manifest(mission.id)!.passengers.length, 6);
        assert.equal(store.get(mission.id).status, 'completed');
        assert.deepEqual(store.ledger(), ledger);
        assert.equal(maxMissionPassengers, 6);
        assert.equal(settingsSchema.safeParse({ ...defaults, seats: 7 }).success, true);
        assert.equal(settingsSchema.safeParse({ ...defaults, seats: 8 }).success, false);
        const small = { ...defaults, seats: 4 };
        assert.match(loadError(quote({ ...offer, passengers: 6 }, small), small)!, /assentos/);
        assert.equal(aircraftCatalog.bonanza36.profile.seats, 6);
        const journeyOffer = store.operations(clock.at, clock).journeyOffers.find(offer => offer.type === 'passengers' && offer.quantity === 6)!;
        store.startJourney(journeyOffer.id, clock.at, clock);
        assert.equal(store.manifest(store.active()!.id)!.passengers.length, 6);
    } finally { if (store.db.isOpen) store.close(); rmSync(root, { recursive: true }); rmSync(dir, { recursive: true }); }
});
