import pool from '../db/pool.js';

export async function getRanking() {
  const [rows] = await pool.query(
    'SELECT name_key, display_name, points, tournaments_count FROM ranking_players'
  );

  const players = {};
  for (const row of rows) {
    players[row.name_key] = {
      name: row.display_name,
      points: Number(row.points),
      tournaments: row.tournaments_count,
    };
  }

  return { players };
}

/**
 * Aplica, de forma incremental, as mudanças calculadas por computeRankingChanges:
 * desfaz a premiação anterior (revert) e aplica a nova (apply).
 * Deve ser chamada dentro de uma transação já aberta em `conn`.
 */
export async function applyRankingChanges(conn, { revert = [], apply = [] }) {
  for (const award of revert) {
    await conn.query(
      `UPDATE ranking_players
         SET points = points - ?, tournaments_count = tournaments_count - 1
       WHERE name_key = ?`,
      [award.points, award.key]
    );
  }

  for (const award of apply) {
    await conn.query(
      `INSERT INTO ranking_players (name_key, display_name, points, tournaments_count)
       VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE
         display_name = VALUES(display_name),
         points = points + VALUES(points),
         tournaments_count = tournaments_count + 1`,
      [award.key, award.name, award.points]
    );
  }

  if (revert.length > 0) {
    // Remove quem ficou sem nenhum torneio após desfazer a premiação.
    await conn.query(
      'DELETE FROM ranking_players WHERE tournaments_count <= 0 AND points <= 0 AND name_key IN (?)',
      [revert.map((a) => a.key)]
    );
  }
}

export async function resetRanking() {
  await pool.query('DELETE FROM ranking_players');
  return { players: {} };
}
