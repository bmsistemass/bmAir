import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RouteMap } from '../client/route-map.js';
import { airports } from '../shared/airports.js';
import { defaults, type Mission } from '../shared/model.js';
import { generateContracts, availableContractTarget } from '../server/contracts.js';
import { Store, loadError, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { flight, initialDemo } from '../server/demo.js';
import { refreshContracts } from '../scripts/refresh-contracts.js';
import { DatabaseSync } from 'node:sqlite';

const offers = (store: Store) => store.missions().filter(m => m.status === 'available');
const route = (m: Mission) => `${m.origin.code}/${m.destination.code}`;

test('malha ampliada distribui origens, tipos, cargas e distâncias sem duplicar rotas disponíveis', () => {
    const store = new Store(':memory:');
    try {
        const missions = offers(store);
        assert.equal(missions.length, availableContractTarget);
        assert.equal(new Set(missions.map(route)).size, missions.length);
        assert.equal(new Set(missions.map(m => m.origin.code)).size, airports.length);
        const added = missions.filter(m => Number(m.id.slice(3)) > 6);
        assert.deepEqual(new Set(added.map(m => m.type)), new Set(['passengers', 'cargo']));
        assert.ok(new Set(added.filter(m => m.type === 'cargo').map(m => m.cargoKg)).size > 1);
        assert.ok(missions.some(m => m.distanceKm < 150));
        assert.ok(missions.some(m => m.distanceKm >= 300));
        for (const mission of missions) {
            assert.notEqual(mission.origin.code, mission.destination.code);
            assert.ok(mission.distanceKm >= 35 && mission.distanceKm <= 450);
            assert.equal(loadError(mission, defaults), null);
            assert.equal(mission.rules, null);
        }
    } finally { store.close(); }
});

test('migração de carreira esgotada preserva missões, saldo, extrato, horas e preferências; reinício não duplica ofertas', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-contract-migration-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        // Reproduz o estado persistido por uma versão com apenas seis contratos.
        store.db.prepare('DELETE FROM missions WHERE rowid > 6').run();
        for (const mission of store.missions()) {
            Object.assign(mission, quote(mission, defaults), { status: 'completed', rules: defaults, acceptedAt: 1000, departureAt: 2000, arrivalAt: 3602000, finishedAt: 3602000, costCents: 22000 });
            mission.runtime.airSeconds = 3600;
            store.save(mission);
            store.db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(?,?,?,?,?)').run(mission.id, 'revenue', mission.payCents, 3602000, `Receita ${mission.id}`);
            store.event(mission.id, 'Chegada validada e pagamento registrado.');
        }
        store.addFlightSeconds(21600);
        store.setVisualConfig({ enabled: true, limit: 3 });
        const old = store.missions(), ledger = store.ledger(), balance = store.balance(), settings = store.settings(), visual = store.visualConfig();
        store.close();
        store = new Store(path);
        assert.deepEqual(store.missions().filter(m => m.status === 'completed'), old);
        assert.deepEqual(store.ledger(), ledger);
        assert.equal(store.balance(), balance);
        assert.equal(store.flightSeconds(), 21600);
        assert.deepEqual(store.settings(), settings);
        assert.equal(store.visualConfig().career, visual.career);
        assert.equal(store.visualConfig().enabled, true);
        assert.equal(store.visualConfig().limit, 3);
        assert.equal(offers(store).length, availableContractTarget);
        assert.equal(new Set(offers(store).map(route)).size, availableContractTarget);
        assert.ok(offers(store).some(m => m.origin.code === 'SBAC' || m.destination.code === 'SBAC'));
        const ids = offers(store).map(m => m.id);
        store.close();
        store = new Store(path);
        assert.deepEqual(offers(store).map(m => m.id), ids);
        assert.equal(store.missions().length, 6 + availableContractTarget);
        assert.deepEqual(store.ledger(), ledger);
    } finally { store.close(); rmSync(dir, { recursive: true }); }
});

test('missão gerada percorre o motor de voo e repõe oferta uma vez; cancelamento também repõe', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        const generated = offers(store).filter(m => m.type === 'cargo' && Number(m.id.slice(3)) > 6).sort((a, b) => a.distanceKm - b.distanceKm)[0];
        assert.ok(generated);
        engine.accept(generated.id);
        const mission = store.active()!, start = initialDemo(mission, 1000000);
        engine.start(start, true, start.at);
        for (const frame of flight(mission, 'normal', start.at + 1000)) engine.ingest(frame.t, frame.connected, frame.t.at);
        const completed = store.get(mission.id);
        assert.equal(completed.status, 'completed');
        assert.equal(offers(store).length, availableContractTarget);
        const ids = store.missions().map(m => m.id), balance = store.balance();
        assert.equal(store.settle(completed), false);
        assert.deepEqual(store.missions().map(m => m.id), ids);
        assert.equal(store.balance(), balance);
        const cancel = offers(store).find(m => m.type === 'cargo')!;
        engine.accept(cancel.id);
        engine.cancel();
        assert.equal(store.get(cancel.id).status, 'cancelled');
        assert.equal(offers(store).length, availableContractTarget);
        assert.equal(new Set(offers(store).map(route)).size, availableContractTarget);
        assert.equal(store.ledger().filter(l => l.missionId === cancel.id && l.kind === 'revenue').length, 0);
        assert.equal(store.ledger().filter(l => l.missionId === mission.id && l.kind === 'revenue').length, 1);
    } finally { store.close(); }
});

test('geração respeita assentos, peso e carga do perfil; lida com capacidade nula e IDs após 999', () => {
    const store = new Store(':memory:');
    try {
        const history = store.missions().map(m => ({ ...m, status: 'completed' as const }));
        history[0].id = 'CE-999';
        for (const settings of [
            { ...defaults, seats: 1, maxCargoKg: 12 },
            { ...defaults, maxCargoKg: 0 },
            { ...defaults, maxTakeoffKg: defaults.emptyKg + defaults.pilotKg + defaults.plannedFuelKg + 40 },
            { ...defaults, plannedFuelKg: 0 },
        ]) {
            const missions = generateContracts(history, settings);
            assert.equal(missions.length, availableContractTarget);
            assert.equal(missions[0].id, 'CE-1000');
            for (const mission of missions) assert.equal(loadError(mission, settings), null);
            if (settings.seats === 1) assert.ok(missions.every(m => m.type === 'cargo'));
            if (settings.maxCargoKg === 0) assert.ok(missions.every(m => m.type === 'passengers'));
        }
        assert.deepEqual(generateContracts(history, { ...defaults, maxTakeoffKg: defaults.emptyKg + defaults.pilotKg + defaults.plannedFuelKg }), []);
        assert.deepEqual(generateContracts(store.missions(), defaults), []);
    } finally { store.close(); }
});

test('falha na reposição reverte conclusão e pagamento na mesma transação', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        engine.accept('CE-002');
        const mission = store.active()!;
        Object.assign(mission.runtime, { tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
        const before = store.missions(), ledger = store.ledger();
        store.db.exec("CREATE TRIGGER fail_contract_insert BEFORE INSERT ON missions WHEN NEW.id NOT IN (SELECT id FROM missions) BEGIN SELECT RAISE(ABORT,'reposicao indisponivel'); END");
        assert.throws(() => store.settle(mission), /reposicao indisponivel/);
        assert.deepEqual(store.missions(), before);
        assert.deepEqual(store.ledger(), ledger);
    } finally { store.close(); }
});

test('mapa mostra novas rotas e aceita aeroportos de missões históricas sem coordenadas inválidas', () => {
    const missions = generateContracts([], defaults);
    for (const mission of missions) {
        const markup = renderToStaticMarkup(React.createElement(RouteMap, { mission }));
        assert.ok(markup.includes(mission.origin.code));
        assert.ok(markup.includes(mission.destination.code));
        assert.ok(markup.includes('<line'));
        assert.doesNotMatch(markup, /NaN|Infinity|undefined/);
    }
    const historical = { ...missions[0], origin: { ...airports[0], code: 'TEST', lat: -5, lon: -40 } };
    const markup = renderToStaticMarkup(React.createElement(RouteMap, { mission: historical }));
    assert.ok(markup.includes('TEST'));
    assert.doesNotMatch(markup, /NaN|Infinity|undefined/);
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(RouteMap)), /NaN|Infinity|undefined/);
});

test('reposição manual cria backup consistente e mantém uma missão em voo intacta', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-contract-refresh-')), path = join(dir, 'career.sqlite');
    const store = new Store(path), engine = new Engine(store);
    try {
        engine.accept('CE-002');
        const mission = store.active()!;
        Object.assign(mission.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 7, takeoffSeconds: 3, needsResume: false });
        store.save(mission);
        const previous = store.missions(), ledger = store.ledger(), settings = store.settings(), visual = store.visualConfig();
        const report = await refreshContracts(path);
        assert.equal(report.added, 1);
        assert.equal(report.available, availableContractTarget);
        assert.deepEqual(store.active(), mission);
        assert.deepEqual(store.missions().slice(0, previous.length), previous);
        assert.deepEqual(store.ledger(), ledger);
        assert.deepEqual(store.settings(), settings);
        assert.deepEqual(store.visualConfig(), visual);
        const saved = new DatabaseSync(report.backupPath, { readOnly: true });
        try {
            assert.deepEqual(saved.prepare('SELECT body FROM missions ORDER BY rowid').all().map(row => JSON.parse(row.body as string)), previous);
            assert.equal(saved.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok');
        } finally { saved.close(); }
        assert.equal((await refreshContracts(path)).added, 0);
        assert.deepEqual(store.active(), mission);
    } finally { store.close(); rmSync(dir, { recursive: true }); }
});
