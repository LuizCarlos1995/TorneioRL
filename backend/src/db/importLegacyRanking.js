// Importa, uma única vez, o ranking real que existia no localStorage do navegador
// antes da Fase 2 (fonte: backend/data/legacy-ranking-import.json).
import fs from 'node:fs';
import path from 'node:path';
import pool from './pool.js';
import { DATA_DIR } from '../config/paths.js';

const FILE_PATH = path.join(DATA_DIR, 'legacy-ranking-import.json');

function normalizeNameKey(name) {
  return String(name ?? '').trim().toLowerCase();
}

async function importLegacyRanking() {
  const raw = fs.readFileSync(FILE_PATH, 'utf-8');
  const data = JSON.parse(raw);
  const entries = Object.entries(data);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (const [key, entry] of entries) {
      const nameKey = normalizeNameKey(entry.name) || key;
      await conn.query(
        `INSERT INTO ranking_players (name_key, display_name, points, tournaments_count)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           display_name = VALUES(display_name),
           points = VALUES(points),
           tournaments_count = VALUES(tournaments_count)`,
        [nameKey, entry.name, entry.points, entry.tournaments]
      );
    }

    await conn.commit();
    console.log(`Importados ${entries.length} jogadores para ranking_players.`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

importLegacyRanking()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Erro ao importar ranking legado:', err);
    process.exit(1);
  });
