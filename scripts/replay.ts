import { Store } from '../server/store.js';
import { Engine } from '../server/engine.js';
import { flight, initialDemo, scenarios, type Scenario } from '../server/demo.js';
const scenario = (process.argv[2] ?? 'normal') as Scenario;
if (!scenarios.includes(scenario))
    throw Error('Cenário inválido.');
// CLI sempre usa SQLite em memória, jamais o banco da carreira ou da demonstração visual.
const store = new Store(':memory:'), engine = new Engine(store);
engine.accept('CE-002');
let m = store.active()!;
const t = initialDemo(m, 1000000);
engine.start(t, true, t.at);
let now = t.at;
for (const f of flight(m, scenario, now + 1000)) {
    now += 1000;
    engine.ingest(f.t, f.connected, now);
}
m = store.get(m.id);
console.log(JSON.stringify({ scenario, status: m.status, airSeconds: m.runtime.airSeconds, parkedSeconds: m.runtime.parkedSeconds, review: m.runtime.review, revenue: store.ledger().filter(l => l.kind === 'revenue'), balanceCents: store.balance() }, null, 2));
store.close();
