import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, authOf } from '../../lib/http';
import { requireOnboarded } from '../../middlewares/auth';
import { userRateLimit } from '../../middlewares/security';
import { cursorOf } from '../posts/posts.routes';
import { deleteComment } from './comments.service';
import { suggestions } from './follows.service';
import { listNotifications, markRead, unreadCount } from './notifications.service';

/** Comentários avulsos: /api/comments */
export const commentsRouter = Router();

commentsRouter.delete(
  '/:id',
  requireOnboarded,
  asyncHandler(async (req, res) => {
    await deleteComment(authOf(req).user, String(req.params.id));
    res.status(204).end();
  }),
);

/** Notificações do usuário logado: /api/notifications */
export const notificationsRouter = Router();
notificationsRouter.use(requireOnboarded);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listNotifications(authOf(req).user.id, cursorOf(req)));
  }),
);

notificationsRouter.get(
  '/unread-count',
  asyncHandler(async (req, res) => {
    res.json({ unread: await unreadCount(authOf(req).user.id) });
  }),
);

const markReadSchema = z.object({ ids: z.array(z.string().length(26)).max(100).optional() });

notificationsRouter.post(
  '/read',
  asyncHandler(async (req, res) => {
    const { ids } = markReadSchema.parse(req.body ?? {});
    await markRead(authOf(req).user.id, ids);
    res.status(204).end();
  }),
);

/** Sugestões de quem seguir: /api/me/suggestions (montado em meRouter). */
export const suggestionsHandler = [
  requireOnboarded,
  asyncHandler(async (req, res) => {
    res.json(await suggestions(authOf(req).user));
  }),
];

export const followRateLimit = userRateLimit({
  limit: 60,
  windowMinutes: 10,
  message: 'Muitas ações seguidas. Aguarde alguns minutos.',
});
