import type { DatabaseSync } from 'node:sqlite';
import type { Mission } from '../shared/model.js';
import type { AchievementView, Journey } from '../shared/operations.js';

function goals(db: DatabaseSync) {
    const missions: Mission[] = db.prepare('SELECT body FROM missions ORDER BY rowid').all().map(row => JSON.parse(row.body as string));
    const completed = missions.filter(m => m.status === 'completed' && m.type !== 'reposition');
    const visits = new Set(missions.filter(m => m.status === 'completed').flatMap(m => [m.origin.code, m.destination.code]));
    const terminal = missions.filter(m => m.type !== 'reposition' && (m.status === 'completed' || m.status === 'cancelled')).sort((a,b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0));
    let streak = 0;
    for (const mission of terminal) streak = mission.status === 'cancelled' ? 0 : streak + 1;
    const profit = Number(db.prepare("SELECT COALESCE(SUM(amountCents),0) AS n FROM ledger WHERE missionId IS NOT NULL").get()!.n);
    const sequences = db.prepare('SELECT body FROM journeys').all().map(row => JSON.parse(row.body as string) as Journey).filter(j => j.status === 'completed').length;
    const owned = db.prepare('SELECT body FROM fleet_aircraft').all().filter(row => JSON.parse(row.body as string).ownership === 'owned').length;
    const hours = Number(db.prepare('SELECT seconds FROM flight_time WHERE id=1').get()!.seconds) / 3600;
    return [
        { id: 'first-flight', title: 'Primeira entrega', description: 'Conclua seu primeiro contrato.', target: 1, value: completed.length },
        { id: 'ten-flights', title: 'Piloto da região', description: 'Conclua dez contratos.', target: 10, value: completed.length },
        { id: 'all-airports', title: 'Ceará completo', description: 'Visite os sete aeroportos em voos concluídos.', target: 7, value: visits.size },
        { id: 'five-hours', title: 'Cinco horas no ar', description: 'Acumule cinco horas de voo observado.', target: 5, value: hours },
        { id: 'profitable', title: 'Operação lucrativa', description: 'Acumule R$ 10.000 de lucro operacional nos voos.', target: 10000, value: profit / 100 },
        { id: 'streak-five', title: 'Cinco em sequência', description: 'Conclua cinco contratos seguidos sem cancelar.', target: 5, value: streak },
        { id: 'first-journey', title: 'Conexões completas', description: 'Conclua um contrato com várias etapas.', target: 1, value: sequences },
        { id: 'smooth-three', title: 'Passageiros satisfeitos', description: 'Conclua três voos com avaliação completa de pelo menos 85.', target: 3, value: completed.filter(m => m.evaluation?.score != null && m.evaluation.score >= 85).length },
        { id: 'fleet-owner', title: 'Frota em expansão', description: 'Tenha duas aeronaves próprias.', target: 2, value: owned },
    ];
}
export function initializeAchievements(db: DatabaseSync) {
    db.exec('CREATE TABLE IF NOT EXISTS achievements(id TEXT PRIMARY KEY,unlockedAt INTEGER NOT NULL)');
    checkAchievements(db);
}
export function checkAchievements(db: DatabaseSync) {
    const insert = db.prepare('INSERT OR IGNORE INTO achievements VALUES(?,?)');
    for (const goal of goals(db)) if (goal.value >= goal.target) insert.run(goal.id, Date.now());
}
export function achievementsView(db: DatabaseSync): AchievementView[] {
    const awards = new Map(db.prepare('SELECT id,unlockedAt FROM achievements').all().map(row => [row.id as string, Number(row.unlockedAt)]));
    return goals(db).map(goal => ({ ...goal, value: Math.max(0, goal.value), unlockedAt: awards.get(goal.id) ?? null }));
}
