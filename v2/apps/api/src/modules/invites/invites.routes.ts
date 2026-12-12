import { Router } from 'express';
import { createInviteSchema } from '@camprl/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { can } from '../../lib/permissions';
import { requireAuth } from '../../middlewares/auth';
import * as invites from './invites.service';

/** Convites de cadastro (só admin). Montado em /api/admin/invites. */
export const invitesRouter = Router();
invitesRouter.use(requireAuth, (req, _res, next) => {
  if (!can(authOf(req).user, 'invites.manage')) {
    return next(new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN'));
  }
  next();
});

invitesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await invites.listInvites());
  }),
);

invitesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = createInviteSchema.parse(req.body ?? {});
    res.status(201).json(await invites.createInvite(authOf(req).user.id, input));
  }),
);

invitesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await invites.revokeInvite(authOf(req).user.id, String(req.params.id)));
  }),
);
