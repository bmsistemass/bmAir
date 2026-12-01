import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { initialDemo } from '../server/demo.js';
import { saveCareer, readCareer } from '../server/career.js';
import { settingsSchema } from '../server/config.js';
import { defaults, money, type Mission } from '../shared/model.js';
import { estimatedMissionRevenue } from '../shared/revenue.js';
import { recordedFlightCosts } from '../shared/flight-costs.js';
import { SettingsForm } from '../client/settings-form.js';
import { RevenueDetails } from '../client/revenue-panel.js';
import { Contract } from '../client/contract-card.js';
import { createApp } from '../server/app.js';

const ready=(m:Mission,seconds=1800)=>Object.assign(m.runtime,{started:true,tookOff:true,airSeconds:seconds,parkedSeconds:15,needsResume:false});

test('passageiros recebem apenas passagens e bagagens, independentemente de hora, distância e carga',()=>{
    const store=new Store(':memory:');
    try {
        const settings={...defaults,perPassenger:200,perBaggageKg:3,baggageKg:15,noPassengerBilling:'hourly' as const,hourlyPay:9999,fixedPay:9999,perKm:999,perCargoKg:999};
        const m={...store.get('CE-001'),passengers:2,cargoKg:50,category:'air_taxi' as const};
        const first=quote(m,settings,1000), p=first.terms!.pricing!;
        assert.equal(p.mode,'passengers');assert.equal(p.passengerCents,40000);assert.equal(p.baggageCents,9000);
        assert.equal(p.hourlyRateCents,0);assert.equal(p.fixedCents,0);assert.equal(p.distanceCents,0);assert.equal(p.cargoCents,0);
        assert.equal(first.payCents,Math.round(49000*first.terms!.demand!.multiplier));
        assert.equal(quote({...m,distanceKm:999},settings,1000).payCents,first.payCents);
        assert.equal(quote(m,{...settings,noPassengerBilling:'cargo',hourlyCost:9999},1000).payCents,first.payCents);
        const noBags=quote(m,{...settings,baggageKg:0},1000);
        assert.equal(noBags.terms!.pricing!.baggageCents,0);
        assert.equal(noBags.payCents,Math.round(40000*noBags.terms!.demand!.multiplier));
    } finally {store.close();}
});

test('tarifas e bagagens dos passageiros ficam fixadas no aceite; custos continuam separados',()=>{
    const store=new Store(':memory:');
    try {
        store.configure({...defaults,perPassenger:300,perBaggageKg:4,noPassengerBilling:'hourly',hourlyPay:5000});
        new Engine(store).accept('CE-001');
        const m=store.active()!,pay=m.payCents,pricing=structuredClone(m.terms!.pricing);
        store.configure({...store.settings(),perPassenger:1000,perBaggageKg:100,hourlyPay:10000,baggageKg:0});
        assert.deepEqual(store.active()!.terms!.pricing,pricing);
        assert.equal(store.manifest(m.id)!.passengers[0].baggageKg,10);
        ready(m,3600);store.settle(m);
        const done=store.get(m.id);
        assert.equal(done.payCents,pay);
        assert.equal(done.costCents,22000);
        assert.equal(store.ledger().find(e=>e.kind==='revenue')!.amountCents,pay);
    } finally {store.close();}
});

test('sem passageiros o modo por hora usa somente tarifa e horas observadas, preservadas no contrato',()=>{
    const store=new Store(':memory:');
    try {
        store.configure({...defaults,noPassengerBilling:'hourly',hourlyPay:600,fixedPay:99999,perKm:99999,perCargoKg:99999});
        new Engine(store).accept('CE-002');const m=store.active()!,pricing=m.terms!.pricing!;
        assert.equal(pricing.mode,'hourly');assert.equal(pricing.hourlyRateCents,60000);
        assert.equal(pricing.fixedCents+pricing.distanceCents+pricing.cargoCents,0);
        const factor=pricing.multiplier;
        store.configure({...store.settings(),hourlyPay:9000,noPassengerBilling:'cargo',hourlyCost:999});
        ready(m,5400);
        assert.equal(estimatedMissionRevenue(m),Math.round(90000*factor));
        store.settle(m);
        const done=store.get(m.id),expected=Math.round(90000*factor);
        assert.equal(done.payCents,expected);assert.equal(done.terms!.basePayCents,expected);
        assert.equal(done.costCents,33000);
        assert.equal(store.balance(),500000+expected-33000);
        const ledger=store.ledger();assert.equal(store.settle(done),false);assert.deepEqual(store.ledger(),ledger);
    } finally {store.close();}
});

test('modo carga continua disponível sem passageiros; reposicionamento não gera receita por hora',()=>{
    const store=new Store(':memory:');
    try {
        const m=store.get('CE-002'),cargo=quote(m,defaults,1000);
        assert.equal(cargo.terms!.pricing!.mode,'cargo');
        assert.equal(cargo.payCents,Math.round((defaults.fixedPay+m.distanceKm*defaults.perKm+m.cargoKg*defaults.perCargoKg)*100*cargo.terms!.demand!.multiplier));
        const reposition=quote({...m,type:'reposition',category:'reposition',cargoKg:0},{...defaults,noPassengerBilling:'hourly',hourlyPay:9000},1000);
        assert.equal(reposition.payCents,0);assert.equal(reposition.terms!.pricing!.mode,'reposition');
    } finally {store.close();}
});

test('cancelamento não recebe horas de receita; aluguel e operação continuam como despesas',()=>{
    const store=new Store(':memory:');
    try {
        store.configure({...defaults,noPassengerBilling:'hourly',hourlyPay:600});
        store.chooseBase('SNIG');store.fleetAction('rent','c172');store.fleetAction('select',store.operations().fleet.aircraft.find(a=>a.ownership==='rented')!.id);
        const engine=new Engine(store);engine.accept('CE-002');
        const m=store.active()!,at=Date.UTC(2001,10,30,10);
        m.timeBasis='simulator';m.acceptedSimulatorAt=at;store.save(m);
        const t={...initialDemo(m,1000000),simulatorAt:at};engine.start(t,true,t.at);
        const active=store.active()!;ready(active,1800);store.settle(active,true,t.at+1800000,at+1800000);
        const done=store.get(m.id),costs=recordedFlightCosts(done,store.ledger())!;
        assert.equal(estimatedMissionRevenue(done),0);
        assert.equal(store.ledger().filter(e=>e.kind==='revenue').length,0);
        assert.equal(costs.operationCents,11000);assert.equal(costs.rentalCents,19500);
    } finally {store.close();}
});

test('migração acrescenta configurações de receita sem reprecificar contratos anteriores',()=>{
    const dir=mkdtempSync(join(tmpdir(),'bm-revenue-migration-')),path=join(dir,'career.sqlite');let store=new Store(path);
    try {
        new Engine(store).accept('CE-001');const m=store.active()!;
        delete m.terms!.pricing;m.payCents=123456;m.terms!.basePayCents=123456;
        store.save(m);
        const oldSettings={...store.settings(),perCargoKg:7} as Partial<typeof defaults>;
        delete oldSettings.perBaggageKg;delete oldSettings.noPassengerBilling;delete oldSettings.hourlyPay;
        store.db.prepare('UPDATE config SET body=? WHERE id=1').run(JSON.stringify(oldSettings));
        const ledger=store.ledger();store.close();store=new Store(path);
        assert.equal(store.settings().perBaggageKg,7);assert.equal(store.settings().noPassengerBilling,'cargo');
        assert.equal(store.settings().hourlyPay,650);assert.deepEqual(store.ledger(),ledger);
        const resumed=store.active()!;assert.equal(resumed.terms!.pricing,undefined);ready(resumed);store.settle(resumed);
        assert.equal(store.get(m.id).payCents,123456);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('configurações validam a opção exclusiva de receita e exibem hora somente no modo sem passageiros',()=>{
    assert.throws(()=>settingsSchema.parse({...defaults,noPassengerBilling:'passengers_and_hourly'}));
    assert.throws(()=>settingsSchema.parse({...defaults,perBaggageKg:-1}));
    assert.throws(()=>settingsSchema.parse({...defaults,hourlyPay:Infinity}));
    const dir=mkdtempSync(join(tmpdir(),'bm-revenue-form-')),app=createApp(dir,{pluginTransport:false});
    try {
        const state=app.state('demo');
        const render=()=>renderToStaticMarkup(React.createElement(SettingsForm,{state,busy:false,save:async()=>true}));
        const cargo=render();
        assert.match(cargo,/Receita com passageiros/);assert.match(cargo,/name="perPassenger"/);assert.match(cargo,/name="perBaggageKg"/);
        assert.match(cargo,/name="hourlyCost"/);assert.match(cargo,/name="fixedPay"/);assert.doesNotMatch(cargo,/name="hourlyPay"/);
        state.settings={...state.settings,noPassengerBilling:'hourly'};
        const hourly=render();assert.match(hourly,/name="hourlyPay"/);assert.doesNotMatch(hourly,/name="fixedPay"/);
        assert.match(hourly,/name="perPassenger"/);assert.match(hourly,/name="hourlyCost"/);
        assert.doesNotMatch(hourly,/NaN|undefined|Infinity/);
    } finally {app.close();rmSync(dir,{recursive:true});}
});

test('cartões e receita mostram passagens, bagagens e modalidade por hora sem acumular cobranças',()=>{
    const store=new Store(':memory:');
    try {
        const s={...defaults,noPassengerBilling:'hourly' as const},m=quote(store.get('CE-001'),s,1000);
        const passenger=renderToStaticMarkup(React.createElement(Contract,{m,s,disabled:false,accept:()=>{}}));
        assert.match(passenger,/Passagens:/);assert.match(passenger,/Bagagens \(10 kg\)/);assert.match(passenger,/Somente passagens e bagagens/);
        const hourly=quote(store.get('CE-002'),s,1000);
        const html=renderToStaticMarkup(React.createElement(RevenueDetails,{mission:hourly}));
        assert.match(html,/HORA SEM PASSAGEIROS/);assert.ok(html.includes(money(65000)));assert.doesNotMatch(html,/Passagens:/);
    } finally {store.close();}
});

test('sequência por hora mantém tarifas e paga bônus sobre receitas efetivas das etapas',()=>{
    const store=new Store(':memory:');
    try {
        store.configure({...defaults,noPassengerBilling:'hourly',hourlyPay:600});store.chooseBase('SBJE');
        saveCareer(store.db,{...readCareer(store.db),xp:650,reputation:90});
        const offer=store.operations().journeyOffers.find(o=>o.type==='cargo')!;store.startJourney(offer.id);
        const snapshot=structuredClone(store.journey()!.legs.map(m=>m.terms!.pricing));
        store.configure({...store.settings(),noPassengerBilling:'cargo',hourlyPay:9000});
        let index=0,total=0;
        while(store.journey()) {
            const m=store.active()!;assert.deepEqual(m.terms!.pricing,snapshot[index]);
            const seconds=[1800,4500,7200][index];ready(m,seconds);
            const expected=Math.round(seconds/3600*60000*m.terms!.pricing!.multiplier);
            store.settle(m,false,m.schedule!.arrivalAt);total+=expected;
            assert.equal(store.get(m.id).payCents,expected);
            index++;
            if(store.journey())store.nextJourneyLeg();
        }
        const journey=store.operations().journeys[0];
        assert.equal(journey.bonusPaidCents,Math.round(total*0.15));
        assert.equal(store.ledger().filter(e=>e.kind==='journey_bonus').length,1);
    } finally {store.close();}
});

test('encomenda por hora calcula bônus e multa sobre a receita efetiva observada',()=>{
    for(const late of [false,true]) {
        const store=new Store(':memory:');
        try {
            store.configure({...defaults,noPassengerBilling:'hourly',hourlyPay:600});
            saveCareer(store.db,{...readCareer(store.db),xp:650,reputation:90});
            const offer=store.get('CE-002');offer.category='express_cargo';store.save(offer);
            new Engine(store).accept(offer.id);
            const m=store.active()!,base=Math.round(60000*m.terms!.pricing!.multiplier);
            ready(m,3600);m.departureAt=m.schedule!.departureAt;
            assert.equal(estimatedMissionRevenue(m,late),base+(late?0:Math.round(base*0.25)));
            const arrival=m.schedule!.arrivalAt+(late?(m.schedule!.graceSeconds+1)*1000:0);
            store.settle(m,false,arrival);
            const done=store.get(m.id);
            assert.equal(done.terms!.basePayCents,base);
            assert.equal(done.payCents,base+(late?0:Math.round(base*0.25)));
            assert.equal(done.punctuality!.fineCents,late?Math.round(base*0.05):0);
        } finally {store.close();}
    }
});
