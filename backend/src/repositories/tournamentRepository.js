import pool from '../db/pool.js';
import { createDefaultTournament } from '../services/tournament.js';

function buildWinnersAndScoresFromMatches(bracketSize, matches) {
  const roundsCount = Math.log2(bracketSize);
  const winners = [];
  const scores = [];

  for (let r = 0; r < roundsCount; r++) {
    const matchesCount = bracketSize / 2 ** (r + 1);
    winners.push(Array(matchesCount).fill(null));

    const roundScores = [];
    for (let m = 0; m < matchesCount; m++) roundScores.push(['', '']);
    scores.push(roundScores);
  }

  for (const match of matches) {
    const r = match.round_index;
    const m = match.match_index;
    if (!winners[r] || m >= winners[r].length) continue;
    winners[r][m] = match.winner_slot === null ? null : match.winner_slot;
    scores[r][m] = [match.score_p1 ?? '', match.score_p2 ?? ''];
  }

  return { roundsCount, winners, scores };
}

export async function getTournament() {
  const [tournamentRows] = await pool.query('SELECT * FROM tournaments ORDER BY id DESC LIMIT 1');

  if (tournamentRows.length === 0) {
    return saveTournament(createDefaultTournament());
  }

  const row = tournamentRows[0];

  const [playerRows] = await pool.query(
    'SELECT slot_index, name FROM tournament_players WHERE tournament_id = ? ORDER BY slot_index',
    [row.id]
  );
  const players = Array(row.players_count).fill('');
  for (const p of playerRows) players[p.slot_index] = p.name;

  const [matchRows] = await pool.query(
    'SELECT round_index, match_index, winner_slot, score_p1, score_p2 FROM tournament_matches WHERE tournament_id = ?',
    [row.id]
  );
  const { roundsCount, winners, scores } = buildWinnersAndScoresFromMatches(row.bracket_size, matchRows);

  return {
    id: row.id,
    tournamentName: row.tournament_name,
    playersCount: row.players_count,
    players,
    winners,
    scores,
    bracketSize: row.bracket_size,
    roundsCount,
    tournamentId: row.session_id,
    lastAwardedTournamentId: row.last_awarded_session_id ?? -1,
  };
}

export async function saveTournament(tournament) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let tournamentId = tournament.id;

    if (tournamentId) {
      await conn.query(
        `UPDATE tournaments
         SET session_id = ?, tournament_name = ?, players_count = ?, bracket_size = ?, rounds_count = ?, last_awarded_session_id = ?
         WHERE id = ?`,
        [
          tournament.tournamentId,
          tournament.tournamentName,
          tournament.playersCount,
          tournament.bracketSize,
          tournament.roundsCount,
          tournament.lastAwardedTournamentId,
          tournamentId,
        ]
      );
      await conn.query('DELETE FROM tournament_players WHERE tournament_id = ?', [tournamentId]);
      await conn.query('DELETE FROM tournament_matches WHERE tournament_id = ?', [tournamentId]);
    } else {
      const [result] = await conn.query(
        `INSERT INTO tournaments (session_id, tournament_name, players_count, bracket_size, rounds_count, last_awarded_session_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          tournament.tournamentId,
          tournament.tournamentName,
          tournament.playersCount,
          tournament.bracketSize,
          tournament.roundsCount,
          tournament.lastAwardedTournamentId,
        ]
      );
      tournamentId = result.insertId;
    }

    if (tournament.players.length > 0) {
      const playerValues = tournament.players.map((name, index) => [tournamentId, index, name ?? '']);
      await conn.query(
        'INSERT INTO tournament_players (tournament_id, slot_index, name) VALUES ?',
        [playerValues]
      );
    }

    const matchValues = [];
    for (let r = 0; r < tournament.winners.length; r++) {
      for (let m = 0; m < tournament.winners[r].length; m++) {
        const winnerSlot = tournament.winners[r][m];
        const [scoreP1, scoreP2] = tournament.scores?.[r]?.[m] ?? ['', ''];
        matchValues.push([tournamentId, r, m, winnerSlot, scoreP1 || null, scoreP2 || null]);
      }
    }
    if (matchValues.length > 0) {
      await conn.query(
        'INSERT INTO tournament_matches (tournament_id, round_index, match_index, winner_slot, score_p1, score_p2) VALUES ?',
        [matchValues]
      );
    }

    await conn.commit();

    return { ...tournament, id: tournamentId };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
