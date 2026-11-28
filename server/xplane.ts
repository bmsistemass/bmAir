import type { Connection, Settings, Telemetry } from '../shared/model.js';
import { simulatorTimestamp } from '../shared/sim-time.js';
export const DATAREFS = { verticalSpeedMps: 'sim/flightmodel/position/local_vy', normalG: 'sim/flightmodel/forces/g_nrml', lat: 'sim/flightmodel/position/latitude', lon: 'sim/flightmodel/position/longitude', speedMps: 'sim/flightmodel/position/groundspeed', onGround: 'sim/flightmodel/failures/onground_any', paused: 'sim/time/paused', fuelKg: 'sim/flightmodel/weight/m_fuel_total', replay: 'sim/time/is_in_replay', aircraftPath: 'sim/aircraft/view/acf_relative_path', localTimeSeconds: 'sim/time/local_time_sec', localDateDays: 'sim/time/local_date_days' } as const;
const optionalDatarefs = ['verticalSpeedMps', 'normalG', 'localTimeSeconds', 'localDateDays'];
export const emptyConnection = (): Connection => ({ connected: false, lastUpdate: null, error: null, version: null, api: null, unavailable: Object.keys(DATAREFS), ids: {}, capabilities: null });
class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export class XPlane {
    connection = emptyConnection();
    telemetry: Telemetry | null = null;
    private generation = 0;
    private timer: ReturnType<typeof setTimeout> | null = null;
    constructor(private settings: () => Settings, private onSample: (t: Telemetry) => void, private onDisconnect: () => void, private fetcher: typeof fetch = fetch) { }
    private async get(path: string) { const s = this.settings(); const host = s.host.includes(':') ? `[${s.host}]` : s.host; const response = await this.fetcher(`http://${host}:${s.port}${path}`, { headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(1200), redirect: 'error' }); if (!response.ok)
        throw new HttpError(response.status, `X-Plane: HTTP ${response.status} em ${path}`); return response.json(); }
    async discover(expectedGeneration?: number) {
        const connection = { ...emptyConnection(), lastUpdate: this.connection.lastUpdate };
        let api = 'v1';
        try {
            const c = await this.get('/api/capabilities');
            connection.capabilities = c;
            const versions = c?.api?.versions;
            if (!Array.isArray(versions))
                throw Error('Resposta de capacidades inválida.');
            const supported = ['v3', 'v2', 'v1'].find(v => versions.includes(v));
            if (!supported)
                throw Error('Nenhuma versão de API conhecida anunciada.');
            api = supported;
            connection.version = c['x-plane']?.version ?? null;
        }
        catch (e) {
            if (!(e instanceof HttpError) || ![404, 405].includes(e.status))
                throw e; /* v1 não possui capabilities; confirmar com a descoberta real abaixo. */
        }
        connection.api = api;
        for (const [key, name] of Object.entries(DATAREFS)) {
            try {
                const q = new URLSearchParams({ 'filter[name]': name });
                const result = await this.get(`/api/${api}/datarefs?${q}`);
                const ref = result?.data?.find((r: {
                    name: string;
                }) => r.name === name);
                if (ref && Number.isSafeInteger(ref.id) && ref.id >= 0 && (key === 'aircraftPath' ? ref.value_type === 'data' : ['int', 'float', 'double'].includes(ref.value_type)))
                    connection.ids[key] = ref.id;
            }
            catch (e) {
                if (optionalDatarefs.includes(key)) continue;
                if (!(e instanceof HttpError) || e.status !== 404)
                    throw e;
            }
        }
        connection.unavailable = Object.keys(DATAREFS).filter(k => !(k in connection.ids));
        if (Object.keys(connection.ids).length === 0)
            throw Error('Nenhum dataref encontrado. Carregue um voo no X-Plane.');
        if (expectedGeneration === undefined || expectedGeneration === this.generation)
            this.connection = connection;
    }
    async poll() {
        const connection = this.connection, at = Date.now(), api = connection.api;
        const entries = Object.entries(connection.ids);
        const results = await Promise.allSettled(entries.map(async ([key, id]) => { const r = await this.get(`/api/${api}/datarefs/${id}/value`); return [key, r.data] as const; }));
        const failed = results.find((r,i) => r.status === 'rejected' && !optionalDatarefs.includes(entries[i][0]));
        if (failed?.status === 'rejected')
            throw failed.reason;
        const values: Record<string, number | null> = {};
        let aircraftPath: string | null = null;
        for (const r of results)
            if (r.status === 'fulfilled') {
                const [key, v] = r.value;
                if (key === 'aircraftPath' && typeof v === 'string' && v.length <= 2048 && /^[A-Za-z0-9+/]*={0,2}$/.test(v) && Buffer.from(v, 'base64').toString('base64') === v) {
                    const path = Buffer.from(v, 'base64').toString('utf8').replace(/\0.*$/s, '').replaceAll('\\', '/');
                    if (path && path.length <= 512 && !path.includes('\ufffd') && !path.split('/').includes('..')) aircraftPath = path;
                }
                values[key] = typeof v === 'number' && Number.isFinite(v) ? v : null;
            }
        const binary = (key: string) => values[key] === 0 ? false : values[key] === 1 ? true : null;
        const t: Telemetry = { verticalSpeedMps: values.verticalSpeedMps ?? null, normalG: values.normalG ?? null, aircraftPath, at, lat: values.lat ?? null, lon: values.lon ?? null, speedMps: values.speedMps ?? null, onGround: binary('onGround'), paused: binary('paused'), fuelKg: values.fuelKg ?? null, replay: binary('replay') };
        t.simulatorAt = simulatorTimestamp(values.localDateDays, values.localTimeSeconds);
        connection.unavailable = Object.keys(DATAREFS).filter(k => k === 'localTimeSeconds' || k === 'localDateDays' ? values[k] == null || t.simulatorAt === null : t[k as keyof Telemetry] === null);
        return t;
    }
    start() {
        this.stop();
        const generation = this.generation;
        const step = async () => {
            try {
                if (!this.connection.connected)
                    await this.discover(generation);
                if (generation !== this.generation)
                    return;
                const t = await this.poll();
                if (generation !== this.generation)
                    return;
                this.telemetry = t;
                this.connection.connected = true;
                this.connection.lastUpdate = t.at;
                this.connection.error = null;
                this.onSample(t);
            }
            catch (e) {
                if (generation !== this.generation)
                    return;
                this.connection.connected = false;
                this.connection.error = e instanceof Error ? e.message : String(e);
                this.connection.ids = {};
                this.onDisconnect();
            }
            if (generation === this.generation)
                this.timer = setTimeout(step, this.connection.connected ? 500 : 3000);
        };
        void step();
    }
    stop() { this.generation++; if (this.timer)
        clearTimeout(this.timer); this.timer = null; this.connection.connected = false; this.onDisconnect(); }
}
