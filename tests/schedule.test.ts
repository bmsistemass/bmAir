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
import { initialDemo } from '../server/demo.js';
import { readCareer, saveCareer } from '../server/career.js';
import { assessPunctuality, createSchedule } from '../shared/schedule.js';
import { defaults, type Mission } from '../shared/model.js';
import { Contract } from '../client/contract-card.js';
import { FlightTimes, PunctualityPanel } from '../client/mission-times.js';
import { createApp } from '../server/app.js';

const base=Date.UTC(2026,10,27,23,30);
function setup(xp=335,id='CE-002') {
    const store=new Store(':memory:'),engine=new Engine(store);
    saveCareer(store.db,{...readCareer(store.db),xp,reputation:70});
    engine.accept(id,base);
    return {store,engine,mission:store.active()!};
}
function completedAt(mission:Mission,extraSeconds:number) {
    mission.departureAt=mission.schedule!.departureAt;
    Object.assign(mission.runtime,{started:true,tookOff:true,airSeconds:600,parkedSeconds:15});
    return mission.schedule!.arrivalAt+(mission.schedule!.graceSeconds+extraSeconds)*1000;
}

test('ofertas mostram programação futura com data; aceite fixa horários e embarque antecipado é permitido', () => {
    const store=new Store(':memory:'),engine=new Engine(store);
    try {
        const offer=quote(store.get('CE-001'),defaults,base);
        assert.ok(offer.schedule!.departureAt>base);
        assert.ok(offer.schedule!.arrivalAt>offer.schedule!.departureAt);
        assert.equal(offer.schedule!.graceSeconds,30*60);
        engine.accept(offer.id,base);
        const mission=store.active()!;
        assert.deepEqual(mission.schedule,offer.schedule);
        const early=initialDemo(mission,mission.schedule!.departureAt-10*60*1000);
        new Boarding(store).board(early,true,early.at);
        assert.equal(store.manifest(mission.id)!.status,'boarded');
        engine.start(early,true,early.at);
        assert.equal(store.active()!.departureAt,early.at);
        assert.deepEqual(store.active()!.schedule,offer.schedule);
        assert.equal(assessPunctuality(store.active()!,early.at)!.late,false);
        store.configure({...defaults,fixedPay:900});
        assert.deepEqual(store.active()!.schedule,offer.schedule);
    } finally {store.close();}
});

test('30 minutos exatos não geram perda; blocos iniciados de atraso aplicam multa e retiram XP acumulado uma vez', () => {
    for(const extra of [0,0.001,300,300.001,86400]) {
        const {store,mission}=setup();
        try {
            const arrival=completedAt(mission,extra),initial=store.balance(),beforeXp=store.career().xp;
            const blocks=Math.ceil(extra/300),fine=Math.round(mission.terms!.basePayCents*Math.min(50,blocks*5)/100),xpLoss=Math.min(100,blocks*10);
            store.settle(mission,false,arrival);
            const done=store.get(mission.id);
            assert.equal(done.arrivalAt,arrival);
            assert.equal(done.punctuality!.late,extra>0);
            assert.equal(done.punctuality!.fineCents,fine);
            assert.equal(store.ledger().filter(l=>l.kind==='late_fee').length,extra>0?1:0);
            assert.equal(store.balance(),initial+done.payCents-done.costCents);
            assert.equal(store.career().xp,extra>0?beforeXp-xpLoss:beforeXp+mission.terms!.xpReward);
            if(extra>0) assert.equal(store.career().recentResults[0].xp,-xpLoss);
            const profile=store.career(),ledger=store.ledger();
            assert.equal(store.settle(done,false,arrival+60000),false);
            assert.deepEqual(store.career(),profile);assert.deepEqual(store.ledger(),ledger);
        } finally {store.close();}
    }
});

test('atraso usa o pior de saída e chegada sem duplicar multa; XP pode reduzir o nível e nunca fica negativo', () => {
    const {store,mission}=setup();
    try {
        completedAt(mission,1200);
        mission.departureAt=mission.schedule!.departureAt+(30*60+600)*1000;
        const arrival=mission.schedule!.arrivalAt+(30*60+1200)*1000;
        store.settle(mission,false,arrival);
        assert.equal(store.get(mission.id).punctuality!.xpPenalty,40);
        assert.equal(store.career().xp,295);
        assert.equal(store.career().level,2);
    } finally {store.close();}
    const low=setup(5);
    try {
        low.store.settle(low.mission,false,completedAt(low.mission,60));
        assert.equal(low.store.career().xp,0);
        assert.equal(low.store.career().recentResults[0].xp,-5);
    } finally {low.store.close();}
});

test('espera tolerada estende limites; espera depois da saída não apaga atraso anterior de saída', () => {
    const {store,mission}=setup();
    try {
        completedAt(mission,0);
        mission.airportWait={active:false,reason:'atc',originSeconds:600,destinationSeconds:600,departureOriginSeconds:600,previousAt:null,previousPhase:null};
        mission.departureAt=mission.schedule!.departureAt+(30*60+600)*1000;
        const arrival=mission.schedule!.arrivalAt+(30*60+1200)*1000;
        assert.equal(assessPunctuality(mission,arrival)!.late,false);
        mission.airportWait.departureOriginSeconds=0;
        assert.equal(assessPunctuality(mission,arrival)!.chargeableSeconds,600);
        mission.airportWait.departureOriginSeconds=600;
        store.settle(mission,false,arrival);
        assert.equal(store.get(mission.id).punctuality!.late,false);
        assert.equal(store.ledger().filter(l=>l.kind==='late_fee').length,0);
        assert.ok(store.career().xp>335);
    } finally {store.close();}
});

test('créditos fracionários são normalizados sem criar multa exatamente na borda da tolerância', () => {
    const {store,mission}=setup();
    try {
        completedAt(mission,0);
        mission.airportWait={active:false,reason:'atc',originSeconds:1799.99999999999,destinationSeconds:0,departureOriginSeconds:0,previousAt:null,previousPhase:null};
        const at=mission.schedule!.arrivalAt+3600000;
        assert.equal(assessPunctuality(mission,at)!.late,false);
        assert.equal(assessPunctuality(mission,at+1)!.late,true);
    } finally {store.close();}
});

test('espera só credita amostras válidas sem duplicatas, pausa, replay, lacunas ou conexão perdida', () => {
    const {store,engine,mission}=setup();
    try {
        const ground=initialDemo(mission,base);
        assert.throws(()=>engine.airportWait(true,'atc',ground,false,ground.at),/telemetria/);
        assert.throws(()=>engine.airportWait(true,'INVALID' as 'atc',ground,true,ground.at),/motivo/);
        engine.airportWait(true,'atc',ground,true,ground.at);
        for(let i=1;i<=60;i++) engine.ingest({...ground,at:base+i*1000},true,base+i*1000);
        assert.equal(store.active()!.airportWait!.originSeconds,60);
        engine.ingest({...ground,at:base+59000},true,base+60000);
        engine.ingest({...ground,at:base+60000},true,base+60000);
        assert.equal(store.active()!.airportWait!.originSeconds,60);
        engine.ingest({...ground,at:base+61000,paused:true},true,base+61000);
        engine.ingest({...ground,at:base+120000},true,base+120000);
        engine.ingest({...ground,at:base+121000},true,base+121000);
        assert.equal(store.active()!.airportWait!.originSeconds,61);
        engine.ingest({...ground,at:base+122000,replay:true},true,base+122000);
        engine.ingest({...ground,at:base+300000},false,base+300000);
        engine.ingest({...ground,at:base+3600000},true,base+3600000);
        assert.equal(store.active()!.airportWait!.originSeconds,61);
        engine.ingest({...ground,at:base+3601000},true,base+3601000);
        assert.equal(store.active()!.airportWait!.originSeconds,62);
        engine.ingest({...ground,at:base+3602000,speedMps:2},true,base+3602000);
        assert.equal(store.active()!.airportWait!.active,false);
        assert.equal(store.active()!.airportWait!.originSeconds,62);
    } finally {store.close();}
});

test('reinício mantém horários e créditos sem contar o tempo com backend desligado como espera aeroportuária', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-air-wait-')),path=join(dir,'career.sqlite');let store=new Store(path);
    try {
        let engine=new Engine(store);engine.accept('CE-002',base);
        const mission=store.active()!,schedule=structuredClone(mission.schedule),ground=initialDemo(mission,base);
        engine.airportWait(true,'apron',ground,true,base);
        engine.ingest({...ground,at:base+1000},true,base+1000);
        store.close();store=new Store(path);engine=new Engine(store);
        assert.deepEqual(store.active()!.schedule,schedule);
        engine.ingest({...ground,at:base+3600000},true,base+3600000);
        assert.equal(store.active()!.airportWait!.originSeconds,1);
        engine.ingest({...ground,at:base+3601000},true,base+3601000);
        assert.equal(store.active()!.airportWait!.originSeconds,2);
    } finally {if(store.db.isOpen)store.close();rmSync(dir,{recursive:true});}
});

test('espera no destino impede conclusão prematura e libera estacionamento após encerrar', () => {
    const {store,engine,mission}=setup();
    try {
        mission.departureAt=mission.schedule!.departureAt;
        Object.assign(mission.runtime,{started:true,tookOff:true,airSeconds:600,anchor:null,previous:null});store.save(mission);
        const at=mission.schedule!.arrivalAt,ground={...initialDemo(mission,at),lat:mission.destination.lat,lon:mission.destination.lon};
        engine.airportWait(true,'apron',ground,true,at);
        for(let i=1;i<=40;i++) engine.ingest({...ground,at:at+i*1000},true,at+i*1000);
        assert.equal(store.active()!.runtime.parkedSeconds,0);
        assert.equal(store.active()!.arrivalAt,null);
        assert.equal(store.active()!.airportWait!.destinationSeconds,40);
        engine.airportWait(false,'apron',{...ground,at:at+40000},true,at+40000);
        for(let i=41;i<=56;i++) engine.ingest({...ground,at:at+i*1000},true,at+i*1000);
        assert.equal(store.get(mission.id).status,'completed');
        assert.ok(store.get(mission.id).arrivalAt!>=at+55000);
        assert.equal(store.get(mission.id).punctuality!.late,false);
    } finally {store.close();}
});

test('sequências fixam horários encadeados e propagam apenas a espera observada da etapa anterior', () => {
    const store=new Store(':memory:');
    try {
        saveCareer(store.db,{...readCareer(store.db),xp:650,reputation:90});store.chooseBase('SBJE');
        const offer=store.operations(base).journeyOffers.find(o=>o.type==='cargo')!;
        store.startJourney(offer.id,base);
        const journey=store.journey()!,first=store.active()!,next=journey.legs[1];
        assert.deepEqual(journey.legs.map(m=>m.schedule),offer.schedules);
        assert.equal(next.schedule!.departureAt,first.schedule!.arrivalAt+15*60*1000);
        first.departureAt=first.schedule!.departureAt;
        Object.assign(first.runtime,{started:true,tookOff:true,airSeconds:600,parkedSeconds:15});
        first.airportWait={active:false,reason:'atc',originSeconds:600,destinationSeconds:60,departureOriginSeconds:600,previousAt:null,previousPhase:null};
        store.settle(first,false,first.schedule!.arrivalAt+660000);
        assert.equal(store.journey()!.legs[1].schedule!.carriedAirportSeconds,660);
        const scheduled=structuredClone(store.journey()!.legs[1].schedule);
        store.nextJourneyLeg(first.schedule!.arrivalAt+1000000);
        assert.deepEqual(store.active()!.schedule,scheduled);
        assert.equal(store.active()!.schedule!.departureAt,next.schedule!.departureAt);
    } finally {store.close();}
});

test('contrato legado não recebe multa retroativa; cancelamento novo em atraso não apaga a penalidade', () => {
    const legacy=setup();
    try {
        delete legacy.mission.schedule;legacy.store.save(legacy.mission);
        Object.assign(legacy.mission.runtime,{started:true,tookOff:true,airSeconds:600,parkedSeconds:15});
        legacy.store.settle(legacy.mission,false,base+86400000);
        assert.equal(legacy.store.ledger().filter(l=>l.kind==='late_fee').length,0);
        assert.ok(legacy.store.career().xp>335);
    } finally {legacy.store.close();}
    const scheduled=setup();
    try {
        const now=scheduled.mission.schedule!.departureAt+31*60*1000;
        scheduled.engine.cancel(now);
        assert.equal(scheduled.store.get(scheduled.mission.id).arrivalAt,null);
        assert.equal(scheduled.store.career().xp,325);
        assert.equal(scheduled.store.ledger().filter(l=>l.kind==='late_fee').length,1);
        assert.equal(scheduled.store.ledger().filter(l=>l.kind==='revenue').length,0);
    } finally {scheduled.store.close();}
});

test('encomenda expressa nova respeita os 30 minutos mesmo com voo longo e só perde bônus/XP ao ultrapassar a programação ajustada', () => {
    for(const extra of [29*60,30*60+1]) {
        const store=new Store(':memory:'),engine=new Engine(store);
        try {
            saveCareer(store.db,{...readCareer(store.db),xp:335,reputation:70});
            const offer=store.get('CE-002');offer.category='express_cargo';store.save(offer);
            engine.accept(offer.id,base);
            const mission=store.active()!;
            assert.equal(mission.terms!.timeLimitSeconds,null);
            mission.departureAt=mission.schedule!.departureAt-60*60*1000;
            Object.assign(mission.runtime,{started:true,tookOff:true,airSeconds:75*60,parkedSeconds:15});
            const promised=mission.payCents;
            store.settle(mission,false,mission.schedule!.arrivalAt+extra*1000);
            const done=store.get(mission.id);
            if(extra<=30*60) {
                assert.equal(done.payCents,promised);assert.equal(done.punctuality!.late,false);
                assert.equal(store.career().xp,335+mission.terms!.xpReward);
            } else {
                assert.equal(done.payCents,mission.terms!.basePayCents);assert.equal(done.punctuality!.late,true);
                assert.equal(store.career().xp,325);
                assert.equal(store.ledger().filter(l=>l.kind==='late_fee').length,1);
            }
        } finally {store.close();}
    }
});

test('falha ao lançar multa reverte missão, dinheiro, XP e frota na mesma transação', () => {
    const {store,mission}=setup();
    try {
        const before=store.get(mission.id),profile=store.career(),ledger=store.ledger(),fleet=store.operations().fleet;
        store.db.exec("CREATE TRIGGER fail_late_fee BEFORE INSERT ON ledger WHEN NEW.kind='late_fee' BEGIN SELECT RAISE(ABORT,'multa indisponivel'); END");
        assert.throws(()=>store.settle(mission,false,completedAt(mission,60)),/multa indisponivel/);
        assert.deepEqual(store.get(mission.id),before);assert.deepEqual(store.career(),profile);
        assert.deepEqual(store.ledger(),ledger);assert.deepEqual(store.operations().fleet,fleet);
    } finally {store.close();}
});

test('programação cruza meia-noite e interface mostra previstos/reais, tolerância e perdas', () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-schedule-ui-')),app=createApp(dir,{pluginTransport:false});
    try {
        const mission=app.stores.demo.get('CE-003'),schedule=createSchedule(mission,defaults,Date.UTC(2026,10,27,23,55));
        assert.ok(new Date(schedule.departureAt).getUTCDate()!==27);
        const offer=quote(mission,defaults,base),state=app.state('demo');
        const card=renderToStaticMarkup(React.createElement(Contract,{m:offer,s:defaults,career:state.career,disabled:false,accept:()=>{}}));
        assert.match(card,/Saída prevista/);assert.match(card,/Chegada prevista/);assert.match(card,/30 min/);
        const times=renderToStaticMarkup(React.createElement(FlightTimes,{m:offer}));
        assert.match(times,/Saída real/);assert.match(times,/Chegada real/);assert.match(times,/Embarque antecipado/);
        const panel=renderToStaticMarkup(React.createElement(PunctualityPanel,{mission:offer,state:{...state,now:offer.schedule!.arrivalAt+86400000},busy:false,act:async()=>true}));
        assert.match(panel,/30 minutos/);assert.match(panel,/Perdas estimadas/);assert.match(panel,/Registrar espera/);assert.doesNotMatch(panel,/NaN|undefined/);
    } finally {app.close();rmSync(dir,{recursive:true});}
});
