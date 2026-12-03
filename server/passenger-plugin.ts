import { selectedAircraft } from './fleet.js';
import { aircraftSpec } from '../shared/operations.js';
import { createSocket, type Socket } from 'node:dgram';
import { aircraftProfile, visualAircraftProfiles, visualProfileForPath, type VisualState } from '../shared/passengers.js';
import type { Telemetry } from '../shared/model.js';
import { Store } from './store.js';
import { inspect3D, type Inspection3D } from './inspect-3d.js';
const hex = (s: string) => s ? Buffer.from(s, 'utf8').toString('hex') : '-';
const unhex = (s: string) => s === '-' ? '' : /^[a-f0-9]+$/.test(s) && s.length % 2 === 0 && s.length <= 2048 ? Buffer.from(s, 'hex').toString('utf8') : null;
const id = (s: string) => /^[A-Za-z0-9_-]{1,64}$/.test(s);
const integer = (s: string) => /^\d+$/.test(s) && Number.isSafeInteger(Number(s));
const states = new Set(['waiting', 'checking_aircraft', 'incompatible', 'pin_error', 'network_error', 'career_change_airborne', 'loading', 'object_error', 'instance_error', 'removal_deferred', 'confirmed']);
interface Ack { nonce: string; career: string; revision: number; mission: string; profile: string; path: string; hash: string; mask: number; status: string; at: number }
export class PassengerPlugin {
    private socket: Socket | null = null;
    private ack: Ack | null = null;
    private error: string | null = null;
    private closed = false;
    private installation: Inspection3D | null;
    constructor(private store: Store, private transport = true) { this.installation = transport ? inspect3D() : null; }
    desired() {
        const c = this.store.visualConfig(), manifest = this.store.occupiedManifest();
        const assignment = manifest ? this.store.get(manifest.missionId).fleet : null;
        const spec = aircraftSpec(assignment ?? selectedAircraft(this.store.db));
        const profile = spec.installedPath ? visualProfileForPath(spec.installedPath)
            : visualAircraftProfiles.find(profile => profile.path.endsWith(spec.pathSuffix)) ?? null;
        let mask = 0;
        if (c.enabled && manifest && profile) for (const p of manifest.passengers) {
            const index = (profile.seats as readonly string[]).indexOf(p.seat);
            if (index >= 0) mask |= 1 << index;
        }
        const limit = Math.min(c.limit, profile?.seats.length ?? 3) as 1 | 3 | 5;
        let visualMask = 0, count = 0;
        for (let i = 0; i < (profile?.seats.length ?? 0) && count < limit; i++) if (mask & (1 << i)) { visualMask |= 1 << i; count++; }
        return { ...c, limit, profile, mission: manifest?.missionId ?? '', mask, visualMask };
    }
    // Only loopback UDP, never a tablet-facing HTTP endpoint. Merely sending a
    // STATE packet does not create an acknowledgement or a confirmed status.
    handle(packet: Buffer, address: string, now = Date.now()): string | null {
        if (this.closed || address !== '127.0.0.1' || packet.length > 2048) return null;
        const p = packet.toString('utf8').trim().split(/\s+/);
        if (p.length !== 11 || p[0] !== 'HELLO' || p[1] !== '1' || !/^[a-f0-9]{8,32}$/.test(p[2]) || !(p[3] === '-' || id(p[3])) || !integer(p[4]) || !integer(p[9]) || Number(p[9]) > 31 || !states.has(p[10])) return null;
        const reportedProfile = visualAircraftProfiles.find(profile => profile.id === p[6]);
        if (Number(p[9]) > (reportedProfile ? (1 << reportedProfile.seats.length) - 1 : 0)) return null;
        const mission = unhex(p[5]), path = unhex(p[7]);
        if (mission === null || (mission && !id(mission)) || path === null || path.length > 512 || !/^(-|[a-f0-9]{64})$/.test(p[8])) return null;
        this.ack = { nonce: p[2], career: p[3], revision: Number(p[4]), mission, profile: p[6], path, hash: p[8], mask: Number(p[9]), status: p[10], at: now };
        if (p[3] === 'proof') return null;
        const d = this.desired();
        const profile = d.profile ?? reportedProfile ?? aircraftProfile;
        return ['STATE', '1', p[2], d.career, d.revision, hex(d.mission), profile.id, hex(profile.path), profile.hash, d.mask, +(d.enabled && !!d.profile), d.limit].join(' ');
    }
    view(t: Telemetry | null, now = Date.now()): VisualState {
        const d = this.desired(), a = this.ack, profile = d.profile;
        const base = { enabled: d.enabled, limit: d.limit, aircraftPath: t?.aircraftPath ?? a?.path ?? null, lastSeen: a?.at ?? null, maxPassengers: profile?.seats.length ?? 0, renderedSeats: [] as VisualState['renderedSeats'], revision: null as number | null };
        const result = (status: VisualState['status'], message: string): VisualState => ({ ...base, status, message });
        if (!profile) return result('incompatible', 'Passageiros 3D disponíveis no C172 analógico e no Bonanza A36/A36 TN inspecionados. O manifesto continua funcional.');
        if (!d.enabled) return result('disabled', 'Passageiros 3D desativados. O manifesto funciona sem plugin. Prova visual no simulador ainda pendente.');
        if (t?.aircraftPath && visualProfileForPath(t.aircraftPath)?.id !== profile.id) return result('incompatible', 'Passageiros 3D indisponíveis para esta aeronave. O manifesto continua funcional.');
        if (this.error) return result('error', this.error);
        if (!a || now - a.at > 3000) {
            if (this.installation && this.installation.code !== 'installed' && this.installation.code !== 'installation_unknown') return result('error', this.installation.message);
            return result('disconnected', 'Sem confirmação recente do plugin. Verifique se o .xpl foi compilado, instalado e carregado no Plugin Admin. O embarque no jogo permanece registrado. Diagnóstico: npm run check:3d.');
        }
        if (a.career === 'proof') return result('error', 'Plugin em prova isolada: remova proof.mode e recarregue o plugin para integrar o manifesto.');
        if (a.profile !== profile.id || (a.path && visualProfileForPath(a.path)?.id !== profile.id) || (a.hash !== '-' && a.hash !== profile.hash) || a.status === 'incompatible') return result('incompatible', 'A variante ou o arquivo ACF não corresponde ao perfil visual da aeronave selecionada.');
        if (['pin_error', 'network_error', 'career_change_airborne', 'object_error', 'instance_error'].includes(a.status)) return result('error', `O plugin informou ${a.status}; a renderização não foi confirmada.`);
        if (a.status !== 'confirmed' || a.career !== d.career || a.revision !== d.revision || a.mission !== d.mission || a.mask !== d.visualMask || a.hash !== profile.hash || visualProfileForPath(a.path)?.id !== profile.id) return result('syncing', 'Aguardando o plugin aplicar a revisão atual e confirmar a ocupação dos assentos.');
        return { ...result('confirmed', `Plugin confirmou ${profile.seats.filter((_, i) => a.mask & (1 << i)).length} instância(s) nesta revisão. Confira a posição e a visibilidade no simulador.`), renderedSeats: profile.seats.filter((_, i) => a.mask & (1 << i)), revision: a.revision };
    }
    start() {
        if (!this.transport || this.socket) return;
        this.closed = false; this.installation = inspect3D();
        const socket = createSocket('udp4'); this.socket = socket;
        socket.on('error', e => { this.error = `Canal local 3D indisponível: ${e.message}`; try { socket.close(); } catch {} if (this.socket === socket) this.socket = null; });
        socket.on('message', (packet, remote) => {
            if (this.closed) return;
            let response: string | null;
            try { response = this.handle(packet, remote.address); } catch (e) { this.error = e instanceof Error ? e.message : String(e); return; }
            if (response) socket.send(response, remote.port, '127.0.0.1', e => { if (e) this.error = e.message; });
        });
        socket.bind(39072, '127.0.0.1', () => { this.error = null; });
    }
    close() { this.closed = true; try { this.socket?.close(); } catch {} this.socket = null; }
}
