import { Router, type Request } from 'express';
import { asyncHandler, authOf } from '../../lib/http';
import { requireOnboarded } from '../../middlewares/auth';
import { userRateLimit } from '../../middlewares/security';
import { createPost, deletePost, getPost, listPosts, updatePost } from './posts.service';

/** Feed: /api/posts */
export const postsRouter = Router();

export const cursorOf = (req: Request) =>
  typeof req.query.cursor === 'string' && /^[0-9A-Z]{26}$/.test(req.query.cursor)
    ? req.query.cursor
    : undefined;

postsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listPosts({ viewer: req.auth?.user, cursor: cursorOf(req) }));
  }),
);

postsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getPost(String(req.params.id), req.auth?.user));
  }),
);

postsRouter.post(
  '/',
  requireOnboarded,
  userRateLimit({
    limit: 10,
    windowMinutes: 10,
    message: 'Calma! Você postou muito em pouco tempo. Aguarde alguns minutos.',
  }),
  asyncHandler(async (req, res) => {
    res.status(201).json(await createPost(authOf(req).user, req.body));
  }),
);

postsRouter.patch(
  '/:id',
  requireOnboarded,
  asyncHandler(async (req, res) => {
    res.json(await updatePost(authOf(req).user, String(req.params.id), req.body));
  }),
);

postsRouter.delete(
  '/:id',
  requireOnboarded,
  asyncHandler(async (req, res) => {
    await deletePost(authOf(req).user, String(req.params.id));
    res.status(204).end();
  }),
);
