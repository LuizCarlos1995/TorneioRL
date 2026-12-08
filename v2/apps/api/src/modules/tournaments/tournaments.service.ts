import { randomInt } from 'node:crypto';
import type { Prisma, User } from '@prisma/client';
import {
  TEAM_SIZE_LABELS,
  computeTeamPoints,
  nextPowerOfTwo,
  validateSeriesScore,
  type CreateTournamentInput,
  type MatchScoreInput,
  type RegisterTeamInput,
  type UpdateTournamentInput,
  createTournamentSchema,
  matchScoreSchema,
  registerTeamSchema,
  updateTournamentSchema,
} from '@camprl/shared';
import { audit } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { canManageTournament } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { removeTournamentPost, upsertTournamentPost } from '../posts/posts.service';
import { BracketEngine, type EngineMatch } from './bracket-engine';

type Tx = Prisma.TransactionClient;
type Actor = Pick<User, 'id' | 'role'>;

const withProfile = { include: { profile: true } } as const;

export const tournamentInclude = {
  organizer: withProfile,
  season: true,
  teams: {
    include: { members: { include: { user: withProfile }, orderBy: { joinedAt: 'asc' } } },
    orderBy: [{ seed: 'asc' }, { createdAt: 'asc' }],
  },
  matches: { orderBy: [{ round: 'asc' }, { position: 'asc' }] },
} satisfies Prisma.TournamentInclude;

export type FullTournament = Prisma.TournamentGetPayload<{ include: typeof tournamentInclude }>;

const notFound = () => new AppError(404, 'Campeonato não encontrado.', 'NOT_FOUND');
const forbidden = () => new AppError(403, 'Só o organizador pode fazer isso.', 'FORBIDDEN');
const badState = (message: string) => new AppError(409, message, 'INVALID_STATE');

export async function loadTournament(id: string, db: Tx = prisma): Promise<FullTournament> {
  const t = await db.tournament.findUnique({ where: { id }, include: tournamentInclude });
  if (!t) throw notFound();
  return t;
}

/**
 * Executa uma operação com o campeonato travado (SELECT ... FOR UPDATE).
 * Requisições simultâneas no mesmo campeonato esperam a vez. Diferente do
 * mutex em memória do app atual, funciona com vários processos da API.
 */
export function withTournamentLock<T>(
  id: string,
  fn: (tx: Tx, t: FullTournament) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM tournaments WHERE id = ${id} FOR UPDATE`;
      if (rows.length === 0) throw notFound();
      return fn(tx, await loadTournament(id, tx));
    },
    { timeout: 15_000 },
  );
}

export function teamOf(t: FullTournament, userId: string | undefined) {
  if (!userId) return null;
  return t.teams.find((team) => team.members.some((m) => m.userId === userId)) ?? null;
}

function assertManager(actor: Actor, t: FullTournament) {
  if (!canManageTournament(actor, t)) throw forbidden();
}

// ─────────────────────────── Criação e edição ───────────────────────────

export async function createTournament(actor: Actor, raw: CreateTournamentInput) {
  const input = createTournamentSchema.parse(raw);
  const season = await prisma.season.findFirst({ where: { isActive: true } });
  const t = await prisma.$transaction(async (tx) => {
    const created = await tx.tournament.create({
      data: {
        id: newId(),
        ...input,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        organizerId: actor.id,
        seasonId: season?.id ?? null,
      },
    });
    await upsertTournamentPost(
      tx,
      created,
      'CREATED',
      `🏆 Inscrições abertas: ${created.name} — ${TEAM_SIZE_LABELS[input.teamSize]}, melhor de ${input.bestOf}, ${input.maxTeams} vagas.`,
    );
    return created;
  });
  await audit({
    actorId: actor.id,
    action: 'tournament.created',
    targetType: 'tournament',
    targetId: t.id,
  });
  return t.id;
}

export async function updateTournament(actor: Actor, id: string, raw: UpdateTournamentInput) {
  const input = updateTournamentSchema.parse(raw);
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (t.status !== 'REGISTRATION') {
      throw badState('Só dá para editar enquanto as inscrições estão abertas.');
    }
    if (input.maxTeams !== undefined && input.maxTeams < t.teams.length) {
      throw new AppError(400, `Já há ${t.teams.length} inscritos; o limite não pode ser menor.`);
    }
    if (input.teamSize !== undefined && input.teamSize !== t.teamSize && t.teams.length > 0) {
      throw new AppError(400, 'Não dá para mudar o formato depois que há inscritos.');
    }
    await tx.tournament.update({
      where: { id },
      data: {
        ...input,
        startsAt:
          input.startsAt === undefined ? undefined : input.startsAt && new Date(input.startsAt),
      },
    });
  });
}

// ─────────────────────────── Inscrições ───────────────────────────

export async function registerTeam(user: Actor, id: string, raw: RegisterTeamInput) {
  const input = registerTeamSchema.parse(raw);
  await withTournamentLock(id, async (tx, t) => {
    if (t.status !== 'REGISTRATION') throw badState('As inscrições estão fechadas.');
    if (teamOf(t, user.id)) throw badState('Você já está inscrito neste campeonato.');
    if (t.teams.length >= t.maxTeams) throw badState('Não há mais vagas.');

    const me = await tx.profile.findUnique({ where: { userId: user.id } });
    if (!me) throw new AppError(403, 'Conclua seu cadastro para continuar.', 'ONBOARDING_REQUIRED');

    let name: string;
    let teammateIds: string[] = [];
    if (t.teamSize === 1) {
      if (input.teammates.length > 0) throw new AppError(400, 'Em 1v1 não há companheiros.');
      name = me.gamertag;
    } else {
      if (!input.teamName) {
        throw new AppError(400, 'Informe o nome do time.', 'VALIDATION_ERROR');
      }
      const tags = input.teammates.map((g) => g.toLowerCase());
      if (tags.length !== t.teamSize - 1) {
        throw new AppError(400, `Informe ${t.teamSize - 1} companheiro(s) de time.`);
      }
      if (new Set([...tags, me.gamertag.toLowerCase()]).size !== tags.length + 1) {
        throw new AppError(400, 'Os jogadores do time precisam ser diferentes.');
      }
      const profiles = await tx.profile.findMany({
        where: { gamertag: { in: input.teammates } },
        include: { user: true },
      });
      for (const tag of input.teammates) {
        const p = profiles.find((x) => x.gamertag.toLowerCase() === tag.toLowerCase());
        if (!p || p.user.status !== 'ACTIVE' || !p.user.termsAcceptedAt) {
          throw new AppError(400, `Jogador "${tag}" não encontrado.`, 'PLAYER_NOT_FOUND');
        }
        if (teamOf(t, p.userId)) {
          throw badState(`${p.gamertag} já está inscrito em outro time.`);
        }
      }
      teammateIds = profiles.map((p) => p.userId);
      name = input.teamName;
    }

    const teamId = newId();
    try {
      await tx.team.create({
        data: {
          id: teamId,
          tournamentId: id,
          name,
          members: {
            create: [user.id, ...teammateIds].map((userId) => ({
              userId,
              tournamentId: id,
              isCaptain: userId === user.id,
            })),
          },
        },
      });
    } catch (err) {
      if (isUniqueViolation(err, 'name')) throw badState('Já existe um time com esse nome.');
      throw err;
    }
  });
}

/** Sai do campeonato. Em times, a saída de qualquer jogador cancela a inscrição do time. */
export async function withdraw(user: Actor, id: string) {
  await withTournamentLock(id, async (tx, t) => {
    if (t.status !== 'REGISTRATION' && t.status !== 'CHECK_IN') {
      throw badState('O campeonato já começou.');
    }
    const team = teamOf(t, user.id);
    if (!team) throw badState('Você não está inscrito.');
    await tx.team.delete({ where: { id: team.id } });
  });
}

export async function removeTeam(actor: Actor, id: string, teamId: string) {
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (t.status !== 'REGISTRATION' && t.status !== 'CHECK_IN') {
      throw badState('O campeonato já começou.');
    }
    const team = t.teams.find((x) => x.id === teamId);
    if (!team) throw new AppError(404, 'Time não encontrado.', 'NOT_FOUND');
    await tx.team.delete({ where: { id: teamId } });
    await audit(
      {
        actorId: actor.id,
        action: 'tournament.team_removed',
        targetType: 'tournament',
        targetId: id,
        metadata: { team: team.name },
      },
      tx,
    );
  });
}

export async function openCheckIn(actor: Actor, id: string) {
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (!t.checkInRequired) throw badState('Este campeonato não usa check-in.');
    if (t.status !== 'REGISTRATION') throw badState('As inscrições não estão abertas.');
    await tx.tournament.update({ where: { id }, data: { status: 'CHECK_IN' } });
  });
}

export async function checkIn(user: Actor, id: string) {
  await withTournamentLock(id, async (tx, t) => {
    if (t.status !== 'CHECK_IN') throw badState('O check-in não está aberto.');
    const team = teamOf(t, user.id);
    if (!team) throw badState('Você não está inscrito.');
    if (!team.checkedInAt) {
      await tx.team.update({ where: { id: team.id }, data: { checkedInAt: new Date() } });
    }
  });
}

// ─────────────────────────── Sorteio e chave ───────────────────────────

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
}

async function saveMatches(tx: Tx, matches: Iterable<EngineMatch>) {
  for (const m of matches) {
    await tx.match.update({
      where: { id: m.id },
      data: {
        team1Id: m.team1Id,
        team2Id: m.team2Id,
        score1: m.score1,
        score2: m.score2,
        winnerTeamId: m.winnerTeamId,
        status: m.status,
        reportedByTeamId: m.reportedByTeamId,
        reportedAt: m.reportedAt,
        completedAt: m.completedAt,
      },
    });
  }
}

export async function startTournament(actor: Actor, id: string) {
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (t.status === 'REGISTRATION' && t.checkInRequired) {
      throw badState('Abra o check-in antes de iniciar.');
    }
    if (t.status !== 'REGISTRATION' && t.status !== 'CHECK_IN') {
      throw badState('O campeonato já começou.');
    }

    // Ficam de fora times sem check-in (quando exigido) e times incompletos
    // (ex.: um jogador excluiu a conta depois de se inscrever).
    const playing = t.teams.filter(
      (team) => team.members.length === t.teamSize && (!t.checkInRequired || team.checkedInAt),
    );
    if (playing.length < 2) {
      throw badState('São necessários pelo menos 2 times confirmados para iniciar.');
    }
    const dropped = t.teams.filter((team) => !playing.includes(team));
    if (dropped.length) {
      await tx.team.deleteMany({ where: { id: { in: dropped.map((d) => d.id) } } });
    }

    const order = shuffle(playing.map((team) => team.id));
    for (const [seed, teamId] of order.entries()) {
      await tx.team.update({ where: { id: teamId }, data: { seed } });
    }

    const bracketSize = nextPowerOfTwo(order.length);
    const engine = BracketEngine.create(bracketSize, order);
    await tx.match.createMany({
      data: engine.matches.map((m) => ({ ...m, tournamentId: id })),
    });
    await tx.tournament.update({
      where: { id },
      data: { status: 'IN_PROGRESS', startedAt: new Date(), bracketSize },
    });
    await upsertTournamentPost(
      tx,
      t,
      'STARTED',
      `⚔️ Chave sorteada em ${t.name}! ${order.length} ${t.teamSize === 1 ? 'jogadores' : 'times'} na disputa. Boa sorte!`,
    );
    await audit(
      {
        actorId: actor.id,
        action: 'tournament.started',
        targetType: 'tournament',
        targetId: id,
        metadata: { teams: order.length, dropped: dropped.map((d) => d.name) },
      },
      tx,
    );
  });
}

export async function cancelTournament(actor: Actor, id: string) {
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (t.status === 'FINISHED' || t.status === 'CANCELED') {
      throw badState('Este campeonato já foi encerrado.');
    }
    await tx.tournament.update({ where: { id }, data: { status: 'CANCELED' } });
    await tx.rankingAward.deleteMany({ where: { tournamentId: id } });
    await audit(
      { actorId: actor.id, action: 'tournament.canceled', targetType: 'tournament', targetId: id },
      tx,
    );
  });
}

// ─────────────────────────── Resultados ───────────────────────────

function engineOf(t: FullTournament) {
  if (!t.bracketSize) throw badState('O campeonato ainda não começou.');
  return new BracketEngine(t.bracketSize, t.matches);
}

function findMatch(engine: BracketEngine, matchId: string) {
  const m = engine.matches.find((x) => x.id === matchId);
  if (!m) throw new AppError(404, 'Partida não encontrada.', 'NOT_FOUND');
  return m;
}

function parseScore(t: FullTournament, raw: MatchScoreInput) {
  const { score1, score2 } = matchScoreSchema.parse(raw);
  const error = validateSeriesScore(t.bestOf, score1, score2);
  if (error) throw new AppError(400, error, 'INVALID_SCORE');
  return { score1, score2 };
}

/** Grava as partidas alteradas e atualiza o estado do campeonato e a premiação do ranking. */
async function commit(tx: Tx, t: FullTournament, engine: BracketEngine) {
  await saveMatches(tx, engine.dirty);

  const final = engine.final();
  const finished = final.status === 'COMPLETED' && final.winnerTeamId !== null;
  await tx.tournament.update({
    where: { id: t.id },
    data: finished
      ? {
          status: 'FINISHED',
          championTeamId: final.winnerTeamId,
          finishedAt: t.finishedAt ?? new Date(),
        }
      : { status: 'IN_PROGRESS', championTeamId: null, finishedAt: null },
  });

  // Post de campeão acompanha o resultado: corrigido, é reescrito; reaberto, sai do feed.
  if (finished && final.winnerTeamId) {
    const champion = t.teams.find((team) => team.id === final.winnerTeamId);
    const members =
      t.teamSize > 1 && champion
        ? ` (${champion.members.map((m) => m.user.profile?.gamertag ?? '').join(', ')})`
        : '';
    await upsertTournamentPost(
      tx,
      t,
      'FINISHED',
      `🥇 ${champion?.name ?? 'Temos um campeão'}${members} é campeão de ${t.name}!`,
    );
  } else {
    await removeTournamentPost(tx, t.id, 'FINISHED');
  }

  // Premiação reversível: sempre refeita a partir do resultado atual.
  await tx.rankingAward.deleteMany({ where: { tournamentId: t.id } });
  if (finished && t.seasonId && final.winnerTeamId && t.bracketSize) {
    const points = computeTeamPoints({
      bracketSize: t.bracketSize,
      teamIds: t.teams.map((team) => team.id),
      matches: engine.matches,
      championTeamId: final.winnerTeamId,
    });
    await tx.rankingAward.createMany({
      data: t.teams.flatMap((team) =>
        team.members.map((m) => ({
          id: newId(),
          seasonId: t.seasonId as string,
          tournamentId: t.id,
          userId: m.userId,
          displayName: m.user.profile?.gamertag ?? team.name,
          points: points.get(team.id) ?? 0,
          tournaments: 1,
        })),
      ),
    });
  }
}

function sideOf(m: EngineMatch, teamId: string | undefined): 1 | 2 | null {
  if (!teamId) return null;
  if (m.team1Id === teamId) return 1;
  if (m.team2Id === teamId) return 2;
  return null;
}

/**
 * Um dos times informa o placar. Se o adversário já tinha informado o mesmo
 * placar, a partida é confirmada; se informou outro, vira disputa.
 */
export async function reportResult(user: Actor, id: string, matchId: string, raw: MatchScoreInput) {
  await withTournamentLock(id, async (tx, t) => {
    if (t.status !== 'IN_PROGRESS') throw badState('O campeonato não está em andamento.');
    const engine = engineOf(t);
    const m = findMatch(engine, matchId);
    const myTeam = teamOf(t, user.id);
    if (!sideOf(m, myTeam?.id)) throw new AppError(403, 'Você não joga esta partida.', 'FORBIDDEN');
    const { score1, score2 } = parseScore(t, raw);

    if (m.status === 'READY' || (m.status === 'REPORTED' && m.reportedByTeamId === myTeam?.id)) {
      Object.assign(m, {
        score1,
        score2,
        status: 'REPORTED',
        reportedByTeamId: myTeam?.id ?? null,
        reportedAt: new Date(),
      });
      engine.dirty.add(m);
    } else if (m.status === 'REPORTED') {
      if (m.score1 === score1 && m.score2 === score2) engine.complete(m, score1, score2);
      else {
        m.status = 'DISPUTED';
        engine.dirty.add(m);
      }
    } else {
      throw badState('Esta partida não aceita placar agora.');
    }
    await commit(tx, t, engine);
  });
}

/** O adversário de quem informou o placar confirma (finaliza) ou contesta (disputa). */
export async function answerReport(user: Actor, id: string, matchId: string, accept: boolean) {
  await withTournamentLock(id, async (tx, t) => {
    if (t.status !== 'IN_PROGRESS') throw badState('O campeonato não está em andamento.');
    const engine = engineOf(t);
    const m = findMatch(engine, matchId);
    const myTeam = teamOf(t, user.id);
    if (!sideOf(m, myTeam?.id)) throw new AppError(403, 'Você não joga esta partida.', 'FORBIDDEN');
    if (m.status !== 'REPORTED') throw badState('Não há placar aguardando confirmação.');
    if (m.reportedByTeamId === myTeam?.id) {
      throw badState('Quem confirma é o time adversário.');
    }

    if (accept) engine.complete(m, m.score1 ?? 0, m.score2 ?? 0);
    else {
      m.status = 'DISPUTED';
      engine.dirty.add(m);
    }
    await commit(tx, t, engine);
  });
}

/** O organizador define (ou corrige) o resultado de uma partida. */
export async function setResult(actor: Actor, id: string, matchId: string, raw: MatchScoreInput) {
  await withTournamentLock(id, async (tx, t) => {
    assertManager(actor, t);
    if (t.status !== 'IN_PROGRESS' && t.status !== 'FINISHED') {
      throw badState('O campeonato não está em andamento.');
    }
    const engine = engineOf(t);
    const m = findMatch(engine, matchId);
    if (!m.team1Id || !m.team2Id || m.status === 'BYE') {
      throw badState('Esta partida ainda não tem os dois adversários.');
    }
    const { score1, score2 } = parseScore(t, raw);
    const before = { status: m.status, score1: m.score1, score2: m.score2 };

    engine.complete(m, score1, score2);
    await commit(tx, t, engine);
    await audit(
      {
        actorId: actor.id,
        action: 'tournament.match.result_set',
        targetType: 'match',
        targetId: m.id,
        metadata: { tournamentId: id, before, after: { score1, score2 } },
      },
      tx,
    );
  });
}
