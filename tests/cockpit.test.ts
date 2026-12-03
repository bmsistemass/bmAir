import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';
import { Cockpit } from '../server/cockpit.js';
import { cockpitTabs, type CockpitAction, type CockpitView } from '../shared/cockpit.js';
import { defaults } from '../shared/model.js';
import { simulatorTimestamp } from '../shared/sim-time.js';

async function request(app: ReturnType<typeof createApp>, path: string, method = 'GET', body?: unknown, origin?: string): Promise<{ status: number; data: any }> {
    const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]) as IncomingMessage;
    req.url = path; req.method = method; req.headers = { host: 'localhost:3000', ...(origin ? { origin } : {}) };
    return new Promise((resolve, reject) => {
        const res = { headers: {} as Record<string, string>, status: 200,
            writeHead(status: number, headers: Record<string, string>) { this.status = status; this.headers = headers; },
            end(raw: string | Buffer) { try { resolve({ status: this.status, data: this.headers['Content-Type']?.includes('application/json') ? JSON.parse(String(raw)) : String(raw) }); } catch (error) { reject(error); } },
        };
        app.server.emit('request', req, res as unknown as ServerResponse);
    });
}
function setup() {
    const dir = mkdtempSync(join(tmpdir(), 'bm-cockpit-')), app = createApp(dir, { pluginTransport: false });
    app.stores.career.configure({ ...defaults, plannedFuelKg: 50 });
    app.xplane.telemetry = { at: Date.now(), simulatorAt: simulatorTimestamp(100, 9 * 3600), lat: -3.775833333, lon: -38.532222222,
        onGround: true, speedMps: 0, paused: false, replay: false, fuelKg: 50 };
    Object.assign(app.xplane.connection, { connected: true, lastUpdate: Date.now(), unavailable: [] });
    return { app, close: () => { app.close(); rmSync(dir, { recursive: true, force: true }); } };
}
async function rows(app: ReturnType<typeof createApp>, tab: string) {
    const first = await request(app, `/api/career/cockpit?tab=${tab}`);
    assert.equal(first.status, 200);
    const result = [...(first.data as CockpitView).rows];
    for (let page = 1; page < first.data.pages; page++) result.push(...(await request(app, `/api/career/cockpit?tab=${tab}&page=${page}`)).data.rows);
    return result;
}
const send = (app: ReturnType<typeof createApp>, action: CockpitAction, value?: string) => request(app, '/api/career/cockpit-action', 'POST', { token: action.token, ...(value === undefined ? {} : { value }) });

test('cockpit: todas as abas, paginacao limitada, isolamento e pagina local', async () => {
    const { app, close } = setup();
    try {
        const balance = app.stores.career.balance(), ledger = app.stores.career.ledger().length;
        for (const [tab] of cockpitTabs) {
            const result = await request(app, `/api/career/cockpit?tab=${tab}`);
            assert.equal(result.status, 200); assert.equal(result.data.protocol, 1);
            assert.ok(result.data.rows.length <= 3); assert.ok(result.data.pages >= 1);
            assert.equal(result.data.tabs.length, 8);
            const last = await request(app, `/api/career/cockpit?tab=${tab}&page=999999`);
            assert.equal(last.data.page, last.data.pages - 1);
        }
        assert.equal(app.stores.career.balance(), balance); assert.equal(app.stores.career.ledger().length, ledger);
        assert.equal((await request(app, '/api/demo/cockpit')).status, 404);
        assert.equal((await request(app, '/api/demo/cockpit-action', 'POST', {})).status, 404);
        assert.equal((await request(app, '/api/career/cockpit?tab=invalid')).status, 400);
        assert.equal((await request(app, '/api/career/cockpit?page=-1')).status, 400);
        const page = await request(app, '/cockpit');
        assert.equal(page.status, 200); assert.match(page.data, /app\.js/); assert.match(page.data, /cockpit\.css/);
        assert.equal((await request(app, '/cockpit', 'POST')).status, 405);
    } finally { close(); }
});

test('cockpit: aceitar, embarcar e cancelar usa a mesma carreira do navegador', async () => {
    const { app, close } = setup();
    try {
        const offers = await rows(app, 'contratos');
        const offer = offers.find(r => r.id === 'CE-001');
        assert.ok(offer?.actions[0].enabled);
        const accepted = await send(app, offer.actions[0]);
        assert.equal(accepted.status, 200); assert.equal(accepted.data.tab, 'voo');
        assert.equal((await request(app, '/api/career/state')).data.active.id, 'CE-001');
        const manifest = accepted.data.rows.find((r: { id: string }) => r.id === 'manifest');
        assert.ok(manifest, 'embarque deve aparecer na primeira pagina do voo');
        assert.equal(manifest.actions[0].enabled, true);
        const boarded = await send(app, manifest.actions[0]);
        assert.equal(boarded.status, 200);
        assert.equal((await request(app, '/api/career/state')).data.boarding.manifest.status, 'boarded');
        const cancel = boarded.data.rows.flatMap((r: { actions: CockpitAction[] }) => r.actions).find((a: CockpitAction) => a.label === 'Cancelar missao');
        assert.ok(cancel?.confirm);
        assert.equal((await send(app, cancel)).status, 200);
        assert.equal(app.stores.career.active(), null);
        assert.equal(app.stores.career.get('CE-001').status, 'cancelled');
        assert.equal(app.stores.career.ledger().filter(l => l.kind === 'revenue').length, 0);
    } finally { close(); }
});

test('cockpit: botoes antigos e tokens adulterados nao alteram outro contrato', async () => {
    const { app, close } = setup();
    try {
        const offer = (await rows(app, 'contratos')).find(r => r.id === 'CE-001')!;
        const browser = await request(app, '/api/career/accept', 'POST', { id: 'CE-002' });
        assert.equal(browser.status, 200);
        assert.equal((await send(app, offer.actions[0])).status, 400);
        assert.equal(app.stores.career.active()?.id, 'CE-002');
        const view = (await request(app, '/api/career/cockpit?tab=voo')).data as CockpitView;
        const cancel = view.rows.flatMap(r => r.actions).find(a => a.label === 'Cancelar missao')!;
        assert.equal((await request(app, '/api/career/cockpit-action', 'POST', { token: cancel.token }, 'https://untrusted.example')).status, 403);
        const [payload, signature] = cancel.token.split('.');
        const changed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); changed.action = 'fleet'; changed.input = { action: 'buy', model: 'baron58' };
        const token = `${Buffer.from(JSON.stringify(changed)).toString('base64url')}.${signature}`;
        assert.equal((await request(app, '/api/career/cockpit-action', 'POST', { token })).status, 400);
        assert.equal(app.stores.career.active()?.id, 'CE-002');
    } finally { close(); }
});

test('cockpit: aluguel nao pode ser repetido com o mesmo comando', async () => {
    const { app, close } = setup();
    try {
        assert.equal((await request(app, '/api/career/base', 'POST', { airportCode: 'SBFZ' })).status, 200);
        if (!app.state('career').career.locationAirportCode) assert.equal((await request(app, '/api/career/confirm-location', 'POST')).status, 200);
        const market = (await rows(app, 'frota')).find(r => r.id === 'c172')!;
        assert.ok(market.actions[0].enabled);
        const before = app.state('career'), result = await send(app, market.actions[0]);
        assert.equal(result.status, 200);
        assert.equal(app.state('career').operations.fleet.aircraft.length, before.operations.fleet.aircraft.length + 1);
        const balance = app.stores.career.balance();
        assert.equal((await send(app, market.actions[0])).status, 400);
        assert.equal(app.stores.career.balance(), balance);
        assert.equal(app.state('career').operations.fleet.aircraft.length, before.operations.fleet.aircraft.length + 1);
    } finally { close(); }
});

test('cockpit: ajustes por campo validam e preservam outros valores', async () => {
    const { app, close } = setup();
    try {
        const field = (await rows(app, 'ajustes')).find(r => r.id === 'perPassenger')!;
        const before = app.stores.career.settings();
        assert.equal((await send(app, field.actions[0], '150,5')).status, 200);
        assert.equal(app.stores.career.settings().perPassenger, 150.5);
        assert.equal(app.stores.career.settings().plannedFuelKg, before.plannedFuelKg);
        assert.equal((await send(app, field.actions[0], '200')).status, 400);
        const fuel = (await rows(app, 'ajustes')).find(r => r.id === 'plannedFuelKg')!;
        assert.equal((await send(app, fuel.actions[0], '99999')).status, 400);
        assert.equal(app.stores.career.settings().plannedFuelKg, before.plannedFuelKg);
        const invalid = (await rows(app, 'ajustes')).find(r => r.id === 'hourlyPay')!;
        assert.equal((await send(app, invalid.actions[0], '')).status, 400);
    } finally { close(); }
});

test('cockpit: expiracao, reinicio e consumo unico mesmo sem mudar contexto', () => {
    const { app, close } = setup();
    try {
        let now = 100000;
        const session = new Cockpit(() => now), state = app.state('career');
        const token = session.view(state, new URLSearchParams()).rows[0].actions[0].token;
        assert.equal(session.consume({ token }, state).action, 'connect');
        assert.throws(() => session.consume({ token }, state), /ja foi recebido/);
        assert.throws(() => new Cockpit(() => now).consume({ token }, state), /invalido/);
        const expired = session.view(state, new URLSearchParams()).rows[0].actions[0].token;
        now += 120001;
        assert.throws(() => session.consume({ token: expired }, state), /expirou/);
    } finally { close(); }
});

test('cockpit: vende a atual na compra da nova, confirma valores e impede reenvio do comando', async () => {
    const { app, close } = setup();
    try {
        app.stores.career.configure({ ...app.stores.career.settings(), initialBalance: 19000 });
        app.stores.career.chooseBase('SBFZ');
        const fleet = await rows(app, 'frota');
        const sale = fleet.find(r => r.id === 'starter-c172')!.actions.find(a => a.label === 'Vender aeronave')!;
        assert.equal(sale.enabled, false);
        const market = fleet.find(r => r.id === 'c172g1000')!;
        const trade = market.actions.find(a => a.label === 'Vender atual e comprar')!;
        assert.equal(trade.enabled, true);
        assert.match(trade.confirm!, /36\.000,00/);
        assert.match(trade.confirm!, /55\.000,00/);
        assert.match(trade.confirm!, /Saldo final R\$\s*0,00/);
        assert.equal((await send(app, trade)).status, 200);
        const state = app.state('career');
        assert.equal(state.balanceCents, 0);
        assert.equal(state.operations.fleet.aircraft[0].model, 'c172g1000');
        assert.equal(state.operations.fleet.aircraft[0].id, state.operations.fleet.activeId);
        assert.equal((await send(app, trade)).status, 400);
        assert.deepEqual(app.stores.career.ledger(), state.ledger);
        assert.equal(app.state('demo').balanceCents, 500000);
    } finally { close(); }
});
