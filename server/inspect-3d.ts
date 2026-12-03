import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
export interface Inspection3D { root: string | null; binary: string | null; code: 'installation_unknown' | 'plugin_missing' | 'binary_invalid' | 'assets_missing' | 'load_error' | 'installed'; message: string; proofMode: boolean; loadedInLog: boolean; dependencies: string[]; loaderErrors: string[]; log: string[] }
export function locateXPlane(explicit?: string): string | null {
    if (explicit) return existsSync(join(explicit, 'X-Plane-x86_64')) ? realpathSync(explicit) : null;
    if (process.env.BM_XPLANE_ROOT) return existsSync(join(process.env.BM_XPLANE_ROOT, 'X-Plane-x86_64')) ? realpathSync(process.env.BM_XPLANE_ROOT) : null;
    const candidates: string[] = [];
    try { candidates.push(...readFileSync(join(homedir(), '.x-plane/x-plane_install_12.txt'), 'utf8').split(/\r?\n/).map(path => path.trim()).filter(Boolean)); } catch {}
    try { const r = JSON.parse(readFileSync(resolve('docs/inspection.json'), 'utf8')); if (typeof r.installation === 'string') candidates.push(r.installation); } catch {}
    for (const root of candidates) if (existsSync(join(root, 'X-Plane-x86_64'))) return realpathSync(root);
    return null;
}
function elf64(path: string) {
    try { const h = readFileSync(path).subarray(0, 20); return h.length === 20 && h.subarray(0, 4).equals(Buffer.from([127, 69, 76, 70])) && h[4] === 2 && h[5] === 1 && h.readUInt16LE(16) === 3 && h.readUInt16LE(18) === 62; } catch { return false; }
}
// Local files only, no writes to X-Plane and no simulator API side effects.
export function inspect3D(explicit?: string): Inspection3D {
    const root = locateXPlane(explicit);
    const result: Inspection3D = { root, binary: null, code: 'installation_unknown', message: 'Localize o X-Plane com BM_XPLANE_ROOT ou informe sua pasta no diagnóstico.', proofMode: false, loadedInLog: false, dependencies: [], loaderErrors: [], log: [] };
    if (!root) return result;
    const folder = join(root, 'Resources/plugins/BMAirPassengers');
    const binary = join(folder, 'lin_x64/BMAirPassengers.xpl'); result.binary = binary;
    result.proofMode = existsSync(join(folder, 'proof.mode'));
    let startupFailure: string | undefined;
    try {
        const log = readFileSync(join(root, 'Log.txt'), 'utf8').split(/\r?\n/);
        const lastAttempt = log.findLastIndex(l => /^(Loaded|Failed):/.test(l) && l.includes('BMAirPassengers'));
        result.loadedInLog = lastAttempt >= 0 && log[lastAttempt].startsWith('Loaded:');
        if (lastAttempt >= 0 && !result.loadedInLog) {
            const start = log.slice(0, lastAttempt).findLastIndex(l => l.startsWith('[BM Air] iniciando;'));
            const reason = log.slice(Math.max(0, start), lastAttempt).findLast(l => l.startsWith('[BM Air] ERRO:'));
            startupFailure = reason ?? log[lastAttempt];
        }
        // dlerror often appears without the plugin path/name, before XPluginStart.
        result.loaderErrors = log.filter(l => /dlerror:|error:\s*dlopen|undefined symbol:|cannot open shared object file/i.test(l) || (l.startsWith('Failed:') && l.includes('BMAirPassengers'))).slice(-25);
        result.log = log.filter(l => /\[BM Air\]|BMAirPassengers|local\.bmair\.passengers/i.test(l) || result.loaderErrors.includes(l)).slice(-25);
    } catch {}
    if (!existsSync(binary)) return { ...result, code: 'plugin_missing', message: 'Plugin 3D não instalado: falta BMAirPassengers/lin_x64/BMAirPassengers.xpl. Ativar o 3D no aplicativo não instala o plugin. Compile com npm run prepare:3d e instale o pacote com o X-Plane fechado.' };
    if (!elf64(binary)) return { ...result, code: 'binary_invalid', message: 'O arquivo .xpl não é um módulo ELF Linux x86_64 válido. Recompile com o SDK oficial; o pacote de fontes não é instalável.' };
    // Inspect ELF metadata only. ldd can execute code and the shell's library
    // search path does not necessarily match the simulator/Steam runtime.
    const metadata = spawnSync('readelf', ['-d', '--', binary], { encoding: 'utf8', timeout: 2000, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } });
    if (metadata.status === 0) result.dependencies = [...metadata.stdout.matchAll(/\(NEEDED\).*?\[([^\]]+)\]/g)].map(m => m[1]);
    let complete = existsSync(join(folder, 'assets/seated-passenger.obj'));
    try {
        const obj = readFileSync(join(folder, 'assets/seated-passenger.obj'), 'utf8');
        const texture = obj.match(/^TEXTURE\s+([^\r\n]+)$/m)?.[1]?.trim();
        complete = complete && /^A\r?\n800\r?\nOBJ(?:\r?\n|$)/.test(obj) && !!texture && !texture.includes('..') && existsSync(join(folder, 'assets', texture));
        if (complete && texture) {
            const image = readFileSync(join(folder, 'assets', texture));
            complete = image.length >= 24 && image.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && image.readUInt32BE(16) > 0 && image.readUInt32BE(20) > 0;
        }
    } catch { complete = false; }
    if (!complete) return { ...result, code: 'assets_missing', message: 'Plugin instalado sem modelo OBJ8 ou textura válidos. Instale o pacote completo, incluindo assets/.' };
    if (startupFailure) return { ...result, code: 'load_error', message: `O plugin falhou ao iniciar na última tentativa registrada no Log.txt: ${startupFailure}. Atualize o plugin com o X-Plane fechado e reabra o simulador para gerar um novo diagnóstico.` };
    const missing = result.loaderErrors.filter(line => {
        const library = line.match(/(?:dlerror:\s*|\s)([^\s:]+):\s*cannot open shared object file/i)?.[1];
        return library && result.dependencies.includes(library);
    });
    if (!result.loadedInLog && missing.length) return { ...result, code: 'load_error', message: `O Log.txt registra uma dependência ausente exigida por este binário: ${missing.join(' | ')}. Atualize o plugin com o X-Plane fechado e reabra o simulador. O log é da última sessão gravada.` };
    return { ...result, code: 'installed', message: result.loadedInLog ? 'Binário e ativos encontrados; há registro de carregamento. A renderização ainda exige ACK e conferência visual.' : 'Binário e ativos encontrados, mas sem registro de carregamento na sessão atual. Confira o Plugin Admin e reinicie o X-Plane após a instalação.' };
}
