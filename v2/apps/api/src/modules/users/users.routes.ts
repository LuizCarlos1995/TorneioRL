import { Router } from 'express';
import { changePasswordSchema, deleteAccountSchema, updateProfileSchema } from '@camprl/shared';
import { audit } from '../../lib/audit';
import { hashPassword, verifyPassword } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { prisma } from '../../lib/prisma';
import { requireAuth, requireOnboarded } from '../../middlewares/auth';
import { authRateLimit } from '../../middlewares/security';
import {
  assertGamertagAvailable,
  listProviders,
  mapUniqueErrors,
  userWithProfile,
} from '../auth/auth.service';
import { clearSessionCookie, revokeAllSessions } from '../auth/session.service';
import { cursorOf } from '../posts/posts.routes';
import { deleteUserImageFiles, listPosts } from '../posts/posts.service';
import { toMe, toPublicProfile } from './users.serializers';

/** Perfis públicos: /api/users/:gamertag */
export const usersRouter = Router();

usersRouter.get(
  '/:gamertag',
  asyncHandler(async (req, res) => {
    const profile = await prisma.profile.findUnique({
      where: { gamertag: String(req.params.gamertag) },
      include: { user: { include: userWithProfile } },
    });
    // Contas suspensas ou com cadastro incompleto não aparecem publicamente.
    if (!profile || profile.user.status !== 'ACTIVE' || !profile.user.termsAcceptedAt) {
      throw new AppError(404, 'Jogador não encontrado.', 'NOT_FOUND');
    }
    res.json(toPublicProfile(profile.user));
  }),
);

usersRouter.get(
  '/:gamertag/posts',
  asyncHandler(async (req, res) => {
    const profile = await prisma.profile.findUnique({
      where: { gamertag: String(req.params.gamertag) },
      include: { user: true },
    });
    if (!profile || profile.user.status !== 'ACTIVE' || !profile.user.termsAcceptedAt) {
      throw new AppError(404, 'Jogador não encontrado.', 'NOT_FOUND');
    }
    res.json(
      await listPosts({ viewer: req.auth?.user, cursor: cursorOf(req), authorId: profile.userId }),
    );
  }),
);

/** Conta do usuário logado: /api/me */
export const meRouter = Router();

meRouter.patch(
  '/profile',
  requireOnboarded,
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
    const [sessions, providers] = await Promise.all([
      prisma.session.findMany({
        where: { userId: user.id },
        select: { createdAt: true, lastSeenAt: true, expiresAt: true, userAgent: true, ip: true },
      }),
      listProviders(user.id),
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
    const removeImageFiles = await deleteUserImageFiles(user.id);
    await prisma.user.delete({ where: { id: user.id } });
    await removeImageFiles().catch(() => undefined);
    // O registro de auditoria guarda só o id (sem dados pessoais).
    await audit({ actorId: null, action: 'user.deleted', targetType: 'user', targetId: user.id });

    clearSessionCookie(res);
    res.status(204).end();
  }),
);
