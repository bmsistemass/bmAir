import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect3D } from '../server/inspect-3d.js';
export function check3D(root?: string) { return { checkedAt: new Date().toISOString(), ...inspect3D(root) }; }
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const report = check3D(process.argv[2]);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.code === 'installed' ? 0 : 2;
}
