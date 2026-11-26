import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { XPlane } from '../server/xplane.js';
import { defaults } from '../shared/model.js';

export async function diagnose(xp: XPlane) {
    await xp.discover();
    const telemetry = await xp.poll();
    // Este resultado descreve a leitura pontual, sem iniciar o monitor contínuo.
    // O estado do monitor só é atualizado por XPlane.start().
    return {
        checkedAt: new Date().toISOString(),
        connection: {
            ...xp.connection,
            connected: true,
            lastUpdate: telemetry.at,
            error: null,
        },
        telemetry,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const host = process.argv[2] ?? '127.0.0.1';
    const port = Number(process.argv[3] ?? 8086);
    const xp = new XPlane(() => ({ ...defaults, host, port }), () => {}, () => {});
    try {
        console.log(JSON.stringify(await diagnose(xp), null, 2));
    } catch (e) {
        console.error(`Integração real NÃO validada: ${e instanceof Error ? e.message : String(e)}`);
        process.exitCode = 1;
    }
}
