import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';
import { flight } from '../server/demo.js';
import { defaults } from '../shared/model.js';
import { DATAREFS } from '../server/xplane.js';
import { saveCareer, readCareer } from '../server/career.js';
import { simulatorTimestamp, punctualityTime } from '../shared/sim-time.js';
import { assessPunctuality } from '../shared/schedule.js';
// Executa o handler HTTP real, sem abrir socket (restrito no ambiente de desenvolvimento).
async function request(app: ReturnType<typeof createApp>, path: string, method = 'GET', body?: unknown, origin?: string): Promise<{
    status: number;
    data: any;
    headers: Record<string, string>;
}> {
    const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]) as IncomingMessage;
    req.url = path;
    req.method = method;
    req.headers = { host: 'localhost:3000', ...(origin ? { origin } : {}) };
    return new Promise((resolve, reject) => { const res = { statusCode: 200, headers: {} as Record<string, string>, writeHead(status: number, headers: Record<string, string>) { this.statusCode = status; this.headers = headers; }, end(raw: string | Buffer) { try {
            const text = String(raw);
            resolve({ status: this.statusCode, data: this.headers['Content-Type']?.includes('application/json') ? JSON.parse(text) : text, headers: this.headers });
        }
        catch (e) {
            reject(e);
        } } }; app.server.emit('request', req, res as unknown as ServerResponse); });
}
test('HTTP real: contratos, ações, conclusão, extrato e isolamento demo/carreira', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-http-')), app = createApp(dir);
    try {
        const initial = await request(app, '/api/demo/state');
        assert.equal(initial.status, 200);
        assert.equal(initial.data.missions.length, 12);
        assert.equal((await request(app, '/api/demo/start', 'POST')).status, 400);
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-002' })).status, 200);
        assert.equal((await request(app, '/api/demo/connect', 'POST')).status, 200);
        const started = await request(app, '/api/demo/start', 'POST');
        assert.equal(started.status, 200);
        assert.equal(started.data.active.runtime.started, true);
        assert.equal(started.data.active.departureAt, started.data.telemetry.at);
        assert.equal(started.data.active.arrivalAt, null);
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-001' })).status, 400);
        const m = app.stores.demo.active()!;
        let now = m.runtime.anchor!.at;
        for (const f of flight(m, 'normal', now + 1000)) {
            now += 1000;
            app.engines.demo.ingest(f.t, f.connected, now);
        }
        const done = (await request(app, '/api/demo/state')).data;
        assert.equal(done.active, null);
        const completed = done.missions.find((mission: any) => mission.id === m.id);
        assert.equal(completed.departureAt, started.data.active.departureAt);
        assert.equal(completed.arrivalAt, completed.runtime.anchor.at);
        assert.equal(done.ledger.filter((l: any) => l.kind === 'revenue').length, 1);
        assert.equal(done.missions.filter((mission: any) => mission.status === 'available').length, 12);
        assert.equal(done.missions.length, 13);
        assert.equal((await request(app, '/api/demo/start', 'POST')).status, 400);
        const career = (await request(app, '/api/career/state')).data;
        assert.equal(career.balanceCents, 500000);
        assert.equal(career.ledger.length, 1);
        assert.equal(career.missions.length, 12);
        assert.equal(career.missions.every((m: any) => m.status === 'available'), true);
        assert.equal((await request(app, '/api/demo/events/CE-002')).data.some((e: any) => e.message.includes('pagamento')), true);
    }
    finally {
        app.close();
        rmSync(dir, { recursive: true });
    }
});
test('HTTP: passageiros recebem passagens e bagagens; hora de voo só pode remunerar contratos sem passageiros', async () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-revenue-http-')),app=createApp(dir,{pluginTransport:false});
    try {
        const settings={...defaults,perPassenger:150,perBaggageKg:3,noPassengerBilling:'hourly',hourlyPay:600,fixedPay:99999,perKm:9999,perCargoKg:9999};
        assert.equal((await request(app,'/api/demo/settings','POST',settings)).status,200);
        const passenger=await request(app,'/api/demo/accept','POST',{id:'CE-001',pricingMode:'hourly',hourlyRateCents:999999999});
        assert.equal(passenger.status,200);
        const pricing=passenger.data.active.terms.pricing;
        assert.equal(pricing.mode,'passengers');assert.equal(pricing.passengerCents,15000);assert.equal(pricing.baggageCents,3000);
        assert.equal(pricing.fixedCents+pricing.distanceCents+pricing.cargoCents+pricing.hourlyRateCents,0);
        const acceptedPay=passenger.data.active.payCents;
        await request(app,'/api/demo/settings','POST',{...settings,perPassenger:900,perBaggageKg:50});
        assert.equal((await request(app,'/api/demo/state')).data.active.payCents,acceptedPay);
        await request(app,'/api/demo/cancel','POST');
        const cargo=await request(app,'/api/demo/accept','POST',{id:'CE-002'});
        assert.equal(cargo.status,200);assert.equal(cargo.data.active.terms.pricing.mode,'hourly');
        assert.equal(cargo.data.active.terms.pricing.hourlyRateCents,60000);
        const m=app.stores.demo.active()!;
        Object.assign(m.runtime,{started:true,tookOff:true,airSeconds:1800,parkedSeconds:15});
        m.departureAt=m.schedule!.departureAt;
        app.stores.demo.settle(m,false,m.schedule!.arrivalAt);
        const done=(await request(app,'/api/demo/state')).data;
        assert.equal(done.missions.find((flight:any)=>flight.id===m.id).payCents,Math.round(30000*m.terms!.pricing!.multiplier));
        assert.equal(app.state('career').settings.perPassenger,defaults.perPassenger);
        assert.equal(app.state('career').settings.noPassengerBilling,'cargo');
        assert.equal((await request(app,'/api/demo/settings','POST',{...settings,noPassengerBilling:'both'})).status,400);
    } finally {app.close();rmSync(dir,{recursive:true});}
});

test('HTTP: configurações, validação de entrada, cancelamento e isolamento de origem', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-config-')), app = createApp(dir);
    try {
        assert.equal((await request(app, '/api/demo/settings', 'POST', { ...defaults, initialBalance: 7000 })).status, 200);
        assert.equal(app.stores.demo.balance(), 700000);
        assert.equal(app.stores.career.balance(), 500000);
        assert.equal((await request(app, '/api/demo/settings', 'POST', { ...defaults, host: 'http://example.com' })).status, 400);
        assert.equal((await request(app, '/api/demo/settings', 'POST', { ...defaults, plannedFuelKg: 200, maxFuelKg: 100 })).status, 400);
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-002' }, 'https://outra-origem.example')).status, 403);
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-002' }, 'http://localhost:3000')).status, 200);
        assert.equal((await request(app, '/api/demo/cancel', 'POST')).status, 200);
        assert.equal(app.stores.demo.get('CE-002').status, 'cancelled');
        assert.equal(app.stores.demo.ledger().filter(l => l.kind === 'revenue').length, 0);
        assert.equal((await request(app, '/api/demo/pay', 'POST', { id: 'CE-002' })).status, 404);
        assert.equal((await request(app, '/api/invalid/state')).status, 404);
        const page = await request(app, '/');
        assert.equal(page.status, 200);
        assert.match(page.data, /lang="pt-BR"/);
        assert.equal((await request(app, '/app.js')).status, 200);
        assert.equal((await request(app, '/style.css')).status, 200);
    }
    finally {
        app.close();
        rmSync(dir, { recursive: true });
    }
});
test('reprodução demonstrativa pelo comando HTTP percorre o ciclo sem contaminar carreira', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
    const dir = mkdtempSync(join(tmpdir(), 'bm-demo-run-')), app = createApp(dir);
    try {
        await request(app, '/api/demo/accept', 'POST', { id: 'CE-002' });
        await request(app, '/api/demo/connect', 'POST');
        await request(app, '/api/demo/start', 'POST');
        assert.equal((await request(app, '/api/career/run', 'POST', { scenario: 'normal' })).status, 404);
        assert.equal((await request(app, '/api/demo/run', 'POST', { scenario: 'normal' })).status, 200);
        for (let i = 0; i < 2000; i++)
            context.mock.timers.tick(8);
        const state = (await request(app, '/api/demo/state')).data;
        assert.equal(state.missions.find((m: any) => m.id === 'CE-002').status, 'completed');
        assert.equal(state.demoRunning, false);
        assert.equal(state.ledger.filter((l: any) => l.kind === 'revenue').length, 1);
        assert.equal(app.stores.career.balance(), 500000);
        assert.ok(state.flightTime.totalSeconds > 1700);
        assert.equal(app.state('career').flightTime.totalSeconds, 0);
    }
    finally {
        app.close();
        context.mock.timers.reset();
        rmSync(dir, { recursive: true });
    }
});


test('backend recebe voo já em andamento: painel conta sem iniciar a missão aceita', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
    const dir = mkdtempSync(join(tmpdir(), 'bm-current-flight-'));
    let paused = false, offline = false;
    const fetcher = (async (input: RequestInfo | URL) => {
        if (offline) throw Error('Desconexão de teste');
        const url = new URL(String(input));
        if (url.pathname === '/api/capabilities') return Response.json({ api: { versions: ['v3'] }, 'x-plane': { version: '12.mock' } });
        const names = Object.values(DATAREFS);
        if (url.pathname.endsWith('/datarefs')) {
            const name = url.searchParams.get('filter[name]');
            return Response.json({ data: [{ id: names.indexOf(name as typeof names[number]) + 1, name, value_type: name === DATAREFS.aircraftPath ? 'data' : 'float' }] });
        }
        const key = Object.keys(DATAREFS)[Number(url.pathname.split('/').at(-2)) - 1];
        const values: Record<string, number | string> = { localTimeSeconds: 9*3600, localDateDays: 100, lat: -6.05553, lon: -39.24124, speedMps: 37.08362, onGround: 0, paused: paused ? 1 : 0, fuelKg: 89.21424, replay: 0, aircraftPath: Buffer.from('Aircraft/Laminar Research/Cessna 172 SP/Cessna_172SP.acf').toString('base64') };
        return Response.json({ data: values[key] });
    }) as typeof fetch;
    const app = createApp(dir, { xplaneFetch: fetcher, pluginTransport: false });
    const flush = () => new Promise<void>(resolve => setImmediate(resolve));
    try {
        app.start(); await flush();
        assert.equal((await request(app, '/api/career/accept', 'POST', { id: 'CE-001' })).status, 200);
        for (let i = 0; i < 6; i++) { context.mock.timers.tick(500); await flush(); }
        const state = (await request(app, '/api/career/state')).data;
        assert.equal(state.connection.connected, true);
        assert.equal(state.flightTime.totalSeconds, 3);
        assert.equal(state.flightTime.status, 'counting');
        assert.equal(state.active.runtime.started, false);
        assert.equal(state.active.runtime.airSeconds, 0);
        assert.equal(state.ledger.length, 1);
        paused = true; context.mock.timers.tick(500); await flush();
        assert.equal(app.state('career').flightTime.status, 'paused');
        assert.equal(app.state('career').flightTime.totalSeconds, 3);
        paused = false; context.mock.timers.tick(500); await flush();
        assert.equal(app.state('career').flightTime.totalSeconds, 3);
        context.mock.timers.tick(500); await flush();
        assert.equal(app.state('career').flightTime.totalSeconds, 3.5);
        offline = true; context.mock.timers.tick(500); await flush();
        assert.equal(app.state('career').flightTime.status, 'disconnected');
        offline = false; context.mock.timers.tick(3000); await flush();
        assert.equal(app.state('career').flightTime.totalSeconds, 3.5);
        context.mock.timers.tick(500); await flush();
        assert.equal(app.state('career').flightTime.totalSeconds, 4);
        assert.equal(app.state('demo').flightTime.totalSeconds, 0);
    } finally { app.close(); context.mock.timers.reset(); rmSync(dir, { recursive: true }); }
});

test('HTTP: contratos e atrasos seguem o relógio do X-Plane mesmo com hora real diferente ou pausa', async context => {
    context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.UTC(2026,10,27,16) });
    const dir = mkdtempSync(join(tmpdir(),'bm-sim-time-http-'));
    let gameSeconds = 9*3600, paused = false;
    const names = Object.values(DATAREFS);
    const fetcher = (async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname === '/api/capabilities') return Response.json({ api: { versions: ['v3'] } });
        if (url.pathname.endsWith('/datarefs')) {
            const name = url.searchParams.get('filter[name]');
            return Response.json({ data: [{ id: names.indexOf(name as typeof names[number])+1, name, value_type: name===DATAREFS.aircraftPath?'data':'float' }] });
        }
        const key = Object.keys(DATAREFS)[Number(url.pathname.split('/').at(-2))-1];
        const values: Record<string,number|string> = { lat: -6.346666667, lon: -39.294444444, speedMps: 0, onGround: 1, paused: paused?1:0, replay: 0, fuelKg: 90,
            aircraftPath: Buffer.from('Aircraft/Cessna_172SP.acf').toString('base64'), localDateDays: 121, localTimeSeconds: gameSeconds };
        return Response.json({ data: values[key] });
    }) as typeof fetch;
    const app = createApp(dir,{xplaneFetch:fetcher,pluginTransport:false});
    const flush = () => new Promise<void>(resolve=>setImmediate(resolve));
    try {
        assert.equal((await request(app,'/api/career/accept','POST',{id:'CE-002'})).status,400);
        assert.equal(app.state('career').missions[0].schedule,undefined);
        app.start(); await flush();
        const accepted = await request(app,'/api/career/accept','POST',{id:'CE-002',simulatorAt:Date.now()});
        assert.equal(accepted.status,200);
        const gameAt = simulatorTimestamp(121,gameSeconds)!;
        assert.equal(accepted.data.active.acceptedSimulatorAt,gameAt);
        assert.equal(accepted.data.active.timeBasis,'simulator');
        assert.ok(accepted.data.active.schedule.departureAt>gameAt);
        assert.equal((await request(app,'/api/career/start','POST')).status,200);
        assert.equal(app.state('career').active!.departureAt,gameAt);
        paused = true;
        context.mock.timers.tick(6*3600000); await flush();
        let state = app.state('career');
        assert.equal(state.simulatorNow,gameAt);
        assert.equal(assessPunctuality(state.active!,punctualityTime(state.active!,state))!.late,false);
        const lateGame = state.active!.schedule!.arrivalAt+(state.active!.schedule!.graceSeconds+1)*1000;
        paused = false; gameSeconds = (lateGame-simulatorTimestamp(121,0)!)/1000;
        context.mock.timers.tick(500); await flush();
        state = app.state('career');
        assert.equal(state.simulatorNow,lateGame);
        assert.equal(assessPunctuality(state.active!,punctualityTime(state.active!,state))!.late,true);
        assert.equal((await request(app,'/api/career/cancel','POST')).status,200);
        assert.equal(app.stores.career.get('CE-002').punctuality!.late,true);
        assert.equal(app.stores.career.get('CE-002').arrivalAt,null);
        assert.equal(app.state('demo').missions[0].timeBasis,'demo');
        assert.equal(app.state('demo').simulatorNow,null);
    } finally { app.close(); context.mock.timers.reset(); rmSync(dir,{recursive:true}); }
});

test('mercado renova em segundo plano sem navegador; API rejeita vencidos e renova sem afetar outro ambiente', async context => {
    const now = Date.UTC(2026,10,27,16), game = Date.UTC(2001,10,27,9);
    context.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now});
    const dir = mkdtempSync(join(tmpdir(),'bm-market-http-')),app = createApp(dir,{pluginTransport:false});
    try {
        app.xplane.telemetry = {at:now,simulatorAt:game,lat:-3.775833333,lon:-38.532222222,onGround:true,speedMps:0,paused:false,replay:false,fuelKg:90};
        Object.assign(app.xplane.connection,{connected:true,lastUpdate:now});
        const initial = (await request(app,'/api/career/state')).data;
        const originalIds = initial.missions.map((m:any)=>m.id);
        const expiresAt = Math.min(...initial.missions.map((m:any)=>m.offer.expiresAt));
        await request(app,'/api/demo/state');
        const demo = app.stores.demo.missions();
        const rawInitial = app.stores.career.missions();
        app.xplane.telemetry = {...app.xplane.telemetry,at:now+5000,simulatorAt:expiresAt,replay:true};
        app.xplane.connection.lastUpdate = now+5000;
        context.mock.timers.tick(5000);
        assert.deepEqual(app.stores.career.missions(),rawInitial);
        // A leitura futura fica atual exatamente no disparo do timer; não há GET para provocar a renovação.
        app.xplane.telemetry = {...app.xplane.telemetry,at:now+10000,simulatorAt:expiresAt,replay:false};
        app.xplane.connection.lastUpdate = now+10000;
        context.mock.timers.tick(5000);
        const expired = app.stores.career.missions().filter(m=>m.status==='expired');
        assert.ok(expired.length>0);
        assert.equal(app.stores.career.missions().filter(m=>m.status==='available').length,12);
        assert.ok(app.stores.career.missions().some(m=>!originalIds.includes(m.id)));
        assert.deepEqual(app.stores.demo.missions(),demo);
        const rejected = await request(app,'/api/career/accept','POST',{id:expired[0].id});
        assert.equal(rejected.status,400);assert.match(rejected.data.error,/expirou/);
        assert.equal((await request(app,'/api/career/contracts-refresh','POST',{},'https://outra-origem.test')).status,403);
        const before = app.stores.career.missions(),ledger = app.stores.career.ledger(),profile = app.stores.career.career();
        const refreshed = await request(app,'/api/career/contracts-refresh','POST',{clock:0});
        assert.equal(refreshed.status,200);
        assert.equal(refreshed.data.missions.filter((m:any)=>m.status==='available').length,12);
        assert.ok(before.filter(m=>m.status==='available').every(m=>app.stores.career.get(m.id).offer!.expiryReason==='renewed'));
        assert.deepEqual(app.stores.career.ledger(),ledger);
        assert.deepEqual(app.stores.career.career(),profile);
        const saved = app.stores.career.missions();
        app.xplane.connection.connected = false;
        context.mock.timers.tick(5000);
        assert.deepEqual(app.stores.career.missions(),saved);
        assert.equal((await request(app,'/api/career/contracts-refresh','POST')).status,400);
        assert.deepEqual(app.stores.career.missions(),saved);
    } finally {app.close();context.mock.timers.reset();rmSync(dir,{recursive:true});}
});

test('HTTP: reprodução após embarque valida automaticamente a saída sem chamar start', async context => {
    context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
    const dir = mkdtempSync(join(tmpdir(), 'bm-auto-start-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-001' })).status, 200);
        assert.equal((await request(app, '/api/demo/run', 'POST', { scenario: 'normal' })).status, 400);
        assert.equal((await request(app, '/api/demo/connect', 'POST')).status, 200);
        assert.equal((await request(app, '/api/demo/board', 'POST', { missionId: 'CE-001' })).status, 200);
        assert.equal(app.state('demo').active!.runtime.started, false);
        assert.equal((await request(app, '/api/demo/run', 'POST', { scenario: 'normal' })).status, 200);
        for (let i = 0; i < 10; i++) context.mock.timers.tick(8);
        const state = (await request(app, '/api/demo/state')).data;
        assert.equal(state.active.runtime.started, true);
        assert.equal(state.active.runtime.tookOff, true);
        assert.equal(state.active.status, 'in_progress');
        assert.ok(state.active.departureAt > state.active.acceptedAt);
        assert.equal(state.boarding.manifest.status, 'boarded');
        assert.equal(app.state('career').active, null);
        assert.equal(app.state('career').flightTime.totalSeconds, 0);
    } finally { app.close(); context.mock.timers.reset(); rmSync(dir, { recursive: true }); }
});

test('HTTP de embarque: demo isolada, bloqueio de início e cancelamento no solo', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-passenger-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        const visual = app.stores.career.visualConfig();
        await request(app, '/api/demo/accept', 'POST', { id: 'CE-001' });
        await request(app, '/api/demo/connect', 'POST');
        assert.equal((await request(app, '/api/demo/start', 'POST')).status, 400);
        assert.equal((await request(app, '/api/demo/board', 'POST', { missionId: 'CE-001' })).status, 200);
        const manifest = app.stores.demo.manifest('CE-001')!;
        await request(app, '/api/demo/board', 'POST', { missionId: 'CE-001' });
        assert.deepEqual(app.stores.demo.manifest('CE-001'), manifest);
        assert.equal((await request(app, '/api/demo/passengers3d', 'POST', { enabled: true, limit: 3 })).status, 400);
        assert.deepEqual(app.stores.career.visualConfig(), visual);
        assert.equal(app.plugin.desired().mask, 0);
        assert.equal(app.state('demo').passengers3d.status, 'disabled');
        assert.equal((await request(app, '/api/demo/start', 'POST')).status, 200);
        assert.equal((await request(app, '/api/demo/cancel', 'POST')).status, 200);
        assert.equal(app.stores.demo.manifest('CE-001')!.status, 'disembarked');
        assert.equal(app.stores.career.manifest('CE-001'), null);
        assert.equal(app.stores.career.balance(), 500000);
        assert.equal((await request(app, '/api/career/passengers3d', 'POST', { enabled: true, limit: 4 })).status, 400);
        assert.equal((await request(app, '/api/career/passengers3d', 'POST', { enabled: true, limit: 5 })).status, 200);
        assert.equal(app.stores.career.visualConfig().limit, 5);
        assert.equal((await request(app, '/api/career/passengers3d', 'POST', { enabled: true, limit: 6 })).status, 400);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});

test('HTTP recupera alerta antigo de retomada e conclui com crédito único após estacionamento atual', async (context) => {
    context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1000000 });
    const dir = mkdtempSync(join(tmpdir(), 'bm-review-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        const store = app.stores.demo, engine = app.engines.demo;
        engine.accept('CE-002'); const m = store.active()!;
        const start = { at: Date.now(), lat: m.origin.lat, lon: m.origin.lon, onGround: true, speedMps: 0, paused: false, replay: false, fuelKg: 100 };
        engine.start(start, true, start.at);
        const review = 'Salto de posição: 86.3 km em 39177.1 s. Pagamento automático bloqueado.';
        const pending = store.active()!; pending.runtime.review = review; store.save(pending); store.event(m.id, review);
        let now = start.at;
        for (const f of flight(m, 'normal', now + 1000)) { now += 1000; engine.ingest(f.t, f.connected, now); }
        assert.equal(app.state('demo').resumeReviewRecoverable, true);
        assert.equal(store.get(m.id).status, 'in_progress');
        assert.equal(store.ledger().length, 1);
        context.mock.timers.tick(now - Date.now());
        const response = await request(app, '/api/demo/resume', 'POST');
        assert.equal(response.status, 200);
        assert.equal(response.data.active.runtime.review, null);
        assert.equal(response.data.resumeReviewRecoverable, false);
        assert.equal(response.data.active.runtime.parkedSeconds, 0);
        for (let i = 0; i < 32; i++) context.mock.timers.tick(500);
        assert.equal(store.get(m.id).status, 'completed');
        assert.equal(store.ledger().filter(l => l.kind === 'revenue').length, 1);
        const balance = store.balance();
        assert.equal((await request(app, '/api/demo/resume', 'POST')).status, 400);
        assert.equal(store.balance(), balance);
        assert.equal(app.stores.career.balance(), 500000);
    } finally { app.close(); context.mock.timers.reset(); rmSync(dir, { recursive: true }); }
});

test('HTTP: base, bloqueio por localização, reposicionamento e progressão ficam separados entre os ambientes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-career-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        const initial = (await request(app, '/api/demo/state')).data;
        assert.equal(initial.career.level, 1);
        assert.equal(initial.career.baseAirportCode, null);
        assert.equal((await request(app, '/api/demo/base', 'POST', { airportCode: 'NOPE' })).status, 400);
        assert.equal((await request(app, '/api/demo/base', 'POST', {})).status, 400);
        assert.equal((await request(app, '/api/demo/base', 'POST', { airportCode: 'SBFZ' }, 'https://outra-origem.test')).status, 403);
        const home = await request(app, '/api/demo/base', 'POST', { airportCode: 'sbfz' });
        assert.equal(home.status, 200);
        assert.equal(home.data.career.locationAirportCode, 'SBFZ');
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: 'CE-002' })).status, 400);
        assert.equal((await request(app, '/api/demo/reposition', 'POST', { destination: 'SBFZ' })).status, 400);
        assert.equal((await request(app, '/api/demo/reposition', 'POST', { destination: 'INVALID' })).status, 400);
        const reposition = await request(app, '/api/demo/reposition', 'POST', { destination: 'SBAC', origin: 'SBJU', payCents: 999999 });
        assert.equal(reposition.status, 200);
        assert.equal(reposition.data.active.origin.code, 'SBFZ');
        assert.equal(reposition.data.active.type, 'reposition');
        assert.equal(reposition.data.active.payCents, 0);
        assert.equal((await request(app, '/api/demo/reposition', 'POST', { destination: 'SNIG' })).status, 400);
        assert.equal((await request(app, '/api/demo/confirm-location', 'POST')).status, 400);
        assert.equal((await request(app, '/api/demo/cancel', 'POST')).status, 200);
        const career = (await request(app, '/api/career/state')).data;
        assert.equal(career.career.baseAirportCode, null);
        assert.equal(career.career.locationAirportCode, null);
        assert.equal(career.career.xp, 0);
        assert.equal(career.career.reputation, 50);
        assert.equal(career.balanceCents, 500000);
        const executive = app.stores.demo.get('CE-001');
        executive.category = 'executive';
        app.stores.demo.save(executive);
        assert.equal((await request(app, '/api/demo/accept', 'POST', { id: executive.id, xp: 99999, reputation: 100 })).status, 400);
        saveCareer(app.stores.demo.db, { ...readCareer(app.stores.demo.db), xp: 300, reputation: 65 });
        const accepted = await request(app, '/api/demo/accept', 'POST', { id: executive.id });
        assert.equal(accepted.status, 200);
        assert.equal(accepted.data.active.terms.category, 'executive');
        assert.ok(accepted.data.active.terms.xpReward >= 100);
        assert.equal(accepted.data.boarding.manifest.passengers.length, 1);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});

test('integração X-Plane: mínimo de aluguel é cobrado parado, segue o calendário do jogo e preserva isolamento', async context => {
    context.mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:Date.UTC(2026,10,30,12)});
    const dir=mkdtempSync(join(tmpdir(),'bm-idle-rental-http-'));
    let gameDay=333,paused=false;
    const names=Object.values(DATAREFS);
    const fetcher=(async(input:RequestInfo|URL)=>{
        const url=new URL(String(input));
        if(url.pathname==='/api/capabilities')return Response.json({api:{versions:['v3']}});
        if(url.pathname.endsWith('/datarefs')) {
            const name=url.searchParams.get('filter[name]');
            return Response.json({data:[{id:names.indexOf(name as typeof names[number])+1,name,value_type:name===DATAREFS.aircraftPath?'data':'float'}]});
        }
        const key=Object.keys(DATAREFS)[Number(url.pathname.split('/').at(-2))-1];
        const values:Record<string,number|string>={lat:-6.346638889,lon:-39.293777778,onGround:1,speedMps:0,paused:paused?1:0,replay:0,fuelKg:100,localTimeSeconds:9*3600,localDateDays:gameDay,aircraftPath:Buffer.from('Aircraft/Cessna_172SP.acf').toString('base64')};
        return Response.json({data:values[key]});
    }) as typeof fetch;
    const app=createApp(dir,{xplaneFetch:fetcher,pluginTransport:false}),flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
    try {
        app.stores.career.chooseBase('SNIG');app.stores.career.fleetAction('rent','c172');
        const balance=app.stores.career.balance();
        app.start();await flush();
        assert.equal(app.state('career').connection.connected,true);
        assert.equal(app.state('career').balanceCents,balance-19500);
        for(let i=0;i<4;i++){context.mock.timers.tick(500);await flush();}
        assert.equal(app.state('career').balanceCents,balance-19500);
        paused=true;gameDay++;context.mock.timers.tick(500);await flush();
        assert.equal(app.state('career').balanceCents,balance-19500);
        paused=false;context.mock.timers.tick(500);await flush();
        assert.equal(app.state('career').balanceCents,balance-39000);
        assert.equal(app.state('career').operations.rentalDays!.length,2);
        assert.equal(app.state('career').active,null);
        assert.equal(app.state('demo').balanceCents,500000);
        assert.equal(app.state('demo').operations.rentalDays!.length,0);
    } finally {app.close();context.mock.timers.reset();rmSync(dir,{recursive:true});}
});

test('HTTP: novos aluguéis usam preço e nível do servidor e entregam o perfil correto', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-rentals-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        await request(app, '/api/demo/base', 'POST', { airportCode: 'SNIG' });
        const locked = await request(app, '/api/demo/fleet', 'POST', { action: 'rent', model: 'sr22', level: 5 });
        assert.equal(locked.status, 400);
        assert.match(locked.data.error, /nível 2/);
        saveCareer(app.stores.demo.db, { ...readCareer(app.stores.demo.db), xp: 100 });
        const rent = await request(app, '/api/demo/fleet', 'POST', { action: 'rent', model: 'sr22', price: 1, rentalTerms: { feeCents: 1, hourlyCents: 0 } });
        assert.equal(rent.status, 200);
        assert.equal(rent.data.balanceCents, 380000);
        const aircraft = rent.data.operations.fleet.aircraft.find((a: any) => a.model === 'sr22');
        assert.deepEqual(aircraft.rentalTerms, { feeCents: 120000, hourlyCents: 15000, minimumDailyHours: 3 });
        const selected = await request(app, '/api/demo/fleet', 'POST', { action: 'select', aircraftId: aircraft.id });
        assert.equal(selected.status, 200);
        assert.equal(selected.data.settings.emptyKg, 1043.26);
        assert.equal((await request(app, '/api/demo/fleet', 'POST', { action: 'select', aircraftId: 'starter-c172' })).status, 200);
        assert.equal((await request(app, '/api/demo/fleet', 'POST', { action: 'return', aircraftId: aircraft.id })).status, 200);
        const returned = (await request(app, '/api/demo/fleet', 'POST', { action: 'return', aircraftId: aircraft.id })).data;
        assert.equal(returned.balanceCents, 380000);
        assert.equal(returned.operations.fleet.aircraft.length, 1);
        assert.equal(app.state('career').balanceCents, 500000);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});

test('HTTP: operação completa valida frota e sequências, preserva isolamento e expõe demanda/conquistas', async () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-operations-http-')),app=createApp(dir,{pluginTransport:false});
    try {
        let state=(await request(app,'/api/demo/state')).data;
        assert.equal(state.operations.fleet.aircraft.length,1);
        assert.equal(state.operations.demand.airports.length,7);
        assert.ok(state.operations.achievements.length>=8);
        assert.equal((await request(app,'/api/demo/journey-start','POST',{id:state.operations.journeyOffers[0].id})).status,400);
        await request(app,'/api/demo/base','POST',{airportCode:'SBJE'});
        saveCareer(app.stores.demo.db,{...readCareer(app.stores.demo.db),xp:650,reputation:90});
        state=(await request(app,'/api/demo/state')).data;
        assert.equal((await request(app,'/api/demo/fleet','POST',{action:'buy',model:'baron58'})).status,400);
        assert.equal((await request(app,'/api/demo/fleet','POST',{action:'rent',model:'__proto__'})).status,400);
        assert.equal((await request(app,'/api/demo/fleet','POST',{action:'INVALID'})).status,400);
        const denied=await request(app,'/api/demo/fleet','POST',{action:'rent',model:'c172'},'https://outra-origem.test');
        assert.equal(denied.status,403);
        const rent=await request(app,'/api/demo/fleet','POST',{action:'rent',model:'c172',price:1});
        assert.equal(rent.status,200);
        assert.equal(rent.data.balanceCents,500000-60000);
        const rented=rent.data.operations.fleet.aircraft.find((a:any)=>a.ownership==='rented');
        assert.equal((await request(app,'/api/demo/fleet','POST',{action:'select',aircraftId:rented.id})).status,200);
        const start=await request(app,'/api/demo/journey-start','POST',{id:state.operations.journeyOffers[0].id,bonusCents:999999999});
        assert.equal(start.status,200);
        assert.ok(start.data.active.journeyId);
        assert.ok(start.data.operations.journeys[0].bonusCents<999999999);
        assert.equal((await request(app,'/api/demo/fleet','POST',{action:'service'})).status,400);
        assert.equal((await request(app,'/api/demo/journey-next','POST')).status,400);
        assert.equal((await request(app,'/api/demo/accept','POST',{id:'CE-001'})).status,400);
        assert.equal((await request(app,'/api/demo/cancel','POST')).status,200);
        state=(await request(app,'/api/demo/state')).data;
        assert.equal(state.operations.journeys[0].status,'cancelled');
        assert.equal(state.ledger.filter((l:any)=>l.kind==='journey_bonus').length,0);
        const career=(await request(app,'/api/career/state')).data;
        assert.equal(career.balanceCents,500000);
        assert.equal(career.operations.fleet.aircraft.length,1);
        assert.equal(career.operations.journeys.length,0);
        assert.equal(career.operations.achievements.filter((a:any)=>a.unlockedAt).length,0);
    } finally {app.close();rmSync(dir,{recursive:true});}
});

test('HTTP: horários previstos e reais, espera aeroportuária validada e perdas de XP/dinheiro sem crédito inventado', async () => {
    const dir=mkdtempSync(join(tmpdir(),'bm-schedule-http-')),app=createApp(dir,{pluginTransport:false});
    try {
        const initial=(await request(app,'/api/demo/state')).data;
        assert.ok(initial.now>0);
        assert.ok(initial.missions[0].schedule.departureAt>initial.now);
        const accepted=await request(app,'/api/demo/accept','POST',{id:'CE-002'});
        assert.equal(accepted.status,200);
        const mission=app.stores.demo.active()!;
        assert.equal(accepted.data.active.schedule.graceSeconds,1800);
        assert.equal((await request(app,'/api/demo/airport-wait','POST',{missionId:mission.id,enabled:true,reason:'atc'})).status,400);
        await request(app,'/api/demo/connect','POST');
        assert.equal((await request(app,'/api/demo/airport-wait','POST',{missionId:'OLD',enabled:true,reason:'atc'})).status,400);
        assert.equal((await request(app,'/api/demo/airport-wait','POST',{missionId:mission.id,enabled:true,reason:'INVALID'})).status,400);
        assert.equal((await request(app,'/api/demo/airport-wait','POST',{missionId:mission.id,enabled:true,reason:'atc'},'https://outra-origem.test')).status,403);
        const waiting=await request(app,'/api/demo/airport-wait','POST',{missionId:mission.id,enabled:true,reason:'atc',originSeconds:999999});
        assert.equal(waiting.status,200);assert.equal(waiting.data.active.airportWait.originSeconds,0);
        assert.equal((await request(app,'/api/demo/airport-wait','POST',{missionId:mission.id,enabled:false})).status,200);
        saveCareer(app.stores.demo.db,{...readCareer(app.stores.demo.db),xp:335});
        const late=app.stores.demo.active()!;
        late.departureAt=late.schedule!.departureAt;
        Object.assign(late.runtime,{started:true,tookOff:true,airSeconds:600,parkedSeconds:15});
        const arrival=late.schedule!.arrivalAt+(late.schedule!.graceSeconds+60)*1000;
        app.stores.demo.settle(late,false,arrival);
        const done=(await request(app,'/api/demo/state')).data,completed=done.missions.find((m:any)=>m.id===late.id);
        assert.equal(completed.departureAt,late.departureAt);assert.equal(completed.arrivalAt,arrival);
        assert.equal(done.career.xp,325);
        assert.equal(done.ledger.filter((l:any)=>l.kind==='late_fee').length,1);
        assert.equal(done.career.recentResults[0].xp,-10);
        const career=(await request(app,'/api/career/state')).data;
        assert.equal(career.career.xp,0);assert.equal(career.balanceCents,500000);
        assert.equal(career.ledger.filter((l:any)=>l.kind==='late_fee').length,0);
    } finally {app.close();rmSync(dir,{recursive:true});}
});

test('HTTP: venda e compra usam valores do servidor, selecionam a nova e não repetem crédito', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-trading-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        app.stores.demo.configure({ ...app.stores.demo.settings(), initialBalance: 19000 });
        await request(app, '/api/demo/base', 'POST', { airportCode: 'SBFZ' });
        const initial = app.state('demo');
        for (const body of [
            { action: 'trade', model: 'c172g1000' },
            { action: 'trade', model: null, aircraftId: 'starter-c172' },
            { action: 'trade', model: '__proto__', aircraftId: 'starter-c172' },
            { action: 'trade', model: 'c172g1000', aircraftId: 'INVALID' },
            { action: 'sell', aircraftId: 'starter-c172' },
        ]) assert.equal((await request(app, '/api/demo/fleet', 'POST', body)).status, 400);
        assert.equal((await request(app, '/api/demo/fleet', 'POST', { action: 'trade', model: 'c172g1000', aircraftId: 'starter-c172' }, 'https://outra-origem.test')).status, 403);
        assert.deepEqual(app.state('demo').operations.fleet, initial.operations.fleet);
        assert.deepEqual(app.stores.demo.ledger(), initial.ledger);
        const result = await request(app, '/api/demo/fleet', 'POST', {
            action: 'trade', model: 'c172g1000', aircraftId: 'starter-c172', price: 1, saleCents: 99999999, balanceCents: 99999999,
        });
        assert.equal(result.status, 200);
        assert.equal(result.data.balanceCents, 0);
        assert.equal(result.data.operations.fleet.aircraft.length, 1);
        const aircraft = result.data.operations.fleet.aircraft[0];
        assert.equal(aircraft.model, 'c172g1000');
        assert.equal(result.data.operations.fleet.activeId, aircraft.id);
        assert.equal(result.data.settings.hourlyCost, 240);
        assert.equal(result.data.ledger.find((l: any) => l.kind === 'aircraft_sale').amountCents, 3600000);
        assert.equal(result.data.ledger.find((l: any) => l.kind === 'aircraft_purchase').amountCents, -5500000);
        const savedLedger = app.stores.demo.ledger();
        assert.equal((await request(app, '/api/demo/fleet', 'POST', { action: 'trade', model: 'c172g1000', aircraftId: 'starter-c172' })).status, 400);
        assert.equal((await request(app, '/api/demo/fleet', 'POST', { action: 'sell', aircraftId: 'starter-c172' })).status, 400);
        assert.deepEqual(app.stores.demo.ledger(), savedLedger);
        assert.equal(app.state('career').balanceCents, 500000);
        assert.equal(app.state('career').operations.fleet.activeId, 'starter-c172');
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});

test('HTTP: venda avulsa credita o saldo e venda/troca exigem aeronave parada no solo', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bm-sale-http-')), app = createApp(dir, { pluginTransport: false });
    try {
        const store = app.stores.career;
        store.chooseBase('SBFZ'); store.fleetAction('rent', 'c172g1000');
        const before = store.balance(), ledger = store.ledger(), fleet = store.operations().fleet;
        app.xplane.connection.connected = true;
        for (const telemetry of [{ onGround: false, speedMps: 50 }, { onGround: true, speedMps: 5 }]) {
            app.xplane.telemetry = { at: Date.now(), lat: -3.775, lon: -38.532, paused: false, replay: false, fuelKg: 100, ...telemetry };
            for (const body of [{ action: 'sell', aircraftId: 'starter-c172' }, { action: 'trade', model: 'c172', aircraftId: 'starter-c172' }]) {
                const denied = await request(app, '/api/career/fleet', 'POST', body);
                assert.equal(denied.status, 400);
                assert.match(denied.data.error, /Pare a aeronave/);
            }
        }
        assert.deepEqual(store.ledger(), ledger);
        assert.deepEqual(store.operations().fleet, fleet);
        app.xplane.telemetry = { ...app.xplane.telemetry!, onGround: true, speedMps: 0 };
        const result = await request(app, '/api/career/fleet', 'POST', { action: 'sell', aircraftId: 'starter-c172', saleCents: 1 });
        assert.equal(result.status, 200);
        assert.equal(result.data.balanceCents, before + 3600000);
        assert.equal(result.data.operations.fleet.aircraft.length, 1);
        assert.equal(result.data.operations.fleet.aircraft[0].ownership, 'rented');
        assert.equal(app.state('demo').balanceCents, 500000);
    } finally { app.close(); rmSync(dir, { recursive: true }); }
});
