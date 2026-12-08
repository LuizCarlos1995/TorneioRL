import { Router } from 'express';
import {
  createSeasonSchema,
  sortRanking,
  type RankingResponse,
  type RankingRow,
} from '@camprl/shared';
import { audit } from '../../lib/audit';
import { isUniqueViolation } from '../../lib/db-errors';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { newId } from '../../lib/ids';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { requireAuth } from '../../middlewares/auth';
import { toSeason } from '../tournaments/tournaments.serializers';

/** Temporadas: /api/seasons */
export const seasonsRouter = Router();

seasonsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const seasons = await prisma.season.findMany({ orderBy: { startsAt: 'desc' } });
    res.json({ seasons: seasons.map(toSeason) });
  }),
);

/** Ativa uma temporada e encerra a anterior (numa transação: nunca ficam duas ativas). */
async function activate(seasonId: string) {
  await prisma.$transaction([
    prisma.season.updateMany({
      where: { isActive: true, id: { not: seasonId } },
      data: { isActive: false, endsAt: new Date() },
    }),
    prisma.season.update({ where: { id: seasonId }, data: { isActive: true, endsAt: null } }),
  ]);
}

seasonsRouter.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    if (!can(user, 'seasons.manage')) {
      throw new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN');
    }
    const { name, activate: shouldActivate } = createSeasonSchema.parse(req.body);
    const season = await prisma.season
      .create({ data: { id: newId(), name } })
      .catch((err: unknown) => {
        if (isUniqueViolation(err, 'name'))
          throw new AppError(409, 'Já existe uma temporada com esse nome.');
        throw err;
      });
    if (shouldActivate) await activate(season.id);
    await audit({
      actorId: user.id,
      action: 'season.created',
      targetType: 'season',
      targetId: season.id,
    });
    res
      .status(201)
      .json(toSeason(await prisma.season.findUniqueOrThrow({ where: { id: season.id } })));
  }),
);

seasonsRouter.post(
  '/:id/activate',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    if (!can(user, 'seasons.manage')) {
      throw new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN');
    }
    const id = String(req.params.id);
    if (!(await prisma.season.findUnique({ where: { id } }))) {
      throw new AppError(404, 'Temporada não encontrada.', 'NOT_FOUND');
    }
    await activate(id);
    await audit({
      actorId: user.id,
      action: 'season.activated',
      targetType: 'season',
      targetId: id,
    });
    res.json(toSeason(await prisma.season.findUniqueOrThrow({ where: { id } })));
  }),
);

/** Ranking: /api/ranking?season=<id> (padrão: temporada ativa ou a mais recente). */
export const rankingRouter = Router();

rankingRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const requested = typeof req.query.season === 'string' ? req.query.season : null;
    const season = requested
      ? await prisma.season.findUnique({ where: { id: requested } })
      : ((await prisma.season.findFirst({ where: { isActive: true } })) ??
        (await prisma.season.findFirst({ orderBy: { startsAt: 'desc' } })));
    if (requested && !season) throw new AppError(404, 'Temporada não encontrada.', 'NOT_FOUND');

    const body: RankingResponse = { season: season ? toSeason(season) : null, rows: [] };
    if (!season) return res.json(body);

    const awards = await prisma.rankingAward.findMany({
      where: { seasonId: season.id },
      include: { user: { include: { profile: true } } },
    });

    // Soma por jogador: contas pela id; jogadores importados do app antigo pela chave do nome.
    const totals = new Map<string, Omit<RankingRow, 'position'>>();
    for (const a of awards) {
      const key = a.userId ? `u:${a.userId}` : `legacy:${a.legacyKey ?? a.displayName}`;
      const gamertag = a.user?.profile?.gamertag ?? null;
      const row = totals.get(key) ?? {
        name: gamertag ?? a.displayName,
        gamertag,
        points: 0,
        tournaments: 0,
      };
      row.points += Number(a.points);
      row.tournaments += a.tournaments;
      totals.set(key, row);
    }

    body.rows = sortRanking([...totals.values()]).map((row, i) => ({
      ...row,
      points: Math.round(row.points * 10) / 10,
      position: i + 1,
    }));
    res.json(body);
  }),
);
