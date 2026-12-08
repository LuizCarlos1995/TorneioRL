import { Router } from 'express';
import { changePasswordSchema, deleteAccountSchema, updateProfileSchema } from '@camprl/shared';
import { audit } from '../../lib/audit';
import { hashPassword, verifyPassword } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireOnboarded, requireParticipant } from '../../middlewares/auth';
import { authRateLimit } from '../../middlewares/security';
import {
  assertGamertagAvailable,
  listProviders,
  mapUniqueErrors,
  userWithProfile,
} from '../auth/auth.service';
import { clearSessionCookie, revokeAllSessions } from '../auth/session.service';
import { cursorOf } from '../posts/posts.routes';
import {
  deleteUserImageFiles,
  listPosts,
  postsTouchedBy,
  recountPosts,
} from '../posts/posts.service';
import {
  findPublicUser,
  follow,
  getProfilePage,
  listFollows,
  unfollow,
} from '../social/follows.service';
import { block, listBlocked, unblock } from '../social/blocks.service';
import { followRateLimit, suggestionsHandler } from '../social/social.routes';
import { toMe } from './users.serializers';

/** Perfis públicos: /api/users/:gamertag */
export const usersRouter = Router();

// Contas suspensas ou com cadastro incompleto não aparecem publicamente (findPublicUser).
usersRouter.get(
  '/:gamertag',
  asyncHandler(async (req, res) => {
    res.json(await getProfilePage(String(req.params.gamertag), req.auth?.user));
  }),
);

usersRouter.get(
  '/:gamertag/posts',
  asyncHandler(async (req, res) => {
    const user = await findPublicUser(String(req.params.gamertag));
    res.json(await listPosts({ viewer: req.auth?.user, cursor: cursorOf(req), authorId: user.id }));
  }),
);

usersRouter.post(
  '/:gamertag/follow',
  requireParticipant,
  followRateLimit,
  asyncHandler(async (req, res) => {
    res.json(await follow(authOf(req).user, String(req.params.gamertag)));
  }),
);

usersRouter.delete(
  '/:gamertag/follow',
  requireOnboarded,
  followRateLimit,
  asyncHandler(async (req, res) => {
    res.json(await unfollow(authOf(req).user, String(req.params.gamertag)));
  }),
);

usersRouter.post(
  '/:gamertag/block',
  requireOnboarded,
  followRateLimit,
  asyncHandler(async (req, res) => {
    res.json(await block(authOf(req).user, String(req.params.gamertag)));
  }),
);

usersRouter.delete(
  '/:gamertag/block',
  requireOnboarded,
  followRateLimit,
  asyncHandler(async (req, res) => {
    res.json(await unblock(authOf(req).user, String(req.params.gamertag)));
  }),
);

for (const kind of ['followers', 'following'] as const) {
  usersRouter.get(
    `/:gamertag/${kind}`,
    asyncHandler(async (req, res) => {
      res.json(await listFollows(String(req.params.gamertag), kind, req.auth?.user, cursorOf(req)));
    }),
  );
}

/** Conta do usuário logado: /api/me */
export const meRouter = Router();

meRouter.get('/suggestions', ...suggestionsHandler);

meRouter.get(
  '/blocks',
  requireOnboarded,
  asyncHandler(async (req, res) => {
    res.json({ users: await listBlocked(authOf(req).user.id) });
  }),
);

meRouter.patch(
  '/profile',
  requireParticipant,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    const input = updateProfileSchema.parse(req.body);
    if (input.gamertag) await assertGamertagAvailable(input.gamertag, user.id);

    const updated = await prisma.user
      .update({
        where: { id: user.id },
        data: { profile: { update: input } },
        include: userWithProfile,
      })
      .catch(mapUniqueErrors);

    res.json(toMe(updated, await listProviders(user.id)));
  }),
);

meRouter.post(
  '/password',
  authRateLimit(),
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user, sessionId } = authOf(req);
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

    // Quem já tem senha precisa confirmar a atual; conta só-Discord pode criar a primeira.
    if (user.passwordHash) {
      if (!currentPassword || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new AppError(400, 'A senha atual está incorreta.', 'INVALID_PASSWORD');
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    // Desconecta os outros dispositivos; mantém esta sessão.
    await revokeAllSessions(user.id, sessionId);
    await audit({
      actorId: user.id,
      action: 'user.password_changed',
      targetType: 'user',
      targetId: user.id,
    });
    res.json({ message: 'Senha alterada. Outros dispositivos foram desconectados.' });
  }),
);

/** LGPD: portabilidade — todos os dados pessoais da conta em JSON. */
meRouter.get(
  '/export',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    const [sessions, providers, posts, comments, likes, following, blocks] = await Promise.all([
      prisma.session.findMany({
        where: { userId: user.id },
        select: { createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true, ip: true },
      }),
      listProviders(user.id),
      prisma.post.findMany({
        where: { authorId: user.id, type: 'USER', deletedAt: null },
        select: { id: true, category: true, body: true, videoUrl: true, createdAt: true },
      }),
      prisma.comment.findMany({
        where: { authorId: user.id, deletedAt: null },
        select: { id: true, postId: true, body: true, createdAt: true },
      }),
      prisma.postLike.findMany({
        where: { userId: user.id },
        select: { postId: true, createdAt: true },
      }),
      prisma.follow.findMany({
        where: { followerId: user.id },
        select: { following: { select: { profile: { select: { gamertag: true } } } } },
      }),
      prisma.block.findMany({
        where: { blockerId: user.id },
        select: { blocked: { select: { profile: { select: { gamertag: true } } } } },
      }),
    ]);

    const data = {
      exportadoEm: new Date().toISOString(),
      conta: {
        id: user.id,
        email: user.email,
        emailConfirmadoEm: user.emailVerifiedAt,
        papel: user.role,
        termosAceitosEm: user.termsAcceptedAt,
        criadaEm: user.createdAt,
        contasVinculadas: providers,
      },
      perfil: user.profile,
      sessoes: sessions,
      posts,
      comentarios: comments,
      curtidas: likes,
      seguindo: following.map((f) => f.following.profile?.gamertag ?? null),
      bloqueados: blocks.map((b) => b.blocked.profile?.gamertag ?? null),
    };

    res.setHeader('Content-Disposition', 'attachment; filename="meus-dados-camp-rl.json"');
    res.json(data);
  }),
);

/** LGPD: exclusão da conta e de todos os dados pessoais (perfil, sessões, vínculos, tokens). */
meRouter.delete(
  '/',
  authRateLimit(),
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    const { confirmation, password } = deleteAccountSchema.parse(req.body);

    if (confirmation.toLowerCase() !== (user.profile?.gamertag ?? '').toLowerCase()) {
      throw new AppError(400, 'A confirmação não confere com sua gamertag.', 'BAD_CONFIRMATION');
    }
    if (user.passwordHash && !(await verifyPassword(user.passwordHash, password ?? ''))) {
      throw new AppError(400, 'A senha está incorreta.', 'INVALID_PASSWORD');
    }

    // onDelete: Cascade remove perfil, sessões, vínculos OAuth, tokens, posts e pontos.
    // Os arquivos de imagem saem do disco logo depois.
    // Curtidas e comentários somem junto; os contadores dos posts afetados são recalculados.
    const removeImageFiles = await deleteUserImageFiles(user.id);
    const touched = await postsTouchedBy(user.id);
    await prisma.user.delete({ where: { id: user.id } });
    await removeImageFiles().catch(() => undefined);
    await recountPosts(touched);
    // O registro de auditoria guarda só o id (sem dados pessoais).
    await audit({ actorId: null, action: 'user.deleted', targetType: 'user', targetId: user.id });

    clearSessionCookie(res);
    res.status(204).end();
  }),
);
