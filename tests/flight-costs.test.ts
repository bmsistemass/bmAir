import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { selectedAircraft } from '../server/fleet.js';
import { estimateFlightCosts, recordedFlightCosts } from '../shared/flight-costs.js';
import { FlightCostPanel, FlightExpense } from '../client/flight-costs.js';
import { money } from '../shared/model.js';

function setup(rented = true, path = ':memory:') {
    const store = new Store(path);
    store.chooseBase('SNIG');
    if (rented) {
        store.fleetAction('rent', 'c172');
        store.fleetAction('select', store.operations().fleet.aircraft.find(a => a.ownership === 'rented')!.id);
    }
    const engine = new Engine(store);
    engine.accept('CE-002');
    return { store, engine };
}

test('aeronave alugada integra operação, horas e aluguel no custo e no resultado do voo', () => {
    for (const cancel of [false, true]) {
        const { store } = setup();
        try {
            const mission = store.active()!;
            Object.assign(mission.runtime, { started: true, tookOff: true, airSeconds: 5400, parkedSeconds: 15 });
            store.addFlightSeconds(5400);
            const expected = { operationCents: 33000, rentalCents: 9750, lateFineCents: 0, otherCents: 0, totalCents: 42750 };
            assert.equal(mission.fleet!.ownership, 'rented');
            assert.deepEqual(estimateFlightCosts(mission), expected);
            store.settle(mission, cancel);
            const done = store.get(mission.id), ledger = store.ledger();
            assert.equal(done.costCents, 42750);
            assert.deepEqual(recordedFlightCosts(done, ledger), expected);
            assert.equal(store.balance(), 500000 - 60000 - 42750 + (cancel ? 0 : done.payCents));
            assert.equal(selectedAircraft(store.db).totalSeconds, 5400);
            assert.equal(selectedAircraft(store.db).serviceSeconds, 5400);
            assert.equal(ledger.filter(entry => entry.kind === 'rental_fee').length, 1);
            const html = renderToStaticMarkup(React.createElement(FlightCostPanel, { mission: done, ledger }));
            assert.match(html, /Alugada|alugada/);
            assert.match(html, /1,50 h/);
            for (const cents of [22000, 6500, 33000, 9750, 42750]) assert.ok(html.includes(money(cents)));
            assert.ok(html.includes(money((cancel ? 0 : done.payCents) - 42750)));
            assert.match(html, /taxa inicial foi cobrada/);
            assert.equal(store.settle(done, cancel), false);
            assert.deepEqual(store.ledger(), ledger);
        } finally { store.close(); }
    }
});

test('arredondamento da estimativa corresponde à soma dos lançamentos de operação e aluguel', () => {
    const { store } = setup();
    try {
        const mission = store.active()!;
        mission.runtime.airSeconds = 3;
        const estimated = estimateFlightCosts(mission);
        assert.equal(estimated.operationCents, 18);
        assert.equal(estimated.rentalCents, 5);
        assert.equal(estimated.totalCents, 23);
        store.settle(mission, true);
        assert.equal(store.get(mission.id).costCents, estimated.totalCents);
        assert.deepEqual(recordedFlightCosts(store.get(mission.id), store.ledger()), estimated);
    } finally { store.close(); }
});

test('horas zeradas e aeronave própria não geram cobrança de aluguel de voo', () => {
    for (const rented of [false, true]) {
        const { store } = setup(rented);
        try {
            const mission = store.active()!;
            mission.runtime.airSeconds = rented ? 0 : 3600;
            store.settle(mission, true);
            const costs = recordedFlightCosts(store.get(mission.id), store.ledger())!;
            assert.equal(costs.operationCents, rented ? 0 : 22000);
            assert.equal(costs.rentalCents, 0);
            assert.equal(store.ledger().filter(entry => entry.kind === 'rental').length, 0);
            const html = renderToStaticMarkup(React.createElement(FlightCostPanel, { mission: store.get(mission.id), ledger: store.ledger() }));
            assert.match(html, rented ? /0,00 h/ : /Aeronave própria/);
        } finally { store.close(); }
    }
});

test('tarifas de operação e aeronave ficam fixadas no aceite e incluem a multa separadamente', () => {
    const { store } = setup();
    try {
        const mission = store.active()!;
        store.configure({ ...store.settings(), hourlyCost: 999 });
        mission.runtime.airSeconds = 1800;
        const estimated = estimateFlightCosts(mission, 1234);
        assert.equal(estimated.operationCents, 11000);
        assert.equal(estimated.rentalCents, 3250);
        assert.equal(estimated.totalCents, 15484);
        const html = renderToStaticMarkup(React.createElement(FlightCostPanel, { mission, ledger: store.ledger(), estimatedFineCents: 1234 }));
        assert.ok(html.includes(money(15484)));
        assert.ok(html.includes(money(1234)));
        assert.doesNotMatch(html, /NaN|Infinity|undefined/);
    } finally { store.close(); }
});

test('reposicionamento alugado cobra operação e aeronave mesmo sem receita', () => {
    const { store, engine } = setup();
    try {
        engine.cancel();
        engine.reposition('SBJU');
        const mission = store.active()!;
        mission.runtime.airSeconds = 1800;
        store.settle(mission, true);
        const costs = recordedFlightCosts(store.get(mission.id), store.ledger())!;
        assert.equal(costs.operationCents, 11000);
        assert.equal(costs.rentalCents, 3250);
        assert.equal(costs.totalCents, 14250);
        assert.equal(store.ledger().filter(entry => entry.missionId === mission.id && entry.kind === 'revenue').length, 0);
    } finally { store.close(); }
});

test('detalhamento histórico usa débitos registrados e permanece após reinício e devolução da aeronave', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-flight-costs-')), path = join(dir, 'career.sqlite');
    let { store } = setup(true, path);
    try {
        const mission = store.active()!, aircraftId = mission.fleet!.aircraftId;
        mission.runtime.airSeconds = 1800;
        store.settle(mission, true);
        const done = store.get(mission.id), expected = recordedFlightCosts(done, store.ledger());
        store.fleetAction('select', 'starter-c172');
        store.fleetAction('return', aircraftId);
        store.configure({ ...store.settings(), hourlyCost: 999 });
        const ledger = store.ledger();
        store.close(); store = new Store(path);
        assert.deepEqual(store.ledger(), ledger);
        assert.deepEqual(recordedFlightCosts(store.get(mission.id), store.ledger()), expected);
        const html = renderToStaticMarkup(React.createElement(FlightExpense, { mission: store.get(mission.id), ledger: store.ledger() }));
        assert.match(html, /Operação:/);
        assert.match(html, /Aeronave \(aluguel\):/);
        assert.ok(html.includes(money(3250)));
        // Mesmo se um registro importado tiver regras diferentes, o extrato é a fonte histórica.
        assert.deepEqual(recordedFlightCosts({ ...done, rules: store.settings() }, ledger), expected);
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('histórico sem lançamentos preserva o total antigo e informa a ausência de detalhamento', () => {
    const { store } = setup(false);
    try {
        const mission = store.active()!;
        mission.status = 'completed'; mission.costCents = 12345;
        delete mission.fleet;
        assert.equal(recordedFlightCosts(mission, []), null);
        const html = renderToStaticMarkup(React.createElement(FlightCostPanel, { mission, ledger: [] }));
        assert.match(html, /Detalhamento indisponível/);
        assert.match(html, /Aeronave não registrada/);
        assert.ok(html.includes(money(12345)));
    } finally { store.close(); }
});
