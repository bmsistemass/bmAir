import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appendGeneratedContracts, upgradeAvailableCategories } from '../server/contracts.js';
import { initializeCareer } from '../server/career.js';
import { initializeOperations } from '../server/operations.js';

// Atualiza apenas ofertas, sem inicializar o simulador ou revalidar a missão ativa.
export async function refreshContracts(path: string) {
    if (!existsSync(path)) throw Error('Banco não encontrado. Inicie o BM Air uma vez antes de repor contratos.');
    const db = new DatabaseSync(path);
    try {
        db.exec('PRAGMA busy_timeout=5000;');
        const backupRoot = join(dirname(path), 'backups');
        mkdirSync(backupRoot, { recursive: true });
        const backupPath = join(mkdtempSync(join(backupRoot, 'contracts-')), 'before-refresh.sqlite');
        await backup(db, backupPath);
        db.exec('BEGIN IMMEDIATE');
        try {
            initializeCareer(db);
            initializeOperations(db);
            const categorized = upgradeAvailableCategories(db);
            const added = appendGeneratedContracts(db);
            const available = Number(db.prepare("SELECT COUNT(*) AS n FROM missions WHERE status='available'").get()!.n);
            db.exec('COMMIT');
            return { added: added.length, categorized, available, backupPath };
        } catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    } finally { db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const mode = process.argv[2] ?? 'career';
    if ((mode !== 'career' && mode !== 'demo') || process.argv.length > 3) {
        console.error('Uso: npm run missions:refresh -- [career|demo]');
        process.exitCode = 1;
    } else {
        try {
            const report = await refreshContracts(resolve(process.env.BM_DATA_DIR ?? './data', `${mode}.sqlite`));
            console.log(`${report.added} novos contratos; ${report.available} disponíveis (${mode}).`);
            console.log(`${report.categorized} ofertas antigas receberam categoria; progressão atualizada a partir do histórico.`);
            console.log(`Backup anterior: ${report.backupPath}`);
        } catch (error) {
            console.error(error instanceof Error ? error.message : String(error));
            process.exitCode = 1;
        }
    }
}
