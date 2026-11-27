import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store, loadError, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { readCareer, saveCareer, missionXp } from '../server/career.js';
import { generateContracts } from '../server/contracts.js';
import { careerView, categoryOf, contractAccessError, missionCategories } from '../shared/career.js';
import { airports } from '../shared/airports.js';
import { defaults, type Mission } from '../shared/model.js';
import { flight, initialDemo } from '../server/demo.js';
import { createApp } from '../server/app.js';
import { CareerPanel } from '../client/career-panel.js';
import { Contract } from '../client/contract-card.js';

function readyToSettle(store: Store, seconds = 1800) {
    const mission = store.active()!;
    Object.assign(mission.runtime, { started: true, tookOff: true, airSeconds: seconds, parkedSeconds: 15 });
    return mission;
}

test('conclusão concede XP e reputação uma vez e cancelamentos aplicam penalidades diferentes', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        assert.equal(store.career().level, 1);
        assert.equal(store.career().xp, 0);
        engine.accept('CE-002');
        const mission = readyToSettle(store);
        store.settle(mission);
        const after = store.career();
        assert.equal(after.xp, missionXp(mission));
        assert.equal(after.reputation, 52);
        assert.equal(store.settle(mission), false);
        assert.deepEqual(store.career(), after);
        engine.accept('CE-005');
        engine.cancel();
        assert.equal(store.career().reputation, 49);
        assert.equal(store.career().xp, after.xp);
        engine.accept('CE-006');
        const inFlight = store.active()!;
        Object.assign(inFlight.runtime, { started: true, tookOff: true, airSeconds: 200 });
        store.save(inFlight);
        engine.cancel();
        assert.equal(store.career().reputation, 41);
        assert.equal(store.career().xp, after.xp);
    } finally { store.close(); }
});

test('níveis e categorias exigem XP e reputação; limites de reputação são respeitados', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        const mission = store.get('CE-001');
        mission.category = 'executive';
        store.save(mission);
        assert.throws(() => engine.accept(mission.id), /nível 3/);
        saveCareer(store.db, { ...readCareer(store.db), xp: 300, reputation: 64 });
        assert.throws(() => engine.accept(mission.id), /reputação 65/);
        saveCareer(store.db, { ...readCareer(store.db), reputation: 99 });
        engine.accept(mission.id);
        store.settle(readyToSettle(store));
        assert.equal(store.career().reputation, 100);
        assert.equal(store.career().recentResults[0].reputationDelta, 1);
        saveCareer(store.db, { ...readCareer(store.db), reputation: 1 });
        engine.accept('CE-002');
        engine.cancel();
        assert.equal(store.career().reputation, 0);
        assert.equal(careerView({ xp: 1200, reputation: 100, baseAirportCode: null, locationAirportCode: null }).level, 5);
    } finally { store.close(); }
});

test('migração reaproveita histórico sem refazer pagamentos nem modificar missão antiga; reinício é idempotente', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-career-progress-')), path = join(dir, 'career.sqlite');
    let store = new Store(path);
    try {
        const legacy = store.get('CE-002');
        delete legacy.category;
        Object.assign(legacy, { status: 'completed', payCents: 12345, costCents: 1000, finishedAt: 1000000 });
        legacy.runtime.airSeconds = 1200;
        store.save(legacy);
        store.db.prepare('INSERT INTO ledger(missionId,kind,amountCents,at,description) VALUES(?,?,?,?,?)').run(legacy.id, 'revenue', 12345, 1000000, 'Receita antiga');
        store.db.exec('DROP TABLE career_results; DROP TABLE career_profile;');
        const oldLedger = store.ledger(), balance = store.balance();
        store.close();
        store = new Store(path);
        assert.deepEqual(store.get(legacy.id), legacy);
        assert.equal(store.career().xp, missionXp(legacy));
        assert.equal(store.career().reputation, 52);
        assert.deepEqual(store.ledger(), oldLedger);
        assert.equal(store.balance(), balance);
        const profile = store.career();
        store.close();
        store = new Store(path);
        assert.deepEqual(store.career(), profile);
        assert.deepEqual(store.get(legacy.id), legacy);
        assert.deepEqual(store.ledger(), oldLedger);
    } finally { store.close(); rmSync(dir, { recursive: true }); }
});

test('base usa última chegada e não permite teleporte, troca de base ou contrato em outra origem', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        engine.accept('CE-002');
        assert.throws(() => store.chooseBase('SBFZ'), /Conclua/);
        store.settle(readyToSettle(store));
        store.chooseBase('SBFZ');
        assert.equal(store.career().baseAirportCode, 'SBFZ');
        assert.equal(store.career().locationAirportCode, 'SBJU');
        assert.throws(() => engine.accept('CE-001'), /reposicionamento/);
        assert.throws(() => store.chooseBase('SNIG'), /já foi definida/);
        assert.throws(() => store.confirmLocation('SBFZ'), /reposicionamento/);
        engine.accept('CE-006');
        assert.equal(store.active()!.origin.code, 'SBJU');
        engine.cancel();
        assert.equal(store.career().locationAirportCode, 'SBJU');
    } finally { store.close(); }
});

test('reposicionamento completo usa validação de voo, muda localização e cobra custo sem receita ou XP', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SBJE');
        const before = store.career(), balance = store.balance();
        assert.throws(() => engine.reposition('SBJE'), /outro aeroporto/);
        assert.throws(() => engine.reposition('INVALID'), /outro aeroporto/);
        assert.throws(() => engine.reposition('SBJU'), /450 km/);
        engine.reposition('SNWC');
        const mission = store.active()!;
        assert.equal(mission.type, 'reposition');
        assert.equal(mission.payCents, 0);
        assert.equal(store.manifest(mission.id), null);
        assert.throws(() => engine.reposition('SBFZ'), /Conclua/);
        const start = initialDemo(mission, 1000000);
        assert.throws(() => engine.start({ ...start, lat: 0 }, true, start.at), /origem/);
        engine.start(start, true, start.at);
        for (const frame of flight(mission, 'normal', start.at + 1000)) engine.ingest(frame.t, frame.connected, frame.t.at);
        const done = store.get(mission.id);
        assert.equal(done.status, 'completed');
        assert.ok(done.costCents > 0);
        assert.equal(store.career().locationAirportCode, 'SNWC');
        assert.equal(store.career().baseAirportCode, 'SBJE');
        assert.equal(store.career().xp, before.xp);
        assert.equal(store.career().reputation, before.reputation);
        assert.equal(store.balance(), balance - done.costCents);
        assert.equal(store.ledger().filter(l => l.missionId === mission.id && l.kind === 'revenue').length, 0);
        assert.equal(store.settle(done), false);
        engine.reposition('SBJE');
        assert.notEqual(store.active()!.id, mission.id);
    } finally { store.close(); }
});

test('cancelamento após início exige confirmar posição com dados válidos e não permite teleporte de posição conhecida', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SBFZ');
        engine.reposition('SBAC');
        const mission = store.active()!, start = initialDemo(mission, 1000000);
        engine.start(start, true, start.at);
        engine.cancel();
        assert.equal(store.career().locationAirportCode, null);
        assert.throws(() => engine.accept('CE-001'), /Confirme a localização/);
        for (const patch of [{ onGround: false }, { paused: true }, { replay: true }, { speedMps: 2 }, { lat: null }, { lat: 0, lon: 0 }]) {
            assert.throws(() => engine.confirmLocation({ ...start, ...patch }, true, start.at));
        }
        assert.throws(() => engine.confirmLocation(start, false, start.at));
        assert.throws(() => engine.confirmLocation(start, true, start.at + 10000));
        engine.confirmLocation(start, true, start.at);
        assert.equal(store.career().locationAirportCode, 'SBFZ');
        assert.throws(() => engine.confirmLocation({ ...start, lat: airports[2].lat, lon: airports[2].lon }, true, start.at), /reposicionamento/);
    } finally { store.close(); }
});

test('ofertas obedecem desbloqueios e condições de cada categoria, com prioridade para a localização atual', () => {
    const store = new Store(':memory:');
    try {
        const history = store.missions().map(m => ({ ...m, status: 'completed' as const }));
        const beginner = generateContracts(history, defaults);
        assert.ok(beginner.every(m => ['air_taxi', 'light_cargo', 'regional_supply'].includes(categoryOf(m))));
        const profile = { xp: 650, reputation: 90, baseAirportCode: 'SBFZ', locationAirportCode: 'SNWC' };
        const generated = generateContracts(history, defaults, profile);
        assert.equal(generated.length, 12);
        assert.ok(generated.filter(m => m.origin.code === 'SNWC').length >= 2);
        assert.ok(new Set(generated.map(categoryOf)).size >= 5);
        for (const mission of generated) {
            assert.equal(loadError(mission, defaults), null);
            if (mission.category === 'sightseeing') assert.ok(mission.distanceKm <= 180);
            if (mission.category === 'executive') assert.equal(mission.passengers, 1);
            if (mission.category === 'regional_supply') assert.ok(['SNIG', 'SNWS', 'SNWC'].includes(mission.destination.code));
        }
    } finally { store.close(); }
});

test('encomenda expressa legada conserva prazo e tarifa; atraso perde bônus e reduz XP/reputação', () => {
    for (const late of [false, true]) {
        const store = new Store(':memory:'), engine = new Engine(store);
        try {
            saveCareer(store.db, { ...readCareer(store.db), xp: 100, reputation: 60 });
            const offer = store.get('CE-002'); offer.category = 'express_cargo'; store.save(offer);
            engine.accept(offer.id);
            const accepted = store.active()!;
            delete accepted.schedule;
            accepted.terms!.timeLimitSeconds=Math.ceil(accepted.distanceKm/160*3600+900);
            store.save(accepted);
            const terms = accepted.terms!;
            assert.ok(terms.bonusPayCents > 0);
            store.configure({ ...defaults, fixedPay: 1000, hourlyCost: 1 });
            assert.deepEqual(store.active()!.terms, terms);
            const mission = readyToSettle(store, terms.timeLimitSeconds! + (late ? 1 : 0));
            store.settle(mission);
            const result = store.get(mission.id);
            assert.equal(result.payCents, terms.basePayCents + (late ? 0 : terms.bonusPayCents));
            assert.equal(result.costCents, Math.round(mission.runtime.airSeconds / 3600 * defaults.hourlyCost * 100));
            assert.equal(store.career().xp, 100 + Math.floor(terms.xpReward * (late ? 0.5 : 1)));
            assert.equal(store.career().reputation, late ? 57 : 62);
            assert.equal(store.career().recentResults[0].late, late);
            assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 1);
        } finally { store.close(); }
    }
});

test('falha na recompensa reverte pagamento, missão e perfil na mesma transação', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        store.chooseBase('SNIG');
        engine.accept('CE-002');
        const before = store.get('CE-002'), profile = store.career(), ledger = store.ledger();
        store.db.exec("CREATE TRIGGER fail_reward BEFORE INSERT ON career_results BEGIN SELECT RAISE(ABORT,'recompensa indisponivel'); END");
        assert.throws(() => store.settle(readyToSettle(store)), /recompensa indisponivel/);
        assert.deepEqual(store.get('CE-002'), before);
        assert.deepEqual(store.career(), profile);
        assert.deepEqual(store.ledger(), ledger);
    } finally { store.close(); }
});

test('painel de carreira e cartões exibem progressão, regras, bloqueios e condição de bônus', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-career-ui-')), app = createApp(dir, { pluginTransport: false });
    try {
        let state = app.state('demo');
        const panel = renderToStaticMarkup(React.createElement(CareerPanel, { state, busy: false, act: async () => true, goToFlight: () => {} }));
        assert.match(panel, /Piloto iniciante|Nível 1/);
        assert.match(panel, /Definir base operacional/);
        for (const spec of Object.values(missionCategories).filter(spec => spec.type !== 'reposition')) assert.ok(panel.includes(spec.label));
        app.stores.demo.chooseBase('SBFZ');
        state = app.state('demo');
        const locked = state.missions.find(m => m.id === 'CE-002')!;
        const card = renderToStaticMarkup(React.createElement(Contract, { m: locked, s: state.settings, career: state.career, disabled: false, accept: () => {} }));
        assert.match(card, /reposicionamento/);
        assert.match(card, /disabled/);
        const offer = { ...locked, origin: airports[0], category: 'express_cargo' as const };
        const expressed = quote(offer, defaults);
        const message = contractAccessError(expressed, state.career);
        assert.match(message!, /nível 2/);
        const bonus = renderToStaticMarkup(React.createElement(Contract, { m: expressed, s: state.settings, career: careerView({ ...state.career, xp: 100, reputation: 60 }), disabled: false, accept: () => {} }));
        assert.match(bonus, /Bônus/);
        assert.doesNotMatch(bonus, /NaN|undefined/);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});
