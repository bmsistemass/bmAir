import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { Boarding } from '../server/boarding.js';
import { flight, initialDemo } from '../server/demo.js';
import { saveCareer, readCareer } from '../server/career.js';
import { checkAchievements } from '../server/achievements.js';
import { selectedAircraft, saveAircraft } from '../server/fleet.js';
import { demandQuote, demandView } from '../shared/demand.js';
import { defaults, type Mission } from '../shared/model.js';
import { aircraftCatalog, maintenanceDue } from '../shared/operations.js';
import { createApp } from '../server/app.js';
import { PassengerPlugin } from '../server/passenger-plugin.js';
import { FleetPanel, JourneysPanel, DemandPanel, AchievementsPanel, EvaluationPanel } from '../client/operations-panel.js';

function settleReady(store: Store, seconds = 1800) {
    const mission = store.active()!;
    Object.assign(mission.runtime, { started:true,tookOff:true,airSeconds:seconds,parkedSeconds:15 });
    store.settle(mission);
    return store.get(mission.id);
}
function unlock(store: Store, base='SBJE') {
    saveCareer(store.db,{...readCareer(store.db),xp:650,reputation:90});
    store.chooseBase(base);
}
function fly(store: Store, scenario: 'normal'|'hard-landing'='normal', patch?: (mission: Mission, frame: ReturnType<typeof initialDemo>) => void) {
    const engine=new Engine(store), boarding=new Boarding(store), mission=store.active()!, start=initialDemo(mission,1000000);
    if(mission.type==='passengers') boarding.board(start,true,start.at);
    engine.start(start,true,start.at);
    for(const frame of flight(mission,scenario,start.at+1000)) {
        patch?.(mission,frame.t);
        engine.ingest(frame.t,frame.connected,frame.t.at);
    }
    return store.get(mission.id);
}

test('sequência preserva tarifas, exige desembarque por parada e paga bônus único após todas as etapas', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-journey-')),path=join(dir,'career.sqlite');
    let store=new Store(path);
    try {
        unlock(store);
        const offer=store.operations().journeyOffers.find(o=>o.type==='passengers')!;
        store.startJourney(offer.id);
        const journey=store.journey()!, frozen=structuredClone(journey.legs.map(m=>m.terms));
        assert.throws(()=>store.nextJourneyLeg(),/Conclua/);
        assert.throws(()=>new Engine(store).accept('CE-001'),/sequência/);
        assert.throws(()=>store.fleetAction('select','starter-c172'),/Conclua/);
        assert.throws(()=>store.configure({...store.settings(),emptyKg:800}),/perfil/);
        store.configure({...store.settings(),perKm:99});
        const first=fly(store);
        assert.equal(first.status,'completed');
        assert.equal(store.ledger().filter(l=>l.kind==='journey_bonus').length,0);
        assert.throws(()=>store.nextJourneyLeg(),/desembarque/);
        new Boarding(store).disembark(first.runtime.anchor,true,first.runtime.anchor!.at);
        store.close();store=new Store(path);
        assert.equal(store.journey()!.id,journey.id);
        assert.deepEqual(store.journey()!.legs.map(m=>m.terms),frozen);
        store.nextJourneyLeg();
        assert.deepEqual(store.active()!.terms,frozen[1]);
        let last=fly(store);
        while(store.journey()) {
            new Boarding(store).disembark(last.runtime.anchor,true,last.runtime.anchor!.at);
            store.nextJourneyLeg();
            last=fly(store);
        }
        const done=store.operations().journeys.find(j=>j.id===journey.id)!;
        assert.equal(done.status,'completed');
        assert.equal(done.bonusPaidCents,journey.bonusCents);
        assert.equal(store.ledger().filter(l=>l.kind==='journey_bonus').length,1);
        const balance=store.balance();
        assert.equal(store.settle(last),false);
        assert.equal(store.balance(),balance);
        assert.ok(store.operations().achievements.find(a=>a.id==='first-journey')!.unlockedAt);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('cancelamento de etapa encerra sequência sem bônus; encerrar entre etapas preserva voos já pagos', () => {
    for(const between of [false,true]) {
        const store=new Store(':memory:');
        try {
            unlock(store);
            store.startJourney(store.operations().journeyOffers.find(o=>o.type==='cargo')!.id);
            if(between) {settleReady(store);store.cancelJourney();}
            else new Engine(store).cancel();
            assert.equal(store.journey(),null);
            assert.equal(store.operations().journeys[0].status,'cancelled');
            assert.equal(store.ledger().filter(l=>l.kind==='journey_bonus').length,0);
            assert.equal(store.ledger().filter(l=>l.kind==='revenue').length,between?1:0);
            assert.throws(()=>store.nextJourneyLeg(),/Conclua/);
        } finally {store.close();}
    }
});

test('falha no bônus reverte última etapa, frota, recompensa e pagamento juntos', () => {
    const store=new Store(':memory:');
    try {
        unlock(store);
        store.startJourney(store.operations().journeyOffers.find(o=>o.type==='cargo')!.id);
        settleReady(store);store.nextJourneyLeg();
        const before=store.active()!, journey=store.journey(), profile=store.career(), ledger=store.ledger(), fleet=store.operations().fleet;
        store.db.exec("CREATE TRIGGER fail_journey_bonus BEFORE INSERT ON ledger WHEN NEW.kind='journey_bonus' BEGIN SELECT RAISE(ABORT,'bonus indisponivel'); END");
        assert.throws(()=>settleReady(store),/bonus indisponivel/);
        assert.deepEqual(store.active(),before);
        assert.deepEqual(store.journey(),journey);
        assert.deepEqual(store.career(),profile);
        assert.deepEqual(store.ledger(),ledger);
        assert.deepEqual(store.operations().fleet,fleet);
    } finally {store.close();}
});

test('compra/aluguel validam saldo e nível; troca salva perfis e devolução não cobra novamente', () => {
    const store=new Store(':memory:');
    try {
        store.chooseBase('SBFZ');
        const initial=store.balance();
        assert.throws(()=>store.fleetAction('buy','c172'),/Saldo/);
        assert.throws(()=>store.fleetAction('rent','baron58'),/nível/);
        assert.throws(()=>store.fleetAction('rent','__proto__'),/inválido/);
        assert.equal(store.balance(),initial);
        assert.equal(store.operations().fleet.aircraft.length,1);
        store.fleetAction('rent','c172');
        assert.equal(store.balance(),initial-aircraftCatalog.c172.rentalFeeCents);
        const rented=store.operations().fleet.aircraft.find(a=>a.ownership==='rented')!;
        store.fleetAction('select',rented.id);
        assert.throws(()=>store.fleetAction('return',rented.id),/Selecione/);
        store.fleetAction('select','starter-c172');
        const balance=store.balance();
        store.fleetAction('return',rented.id);store.fleetAction('return',rented.id);
        assert.equal(store.balance(),balance);
        assert.equal(store.operations().fleet.aircraft.length,1);
    } finally {store.close();}
});

test('Baron oferece perfil maior e manifesto de cinco passageiros; exige aeronave correta e não envia máscara 3D incompatível', () => {
    const store=new Store(':memory:');
    try {
        store.configure({...defaults,initialBalance:500000});
        unlock(store,'SBFZ');
        store.fleetAction('buy','baron58');
        const baron=store.operations().fleet.aircraft.find(a=>a.model==='baron58')!;
        store.fleetAction('select',baron.id);
        assert.equal(store.settings().seats,6);
        assert.equal(store.settings().emptyKg,1828);
        store.configure({...store.settings(),plannedFuelKg:100});
        const offer=store.get('CE-001');offer.passengers=5;offer.category='air_taxi';store.save(offer);
        const engine=new Engine(store);engine.accept(offer.id);
        const mission=store.active()!, start=initialDemo(mission,1000000);
        assert.equal(store.manifest(mission.id)!.passengers.length,5);
        new Boarding(store).board(start,true,start.at);
        assert.throws(()=>engine.start({...start,aircraftPath:'Aircraft/Cessna_172SP.acf'},true,start.at),/Baron/);
        engine.start(start,true,start.at);
        store.setVisualConfig({enabled:true,limit:3});
        const plugin=new PassengerPlugin(store,false);
        assert.equal(plugin.desired().mask,0);
        assert.equal(plugin.view(start).status,'incompatible');plugin.close();
        assert.throws(()=>store.fleetAction('select','starter-c172'),/Conclua/);
        assert.ok(store.operations().achievements.find(a=>a.id==='fleet-owner')!.unlockedAt);
    } finally {store.close();}
});

test('horas de voo e desgaste não são duplicados na liquidação; aluguel é cobrado por tempo observado da missão', () => {
    const store=new Store(':memory:'),engine=new Engine(store);
    try {
        store.chooseBase('SNIG');store.fleetAction('rent','c172');
        const rented=store.operations().fleet.aircraft.find(a=>a.ownership==='rented')!;
        store.fleetAction('select',rented.id);
        engine.accept('CE-002');
        store.addFlightSeconds(3600);
        const done=settleReady(store,3600);
        assert.equal(selectedAircraft(store.db).serviceSeconds,3600);
        assert.equal(selectedAircraft(store.db).totalSeconds,3600);
        assert.equal(done.costCents,defaults.hourlyCost*100+aircraftCatalog.c172.rentalHourlyCents);
        assert.equal(store.ledger().filter(l=>l.kind==='rental').length,1);
        assert.equal(store.settle(done),false);
        assert.equal(selectedAircraft(store.db).serviceSeconds,3600);
        assert.equal(store.operations().fleet.aircraft.find(a=>a.id==='starter-c172')!.locationAirportCode,'SNIG');
        assert.throws(()=>store.fleetAction('select','starter-c172'),/mesmo aeroporto/);
    } finally {store.close();}
});

test('manutenção vencida bloqueia novos voos; revisar debita uma vez e zera apenas o intervalo de serviço', () => {
    const store=new Store(':memory:'),engine=new Engine(store);
    try {
        store.configure({...defaults,initialBalance:20000});
        store.chooseBase('SNIG');
        store.addFlightSeconds(20*3600);
        assert.equal(maintenanceDue(selectedAircraft(store.db)),true);
        assert.throws(()=>engine.accept('CE-002'),/manutenção/);
        const cost=store.operations().fleet.maintenanceCents, balance=store.balance(), total=selectedAircraft(store.db).totalSeconds;
        store.fleetAction('service');
        assert.equal(store.balance(),balance-cost);
        assert.equal(selectedAircraft(store.db).totalSeconds,total);
        assert.equal(selectedAircraft(store.db).serviceSeconds,0);
        store.fleetAction('service');
        assert.equal(store.balance(),balance-cost);
        engine.accept('CE-002');
        assert.throws(()=>store.fleetAction('service'),/Conclua/);
    } finally {store.close();}
});

test('transação de frota reverte cobrança se a inclusão da aeronave falhar', () => {
    const store=new Store(':memory:');
    try {
        store.chooseBase('SBFZ');const balance=store.balance(), ledger=store.ledger();
        store.db.exec("CREATE TRIGGER fail_aircraft BEFORE INSERT ON fleet_aircraft BEGIN SELECT RAISE(ABORT,'frota indisponivel'); END");
        assert.throws(()=>store.fleetAction('rent','c172'),/frota indisponivel/);
        assert.equal(store.balance(),balance);assert.deepEqual(store.ledger(),ledger);
        assert.equal(store.operations().fleet.aircraft.length,1);
    } finally {store.close();}
});

test('demanda muda em seis horas e permanece determinística; contratos aceitos mantêm a tarifa e o período', context => {
    const period=6*3600*1000;
    context.mock.timers.enable({apis:['Date'],now:1000});
    const store=new Store(':memory:'),engine=new Engine(store);
    try {
        assert.deepEqual(demandView(1000),demandView(period-1));
        assert.notDeepEqual(demandView(1000).airports,demandView(period).airports);
        const offer=store.get('CE-002'), old=quote(offer,defaults);
        engine.accept(offer.id);const fixed=structuredClone(store.active()!.terms);
        context.mock.timers.tick(period);
        assert.notEqual(quote(offer,defaults).terms!.demand!.period,old.terms!.demand!.period);
        assert.notEqual(quote(offer,defaults).payCents,old.payCents);
        assert.deepEqual(store.active()!.terms,fixed);
        assert.equal(demandQuote('SBFZ','reposition').multiplier,1);
        settleReady(store);
        assert.equal(store.get(offer.id).payCents,old.payCents);
    } finally {store.close();}
});

test('avaliação distingue voo suave, pouso forte e dados ausentes sem inventar nota', () => {
    for(const kind of ['normal','hard-landing','missing','partial'] as const) {
        const store=new Store(':memory:'),engine=new Engine(store);
        try {
            engine.accept('CE-002');
            const done=fly(store,kind==='hard-landing'?'hard-landing':'normal',(_m,t)=>{
                if(kind==='missing') {delete t.normalG;delete t.verticalSpeedMps;}
                if(kind==='partial') delete t.normalG;
            });
            assert.equal(done.status,'completed');
            const rating=done.evaluation!;
            if(kind==='normal') {assert.ok(rating.score!>=85);assert.ok(rating.comfortCoverage>=0.9);}
            if(kind==='hard-landing') assert.ok(rating.score!<50);
            if(kind==='missing') {assert.equal(rating.score,null);assert.equal(rating.landingScore,null);assert.equal(rating.comfortScore,null);}
            if(kind==='partial') {assert.equal(rating.score,null);assert.ok(rating.landingScore!>=85);assert.equal(rating.comfortScore,null);}
        } finally {store.close();}
    }
});

test('conquistas reaproveitam histórico, persistem após perda de sequência e não repetem pagamentos', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-achievements-')),path=join(dir,'career.sqlite');let store=new Store(path);
    try {
        const missions=store.missions();
        for(const [i,m] of missions.entries()) {Object.assign(m,quote(m,defaults),{status:'completed',rules:{...defaults},finishedAt:1000+i});store.save(m);}
        store.addFlightSeconds(5*3600);
        checkAchievements(store.db);
        const awards=store.operations().achievements.filter(a=>a.unlockedAt), ledger=store.ledger(), balance=store.balance();
        assert.ok(awards.some(a=>a.id==='ten-flights'));
        assert.ok(awards.some(a=>a.id==='all-airports'));
        assert.ok(awards.some(a=>a.id==='five-hours'));
        assert.ok(awards.some(a=>a.id==='streak-five'));
        checkAchievements(store.db);store.close();store=new Store(path);
        assert.deepEqual(store.ledger(),ledger);assert.equal(store.balance(),balance);
        for(const old of awards) assert.equal(store.operations().achievements.find(a=>a.id===old.id)!.unlockedAt,old.unlockedAt);
        const next=store.missions().find(m=>m.status==='available')!;
        new Engine(store).accept(next.id);new Engine(store).cancel();
        const streak=store.operations().achievements.find(a=>a.id==='streak-five')!;
        assert.equal(streak.value,0);assert.ok(streak.unlockedAt);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('painéis da operação mostram conexões, custos, demanda, conquistas e ausência de avaliação histórica', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-operations-ui-')),app=createApp(dir,{pluginTransport:false});
    try {
        const state=app.state('demo'),props={state,busy:false,act:async()=>true,goToFlight:()=>{}};
        const fleet=renderToStaticMarkup(React.createElement(FleetPanel,props));
        assert.match(fleet,/Comprar, vender ou alugar/);assert.match(fleet,/Baron B58/);
        const connections=renderToStaticMarkup(React.createElement(JourneysPanel,props));
        assert.match(connections,/15%/);assert.match(connections,/disabled/);
        assert.match(renderToStaticMarkup(React.createElement(DemandPanel,{state})),/seis horas/);
        assert.match(renderToStaticMarkup(React.createElement(AchievementsPanel,{state})),/Ceará completo/);
        const rating=renderToStaticMarkup(React.createElement(EvaluationPanel,{mission:state.missions[0]}));
        assert.match(rating,/não medido/);assert.doesNotMatch(rating,/100\/100/);
        for(const html of [fleet,connections,rating]) assert.doesNotMatch(html,/NaN|undefined|Infinity/);
    } finally {app.close();rmSync(dir,{recursive:true});}
});

test('demanda altera conexões sem perder a variedade de categorias nos cinco períodos do ciclo', async context => {
    const {generateContracts}=await import('../server/contracts.js');
    const {categoryOf}=await import('../shared/career.js');
    context.mock.timers.enable({apis:['Date'],now:1000});
    const variants=new Set<string>();
    for(let initial=0;initial<5;initial++) {
        if(initial>0) context.mock.timers.tick(21600000);
        const store=new Store(':memory:');
        try {
            const history=store.missions().map(m=>({...m,status:'completed' as const}));
            for(let period=0;period<5;period++) {
                const offers=generateContracts(history,defaults,{xp:650,reputation:90,baseAirportCode:'SBFZ',locationAirportCode:'SNWC'},period*21600000+1000);
                assert.equal(offers.length,12);
                assert.ok(new Set(offers.map(categoryOf)).size>=5,`Ciclo inicial ${initial}, demanda ${period}`);
                assert.ok(offers.filter(m=>m.origin.code==='SNWC').length>=2);
                variants.add(offers.map(m=>`${m.origin.code}/${m.destination.code}`).join(','));
            }
        } finally {store.close()}
    }
    assert.ok(variants.size>1);
});
