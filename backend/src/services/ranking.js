// Cálculo de pontuação do ranking (portado de frontend/public/scripts/ranking.js, sem persistência).
import { BYE } from './bracket.js';

export const RANKING_POINTS = {
  participation: 1,
  semifinal: 1.5,
  finalist: 2,
  champion: 3,
};

export function normalizeNameKey(name) {
  return String(name ?? '').trim().toLowerCase();
}

export function isValidPlayerName(name) {
  const clean = String(name ?? '').trim();
  return clean && clean !== BYE;
}

export function collectParticipantsMap(players, playersCount) {
  const map = new Map();
  for (let i = 0; i < playersCount; i++) {
    const name = String(players[i] ?? '').trim();
    if (!name) continue;
    const key = normalizeNameKey(name);
    if (!map.has(key)) map.set(key, name);
  }
  return map;
}

export function collectRoundKeysByPlayersCount(bracketData, playersInRound) {
  const keys = new Set();
  for (let r = 0; r < bracketData.rounds.length; r++) {
    const count = bracketData.bracketSize / 2 ** r;
    if (count !== playersInRound) continue;
    const matches = bracketData.rounds[r]?.matches ?? [];
    for (const match of matches) {
      for (const player of match.players ?? []) {
        if (!isValidPlayerName(player)) continue;
        keys.add(normalizeNameKey(player));
      }
    }
  }
  return keys;
}

export function buildTournamentAward(bracketData, players, playersCount) {
  if (!isValidPlayerName(bracketData.championName)) return null;

  const participants = collectParticipantsMap(players, playersCount);
  if (participants.size === 0) return null;

  const semifinalists = collectRoundKeysByPlayersCount(bracketData, 4);
  const finalists = collectRoundKeysByPlayersCount(bracketData, 2);
  const championKey = normalizeNameKey(bracketData.championName);
  const awards = [];

  for (const [key, name] of participants.entries()) {
    let points = RANKING_POINTS.participation;
    if (semifinalists.has(key)) points += RANKING_POINTS.semifinal;
    if (finalists.has(key)) points += RANKING_POINTS.finalist;
    if (key === championKey) points += RANKING_POINTS.champion;
    awards.push({ key, name, points, tournaments: 1 });
  }

  return awards;
}

export function applyTournamentAward(rankingState, awards) {
  for (const award of awards) {
    const current = rankingState.players[award.key];
    if (current) {
      current.name = award.name;
      current.points = Number(current.points ?? 0) + award.points;
      current.tournaments =
        Number(current.tournaments ?? 0) + award.tournaments;
    } else {
      rankingState.players[award.key] = {
        name: award.name,
        points: award.points,
        tournaments: award.tournaments,
      };
    }
  }

  return rankingState;
}

export function formatPoints(value) {
  const numeric = Number(value ?? 0);
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(1);
}

export function sortRankingEntries(rankingState) {
  const entries = Object.values(rankingState.players ?? {});
  entries.sort((a, b) => {
    const pointsDiff = (b.points ?? 0) - (a.points ?? 0);
    if (pointsDiff !== 0) return pointsDiff;
    const tournamentsDiff = (b.tournaments ?? 0) - (a.tournaments ?? 0);
    if (tournamentsDiff !== 0) return tournamentsDiff;
    return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'pt-BR');
  });
  return entries;
}
