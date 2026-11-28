import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XPlane, DATAREFS } from '../server/xplane.js';
import { aircraftProfile } from '../shared/passengers.js';
import { defaults } from '../shared/model.js';
function mock(options: {
    v1?: boolean;
    missing?: string;
    failCapabilities?: number;
    badValue?: string;
} = {}) {
    let offset = 0;
    const requests: {
        path: string;
        method: string;
    }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const u = new URL(String(input));
        requests.push({ path: u.pathname, method: init?.method ?? 'GET' });
        if (u.pathname === '/api/capabilities') {
            if (options.failCapabilities)
                return new Response('{}', { status: options.failCapabilities });
            return options.v1 ? new Response('{}', { status: 404 }) : Response.json({ api: { versions: ['v1', 'v2', 'v3'] }, 'x-plane': { version: '12.mock' } });
        }
        if (u.pathname.endsWith('/datarefs')) {
            const name = u.searchParams.get('filter[name]')!, key = Object.entries(DATAREFS).find(([, n]) => n === name)?.[0];
            if (key === options.missing)
                return new Response('{}', { status: 404 });
            return Response.json({ data: [{ id: offset + Object.keys(DATAREFS).indexOf(key!) + 1, name, value_type: key === 'aircraftPath' ? 'data' : 'float' }] });
        }
        const id = Number(u.pathname.split('/').at(-2)) - offset, key = Object.keys(DATAREFS)[id - 1];
        if (!key)
            return new Response('{}', { status: 404 });
        return Response.json({ data: key === options.badValue ? 'invalid' : key === 'aircraftPath' ? Buffer.from(aircraftProfile.path).toString('base64') : key === 'lat' ? -6.346666667 : key === 'lon' ? -39.294444444 : key === 'onGround' ? 1 : key === 'fuelKg' ? 90 : 0 });
    }) as typeof fetch;
    return { fetcher, requests, changeIds: () => offset += 100 };
}
test('descobre capabilities, nomes e IDs a cada conexão; só usa GET', async () => { const m = mock(), xp = new XPlane(() => defaults, () => { }, () => { }, m.fetcher); await xp.discover(); assert.equal(xp.connection.api, 'v3'); assert.equal(xp.connection.version, '12.mock'); const first = { ...xp.connection.ids }, t = await xp.poll(); assert.equal(t.onGround, true); assert.equal(t.paused, false); assert.equal(t.fuelKg, 90); assert.equal(t.aircraftPath, aircraftProfile.path); m.changeIds(); await xp.discover(); assert.notEqual(xp.connection.ids.lat, first.lat); assert.equal((await xp.poll()).fuelKg, 90); assert.ok(m.requests.every(r => r.method === 'GET')); assert.equal(m.requests.filter(r => r.path.endsWith('/datarefs')).length, Object.keys(DATAREFS).length * 2); });
test('API v1 só é usada após ausência de capabilities e confirmação de datarefs', async () => { const m = mock({ v1: true }), xp = new XPlane(() => defaults, () => { }, () => { }, m.fetcher); await xp.discover(); assert.equal(xp.connection.api, 'v1'); assert.equal(xp.connection.version, null); assert.ok(m.requests.some(r => r.path === '/api/v1/datarefs')); });
test('403 não provoca suposição de versão; valor ausente nunca vira zero/false', async () => { const blocked = mock({ failCapabilities: 403 }), xp = new XPlane(() => defaults, () => { }, () => { }, blocked.fetcher); await assert.rejects(() => xp.discover(), /403/); assert.equal(blocked.requests.length, 1); const missing = mock({ missing: 'paused', badValue: 'speedMps' }), other = new XPlane(() => defaults, () => { }, () => { }, missing.fetcher); await other.discover(); const t = await other.poll(); assert.equal(t.paused, null); assert.equal(t.speedMps, null); assert.ok(other.connection.unavailable.includes('paused')); assert.ok(other.connection.unavailable.includes('speedMps')); });

test('diagnóstico pontual informa conexão e horário da amostra sem iniciar monitor contínuo', async () => {
    const { diagnose } = await import('../scripts/check-xplane.js');
    const m = mock();
    let samples = 0;
    const xp = new XPlane(() => defaults, () => { samples++; }, () => {}, m.fetcher);
    const report = await diagnose(xp);
    assert.equal(report.connection.connected, true);
    assert.equal(report.connection.lastUpdate, report.telemetry.at);
    assert.equal(report.connection.error, null);
    assert.equal(report.connection.api, 'v3');
    assert.deepEqual(report.connection.unavailable, []);
    assert.equal(report.telemetry.fuelKg, 90);
    assert.equal(samples, 0);
    assert.equal(xp.connection.connected, false);
});

test('diagnóstico pontual propaga falha de leitura sem declarar conexão bem-sucedida', async () => {
    const { diagnose } = await import('../scripts/check-xplane.js');
    const m = mock();
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (new URL(String(input)).pathname.endsWith('/value')) {
            throw new Error('Conexão interrompida durante a leitura');
        }
        return m.fetcher(input, init);
    }) as typeof fetch;
    const xp = new XPlane(() => defaults, () => {}, () => {}, fetcher);
    await assert.rejects(() => diagnose(xp), /Conexão interrompida/);
    assert.equal(xp.connection.connected, false);
    assert.equal(xp.connection.lastUpdate, null);
});

test('telemetria opcional de avaliação ausente ou com erro não interrompe os dados essenciais', async () => {
    const m=mock({missing:'normalG'}),xp=new XPlane(()=>defaults,()=>{},()=>{},m.fetcher);
    await xp.discover();const missing=await xp.poll();
    assert.equal(missing.normalG,null);assert.ok(xp.connection.unavailable.includes('normalG'));
    assert.equal(missing.onGround,true);assert.ok(missing.lat!==null);
    const other=mock(),gId=Object.keys(DATAREFS).indexOf('normalG')+1;
    const fetcher=(async(input:RequestInfo|URL,init?:RequestInit)=>new URL(String(input)).pathname.endsWith(`/datarefs/${gId}/value`)?new Response('{}',{status:500}):other.fetcher(input,init)) as typeof fetch;
    const degraded=new XPlane(()=>defaults,()=>{},()=>{},fetcher);
    await degraded.discover();const partial=await degraded.poll();
    assert.equal(partial.normalG,null);assert.equal(partial.paused,false);assert.ok(partial.lat!==null);
});

test('leitura do relógio do jogo é independente da hora real; falta ou falha não derruba telemetria de voo', async () => {
    const m = mock(), xp = new XPlane(()=>defaults,()=>{},()=>{},m.fetcher);
    await xp.discover();
    const t = await xp.poll();
    assert.equal(t.simulatorAt,Date.UTC(2001,0,1));
    assert.ok(t.at>Date.UTC(2020,0,1));
    for (const kind of ['missing','invalid','failure'] as const) {
        const partialMock = mock(kind==='missing'?{missing:'localTimeSeconds'}:kind==='invalid'?{badValue:'localDateDays'}:{});
        const id = Object.keys(DATAREFS).indexOf('localTimeSeconds')+1;
        const fetcher = (async (input: RequestInfo | URL,init?:RequestInit) => kind==='failure'&&String(input).endsWith(`/datarefs/${id}/value`)
            ? new Response('{}',{status:500}) : partialMock.fetcher(input,init)) as typeof fetch;
        const partial = new XPlane(()=>defaults,()=>{},()=>{},fetcher);
        await partial.discover(); const frame=await partial.poll();
        assert.equal(frame.simulatorAt,null,kind);
        assert.equal(frame.onGround,true,kind);
        assert.equal(frame.fuelKg,90,kind);
        assert.ok(partial.connection.unavailable.some(key=>key.startsWith('local')),kind);
    }
});
