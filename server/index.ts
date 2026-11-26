import { createApp } from './app.js';
const port = Number(process.env.PORT ?? 3000), host = process.env.HOST ?? '0.0.0.0';
const app = createApp(process.env.BM_DATA_DIR ?? './data');
app.server.on('error', e => { console.error(e.message); app.close(); process.exitCode = 1; });
app.server.listen(port, host, () => { console.log(`BM Air: http://localhost:${port} — tablet: http://IP-DO-PC:${port}`); app.start(); });
for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => { app.close(); process.exit(0); });
