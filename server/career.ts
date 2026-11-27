import type { DatabaseSync } from 'node:sqlite';
import { careerView, categoryOf, missionCategories, type CareerProfile, type CareerResult } from '../shared/career.js';
import type { Mission } from '../shared/model.js';

export function readCareer(db: DatabaseSync): CareerProfile {
    return JSON.parse(db.prepare('SELECT body FROM career_profile WHERE id=1').get()!.body as string);
}
export function saveCareer(db: DatabaseSync, profile: CareerProfile) {
    db.prepare('UPDATE career_profile SET body=? WHERE id=1').run(JSON.stringify(profile));
}
export function snapshotCareer(db: DatabaseSync) {
    const results = db.prepare('SELECT body FROM career_results ORDER BY rowid DESC LIMIT 8').all().map(row => JSON.parse(row.body as string) as CareerResult);
    return careerView(readCareer(db), results);
}
export function missionXp(mission: Mission) {
    const category = missionCategories[categoryOf(mission)];
    return mission.type === 'reposition' ? 0 : category.xp + Math.floor(mission.distanceKm / 50) * 5;
}
// Esquema e recompensas são migrados na transação do chamador.
export function initializeCareer(db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS career_profile(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS career_results(missionId TEXT PRIMARY KEY REFERENCES missions(id),body TEXT NOT NULL);`);
    if (!db.prepare('SELECT id FROM career_profile WHERE id=1').get()) {
        const initial: CareerProfile = { xp: 0, reputation: 50, baseAirportCode: null, locationAirportCode: null };
        db.prepare('INSERT INTO career_profile VALUES(1,?)').run(JSON.stringify(initial));
    }
    const missing = db.prepare(`SELECT m.body FROM missions m LEFT JOIN career_results r ON r.missionId=m.id
        WHERE r.missionId IS NULL AND m.status IN ('completed','cancelled') ORDER BY json_extract(m.body,'$.finishedAt'),m.rowid`).all();
    for (const row of missing) recordCareerResult(db, JSON.parse(row.body as string), true);
}
export function recordCareerResult(db: DatabaseSync, mission: Mission, migrating = false) {
    if (db.prepare('SELECT missionId FROM career_results WHERE missionId=?').get(mission.id)) return;
    const profile = readCareer(db), cancelled = mission.status === 'cancelled';
    const scheduledLate = mission.punctuality?.late === true;
    const late = scheduledLate || (!cancelled && !mission.schedule && mission.terms?.timeLimitSeconds != null && mission.runtime.airSeconds > mission.terms.timeLimitSeconds);
    const xp = scheduledLate ? (-Math.min(profile.xp,mission.punctuality!.xpPenalty) || 0) : cancelled ? 0 : Math.floor((mission.terms?.xpReward ?? missionXp(mission)) * (late ? 0.5 : 1));
    const reputationChange = mission.type === 'reposition' ? 0 : cancelled ? (mission.runtime.tookOff ? -8 : -3) : late ? -3 : categoryOf(mission) === 'executive' ? 3 : 2;
    const reputation = Math.max(0, Math.min(100, profile.reputation + reputationChange));
    const result: CareerResult = { missionId: mission.id, xp, reputationDelta: reputation - profile.reputation, late, at: mission.finishedAt ?? Date.now() };
    if (scheduledLate) { result.xpPenalty=-xp;result.lateFineCents=mission.punctuality!.fineCents; }
    profile.xp = Math.max(0,profile.xp+xp);
    profile.reputation = reputation;
    if (!migrating && profile.baseAirportCode) {
        if (!cancelled) profile.locationAirportCode = mission.destination.code;
        else if (mission.runtime.started) profile.locationAirportCode = null;
    }
    db.prepare('INSERT INTO career_results VALUES(?,?)').run(mission.id, JSON.stringify(result));
    saveCareer(db, profile);
}
