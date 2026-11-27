import { createSocket, type Socket } from 'node:dgram';
import { aircraftProfile, passengerSeats, type VisualState } from '../shared/passengers.js';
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
        let mask = 0;
        if (c.enabled && manifest && this.store.get(manifest.missionId).fleet?.model !== 'baron58') for (const p of manifest.passengers) { const index = passengerSeats.findIndex(seat => seat === p.seat); if (index >= 0) mask |= 1 << index; }
        let visualMask = mask;
        if (c.limit === 1) visualMask = mask & -mask;
        return { ...c, mission: manifest?.missionId ?? '', mask, visualMask };
    }
    // Only loopback UDP, never a tablet-facing HTTP endpoint. Merely sending a
    // STATE packet does not create an acknowledgement or a confirmed status.
    handle(packet: Buffer, address: string, now = Date.now()): string | null {
        if (this.closed || address !== '127.0.0.1' || packet.length > 2048) return null;
        const p = packet.toString('utf8').trim().split(/\s+/);
        if (p.length !== 11 || p[0] !== 'HELLO' || p[1] !== '1' || !/^[a-f0-9]{8,32}$/.test(p[2]) || !(p[3] === '-' || id(p[3])) || !integer(p[4]) || !integer(p[9]) || Number(p[9]) > 7 || !states.has(p[10])) return null;
        const mission = unhex(p[5]), path = unhex(p[7]);
        if (mission === null || (mission && !id(mission)) || path === null || path.length > 512 || !/^(-|[a-f0-9]{64})$/.test(p[8])) return null;
        this.ack = { nonce: p[2], career: p[3], revision: Number(p[4]), mission, profile: p[6], path, hash: p[8], mask: Number(p[9]), status: p[10], at: now };
        if (p[3] === 'proof') return null;
        const d = this.desired();
        return ['STATE', '1', p[2], d.career, d.revision, hex(d.mission), aircraftProfile.id, hex(aircraftProfile.path), aircraftProfile.hash, d.mask, +d.enabled, d.limit].join(' ');
    }
    view(t: Telemetry | null, now = Date.now()): VisualState {
        const d = this.desired(), a = this.ack;
        const base = { enabled: d.enabled, limit: d.limit, aircraftPath: t?.aircraftPath ?? a?.path ?? null, lastSeen: a?.at ?? null, renderedSeats: [] as VisualState['renderedSeats'], revision: null as number | null };
        const result = (status: VisualState['status'], message: string): VisualState => ({ ...base, status, message });
        const occupied = this.store.occupiedManifest();
        if (occupied && this.store.get(occupied.missionId).fleet?.model === 'baron58') return result('incompatible', 'O manifesto suporta cinco passageiros; o plugin 3D continua exclusivo do C172.');
        if (!d.enabled) return result('disabled', 'Passageiros 3D desativados. O manifesto funciona sem plugin. Prova visual no simulador ainda pendente.');
        if (t?.aircraftPath && t.aircraftPath !== aircraftProfile.path) return result('incompatible', 'Passageiros 3D indisponíveis para esta aeronave. O manifesto continua funcional.');
        if (this.error) return result('error', this.error);
        if (!a || now - a.at > 3000) {
            if (this.installation && this.installation.code !== 'installed' && this.installation.code !== 'installation_unknown') return result('error', this.installation.message);
            return result('disconnected', 'Sem confirmação recente do plugin. Verifique se o .xpl foi compilado, instalado e carregado no Plugin Admin. O embarque no jogo permanece registrado. Diagnóstico: npm run check:3d.');
        }
        if (a.career === 'proof') return result('error', 'Plugin em prova isolada: remova proof.mode e recarregue o plugin para integrar o manifesto.');
        if (a.profile !== aircraftProfile.id || (a.path && a.path !== aircraftProfile.path) || (a.hash !== '-' && a.hash !== aircraftProfile.hash) || a.status === 'incompatible') return result('incompatible', 'A variante ou o arquivo ACF não corresponde ao C172 SP analógico inspecionado.');
        if (['pin_error', 'network_error', 'career_change_airborne', 'object_error', 'instance_error'].includes(a.status)) return result('error', `O plugin informou ${a.status}; a renderização não foi confirmada.`);
        if (a.status !== 'confirmed' || a.career !== d.career || a.revision !== d.revision || a.mission !== d.mission || a.mask !== d.visualMask || a.hash !== aircraftProfile.hash || a.path !== aircraftProfile.path) return result('syncing', 'Aguardando o plugin aplicar a revisão atual e confirmar a ocupação dos assentos.');
        return { ...result('confirmed', `Plugin confirmou ${passengerSeats.filter((_, i) => a.mask & (1 << i)).length} instância(s) nesta revisão. Confira a posição e a visibilidade no simulador.`), renderedSeats: passengerSeats.filter((_, i) => a.mask & (1 << i)), revision: a.revision };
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
