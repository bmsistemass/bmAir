import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { initialDemo, flight } from '../server/demo.js';
import { readCareer, saveCareer } from '../server/career.js';
import { selectedAircraft, saveAircraft } from '../server/fleet.js';
import { settingsSchema } from '../server/config.js';
import { aircraftCatalog, type AircraftModel } from '../shared/operations.js';
import { pilotRanks } from '../shared/career.js';
import { money } from '../shared/model.js';
import { createApp } from '../server/app.js';
import { AircraftMarket, FleetPanel, OperationsPanel } from '../client/operations-panel.js';

for (const model of Object.keys(aircraftCatalog) as AircraftModel[]) {
    test(`aluguel ${model}: nível, preço, perfil, identidade e cobrança proporcional na conclusão e cancelamento`, () => {
        const spec = aircraftCatalog[model];
        for (const cancel of [false, true]) {
            const store = new Store(':memory:');
            try {
                store.chooseBase('SNIG');
                const xp = pilotRanks.find(rank => rank.level === spec.level)!.xp;
                if (xp > 0) {
                    saveCareer(store.db, { ...readCareer(store.db), xp: xp - 1 });
                    const before = store.balance();
                    assert.throws(() => store.fleetAction('rent', model), /nível/);
                    assert.equal(store.balance(), before);
                    assert.equal(store.operations().fleet.aircraft.length, 1);
                }
                saveCareer(store.db, { ...readCareer(store.db), xp });
                const before = store.balance();
                store.fleetAction('rent', model);
                const aircraft = store.operations().fleet.aircraft.find(a => a.ownership === 'rented')!;
                assert.equal(store.balance(), before - spec.rentalFeeCents);
                assert.deepEqual(aircraft.rentalTerms, { feeCents: spec.rentalFeeCents, hourlyCents: spec.rentalHourlyCents, minimumDailyHours: 3 });
                store.fleetAction('select', aircraft.id);
                assert.deepEqual(settingsSchema.parse(store.settings()), store.settings());
                const engine = new Engine(store);
                engine.accept('CE-002');
                const mission = store.active()!, telemetry = initialDemo(mission);
                assert.ok(telemetry.aircraftPath!.endsWith(spec.pathSuffix));
                assert.ok(flight(mission).next().value!.t.aircraftPath!.endsWith(spec.pathSuffix));
                assert.throws(() => engine.start({ ...telemetry, aircraftPath: 'Aircraft/Outro.acf' }, true, telemetry.at), /Carregue/);
                engine.start(telemetry, true, telemetry.at);
                const started = store.active()!;
                Object.assign(started.runtime, { tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
                store.settle(started, cancel);
                const rental = store.ledger().filter(entry => entry.kind === 'rental');
                assert.equal(rental.length, 1);
                assert.equal(rental[0].amountCents, -Math.round(spec.rentalHourlyCents / 2));
                assert.equal(store.ledger().filter(entry => entry.kind === 'rental_fee').length, 1);
                const balance = store.balance();
                assert.equal(store.settle(store.get(mission.id), cancel), false);
                assert.equal(store.balance(), balance);
            } finally { store.close(); }
        }
    });
}

test('tarifa histórica do exemplar persiste após reiniciar e vale nos novos contratos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-rental-terms-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        store.chooseBase('SNIG');
        saveCareer(store.db, { ...readCareer(store.db), xp: 100 });
        store.fleetAction('rent', 'sr22');
        const aircraft = store.operations().fleet.aircraft.find(a => a.ownership === 'rented')!;
        // Simular tarifa contratada em uma versão anterior do catálogo.
        aircraft.rentalTerms = { feeCents: 110000, hourlyCents: 12345 };
        saveAircraft(store.db, aircraft);
        store.fleetAction('select', aircraft.id);
        const ledger = store.ledger();
        store.close(); store = new Store(path);
        assert.deepEqual(selectedAircraft(store.db).rentalTerms, aircraft.rentalTerms);
        assert.deepEqual(store.ledger(), ledger);
        new Engine(store).accept('CE-002');
        const mission = store.active()!;
        assert.equal(mission.fleet!.rentalHourlyCents, 12345);
        mission.runtime.airSeconds = 900;
        store.settle(mission, true);
        assert.equal(store.ledger().find(entry => entry.kind === 'rental')!.amountCents, -3086);
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('migração de aluguel antigo fixa tarifa sem nova cobrança nem alteração da frota própria', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-rental-migration-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        store.chooseBase('SBFZ'); store.fleetAction('rent', 'c172');
        const fleet = store.operations().fleet.aircraft, aircraft = fleet.find(a => a.ownership === 'rented')!;
        delete aircraft.rentalTerms; saveAircraft(store.db, aircraft);
        const ledger = store.ledger();
        store.close(); store = new Store(path);
        const migrated = store.operations().fleet.aircraft;
        assert.deepEqual(migrated.find(a => a.id === 'starter-c172'), fleet[0]);
        assert.deepEqual(migrated.find(a => a.id === aircraft.id), { ...aircraft, rentalTerms: { feeCents: 60000, hourlyCents: 6500 } });
        assert.deepEqual(store.ledger(), ledger);
        store.close(); store = new Store(path);
        assert.deepEqual(store.operations().fleet.aircraft, migrated);
        assert.deepEqual(store.ledger(), ledger);
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('mercado exibe todos os aluguéis, custos completos, requisitos e tarifa contratada na frota', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-rental-ui-')), app = createApp(dir, { pluginTransport: false, aircraftRoot: null });
    try {
        const render = () => renderToStaticMarkup(React.createElement(AircraftMarket, { state: app.state('demo'), busy: false, act: async () => true, rentalOnly: true }));
        assert.match(render(), /Defina sua base/);
        app.stores.demo.chooseBase('SBFZ');
        const html = render();
        assert.equal((html.match(/<article /g) ?? []).length, Object.keys(aircraftCatalog).length);
        assert.doesNotMatch(html, /Comprar<\/button>|NaN|undefined|Infinity/);
        assert.match(html, /Disponível a partir do nível 4/);
        for (const spec of Object.values(aircraftCatalog)) {
            assert.ok(html.includes(money(spec.rentalFeeCents)));
            assert.ok(html.includes(money(spec.rentalHourlyCents)));
            assert.ok(html.includes(money(spec.rentalFeeCents + spec.rentalHourlyCents * 3 + spec.profile.hourlyCost * 100)));
        }
        const state = app.state('demo');
        state.balanceCents = 0;
        const poor = renderToStaticMarkup(React.createElement(AircraftMarket, { state, busy: false, act: async () => true, rentalOnly: true }));
        assert.match(poor, /Faltam/);
        assert.equal((poor.match(/disabled=""/g) ?? []).length, Object.keys(aircraftCatalog).length);
        state.connection.connected = true;
        state.telemetry = { ...initialDemo(null), speedMps: 5 };
        assert.match(renderToStaticMarkup(React.createElement(AircraftMarket, { state, busy: false, act: async () => true })), /Pare a aeronave no solo/);
        app.stores.demo.fleetAction('rent', 'c172g1000');
        const aircraft = app.stores.demo.operations().fleet.aircraft.find(a => a.ownership === 'rented')!;
        aircraft.rentalTerms!.hourlyCents = 12345; saveAircraft(app.stores.demo.db, aircraft);
        const props = { state: app.state('demo'), busy: false, act: async () => true, goToFlight: () => {} };
        assert.match(renderToStaticMarkup(React.createElement(OperationsPanel, props)), /Aluguel de aeronaves/);
        assert.ok(renderToStaticMarkup(React.createElement(FleetPanel, props)).includes(money(12345)));
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});
