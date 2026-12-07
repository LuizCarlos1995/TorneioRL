// Regras de negócio do torneio em andamento (portadas de frontend/public/scripts/app.js).
import { randomInt as nodeRandomInt } from 'node:crypto';
import { nextPowerOfTwo, deriveBracket } from './bracket.js';

const DEFAULT_TOURNAMENT_NAME = 'Campeonato Resenha';
const DEFAULT_PLAYERS_COUNT = 6;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 64;
const SCORE_MAX_DIGITS = 2;
// Limites de tamanho (o banco aceita até 255; valores maiores geravam erro 500).
export const TOURNAMENT_NAME_MAX_LENGTH = 100;
export const PLAYER_NAME_MAX_LENGTH = 60;

export function clampInt(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

function randomInt(maxExclusive) {
  if (!Number.isFinite(maxExclusive) || maxExclusive <= 1) return 0;
  return nodeRandomInt(Math.trunc(maxExclusive));
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildWinnersAndScoresForSize(bracketSize) {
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

  return { roundsCount, winners, scores };
}

function reinitBracketState(tournament) {
  tournament.tournamentId += 1;
  tournament.lastAwardedTournamentId = -1;
  // Nova sessão: a premiação da sessão anterior passa a ser definitiva.
  tournament.awardedPoints = null;
  tournament.bracketSize = nextPowerOfTwo(tournament.playersCount);

  const { roundsCount, winners, scores } = buildWinnersAndScoresForSize(tournament.bracketSize);
  tournament.roundsCount = roundsCount;
  tournament.winners = winners;
  tournament.scores = scores;
}

export function createDefaultTournament() {
  const bracketSize = nextPowerOfTwo(DEFAULT_PLAYERS_COUNT);
  const { roundsCount, winners, scores } = buildWinnersAndScoresForSize(bracketSize);

  return {
    tournamentName: DEFAULT_TOURNAMENT_NAME,
    playersCount: DEFAULT_PLAYERS_COUNT,
    players: Array(DEFAULT_PLAYERS_COUNT).fill(''),
    winners,
    scores,
    bracketSize,
    roundsCount,
    tournamentId: 1,
    lastAwardedTournamentId: -1,
    awardedPoints: null,
  };
}

export function isAllNamesFilled(tournament) {
  for (let i = 0; i < tournament.playersCount; i++) {
    if (!String(tournament.players[i] ?? '').trim()) return false;
  }
  return true;
}

export function setTournamentName(tournament, name) {
  tournament.tournamentName = String(name ?? '').slice(0, TOURNAMENT_NAME_MAX_LENGTH);
  return tournament;
}

export function setPlayersCount(tournament, newCount) {
  const clamped = clampInt(newCount, MIN_PLAYERS, MAX_PLAYERS);
  tournament.playersCount = clamped;

  const nextPlayers = tournament.players.slice(0, clamped);
  while (nextPlayers.length < clamped) nextPlayers.push('');
  tournament.players = nextPlayers;

  reinitBracketState(tournament);
  return tournament;
}

export function setPlayerName(tournament, index, name) {
  if (!Number.isInteger(index) || index < 0 || index >= tournament.playersCount) {
    return tournament;
  }
  tournament.players[index] = String(name ?? '').slice(0, PLAYER_NAME_MAX_LENGTH);
  return tournament;
}

export function shufflePlayers(tournament) {
  if (!isAllNamesFilled(tournament)) {
    const err = new Error('Preencha todos os nomes dos jogadores antes de sortear.');
    err.status = 400;
    throw err;
  }

  const names = tournament.players
    .slice(0, tournament.playersCount)
    .map((p) => String(p ?? '').trim());

  shuffleInPlace(names);
  tournament.players = names;

  reinitBracketState(tournament);
  return tournament;
}

export function setWinner(tournament, roundIndex, matchIndex, winnerSlot) {
  const bracket = getBracket(tournament);
  const match = bracket.rounds[roundIndex]?.matches?.[matchIndex];
  if (!match || !match.canPick) return tournament;
  if (winnerSlot !== 0 && winnerSlot !== 1) return tournament;

  tournament.winners[roundIndex][matchIndex] = winnerSlot;

  // Limpa a cadeia de resultados nas próximas rodadas
  let affected = matchIndex;
  for (let r = roundIndex + 1; r < tournament.winners.length; r++) {
    affected = Math.floor(affected / 2);
    tournament.winners[r][affected] = null;
    if (tournament.scores?.[r]?.[affected]) tournament.scores[r][affected] = ['', ''];
  }

  return tournament;
}

export function setScore(tournament, roundIndex, matchIndex, slot, rawValue) {
  const roundScores = tournament.scores?.[roundIndex];
  if (!roundScores) return tournament;
  const matchScores = roundScores[matchIndex];
  if (!matchScores) return tournament;
  if (slot !== 0 && slot !== 1) return tournament;

  const digits = String(rawValue ?? '')
    .replace(/\D/g, '')
    .slice(0, SCORE_MAX_DIGITS);
  matchScores[slot] = digits;
  return tournament;
}

export function getBracket(tournament) {
  return deriveBracket({
    players: tournament.players,
    playersCount: tournament.playersCount,
    bracketSize: tournament.bracketSize,
    roundsCount: tournament.roundsCount,
    winners: tournament.winners,
  });
}
