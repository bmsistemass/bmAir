import { discoverAircraft } from './aircraft-catalog.js';
import { locateXPlane } from './inspect-3d.js';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { Store, quote, loadError } from './store.js';
import { Engine, valid } from './engine.js';
import { Boarding } from './boarding.js';
import { PassengerPlugin } from './passenger-plugin.js';
import { FlightClock } from './flight-clock.js';
import { XPlane, emptyConnection } from './xplane.js';
import { settingsSchema } from './config.js';
import { flight, initialDemo, scenarios, type Scenario, type Frame } from './demo.js';
import type { Mode, State, Telemetry, ScheduleClock } from '../shared/model.js';
import { missionTime } from '../shared/sim-time.js';
import type { AirportDelayReason } from '../shared/schedule.js';
import { Cockpit, cockpitText } from './cockpit.js';
export function createApp(dataDir: string, options: { xplaneFetch?: typeof fetch; pluginTransport?: boolean; aircraftRoot?: string | null } = {}) {
    mkdirSync(dataDir, { recursive: true });
    const catalog = discoverAircraft(options.aircraftRoot === undefined ? locateXPlane() : options.aircraftRoot);
    const stores = { career: new Store(resolve(dataDir, 'career.sqlite'), catalog), demo: new Store(resolve(dataDir, 'demo.sqlite'), catalog) };
    const cockpit = new Cockpit();
    const engines = { career: new Engine(stores.career), demo: new Engine(stores.demo) };
    const boarding = { career: new Boarding(stores.career), demo: new Boarding(stores.demo) };
    const plugin = new PassengerPlugin(stores.career, options.pluginTransport !== false);
    const clocks = { career: new FlightClock(stores.career), demo: new FlightClock(stores.demo) };
    const observe = (mode: Mode, t: Telemetry, connected = true, now = Date.now()) => {
        if (connected && valid(t, now, stores[mode].settings().staleMs)) stores[mode].observeRentalClock({ basis: mode === 'career' ? 'simulator' : 'demo', at: mode === 'career' ? t.simulatorAt ?? null : t.at });
        clocks[mode].ingest(t, connected, now);
        engines[mode].ingest(t, connected, now);
        boarding[mode].processPending(t, connected, now);
    };
    const suspend = (mode: Mode, reason: 'disconnected' | 'stale' = 'disconnected') => {
        stores[mode].observeRentalClock({basis:mode==='career'?'simulator':'demo',at:null});
        clocks[mode].suspend(reason);
        engines[mode].suspend();
    };
    const xplane = new XPlane(() => stores.career.settings(), t => observe('career', t), () => suspend('career'), options.xplaneFetch);
    const dc = emptyConnection();
    dc.api = 'demo';
    dc.version = 'Telemetria sintética';
    dc.unavailable = [];
    let dt: Telemetry | null = null, virtualNow = Date.now(), iterator: Generator<Frame> | null = null, demoTimer: ReturnType<typeof setTimeout> | null = null, manualPause = false;
    const stopDemo = () => { if (demoTimer)
        clearTimeout(demoTimer); demoTimer = null; iterator = null; dc.connected = false; suspend('demo'); };
    const prepareDemo = () => { const m = stores.demo.active(); if (m?.runtime.started)
        throw Error('Missão já iniciada. Execute o cenário ou retome após reinício.'); dt = initialDemo(m,Math.max(virtualNow,Date.now())); virtualNow = dt.at; dc.connected = true; dc.lastUpdate = Date.now(); };
    const runDemo = (scenario: Scenario) => {
        if (iterator)
            throw Error('Uma reprodução já está em execução.');
        const m = stores.demo.active();
        const automaticDeparture = m?.type === 'passengers' && stores.demo.manifest(m.id)?.status === 'boarded';
        if (!m || (!m.runtime.started && !automaticDeparture) || m.runtime.needsResume)
            throw Error('Registre o embarque ou inicie a missão antes de reproduzir; retome se houver reinício.');
        if (m.runtime.tookOff)
            throw Error('Reprodução começa na origem; cancele e escolha outro contrato para novo cenário.');
        virtualNow = Math.max(virtualNow, Date.now());
        iterator = flight(m, scenario, virtualNow + 1000);
        manualPause = false;
        const step = () => {
            if (!iterator)
                return;
            if (manualPause) {
                clocks.demo.suspend('paused');
                engines.demo.suspend();
                demoTimer = setTimeout(step, 100);
                return;
            }
            const next = iterator.next();
            if (next.done) {
                iterator = null;
                demoTimer = null;
                dc.connected = true;
                dc.lastUpdate = Date.now();
                return;
            }
            const f = next.value;
            virtualNow += 1000;
            dt = f.t;
            dc.connected = f.connected;
            dc.lastUpdate = Date.now();
            dc.error = !f.connected ? 'Desconexão simulada' : scenario === 'stale' && virtualNow - dt.at > 2500 ? 'Amostra atrasada simulada' : null;
            observe('demo', f.t, f.connected, virtualNow);
            demoTimer = setTimeout(step, 8);
        };
        step();
    };
    const heartbeat = setInterval(() => {
        if (!iterator && dc.connected && dt) {
            dt = { ...dt, at: Math.max(virtualNow, Date.now()) };
            virtualNow = dt.at;
            dc.lastUpdate = Date.now();
            observe('demo', dt, true, virtualNow);
        }
        if (xplane.connection.connected && xplane.connection.lastUpdate !== null && Date.now() - xplane.connection.lastUpdate > (stores.career.active()?.rules?.staleMs ?? stores.career.settings().staleMs))
            suspend('career', 'stale');
    }, 500);
    const scheduleClock = (mode: Mode, now: number): ScheduleClock => {
        if (mode === 'demo') return { at: now, basis: 'demo' };
        const t = xplane.telemetry;
        const fresh = xplane.connection.connected && t && now >= t.at && now - t.at <= stores.career.settings().staleMs;
        return { basis: 'simulator', at: fresh && Number.isFinite(t.simulatorAt) ? t.simulatorAt! : null };
    };
    const marketErrors: Record<Mode, string | null> = { career: null, demo: null };
    const marketClock = (mode: Mode, now: number): ScheduleClock => {
        const clock = scheduleClock(mode, now), telemetry = mode==='career'?xplane.telemetry:dt;
        return telemetry?.replay === true ? { ...clock, at: null } : clock;
    };
    const refreshMarket = (mode: Mode, now: number, renew = false) => {
        try {
            const result = stores[mode].refreshContracts(marketClock(mode, now), now, renew);
            marketErrors[mode] = null;
            return result;
        } catch (error) {
            marketErrors[mode] = error instanceof Error ? error.message : String(error);
            if (renew) throw error;
        }
    };
    const marketTimer = setInterval(() => {
        refreshMarket('career', Date.now());
        refreshMarket('demo', Math.max(virtualNow, Date.now()));
    }, 5000);
    const state = (mode: Mode): State => {
        const store = stores[mode], connection = mode === 'career' ? xplane.connection : dc;
        const telemetry = mode === 'career' ? xplane.telemetry : dt;
        const now = mode === 'career' ? Date.now() : Math.max(virtualNow,Date.now());
        const clock = scheduleClock(mode, now);
        refreshMarket(mode, now);
        const missions = store.missions().map(m => m.status === 'available' ? quote(m, store.settings(), now, clock) : store.rentalProjection(m, clock));
        const passengers3d = mode === 'career' ? plugin.view(telemetry) : { status: 'disabled' as const, enabled: false, limit: 1 as const, message: 'Demo não envia comandos ao plugin do simulador real.', aircraftPath: null, lastSeen: null, renderedSeats: [], revision: null };
        return { mode, now, contractMarket: { error: marketErrors[mode] }, simulatorNow: clock.basis === 'simulator' ? clock.at : null, operations: store.operations(now, clock), career: store.career(), resumeReviewRecoverable: engines[mode].canRecoverResumeReview(), boarding: boarding[mode].view(telemetry, connection.connected, now), passengers3d, flightTime: clocks[mode].snapshot(connection.connected, mode === 'career' ? Date.now() : virtualNow), settings: store.settings(), connection: { ...connection, stale: connection.lastUpdate === null || Date.now() - connection.lastUpdate > (store.active()?.rules?.staleMs ?? store.settings().staleMs) || (mode === 'demo' && dt !== null && virtualNow - dt.at > store.settings().staleMs) }, telemetry: mode === 'career' ? xplane.telemetry : dt, missions, active: missions.find(m => m.status === 'accepted' || m.status === 'in_progress') ?? null, ledger: store.ledger(), balanceCents: store.balance(), demoRunning: !!iterator };
    };
    const send = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    const body = async (req: IncomingMessage) => { let raw = ''; for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16000)
            throw Error('Requisição muito grande.');
    } return raw ? JSON.parse(raw) : {}; };
    const server = createServer(async (req, res) => {
        try {
            const url = new URL(req.url ?? '/', 'http://localhost');
            if (url.pathname.startsWith('/api/')) {
                if (!['GET', 'POST', 'PUT'].includes(req.method ?? '')) {
                    send(res, 405, { error: 'Método não permitido.' });
                    return;
                }
                // Impede mutações iniciadas por páginas de outra origem. Uso pessoal em rede confiável.
                if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {
                    send(res, 403, { error: 'Origem não permitida.' });
                    return;
                }
                const [, , modeRaw, ...parts] = url.pathname.split('/');
                if (modeRaw !== 'career' && modeRaw !== 'demo') {
                    send(res, 404, { error: 'Modo inválido.' });
                    return;
                }
                const mode: Mode = modeRaw, store = stores[mode], engine = engines[mode];
                let action = parts.join('/');
                if ((action === 'cockpit' || action === 'cockpit-action') && mode !== 'career') {
                    send(res, 404, { error: 'O painel nativo opera somente a carreira real.' }); return;
                }
                if (req.method === 'GET') {
                    if (action === 'cockpit')
                        send(res, 200, cockpit.view(state(mode), url.searchParams, id => store.events(id).map(e => ({ message: String(e.message) }))));
                    else if (action === 'state')
                        send(res, 200, state(mode));
                    else if (parts[0] === 'events')
                        send(res, 200, store.events(parts[1]));
                    else
                        send(res, 404, { error: 'Recurso não encontrado.' });
                    return;
                }
                let input = await body(req);
                let cockpitReturn: URLSearchParams | null = null;
                if (action === 'cockpit-action') {
                    const command = cockpit.consume(input, state(mode));
                    action = command.action;
                    input = command.input;
                    cockpitReturn = new URLSearchParams({ tab: command.next ?? command.tab, page: String(command.next ? 0 : command.page) });
                }
                if (action === 'contracts-refresh') {
                    refreshMarket(mode,mode==='career'?Date.now():Math.max(virtualNow,Date.now()),true);
                }
                else if (action === 'settings') {
                    const s = settingsSchema.parse(input);
                    store.configure(s);
                    if (mode === 'career')
                        xplane.start();
                }
                else if (action === 'fleet') {
                    if (!['buy','rent','select','return','service','sell','trade'].includes(input.action)) throw Error('Operação de frota inválida.');
                    const c = mode === 'career' ? xplane.connection : dc, telemetry = mode === 'career' ? xplane.telemetry : dt;
                    if (c.connected && (!telemetry?.onGround || telemetry.speedMps == null || telemetry.speedMps * 1.943844492 >= 2)) throw Error('Pare a aeronave no solo antes de gerenciar a frota.');
                    const target = input.action === 'buy' || input.action === 'rent' || input.action === 'trade' ? input.model : input.aircraftId;
                    if (input.action !== 'service' && typeof target !== 'string') throw Error('Informe a aeronave.');
                    if (input.action === 'trade' && typeof input.aircraftId !== 'string') throw Error('Informe a aeronave atual para a troca.');
                    store.fleetAction(input.action, target, input.aircraftId);
                }
                else if (action === 'journey-start' || action === 'journey-next' || action === 'journey-cancel') {
                    if (mode === 'demo' && iterator) throw Error('Aguarde o fim da reprodução antes de alterar a sequência.');
                    if (action === 'journey-start') {
                        if (typeof input.id !== 'string') throw Error('Informe a sequência escolhida.');
                        const now = mode==='career'?Date.now():Math.max(virtualNow,Date.now());
                        store.startJourney(input.id,now,scheduleClock(mode,now));
                    } else if (action === 'journey-next') store.nextJourneyLeg(mode==='career'?Date.now():Math.max(virtualNow,Date.now()));
                    else store.cancelJourney();
                    if (mode === 'demo' && action !== 'journey-cancel') { dc.connected = false; dt = null; suspend('demo'); }
                }
                else if (action === 'base') {
                    if (typeof input.airportCode !== 'string') throw Error('Informe o aeroporto da base.');
                    store.chooseBase(input.airportCode.trim().toUpperCase());
                }
                else if (action === 'reposition') {
                    if (typeof input.destination !== 'string') throw Error('Informe o destino do reposicionamento.');
                    engine.reposition(input.destination.trim().toUpperCase(),scheduleClock(mode,mode==='career'?Date.now():Math.max(virtualNow,Date.now())));
                    if (mode === 'demo') { dc.connected = false; dt = null; suspend('demo'); }
                }
                else if (action === 'confirm-location') {
                    const connection = mode === 'career' ? xplane.connection : dc;
                    engine.confirmLocation(mode === 'career' ? xplane.telemetry : dt, connection.connected, mode === 'career' ? Date.now() : virtualNow);
                }
                else if (action === 'connect') {
                    if (mode === 'career')
                        xplane.start();
                    else
                        prepareDemo();
                }
                else if (action === 'accept') {
                    const now = mode==='career'?Date.now():Math.max(virtualNow,Date.now());
                    engine.accept(String(input.id),now,marketClock(mode,now));
                    if (mode === 'demo' && !iterator) {
                        dc.connected = false;
                        suspend('demo');
                        dt = null;
                    }
                }
                else if (action === 'start') {
                    const c = mode === 'career' ? xplane.connection : dc;
                    engine.start(mode === 'career' ? xplane.telemetry : dt, c.connected, mode === 'career' ? Date.now() : virtualNow);
                }
                else if (action === 'resume') {
                    const c = mode === 'career' ? xplane.connection : dc;
                    if (mode === 'demo' && !dt) {
                        const m = store.active();
                        dt = m?.runtime.anchor ? { ...m.runtime.anchor, at: Date.now(), paused: false } : initialDemo(m);
                        virtualNow = dt.at;
                        dc.connected = true;
                        dc.lastUpdate = Date.now();
                    }
                    engine.resume(mode === 'career' ? xplane.telemetry : dt, c.connected, mode === 'career' ? Date.now() : virtualNow);
                }
                else if (action === 'airport-wait') {
                    const mission=store.active();
                    if(typeof input.missionId!=='string' || mission?.id!==input.missionId) throw Error('A missão mudou; atualize antes de registrar a espera.');
                    if(typeof input.enabled!=='boolean' || (input.enabled && typeof input.reason!=='string')) throw Error('Informe o estado e o motivo da espera aeroportuária.');
                    const c=mode==='career'?xplane.connection:dc;
                    engine.airportWait(input.enabled,input.reason as AirportDelayReason,mode==='career'?xplane.telemetry:dt,c.connected,mode==='career'?Date.now():virtualNow);
                }
                else if (action === 'board' || action === 'disembark') {
                    const current = boarding[mode].view(mode === 'career' ? xplane.telemetry : dt, (mode === 'career' ? xplane.connection : dc).connected, mode === 'career' ? Date.now() : virtualNow);
                    if (typeof input.missionId !== 'string' || current.manifest?.missionId !== input.missionId) throw Error('O manifesto mudou; atualize o voo antes de continuar.');
                    const c = mode === 'career' ? xplane.connection : dc;
                    boarding[mode][action === 'board' ? 'board' : 'disembark'](mode === 'career' ? xplane.telemetry : dt, c.connected, mode === 'career' ? Date.now() : virtualNow);
                }
                else if (action === 'passengers3d') {
                    if (mode !== 'career') throw Error('Demo não controla o plugin real.');
                    if (typeof input.enabled !== 'boolean' || (input.limit !== 1 && input.limit !== 3 && input.limit !== 5)) throw Error('Configuração 3D inválida.');
                    stores.career.setVisualConfig({ enabled: input.enabled, limit: input.limit });
                }
                else if (action === 'cancel') {
                    const currentTelemetry = mode === 'career' ? xplane.telemetry : dt;
                    const wasConnected = (mode === 'career' ? xplane.connection : dc).connected;
                    if (mode === 'demo') stopDemo();
                    engine.cancel(mode==='career'?Date.now():virtualNow, store.active() ? missionTime(store.active()!, currentTelemetry) : null);
                    boarding[mode].processPending(currentTelemetry, wasConnected, mode === 'career' ? Date.now() : virtualNow);
                }
                else if (mode === 'demo' && action === 'run') {
                    if (!scenarios.includes(input.scenario))
                        throw Error('Cenário inválido.');
                    runDemo(input.scenario);
                }
                else if (mode === 'demo' && action === 'pause') {
                    if (!iterator || !dt)
                        throw Error('Nenhuma reprodução em execução.');
                    manualPause = !manualPause;
                    dt = { ...dt, paused: manualPause };
                    clocks.demo.suspend('paused');
                    engines.demo.suspend();
                }
                else if (mode === 'demo' && action === 'stop') {
                    stopDemo();
                }
                else {
                    send(res, 404, { error: 'Ação não encontrada.' });
                    return;
                }
                send(res, 200, cockpitReturn ? cockpit.view(state(mode), cockpitReturn, id => store.events(id).map(e => ({ message: String(e.message) }))) : state(mode));
                return;
            }
            if (req.method !== 'GET') {
                send(res, 405, { error: 'Método não permitido.' });
                return;
            }
            const root = resolve('dist'), path = resolve(root, url.pathname === '/' || url.pathname === '/cockpit' ? 'index.html' : '.' + decodeURIComponent(url.pathname));
            if (!path.startsWith(root + '/') || !existsSync(path)) {
                send(res, 404, { error: 'Arquivo não encontrado. Execute npm run build.' });
                return;
            }
            const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
            res.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'" });
            res.end(readFileSync(path));
        }
        catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            send(res, 400, { error: req.url?.includes('/cockpit') ? cockpitText(message) : message });
        }
    });
    return { server, stores, engines, boarding, plugin, xplane, state, start: () => { xplane.start(); plugin.start(); }, close: () => { plugin.close(); clearInterval(heartbeat); clearInterval(marketTimer); stopDemo(); xplane.stop(); server.close(); stores.career.close(); stores.demo.close(); } };
}
