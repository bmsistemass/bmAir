import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Store, quote } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { FlightClock } from '../server/flight-clock.js';
import { flight, initialDemo } from '../server/demo.js';
import { readCareer, saveCareer } from '../server/career.js';
import { simulatorTimestamp, missionTime } from '../shared/sim-time.js';
import { defaults } from '../shared/model.js';
import { assessPunctuality } from '../shared/schedule.js';
import { FlightTimes, FlightTimestamp } from '../client/mission-times.js';

const real = Date.UTC(2026, 10, 27, 16);
const game = Date.UTC(2001, 4, 2, 23, 50);

test('relógio local do X-Plane usa dia e segundos válidos, incluindo meia-noite e zero', () => {
    assert.equal(simulatorTimestamp(0, 0), Date.UTC(2001, 0, 1));
    assert.equal(simulatorTimestamp(121, 23*3600+50*60), game);
    assert.equal(simulatorTimestamp(122, 0), Date.UTC(2001, 4, 3));
    for (const [day, seconds] of [[null, 0], [0, null], [-1, 0], [365, 0], [1.5, 0], [0, -1], [0, 86400], [0, NaN], [Infinity, 0]]) {
        assert.equal(simulatorTimestamp(day, seconds), null);
    }
});

test('ofertas e programação usam o jogo; ausência do relógio não usa a hora do computador', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        const offer = quote(store.get('CE-002'), defaults, real, { basis: 'simulator', at: game });
        assert.equal(offer.timeBasis, 'simulator');
        assert.equal(offer.schedule!.timeBasis, 'simulator');
        assert.ok(offer.schedule!.departureAt > game && offer.schedule!.departureAt < game+3600000);
        const missing = quote(store.get('CE-002'), defaults, real, { basis: 'simulator', at: null });
        assert.equal(missing.schedule, undefined);
        assert.throws(() => engine.accept('CE-002', real, { basis: 'simulator', at: null }), /relógio/);
        assert.equal(store.active(), null);
        engine.accept('CE-002', real, { basis: 'simulator', at: game });
        const m = store.active()!, t = initialDemo(m, real);
        assert.throws(() => engine.start(t, true, real), /relógio/);
        assert.equal(store.active()!.departureAt, null);
    } finally { store.close(); }
});

test('saída e chegada gravam o jogo e atravessam meia-noite; retomada e persistência conservam horários', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-sim-clock-')), path = join(dir, 'career.sqlite');
    let store = new Store(path), engine = new Engine(store);
    try {
        engine.accept('CE-002', real, { basis: 'simulator', at: game });
        const m = store.active()!, t = { ...initialDemo(m, real), simulatorAt: game };
        engine.start(t, true, real);
        assert.equal(store.active()!.departureAt, game);
        assert.equal(store.active()!.acceptedAt, real);
        store.close();
        store = new Store(path); engine = new Engine(store);
        engine.resume({ ...t, at: real+1000 }, true, real+1000);
        assert.equal(store.active()!.departureAt, game);
        const clock = new FlightClock(store);
        let arrival = 0;
        for (const f of flight(m, 'normal', real+2000)) {
            f.t.simulatorAt = game+(f.t.at-real);
            clock.ingest(f.t, true, f.t.at);
            engine.ingest(f.t, true, f.t.at);
            if (store.get(m.id).status === 'completed') { arrival = f.t.simulatorAt; break; }
        }
        const done = store.get(m.id);
        assert.equal(done.status, 'completed');
        assert.equal(done.arrivalAt, arrival);
        assert.equal(new Date(arrival).getUTCDate(), 3);
        assert.equal(store.flightSeconds(), done.runtime.airSeconds);
        store.close();
        store = new Store(path);
        assert.equal(store.get(m.id).departureAt, game);
        assert.equal(store.get(m.id).arrivalAt, arrival);
        assert.equal(store.get(m.id).timeBasis, 'simulator');
    } finally { if (store.db.isOpen) store.close(); rmSync(dir, { recursive: true }); }
});

test('falta do relógio na chegada suspende estacionamento e não reutiliza uma hora antiga', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        engine.accept('CE-002', real, { basis: 'simulator', at: game });
        const m = store.active()!;
        Object.assign(m.runtime, { started: true, tookOff: true, airSeconds: 10 });
        m.departureAt = game;
        store.save(m);
        const ground = { ...initialDemo(m, real), lat: m.destination.lat, lon: m.destination.lon };
        for (let i = 0; i < 20; i++) engine.ingest({ ...ground, at: real+i*1000, simulatorAt: null }, true, real+i*1000);
        assert.equal(store.active()!.runtime.parkedSeconds, 0);
        assert.equal(store.active()!.arrivalAt, null);
        for (let i = 20; i < 35; i++) engine.ingest({ ...ground, at: real+i*1000, simulatorAt: game+i*1000 }, true, real+i*1000);
        assert.equal(store.active()!.runtime.parkedSeconds, 14);
        engine.ingest({ ...ground, at: real+35000, simulatorAt: game+35000 }, true, real+35000);
        assert.equal(store.get(m.id).arrivalAt, game+35000);
        assert.equal(store.get(m.id).status, 'completed');
    } finally { store.close(); }
});

test('multas, bônus e cancelamento comparam exclusivamente a programação com a hora do jogo', () => {
    for (const extra of [0, 1]) for (const cancel of [false, true]) {
        const store = new Store(':memory:'), engine = new Engine(store);
        try {
            saveCareer(store.db, { ...readCareer(store.db), xp: 300, reputation: 90 });
            engine.accept('CE-002', real, { basis: 'simulator', at: game });
            const m = store.active()!;
            m.departureAt = m.schedule!.departureAt;
            Object.assign(m.runtime, { started: true, tookOff: true, airSeconds: 1800, parkedSeconds: 15 });
            const arrival = m.schedule!.arrivalAt + (30*60+extra)*1000;
            store.settle(m, cancel, real+86400000, arrival);
            const done = store.get(m.id);
            assert.equal(done.punctuality!.late, extra > 0);
            assert.equal(done.punctuality!.fineCents > 0, extra > 0);
            assert.equal(done.arrivalAt, cancel ? null : arrival);
        } finally { store.close(); }
    }
});

test('espera aeroportuária antes do início segue o jogo acelerado e não credita pausa ou lacuna', () => {
    const store = new Store(':memory:'), engine = new Engine(store);
    try {
        engine.accept('CE-002', real, { basis: 'simulator', at: game });
        const m = store.active()!, t = { ...initialDemo(m, real), simulatorAt: game };
        engine.airportWait(true, 'atc', t, true, real);
        engine.ingest({ ...t, at: real+1000, simulatorAt: game+10000 }, true, real+1000);
        assert.equal(store.active()!.airportWait!.originSeconds, 10);
        engine.ingest({ ...t, at: real+2000, simulatorAt: game+10000, paused: true }, true, real+2000);
        engine.ingest({ ...t, at: real+3000, simulatorAt: game+20000 }, true, real+3000);
        assert.equal(store.active()!.airportWait!.originSeconds, 10);
        engine.ingest({ ...t, at: real+4000, simulatorAt: game+30000 }, true, real+4000);
        assert.equal(store.active()!.airportWait!.originSeconds, 20);
        engine.ingest({ ...t, at: real+20000, simulatorAt: game+90000 }, true, real+20000);
        assert.equal(store.active()!.airportWait!.originSeconds, 20);
    } finally { store.close(); }
});

test('sequências fixam todos os horários no jogo, mantendo tarifas e encadeamento entre etapas', () => {
    const store = new Store(':memory:');
    try {
        saveCareer(store.db, { ...readCareer(store.db), xp: 650, reputation: 90 });
        store.chooseBase('SBFZ');
        const clock = { basis: 'simulator' as const, at: game };
        const offer = store.operations(real, clock).journeyOffers.find(o => o.type === 'cargo')!;
        store.startJourney(offer.id, real, clock);
        const legs = store.journey()!.legs;
        for (const [i, m] of legs.entries()) {
            assert.equal(m.timeBasis, 'simulator');
            assert.equal(m.schedule!.timeBasis, 'simulator');
            assert.deepEqual(m.schedule, offer.schedules![i]);
            if (i > 0) assert.equal(m.schedule!.departureAt, legs[i-1].schedule!.arrivalAt+15*60000);
        }
    } finally { store.close(); }
});

test('hora do jogo é exibida igual em qualquer fuso do dispositivo e virada do ano mantém ordem', () => {
    const previous = process.env.TZ;
    try {
        let expected = '';
        for (const zone of ['America/Fortaleza', 'Asia/Tokyo', 'UTC']) {
            process.env.TZ = zone;
            const html = renderToStaticMarkup(React.createElement(FlightTimestamp, { at: game, basis: 'simulator' }));
            assert.match(html, /23:50:00/);
            assert.match(html, /02\/05/);
            assert.doesNotMatch(html, /2001|2026|Z"/);
            if (expected) assert.equal(html, expected);
            expected = html;
        }
        const store = new Store(':memory:');
        try {
            const engine = new Engine(store), december = Date.UTC(2001, 11, 31, 23, 59);
            engine.accept('CE-002', real, { basis: 'simulator', at: december });
            const m = store.active()!;
            assert.equal(missionTime(m, { ...initialDemo(m, real), simulatorAt: Date.UTC(2001, 0, 1, 0, 1) }), Date.UTC(2002, 0, 1, 0, 1));
            const html = renderToStaticMarkup(React.createElement(FlightTimes, { m }));
            assert.match(html, /Horários locais do X-Plane/);
            assert.equal(assessPunctuality(m, december)!.late, false);
        } finally { store.close(); }
    } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});
