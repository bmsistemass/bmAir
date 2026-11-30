import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { initialDemo } from '../server/demo.js';
import { defaults, newRuntime, money, type Mission } from '../shared/model.js';
import { estimateFlightCosts, recordedFlightCosts } from '../shared/flight-costs.js';
import { FlightCostPanel } from '../client/flight-costs.js';

const day = Date.UTC(2001, 10, 30), dayMs = 86400000;
function setup(path = ':memory:') {
    const store = new Store(path);
    store.chooseBase('SNIG'); store.fleetAction('rent', 'c172');
    store.fleetAction('select', store.operations().fleet.aircraft.find(a=>a.ownership==='rented')!.id);
    return store;
}
function start(store: Store, id: string, at = day + 10 * 3600000) {
    const template = store.get('CE-002');
    const offer: Mission = { ...template, id, status:'available', category:'light_cargo', type:'cargo', passengers:0, cargoKg:20, fleet:undefined, rentalMinimumDays:undefined, runtime:newRuntime(), rules:null, departureAt:null, arrivalAt:null, finishedAt:null, costCents:0 };
    store.save(offer);
    const engine = new Engine(store); engine.accept(id);
    const m = store.active()!; m.timeBasis='simulator'; m.acceptedSimulatorAt=at; store.save(m);
    const t = { ...initialDemo(m, 1000000), simulatorAt:at };
    engine.start(t,true,t.at);
    return { engine, t };
}
function finish(store: Store, hours: number, at = day + 12 * 3600000) {
    const m=store.active()!; m.runtime.airSeconds=hours*3600;
    store.settle(m,true,1000000,at);
    store.confirmLocation('SNIG');
    return store.get(m.id);
}

test('aeronave parada paga mínimo por dia local do simulador uma única vez', () => {
    const store=setup();
    try {
        const balance=store.balance();
        store.observeRentalClock({basis:'simulator',at:day});
        assert.equal(store.balance(),balance-19500);
        for(let i=0;i<10;i++)store.observeRentalClock({basis:'simulator',at:day+i*1000});
        assert.equal(store.balance(),balance-19500);
        assert.equal(store.operations().rentalDays![0].flights,0);
        assert.equal(store.operations().rentalDays![0].totalCents,19500);
        store.observeRentalClock({basis:'simulator',at:day+dayMs});
        assert.equal(store.balance(),balance-39000);
        store.observeRentalClock({basis:'simulator',at:day});
        assert.equal(store.balance(),balance-39000);
        assert.equal(store.ledger().filter(e=>e.kind==='rental_minimum').length,2);
    } finally {store.close();}
});

test('horas voadas consomem o mínimo e mais voos dividem somente o complemento', () => {
    const store=setup();
    try {
        const balance=store.balance();
        start(store,'MIN-1'); const first=finish(store,1);
        assert.equal(recordedFlightCosts(first,store.ledger())!.rentalCents,19500);
        assert.equal(store.balance(),balance-22000-19500);
        start(store,'MIN-2');
        const projected=store.rentalProjection({...store.active()!,runtime:{...store.active()!.runtime,airSeconds:3600}},{basis:'simulator',at:day+13*3600000});
        assert.equal(estimateFlightCosts(projected).rentalCents,9750);
        const second=finish(store,1);
        assert.equal(recordedFlightCosts(store.get(first.id),store.ledger())!.rentalCents,9750);
        assert.equal(recordedFlightCosts(second,store.ledger())!.rentalCents,9750);
        assert.equal(store.balance(),balance-44000-19500);
        assert.equal(store.get(first.id).costCents,31750);
        start(store,'MIN-3'); const third=finish(store,2);
        const summary=store.operations().rentalDays![0];
        assert.equal(summary.hourlyCentsCharged,26000);
        assert.equal(summary.minimumExtraCents,0);
        assert.equal(summary.totalCents,26000);
        assert.equal(summary.flights,3);
        assert.equal(recordedFlightCosts(store.get(first.id),store.ledger())!.rentalCents,6500);
        assert.equal(recordedFlightCosts(third,store.ledger())!.rentalCents,13000);
        assert.equal(store.balance(),balance-88000-26000);
        const after=store.balance(); assert.equal(store.settle(third,true,1000000,day),false); assert.equal(store.balance(),after);
    } finally {store.close();}
});

test('dia seguinte gera outro mínimo e não redistribui custos entre datas diferentes', () => {
    const store=setup();
    try {
        start(store,'D1');const first=finish(store,1);
        start(store,'D2',day+dayMs+3600000);finish(store,4,day+dayMs+5*3600000);
        assert.equal(recordedFlightCosts(store.get(first.id),store.ledger())!.rentalCents,19500);
        assert.deepEqual(store.operations().rentalDays!.map(d=>d.totalCents),[26000,19500]);
    } finally {store.close();}
});

test('meia-noite divide segundos observados e aplica mínimo nos dois dias do voo', () => {
    const store=setup();
    try {
        const at=day+dayMs-11000, {engine,t}=start(store,'NIGHT',at);
        engine.ingest({...t,at:t.at+1000,simulatorAt:at+1000,onGround:false,speedMps:55},true,t.at+1000);
        engine.ingest({...t,at:t.at+2000,simulatorAt:at+21000,onGround:false,speedMps:55},true,t.at+2000);
        const active=store.active()!;
        assert.equal(active.runtime.airSeconds,1);
        store.settle(active,true,t.at+2000,at+21000);
        const done=store.get(active.id), costs=recordedFlightCosts(done,store.ledger())!;
        assert.equal(done.rentalMinimumDays!.length,2);
        assert.equal(costs.rentalCents,39000);
        const rows=store.db.prepare('SELECT seconds FROM rental_day_usage WHERE missionId=?').all(done.id);
        assert.deepEqual(rows.map(r=>Number(r.seconds)),[0.5,0.5]);
    } finally {store.close();}
});

test('cobrança depende do relógio do jogo, não da data real, e não alcança aeronaves próprias', () => {
    const store=new Store(':memory:');
    try {
        const before=store.balance();
        store.observeRentalClock({basis:'simulator',at:day});assert.equal(store.balance(),before);
        store.chooseBase('SNIG');store.fleetAction('rent','c172');
        const rentedBalance=store.balance();
        assert.equal(rentedBalance,before-60000-19500);
        store.observeRentalClock({basis:'simulator',at:null});
        store.observeRentalClock({basis:'system',at:Date.now()});
        assert.equal(store.balance(),rentedBalance);
        store.observeRentalClock({basis:'simulator',at:day});
        assert.equal(store.balance(),rentedBalance);
        // A alugada é cobrada inclusive enquanto a aeronave própria está selecionada.
        assert.equal(store.operations().fleet.activeId,'starter-c172');
    } finally {store.close();}
});

test('devolução encerra futuras diárias, e reinício conserva rateio, extrato e idempotência', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-rental-minimum-')),path=join(dir,'career.sqlite');
    let store=setup(path);
    try {
        start(store,'PERSIST');const first=finish(store,1);
        const ledger=store.ledger(), costs=recordedFlightCosts(first,ledger);
        store.close();store=new Store(path);
        assert.deepEqual(store.ledger(),ledger);
        store.observeRentalClock({basis:'simulator',at:day});assert.deepEqual(store.ledger(),ledger);
        const rented=store.operations().fleet.activeId;
        store.fleetAction('select','starter-c172');store.fleetAction('return',rented);
        const balance=store.balance();store.observeRentalClock({basis:'simulator',at:day+dayMs});
        assert.equal(store.balance(),balance);
        assert.deepEqual(recordedFlightCosts(store.get(first.id),store.ledger()),costs);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('falha no rateio reverte liquidação e redistribuição das missões anteriores', () => {
    const store=setup();
    try {
        start(store,'ROLL-1');const first=finish(store,1);
        start(store,'ROLL-2');const active=store.active()!,ledger=store.ledger(),firstBefore=store.get(first.id);
        store.db.exec("CREATE TRIGGER fail_share BEFORE UPDATE ON ledger WHEN OLD.kind='rental_minimum_share' BEGIN SELECT RAISE(ABORT,'rateio indisponivel'); END");
        active.runtime.airSeconds=3600;
        assert.throws(()=>store.settle(active,true,1000000,day+12*3600000),/rateio indisponivel/);
        assert.deepEqual(store.ledger(),ledger);
        assert.deepEqual(store.get(first.id),firstBefore);
        assert.equal(store.active()!.status,'accepted');
    } finally {store.close();}
});

test('mínimo e rateio são apresentados separadamente das horas e da operação', () => {
    const store=setup();
    try {
        start(store,'UI');const mission=finish(store,1);
        const html=renderToStaticMarkup(React.createElement(FlightCostPanel,{mission,ledger:store.ledger()}));
        assert.match(html,/Complemento do mínimo diário/);
        assert.ok(html.includes(money(13000)));
        assert.match(html,/3 h\/dia/);
        assert.doesNotMatch(html,/NaN|undefined|Infinity/);
    } finally {store.close();}
});

test('virada do ano usa o mesmo dia do jogo para observação global e missão', () => {
    const store=setup();
    try {
        const end=Date.UTC(2001,11,31,23,59,59), rawStart=Date.UTC(2001,0,1,0,0,1);
        store.observeRentalClock({basis:'simulator',at:end});
        store.observeRentalClock({basis:'simulator',at:rawStart});
        start(store,'YEAR',rawStart);
        finish(store,1,rawStart+3600000);
        const days=store.operations().rentalDays!;
        assert.equal(days.length,2);
        assert.deepEqual(days.map(d=>d.day),['2002-01-01','2001-12-31']);
        assert.equal(days[0].totalCents,19500);
        assert.equal(days[1].totalCents,19500);
        store.observeRentalClock({basis:'simulator',at:rawStart+5000});
        assert.equal(store.operations().rentalDays!.length,2);
    } finally {store.close();}
});

test('horas de voo livre consomem o mínimo e só cobram excedente quando ultrapassam a reserva', () => {
    const store=setup();
    try {
        const balance=store.balance();
        store.observeRentalClock({basis:'simulator',at:day});
        store.addFlightSeconds(2*3600);
        assert.equal(store.balance(),balance-19500);
        assert.equal(store.operations().rentalDays![0].flightSeconds,7200);
        assert.equal(store.operations().rentalDays![0].minimumExtraCents,6500);
        store.addFlightSeconds(2*3600);
        assert.equal(store.balance(),balance-26000);
        assert.equal(store.operations().rentalDays![0].minimumExtraCents,0);
        assert.equal(store.operations().rentalDays![0].totalCents,26000);
    } finally {store.close();}
});

test('voo livre posterior abate complemento já rateado sem duplicar o débito do dia', () => {
    const store=setup();
    try {
        start(store,'BEFORE-FREE');const m=finish(store,1);
        const before=store.balance();
        store.addFlightSeconds(2*3600);
        assert.equal(store.balance(),before);
        assert.equal(recordedFlightCosts(store.get(m.id),store.ledger())!.rentalCents,6500);
        assert.equal(store.operations().rentalDays![0].totalCents,19500);
    } finally {store.close();}
});

test('rateio de centavos conserva o mínimo exato e separa exemplares alugados', () => {
    const store=setup();
    try {
        const aircraft=store.operations().fleet.aircraft.find(a=>a.ownership==='rented')!;
        aircraft.rentalTerms!.hourlyCents=6501;
        store.db.prepare('UPDATE fleet_aircraft SET body=? WHERE id=?').run(JSON.stringify(aircraft),aircraft.id);
        start(store,'CENTS-1');const first=finish(store,1);
        start(store,'CE-001');
        const active=store.active()!;active.runtime.airSeconds=1800;
        const projected=estimateFlightCosts(store.rentalProjection(active,{basis:'simulator',at:day+12*3600000}));
        const second=finish(store,0.5);
        assert.equal(recordedFlightCosts(second,store.ledger())!.rentalCents,projected.rentalCents);
        assert.equal(recordedFlightCosts(store.get(first.id),store.ledger())!.rentalCents + recordedFlightCosts(second,store.ledger())!.rentalCents,19503);
        const before=store.balance();store.fleetAction('rent','c172');
        assert.equal(store.balance(),before-60000-19500);
        assert.equal(store.operations().rentalDays!.length,2);
        assert.deepEqual(store.operations().rentalDays!.map(d=>d.flights).sort(),[0,2]);
    } finally {store.close();}
});

test('migração de voo em andamento não cria diárias para datas anteriores à atualização', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-minimum-cutover-')),path=join(dir,'career.sqlite');
    let store=setup(path);
    try {
        new Engine(store).accept('CE-002');
        const previous=store.active()!;
        previous.timeBasis='simulator';previous.departureAt=day-2*dayMs;previous.acceptedSimulatorAt=previous.departureAt;
        previous.runtime.started=true;previous.runtime.airSeconds=3600;
        delete previous.fleet!.rentalMinimumDailyHours;
        store.save(previous);
        const ledger=store.ledger();store.close();store=new Store(path);
        assert.deepEqual(store.ledger(),ledger);
        assert.equal(store.active()!.fleet!.rentalMinimumBaselineSeconds,3600);
        store.observeRentalClock({basis:'simulator',at:day});
        const m=store.active()!;m.runtime.airSeconds=5400;
        store.observeRentalFlight(m,day+3600000,1800,null);
        store.settle(m,true,1000000,day+3600000);
        assert.equal(store.operations().rentalDays!.length,1);
        assert.equal(store.operations().rentalDays![0].day,'2001-11-30');
        assert.equal(recordedFlightCosts(store.get(m.id),store.ledger())!.rentalCents,26000);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('voo livre não reutiliza uma data antiga quando o relógio do jogo fica indisponível', () => {
    const store=setup();
    try {
        store.observeRentalClock({basis:'simulator',at:day});
        const balance=store.balance();
        store.observeRentalClock({basis:'simulator',at:null});
        store.addFlightSeconds(4*3600);
        assert.equal(store.balance(),balance);
        assert.equal(store.operations().rentalDays![0].flightSeconds,0);
        store.observeRentalClock({basis:'simulator',at:day+dayMs});
        store.addFlightSeconds(3600);
        assert.equal(store.operations().rentalDays![0].flightSeconds,3600);
        assert.equal(store.operations().rentalDays![1].flightSeconds,0);
    } finally {store.close();}
});
