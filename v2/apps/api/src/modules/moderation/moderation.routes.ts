import { Router, type RequestHandler } from 'express';
import { REPORT_TARGETS, type ReportTarget } from '@camprl/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { can, type Action } from '../../lib/permissions';
import { requireOnboarded } from '../../middlewares/auth';
import { userRateLimit } from '../../middlewares/security';
import { cursorOf } from '../posts/posts.routes';
import {
  createReport,
  listAudit,
  listQueue,
  openReportsCount,
  resolveTarget,
  sanctionUser,
} from './moderation.service';

/** Denúncias: /api/reports (qualquer membro, inclusive suspenso). */
export const reportsRouter = Router();

reportsRouter.post(
  '/',
  requireOnboarded,
  userRateLimit({
    limit: 20,
    windowMinutes: 60,
    message: 'Você enviou muitas denúncias em pouco tempo. Aguarde um pouco.',
  }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await createReport(authOf(req).user, req.body));
  }),
);

/** Painel da moderação: /api/moderation */
export const moderationRouter = Router();

const allow =
  (action: Action): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth) {
      return next(new AppError(401, 'Você precisa entrar na sua conta.', 'UNAUTHENTICATED'));
    }
    if (!can(req.auth.user, action)) {
      return next(new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN'));
    }
    next();
  };

moderationRouter.get(
  '/queue',
  allow('moderation.queue'),
  asyncHandler(async (req, res) => {
    res.json(await listQueue(req.query.status === 'resolvidas' ? 'RESOLVED' : 'OPEN'));
  }),
);

moderationRouter.get(
  '/queue/count',
  allow('moderation.queue'),
  asyncHandler(async (_req, res) => {
    res.json({ open: await openReportsCount() });
  }),
);

moderationRouter.post(
  '/:targetType/:targetId/resolve',
  allow('moderation.queue'),
  asyncHandler(async (req, res) => {
    const type = String(req.params.targetType).toUpperCase();
    if (!(REPORT_TARGETS as readonly string[]).includes(type)) {
      throw new AppError(404, 'Tipo inválido.', 'NOT_FOUND');
    }
    await resolveTarget(
      authOf(req).user,
      type as ReportTarget,
      String(req.params.targetId),
      req.body,
    );
    res.status(204).end();
  }),
);

moderationRouter.post(
  '/users/:id/sanction',
  allow('users.suspend'),
  asyncHandler(async (req, res) => {
    res.json(await sanctionUser(authOf(req).user, String(req.params.id), req.body));
  }),
);

moderationRouter.get(
  '/audit',
  allow('audit.view'),
  asyncHandler(async (req, res) => {
    res.json(await listAudit(cursorOf(req)));
  }),
);
