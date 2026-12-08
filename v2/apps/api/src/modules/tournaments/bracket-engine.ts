import type { MatchStatus } from '@prisma/client';
import { nextMatchSlot, roundsFor, seedFirstRound } from '@camprl/shared';
import { newId } from '../../lib/ids';

/** Estado de uma partida em memória (espelha as colunas de `matches`). */
export interface EngineMatch {
  id: string;
  round: number;
  position: number;
  team1Id: string | null;
  team2Id: string | null;
  score1: number | null;
  score2: number | null;
  winnerTeamId: string | null;
  status: MatchStatus;
  reportedByTeamId: string | null;
  reportedAt: Date | null;
  completedAt: Date | null;
}

/**
 * Motor da chave eliminatória: aplica resultados e propaga vencedores.
 * Trabalha em memória e marca as partidas alteradas (`dirty`) para o serviço
 * gravar só o que mudou. Se um resultado muda depois que a próxima rodada já
 * foi jogada, os resultados dependentes são limpos em cascata, como no app atual.
 */
export class BracketEngine {
  readonly dirty = new Set<EngineMatch>();
  private readonly byKey = new Map<string, EngineMatch>();

  constructor(
    readonly bracketSize: number,
    readonly matches: EngineMatch[],
  ) {
    for (const m of matches) this.byKey.set(`${m.round}:${m.position}`, m);
  }

  /** Cria todas as partidas da chave a partir da ordem sorteada dos times. */
  static create(bracketSize: number, orderedTeamIds: string[]): BracketEngine {
    const matches: EngineMatch[] = [];
    const rounds = roundsFor(bracketSize);
    for (let round = 0; round < rounds; round++) {
      for (let position = 0; position < bracketSize / 2 ** (round + 1); position++) {
        matches.push({
          id: newId(),
          round,
          position,
          team1Id: null,
          team2Id: null,
          score1: null,
          score2: null,
          winnerTeamId: null,
          status: 'PENDING',
          reportedByTeamId: null,
          reportedAt: null,
          completedAt: null,
        });
      }
    }

    const engine = new BracketEngine(bracketSize, matches);
    const now = new Date();
    seedFirstRound(orderedTeamIds, bracketSize).forEach(([a, b], position) => {
      const m = engine.get(0, position);
      m.team1Id = a;
      m.team2Id = b;
      if (b === null) {
        // Bye: avança direto.
        m.status = 'BYE';
        m.winnerTeamId = a;
        m.completedAt = now;
        engine.propagate(m, a);
      } else {
        m.status = 'READY';
      }
    });
    return engine;
  }

  get(round: number, position: number): EngineMatch {
    const m = this.byKey.get(`${round}:${position}`);
    if (!m) throw new Error(`Partida ${round}:${position} não existe`);
    return m;
  }

  final(): EngineMatch {
    return this.get(roundsFor(this.bracketSize) - 1, 0);
  }

  /** Finaliza a partida com o placar dado (o maior placar vence). */
  complete(m: EngineMatch, score1: number, score2: number) {
    const winner = score1 > score2 ? m.team1Id : m.team2Id;
    const previousWinner = m.winnerTeamId;
    m.score1 = score1;
    m.score2 = score2;
    m.winnerTeamId = winner;
    m.status = 'COMPLETED';
    m.completedAt = new Date();
    this.dirty.add(m);
    if (previousWinner !== winner) this.propagate(m, winner);
  }

  /** Coloca `teamId` na vaga da próxima partida, limpando o que dependia da vaga anterior. */
  private propagate(from: EngineMatch, teamId: string | null) {
    const next = nextMatchSlot(this.bracketSize, from.round, from.position);
    if (!next) return;
    const n = this.get(next.round, next.position);
    const key = next.slot === 0 ? 'team1Id' : 'team2Id';
    if (n[key] === teamId) return;

    const hadWinner = n.winnerTeamId !== null;
    n[key] = teamId;
    n.score1 = null;
    n.score2 = null;
    n.winnerTeamId = null;
    n.reportedByTeamId = null;
    n.reportedAt = null;
    n.completedAt = null;
    n.status = n.team1Id && n.team2Id ? 'READY' : 'PENDING';
    this.dirty.add(n);
    if (hadWinner) this.propagate(n, null);
  }
}
