import { Router, type Request, type Response } from 'express';
import type { Prisma, TournamentStatus } from '@prisma/client';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { requireParticipant } from '../../middlewares/auth';
import { summaryInclude, toDetail, toSummary } from './tournaments.serializers';
import {
  answerReport,
  cancelTournament,
  checkIn,
  createTournament,
  loadTournament,
  openCheckIn,
  registerTeam,
  removeTeam,
  reportResult,
  setResult,
  startTournament,
  updateTournament,
  withdraw,
} from './tournaments.service';

/** Campeonatos: /api/tournaments */
export const tournamentsRouter = Router();

const FILTERS: Record<string, TournamentStatus[]> = {
  ativos: ['REGISTRATION', 'CHECK_IN', 'IN_PROGRESS'],
  encerrados: ['FINISHED'],
  todos: ['REGISTRATION', 'CHECK_IN', 'IN_PROGRESS', 'FINISHED', 'CANCELED'],
};

const idOf = (req: Request, key = 'id') => String(req.params[key]);

/** Responde com o campeonato atualizado, do ponto de vista de quem pediu. */
async function sendDetail(req: Request, res: Response, id: string, status = 200) {
  res.status(status).json(toDetail(await loadTournament(id), req.auth?.user));
}

tournamentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const key = typeof req.query.status === 'string' ? req.query.status : 'ativos';
    const where: Prisma.TournamentWhereInput = { status: { in: FILTERS[key] ?? FILTERS.ativos } };
    const list = await prisma.tournament.findMany({
      where,
      include: summaryInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const championIds = list.flatMap((t) => (t.championTeamId ? [t.championTeamId] : []));
    const champions = championIds.length
      ? await prisma.team.findMany({ where: { id: { in: championIds } } })
      : [];
    const nameOf = new Map(champions.map((c) => [c.id, c.name]));

    res.json({
      tournaments: list.map((t) =>
        toSummary(t, t.championTeamId ? (nameOf.get(t.championTeamId) ?? null) : null),
      ),
    });
  }),
);

tournamentsRouter.post(
  '/',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    if (!can(user, 'tournaments.create')) {
      throw new AppError(403, 'Só moderadores e administradores criam campeonatos.', 'FORBIDDEN');
    }
    await sendDetail(req, res, await createTournament(user, req.body), 201);
  }),
);

tournamentsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => sendDetail(req, res, idOf(req))),
);

/** Ações que devolvem o campeonato atualizado. */
function action(
  path: string,
  run: (req: Request) => Promise<void>,
  method: 'post' | 'patch' | 'delete' = 'post',
) {
  tournamentsRouter[method](
    path,
    requireParticipant,
    asyncHandler(async (req, res) => {
      await run(req);
      await sendDetail(req, res, idOf(req));
    }),
  );
}

const actor = (req: Request) => authOf(req).user;

action('/:id', (req) => updateTournament(actor(req), idOf(req), req.body), 'patch');
action('/:id/check-in/open', (req) => openCheckIn(actor(req), idOf(req)));
action('/:id/start', (req) => startTournament(actor(req), idOf(req)));
action('/:id/cancel', (req) => cancelTournament(actor(req), idOf(req)));

action('/:id/teams', (req) => registerTeam(actor(req), idOf(req), req.body));
action('/:id/teams/mine', (req) => withdraw(actor(req), idOf(req)), 'delete');
action('/:id/teams/mine/check-in', (req) => checkIn(actor(req), idOf(req)));
action(
  '/:id/teams/:teamId',
  (req) => removeTeam(actor(req), idOf(req), idOf(req, 'teamId')),
  'delete',
);

action('/:id/matches/:matchId/report', (req) =>
  reportResult(actor(req), idOf(req), idOf(req, 'matchId'), req.body),
);
action('/:id/matches/:matchId/confirm', (req) =>
  answerReport(actor(req), idOf(req), idOf(req, 'matchId'), true),
);
action('/:id/matches/:matchId/dispute', (req) =>
  answerReport(actor(req), idOf(req), idOf(req, 'matchId'), false),
);
action('/:id/matches/:matchId/result', (req) =>
  setResult(actor(req), idOf(req), idOf(req, 'matchId'), req.body),
);
