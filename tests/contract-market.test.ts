import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store, quote, loadError } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { initialDemo } from '../server/demo.js';
import { readCareer, saveCareer } from '../server/career.js';
import { availableContractTarget } from '../server/contracts.js';
import { offerValidityMinutes } from '../shared/contract-market.js';
import { defaults, type State } from '../shared/model.js';
import { Contract } from '../client/contract-card.js';
import { ContractMarketPanel } from '../client/contract-market.js';

const real = Date.UTC(2026,10,27,16), game = Date.UTC(2001,10,27,9);
const clock = (at = game) => ({ at, basis: 'simulator' as const });
const offers = (store: Store) => store.missions().filter(m=>m.status==='available');

test('publicação inicial fixa programação e prazos por categoria; consultas não adiam o vencimento', () => {
    const store = new Store(':memory:');
    try {
        const old = store.missions(), ledger = store.ledger(), profile = store.career();
        assert.deepEqual(store.refreshContracts(clock(),real),{expired:0,added:0});
        const first = offers(store);
        assert.throws(()=>new Engine(store).accept(first[0].id),/relógio/);
        for (const m of first) {
            assert.equal(m.offer!.publishedAt,game);
            assert.equal(m.offer!.validUntil,game+offerValidityMinutes(m)*60000);
            assert.equal(m.offer!.expiresAt,Math.min(m.offer!.validUntil,m.schedule!.departureAt));
            assert.equal(m.offer!.timeBasis,'simulator');
            assert.ok(m.offer!.expiresAt>game);
            const preview = quote(m,defaults,real+600000,clock(game+600000));
            assert.deepEqual(preview.schedule,m.schedule);
            assert.deepEqual(preview.offer,m.offer);
        }
        store.refreshContracts(clock(game+600000),real+600000);
        assert.deepEqual(offers(store),first);
        assert.deepEqual(store.missions().map(m=>m.id),old.map(m=>m.id));
        assert.deepEqual(store.ledger(),ledger);
        assert.deepEqual(store.career(),profile);
    } finally { store.close(); }
});

test('no instante exato do vencimento ofertas expiram e são repostas uma única vez', () => {
    const store = new Store(':memory:');
    try {
        store.refreshContracts(clock(),real);
        const before = offers(store), earliest = Math.min(...before.map(m=>m.offer!.expiresAt));
        assert.deepEqual(store.refreshContracts(clock(earliest-1),real),{expired:0,added:0});
        const expected = before.filter(m=>m.offer!.expiresAt===earliest);
        assert.deepEqual(store.refreshContracts(clock(earliest),real),{expired:expected.length,added:expected.length});
        for (const old of expected) {
            const m = store.get(old.id);
            assert.equal(m.status,'expired');
            assert.equal(m.offer!.expiredAt,earliest);
            assert.equal(m.offer!.expiryReason,m.schedule!.departureAt<=m.offer!.validUntil?'departure':'validity');
            assert.equal(store.manifest(m.id),null);
            assert.throws(()=>new Engine(store).accept(m.id,real,clock(earliest)),/expirou/);
        }
        assert.equal(offers(store).length,availableContractTarget);
        assert.equal(new Set(offers(store).map(m=>`${m.origin.code}/${m.destination.code}`)).size,availableContractTarget);
        const snapshot = store.missions();
        assert.deepEqual(store.refreshContracts(clock(earliest),real),{expired:0,added:0});
        assert.deepEqual(store.missions(),snapshot);
        assert.equal(store.ledger().length,1);
    } finally { store.close(); }
});

test('prazo da categoria e saída prevista encerram ofertas por motivos distintos', () => {
    const store = new Store(':memory:');
    try {
        store.refreshContracts(clock(game+7*60000),real);
        const old = offers(store);
        store.refreshContracts(clock(Math.max(...old.map(m=>m.offer!.expiresAt))+1),real);
        const reasons = new Set(old.map(m=>store.get(m.id).offer!.expiryReason));
        assert.ok(reasons.has('validity'));
        assert.ok(reasons.has('departure'));
        assert.equal(offers(store).length,12);
    } finally { store.close(); }
});

test('renovação em voo conserva missão ativa, passageiros, saldo, XP, localização, frota e horas', () => {
    const store = new Store(':memory:'), engine = new Engine(store), boarding = new Boarding(store);
    try {
        store.chooseBase('SBFZ');
        engine.accept('CE-001',real,clock());
        const m = store.active()!, t = { ...initialDemo(m,real),simulatorAt:game };
        boarding.board(t,true,real); engine.start(t,true,real);
        const mission = store.active(), manifest = store.manifest(m.id), profile = store.career(), fleet = store.operations().fleet, ledger = store.ledger(), seconds = store.flightSeconds();
        const remaining = offers(store).length;
        assert.deepEqual(store.refreshContracts(clock(game+60000),real+1000,true),{expired:remaining,added:12});
        assert.deepEqual(store.active(),mission);
        assert.deepEqual(store.manifest(m.id),manifest);
        assert.deepEqual(store.career(),profile);
        assert.deepEqual(store.operations().fleet,fleet);
        assert.deepEqual(store.ledger(),ledger);
        assert.equal(store.flightSeconds(),seconds);
        assert.equal(offers(store).length,12);
        assert.ok(store.missions().filter(m=>m.status==='expired').every(m=>m.offer!.expiryReason==='renewed'));
    } finally { store.close(); }
});

test('reinício preserva validade e ofertas expiradas não criam manifestos, recompensas ou penalidades', () => {
    const dir = mkdtempSync(join(tmpdir(),'bm-market-')),path = join(dir,'career.sqlite');
    let store = new Store(path);
    try {
        store.refreshContracts(clock(),real);
        const initial = offers(store);
        store.close(); store = new Store(path);
        store.refreshContracts(clock(game+600000),real+86400000);
        assert.deepEqual(offers(store),initial);
        const ledger = store.ledger(), profile = store.career();
        assert.deepEqual(store.refreshContracts(clock(game+86400000),real+86400000),{expired:12,added:12});
        const all = store.missions();
        store.close(); store = new Store(path);
        assert.deepEqual(store.missions(),all);
        assert.deepEqual(store.ledger(),ledger);
        assert.deepEqual(store.career(),profile);
        assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM boarding').get()!.n,0);
        const expired = store.missions().find(m=>m.status==='expired')!;
        assert.throws(()=>store.settle(expired),/expirada/);
        assert.throws(()=>store.settle(expired,true),/expirada/);
        assert.deepEqual(store.ledger(),ledger);
    } finally { if(store.db.isOpen)store.close();rmSync(dir,{recursive:true}); }
});

test('falha na geração reverte o lote de expiração; nova tentativa conclui a renovação', () => {
    const store = new Store(':memory:');
    try {
        store.refreshContracts(clock(),real);
        const before = store.missions(), ledger = store.ledger(), profile = store.career();
        store.db.exec("CREATE TRIGGER fail_market BEFORE INSERT ON missions BEGIN SELECT RAISE(ABORT,'mercado indisponivel'); END");
        assert.throws(()=>store.refreshContracts(clock(game+86400000),real),/mercado indisponivel/);
        assert.deepEqual(store.missions(),before);
        assert.deepEqual(store.ledger(),ledger);
        assert.deepEqual(store.career(),profile);
        store.db.exec('DROP TRIGGER fail_market');
        assert.deepEqual(store.refreshContracts(clock(game+86400000),real),{expired:12,added:12});
    } finally { store.close(); }
});

test('sem relógio o quadro fica preservado; virada do ano permite aceitar antes do vencimento', () => {
    const store = new Store(':memory:'),engine = new Engine(store);
    try {
        const december = Date.UTC(2001,11,31,23,50);
        store.refreshContracts(clock(december),real);
        const before = store.missions();
        assert.deepEqual(store.refreshContracts({basis:'simulator',at:null},real+86400000),{expired:0,added:0});
        assert.throws(()=>store.refreshContracts({basis:'simulator',at:null},real,true),/relógio/);
        assert.deepEqual(store.missions(),before);
        const january = Date.UTC(2001,0,1,0,1);
        engine.accept('CE-002',real+1000,clock(january));
        const m = store.active()!, t = { ...initialDemo(m,real+1000),simulatorAt:january };
        assert.equal(m.acceptedSimulatorAt,Date.UTC(2002,0,1,0,1));
        engine.start(t,true,t.at);
        assert.equal(store.active()!.departureAt,Date.UTC(2002,0,1,0,1));
        store.refreshContracts(clock(Date.UTC(2001,0,1,4)),real+2000);
        assert.equal(store.get(m.id).status,'accepted');
        assert.equal(offers(store).length,12);
    } finally { store.close(); }
});

test('novas ofertas obedecem capacidade e priorizam o aeroporto da operação, inclusive sem carga útil', () => {
    const store = new Store(':memory:');
    try {
        store.chooseBase('SBJE');
        store.configure({...defaults,seats:1,maxCargoKg:12});
        store.refreshContracts(clock(),real,true);
        assert.equal(offers(store).length,12);
        assert.ok(offers(store).filter(m=>m.origin.code==='SBJE').length>=2);
        for (const m of offers(store)) { assert.equal(m.type,'cargo');assert.equal(loadError(m,store.settings()),null);assert.ok(m.cargoKg<=12); }
        store.configure({...store.settings(),maxTakeoffKg:defaults.emptyKg+defaults.pilotKg+defaults.plannedFuelKg});
        assert.deepEqual(store.refreshContracts(clock(game+1000),real,true),{expired:12,added:0});
        assert.equal(offers(store).length,0);
        store.configure({...store.settings(),maxTakeoffKg:defaults.maxTakeoffKg});
        store.refreshContracts(clock(game+2000),real);
        assert.equal(offers(store).length,12);
        assert.ok(offers(store).every(m=>m.offer));
    } finally { store.close(); }
});

test('cartões mostram validade e bloqueiam vencidos; painel explica renovação e motivos de encerramento', () => {
    const store = new Store(':memory:');
    try {
        store.refreshContracts(clock(),real);
        const m = quote(offers(store)[0],defaults,real,clock());
        const html = renderToStaticMarkup(React.createElement(Contract,{m,s:defaults,now:game,disabled:false,accept:()=>{}}));
        assert.match(html,/Aceitar até/);assert.match(html,/min restantes/);assert.match(html,/X-Plane/);
        const ended = renderToStaticMarkup(React.createElement(Contract,{m,s:defaults,now:m.offer!.expiresAt,disabled:false,accept:()=>{}}));
        assert.match(ended,/Oferta expirada/);assert.match(ended,/disabled/);
        store.refreshContracts(clock(),real,true);
        const panel = renderToStaticMarkup(React.createElement(ContractMarketPanel,{state:{mode:'career',simulatorNow:game,missions:store.missions(),telemetry:null} as unknown as State,busy:false,act:async()=>true}));
        assert.match(panel,/Renovar ofertas/);assert.match(panel,/automaticamente/);assert.match(panel,/Substituída ao renovar/);
        assert.doesNotMatch(panel,/NaN|undefined/);
    } finally { store.close(); }
});
