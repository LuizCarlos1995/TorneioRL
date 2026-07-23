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

export async function saveRanking(rankingState) {
  const entries = Object.entries(rankingState.players ?? {});
  if (entries.length === 0) return rankingState;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    for (const [key, entry] of entries) {
      await conn.query(
        `INSERT INTO ranking_players (name_key, display_name, points, tournaments_count)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           display_name = VALUES(display_name),
           points = VALUES(points),
           tournaments_count = VALUES(tournaments_count)`,
        [key, entry.name, entry.points, entry.tournaments]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return rankingState;
}

export async function resetRanking() {
  await pool.query('DELETE FROM ranking_players');
  return { players: {} };
}
