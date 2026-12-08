import { Router, type Request } from 'express';
import { FEED_TABS, POST_CATEGORIES, type FeedTab, type PostCategory } from '@camprl/shared';
import { asyncHandler, authOf } from '../../lib/http';
import { requireOnboarded, requireParticipant } from '../../middlewares/auth';
import { userRateLimit } from '../../middlewares/security';
import { createComment, listComments } from '../social/comments.service';
import {
  createPost,
  deletePost,
  getPost,
  likePost,
  listPosts,
  unlikePost,
  updatePost,
} from './posts.service';

/** Feed: /api/posts */
export const postsRouter = Router();

export const cursorOf = (req: Request) =>
  typeof req.query.cursor === 'string' && /^[0-9A-Z]{26}$/.test(req.query.cursor)
    ? req.query.cursor
    : undefined;

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined =>
  list.includes(value as T) ? (value as T) : undefined;

const likeLimit = userRateLimit({
  limit: 120,
  windowMinutes: 10,
  message: 'Muitas curtidas em pouco tempo. Aguarde um pouco.',
});
const commentLimit = userRateLimit({
  limit: 30,
  windowMinutes: 10,
  message: 'Calma! Muitos comentários em pouco tempo. Aguarde alguns minutos.',
});

postsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(
      await listPosts({
        viewer: req.auth?.user,
        cursor: cursorOf(req),
        tab: oneOf<FeedTab>(FEED_TABS, req.query.tab),
        category: oneOf<PostCategory>(POST_CATEGORIES, req.query.category),
      }),
    );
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
  requireParticipant,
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
  requireParticipant,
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

postsRouter.post(
  '/:id/like',
  requireParticipant,
  likeLimit,
  asyncHandler(async (req, res) => {
    res.json(await likePost(authOf(req).user, String(req.params.id)));
  }),
);

postsRouter.delete(
  '/:id/like',
  requireParticipant,
  likeLimit,
  asyncHandler(async (req, res) => {
    res.json(await unlikePost(authOf(req).user, String(req.params.id)));
  }),
);

postsRouter.get(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    res.json(await listComments(String(req.params.id), req.auth?.user, cursorOf(req)));
  }),
);

postsRouter.post(
  '/:id/comments',
  requireParticipant,
  commentLimit,
  asyncHandler(async (req, res) => {
    res.status(201).json(await createComment(authOf(req).user, String(req.params.id), req.body));
  }),
);
