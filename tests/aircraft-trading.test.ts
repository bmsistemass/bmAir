import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { selectedAircraft, saveAircraft } from '../server/fleet.js';
import { readCareer, saveCareer } from '../server/career.js';
import { aircraftCatalog, aircraftSalePrice } from '../shared/operations.js';
import { money } from '../shared/model.js';
import { createApp } from '../server/app.js';
import { AircraftMarket, FleetPanel } from '../client/operations-panel.js';

const snapshot = (store: Store) => ({ fleet: store.operations().fleet, settings: store.settings(), career: store.career(), ledger: store.ledger() });

test('troca usa a venda do C172 inicial para comprar e selecionar a nova; persiste sem recriar o exemplar vendido', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-aircraft-trade-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        store.configure({ ...store.settings(), initialBalance: 19000, perKm: 7 });
        store.chooseBase('SBFZ');
        store.addFlightSeconds(3600);
        assert.equal(aircraftSalePrice(selectedAircraft(store.db)), 3600000);
        assert.throws(() => store.fleetAction('buy', 'c172g1000'), /Saldo/);
        store.fleetAction('trade', 'c172g1000', 'starter-c172');
        const selected = selectedAircraft(store.db);
        assert.equal(selected.model, 'c172g1000');
        assert.equal(selected.ownership, 'owned');
        assert.equal(selected.locationAirportCode, 'SBFZ');
        assert.equal(selected.totalSeconds, 0);
        assert.equal(selected.serviceSeconds, 0);
        assert.equal(store.balance(), 0);
        assert.equal(store.flightSeconds(), 3600);
        assert.equal(store.settings().hourlyCost, aircraftCatalog.c172g1000.profile.hourlyCost);
        assert.equal(store.settings().perKm, 7);
        assert.equal(store.ledger().filter(l => l.kind === 'aircraft_sale')[0].amountCents, 3600000);
        assert.equal(store.ledger().filter(l => l.kind === 'aircraft_purchase')[0].amountCents, -5500000);
        const saved = snapshot(store);
        assert.throws(() => store.fleetAction('trade', 'c172g1000', 'starter-c172'), /mudou/);
        assert.deepEqual(snapshot(store), saved);
        store.close(); store = new Store(path);
        assert.deepEqual(snapshot(store), saved);
        assert.deepEqual(store.operations().fleet.aircraft.map(a => a.id), [selected.id]);
        new Engine(store).accept('CE-001');
        assert.equal(store.active()!.fleet!.aircraftId, selected.id);
        assert.equal(store.active()!.fleet!.requireIdentity, true);
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('troca para modelo mais barato credita a diferença sem gerar dinheiro ao recomprar o mesmo modelo', () => {
    const store = new Store(':memory:');
    try {
        store.configure({ ...store.settings(), initialBalance: 200000 });
        store.chooseBase('SBFZ');
        saveCareer(store.db, { ...readCareer(store.db), xp: 100 });
        store.fleetAction('trade', 'sr22', 'starter-c172');
        const balance = store.balance();
        store.fleetAction('trade', 'c172', selectedAircraft(store.db).id);
        assert.equal(store.balance(), balance + 5100000); // R$ 96.000 de venda, R$ 45.000 de compra.
        const before = store.balance();
        store.fleetAction('trade', 'c172', selectedAircraft(store.db).id);
        assert.equal(store.balance(), before - 900000);
    } finally { store.close(); }
});

test('venda da atual seleciona outra no mesmo aeroporto e só credita uma vez', () => {
    const store = new Store(':memory:');
    try {
        store.chooseBase('SBFZ');
        store.fleetAction('rent', 'c172g1000');
        const rented = store.operations().fleet.aircraft.find(a => a.ownership === 'rented')!;
        assert.equal(aircraftSalePrice(rented), 0);
        const balance = store.balance();
        store.fleetAction('sell', 'starter-c172');
        assert.equal(store.balance(), balance + 3600000);
        assert.equal(selectedAircraft(store.db).id, rented.id);
        assert.equal(store.settings().hourlyCost, rented.profile.hourlyCost);
        const saved = snapshot(store);
        assert.throws(() => store.fleetAction('sell', 'starter-c172'), /não encontrada/);
        assert.deepEqual(snapshot(store), saved);
        assert.throws(() => store.fleetAction('sell', rented.id), /próprias/);
        assert.throws(() => store.fleetAction('trade', 'c172', rented.id), /próprias/);
        assert.deepEqual(snapshot(store), saved);
    } finally { store.close(); }
});

test('venda avulsa preserva aeronave selecionada, histórico de voos e lançamentos anteriores', () => {
    const store = new Store(':memory:');
    try {
        store.configure({ ...store.settings(), initialBalance: 100000 });
        store.chooseBase('SNIG');
        new Engine(store).accept('CE-002');
        const mission = store.active()!;
        Object.assign(mission.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
        store.settle(mission);
        store.fleetAction('buy', 'c172g1000');
        const replacement = store.operations().fleet.aircraft.find(a => a.model === 'c172g1000')!;
        store.fleetAction('select', replacement.id);
        const history = store.get(mission.id), previous = store.ledger(), balance = store.balance();
        store.fleetAction('sell', 'starter-c172');
        assert.equal(selectedAircraft(store.db).id, replacement.id);
        assert.equal(store.balance(), balance + 3600000);
        assert.deepEqual(store.get(mission.id), history);
        assert.deepEqual(store.ledger().filter(l => l.kind !== 'aircraft_sale'), previous);
        assert.equal(store.settle(history), false);
    } finally { store.close(); }
});

test('venda e troca validam base, localização, saldo, nível e modelo sem alterar saldo ou frota', () => {
    const store = new Store(':memory:');
    try {
        let before = snapshot(store);
        assert.throws(() => store.fleetAction('sell', 'starter-c172'), /base/);
        assert.deepEqual(snapshot(store), before);
        store.chooseBase('SBFZ');
        before = snapshot(store);
        assert.throws(() => store.fleetAction('sell', 'starter-c172'), /ou use/);
        assert.throws(() => store.fleetAction('trade', 'c172g1000', 'starter-c172'), /Saldo/);
        assert.throws(() => store.fleetAction('trade', 'sr22', 'starter-c172'), /nível/);
        assert.throws(() => store.fleetAction('trade', '__proto__', 'starter-c172'), /inválido/);
        assert.deepEqual(snapshot(store), before);
        const aircraft = selectedAircraft(store.db);
        aircraft.locationAirportCode = 'SNIG'; saveAircraft(store.db, aircraft);
        before = snapshot(store);
        assert.throws(() => store.fleetAction('sell', aircraft.id), /aeroporto atual/);
        assert.throws(() => store.fleetAction('trade', 'c172', aircraft.id), /aeroporto atual/);
        assert.deepEqual(snapshot(store), before);
        aircraft.locationAirportCode = null; saveAircraft(store.db, aircraft);
        saveCareer(store.db, { ...readCareer(store.db), locationAirportCode: null });
        before = snapshot(store);
        assert.throws(() => store.fleetAction('sell', aircraft.id), /localização/);
        assert.throws(() => store.fleetAction('trade', 'c172', aircraft.id), /localização/);
        assert.deepEqual(snapshot(store), before);
    } finally { store.close(); }
});

test('venda da atual não seleciona aeronave que ficou em outro aeroporto', () => {
    const store = new Store(':memory:');
    try {
        store.chooseBase('SBFZ'); store.fleetAction('rent', 'c172');
        const aircraft = store.operations().fleet.aircraft.find(a => a.ownership === 'rented')!;
        aircraft.locationAirportCode = 'SNIG'; saveAircraft(store.db, aircraft);
        const before = snapshot(store);
        assert.throws(() => store.fleetAction('sell', 'starter-c172'), /ou use/);
        assert.deepEqual(snapshot(store), before);
    } finally { store.close(); }
});

for (const restriction of ['mission', 'passengers', 'journey'] as const) {
    test(`venda e troca bloqueadas durante ${restriction}`, () => {
        const store = new Store(':memory:');
        try {
            store.chooseBase('SBFZ');
            if (restriction === 'journey') {
                saveCareer(store.db, { ...readCareer(store.db), xp: 100 });
                store.startJourney(store.operations().journeyOffers.find(o => o.type === 'cargo')!.id);
                const leg = store.active()!;
                Object.assign(leg.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
                store.settle(leg);
                assert.equal(store.active(), null);
                assert.ok(store.journey());
            } else {
                new Engine(store).accept('CE-001');
                if (restriction === 'passengers') {
                    new Engine(store).cancel();
                    const manifest = store.manifest('CE-001')!;
                    manifest.status = 'removal_pending'; store.saveManifest(manifest);
                }
            }
            const before = snapshot(store);
            assert.throws(() => store.fleetAction('sell', 'starter-c172'), /Conclua/);
            assert.throws(() => store.fleetAction('trade', 'c172', 'starter-c172'), /Conclua/);
            assert.deepEqual(snapshot(store), before);
        } finally { store.close(); }
    });
}

for (const failure of [
    "CREATE TRIGGER fail_trade BEFORE INSERT ON fleet_aircraft BEGIN SELECT RAISE(ABORT,'falha simulada'); END",
    "CREATE TRIGGER fail_trade BEFORE UPDATE ON config BEGIN SELECT RAISE(ABORT,'falha simulada'); END",
    "CREATE TRIGGER fail_trade BEFORE DELETE ON fleet_aircraft BEGIN SELECT RAISE(ABORT,'falha simulada'); END",
]) {
    test(`troca reverte crédito, compra, seleção e remoção: ${failure.split(' ON ')[1].split(' ')[0]}`, () => {
        const store = new Store(':memory:');
        try {
            store.configure({ ...store.settings(), initialBalance: 19000 }); store.chooseBase('SBFZ');
            const before = snapshot(store);
            store.db.exec(failure);
            assert.throws(() => store.fleetAction('trade', 'c172g1000', 'starter-c172'), /falha simulada/);
            assert.deepEqual(snapshot(store), before);
            assert.deepEqual(store.db.prepare('PRAGMA foreign_key_check').all(), []);
        } finally { store.close(); }
    });
}

test('frota exibe revenda, compra com abatimento e valores faltantes; aluguel não exibe compra', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-trading-ui-')), app = createApp(dir, { pluginTransport: false });
    try {
        app.stores.demo.chooseBase('SBFZ');
        const props = { state: app.state('demo'), busy: false, act: async () => true, goToFlight: () => {} };
        const html = renderToStaticMarkup(React.createElement(FleetPanel, props));
        assert.match(html, /Vender atual e comprar/);
        assert.match(html, /80% do preço de catálogo/);
        assert.ok(html.includes(money(3600000)));
        assert.match(html, /faltam R\$\s*14\.000,00/);
        assert.match(html, /sua única aeronave/);
        assert.doesNotMatch(html, /NaN|undefined|Infinity/);
        const rental = renderToStaticMarkup(React.createElement(AircraftMarket, { ...props, rentalOnly: true }));
        assert.doesNotMatch(rental, /Vender atual e comprar|Confirmar compra/);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});
