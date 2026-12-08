/**
 * Lógica pura de chaves eliminatórias e pontuação de ranking, portada do app
 * atual (backend/src/services/bracket.js e ranking.js) para TypeScript.
 * Mantém as mesmas regras: os byes vão para os primeiros confrontos da
 * primeira rodada e a pontuação é 1 por participar, +1,5 semifinal,
 * +2 final e +3 título.
 */

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Número de rodadas de uma chave (2 → 1, 4 → 2, 8 → 3...). */
export function roundsFor(bracketSize: number): number {
  return Math.log2(bracketSize);
}

/** Quantos competidores disputam a rodada `round` (0 = primeira). */
export function teamsInRound(bracketSize: number, round: number): number {
  return bracketSize / 2 ** round;
}

export function roundLabel(teamsInThisRound: number): string {
  if (teamsInThisRound === 2) return 'Final';
  if (teamsInThisRound === 4) return 'Semifinal';
  if (teamsInThisRound === 8) return 'Quartas';
  if (teamsInThisRound === 16) return 'Oitavas';
  return `Rodada de ${teamsInThisRound}`;
}

/**
 * Monta os confrontos da primeira rodada a partir da ordem sorteada.
 * Os primeiros `bracketSize - n` confrontos recebem um bye (adversário null),
 * exatamente como no app atual.
 */
export function seedFirstRound<T>(entrants: readonly T[], bracketSize: number): [T, T | null][] {
  if (entrants.length < 2) throw new Error('São necessários pelo menos 2 competidores.');
  if (bracketSize < entrants.length || nextPowerOfTwo(bracketSize) !== bracketSize) {
    throw new Error('Tamanho de chave inválido.');
  }
  const byes = bracketSize - entrants.length;
  const pairs: [T, T | null][] = [];
  let i = 0;
  for (let m = 0; m < bracketSize / 2; m++) {
    const first = entrants[i++] as T;
    const second = m < byes ? null : (entrants[i++] as T);
    pairs.push([first, second]);
  }
  return pairs;
}

/** Para onde vai o vencedor do confronto (round, position). null = era a final. */
export function nextMatchSlot(
  bracketSize: number,
  round: number,
  position: number,
): { round: number; position: number; slot: 0 | 1 } | null {
  if (round + 1 >= roundsFor(bracketSize)) return null;
  return { round: round + 1, position: Math.floor(position / 2), slot: (position % 2) as 0 | 1 };
}

/** Vitórias necessárias numa série melhor de N. */
export function winsNeeded(bestOf: number): number {
  return Math.ceil(bestOf / 2);
}

/**
 * Valida o placar de uma série (em jogos vencidos). Devolve uma mensagem de
 * erro ou null se estiver certo. Ex.: melhor de 3 aceita 2-0, 2-1, 0-2, 1-2.
 */
export function validateSeriesScore(bestOf: number, score1: number, score2: number): string | null {
  const need = winsNeeded(bestOf);
  const ok = (w: number, l: number) => w === need && l >= 0 && l < need;
  if (ok(score1, score2) || ok(score2, score1)) return null;
  return bestOf === 1
    ? 'Na melhor de 1, o placar é 1 x 0.'
    : `Na melhor de ${bestOf}, o vencedor precisa de ${need} vitórias e o perdedor, menos que isso.`;
}

export const RANKING_POINTS = {
  participation: 1,
  semifinal: 1.5,
  finalist: 2,
  champion: 3,
} as const;

export interface AwardMatch {
  round: number;
  team1Id: string | null;
  team2Id: string | null;
}

/**
 * Pontos de cada time ao fim do campeonato (mesma regra do app atual):
 * todos os inscritos ganham a participação; quem chegou à rodada de 4
 * ganha a semifinal; quem chegou à rodada de 2, a final; e o campeão, o título.
 */
export function computeTeamPoints(input: {
  bracketSize: number;
  teamIds: readonly string[];
  matches: readonly AwardMatch[];
  championTeamId: string;
}): Map<string, number> {
  const reached = (teams: number) => {
    const set = new Set<string>();
    for (const m of input.matches) {
      if (teamsInRound(input.bracketSize, m.round) !== teams) continue;
      if (m.team1Id) set.add(m.team1Id);
      if (m.team2Id) set.add(m.team2Id);
    }
    return set;
  };
  const semifinalists = reached(4);
  const finalists = reached(2);

  const points = new Map<string, number>();
  for (const id of input.teamIds) {
    let p = RANKING_POINTS.participation;
    if (semifinalists.has(id)) p += RANKING_POINTS.semifinal;
    if (finalists.has(id)) p += RANKING_POINTS.finalist;
    if (id === input.championTeamId) p += RANKING_POINTS.champion;
    points.set(id, p);
  }
  return points;
}

export interface RankingSortable {
  name: string;
  points: number;
  tournaments: number;
}

/** Ordena como o ranking atual: pontos, depois nº de campeonatos, depois nome. */
export function sortRanking<T extends RankingSortable>(rows: T[]): T[] {
  return rows.sort(
    (a, b) =>
      b.points - a.points || b.tournaments - a.tournaments || a.name.localeCompare(b.name, 'pt-BR'),
  );
}

export function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
}
