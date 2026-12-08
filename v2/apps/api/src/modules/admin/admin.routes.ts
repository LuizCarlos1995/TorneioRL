import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { changeRoleSchema, type AdminUserRow } from '@camprl/shared';
import { audit } from '../../lib/audit';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { requireAuth } from '../../middlewares/auth';

export const adminRouter = Router();
adminRouter.use(requireAuth);

const PAGE_SIZE = 50;

adminRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    if (!can(authOf(req).user, 'admin.users.list')) {
      throw new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN');
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const where: Prisma.UserWhereInput = q
      ? { OR: [{ email: { contains: q } }, { profile: { gamertag: { contains: q } } }] }
      : {};

    const users = await prisma.user.findMany({
      where,
      include: { profile: { select: { gamertag: true } } },
      orderBy: { createdAt: 'desc' },
      take: PAGE_SIZE,
    });

    const rows: AdminUserRow[] = users.map((u) => ({
      id: u.id,
      email: u.email,
      gamertag: u.profile?.gamertag ?? '—',
      role: u.role,
      status: u.status,
      suspendedUntil:
        u.suspendedUntil && u.suspendedUntil.getTime() > Date.now()
          ? u.suspendedUntil.toISOString()
          : null,
      emailVerified: !!u.emailVerifiedAt,
      createdAt: u.createdAt.toISOString(),
    }));
    res.json({ users: rows });
  }),
);

adminRouter.patch(
  '/users/:id/role',
  asyncHandler(async (req, res) => {
    const actor = authOf(req).user;
    if (!can(actor, 'admin.users.changeRole')) {
      throw new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN');
    }

    const { role } = changeRoleSchema.parse(req.body);
    const targetId = String(req.params.id);
    // Evita que o último admin se rebaixe sem querer e perca o acesso.
    if (targetId === actor.id) {
      throw new AppError(400, 'Você não pode alterar o próprio papel.', 'SELF_ROLE_CHANGE');
    }

    const target = await prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw new AppError(404, 'Usuário não encontrado.', 'NOT_FOUND');

    await prisma.user.update({ where: { id: targetId }, data: { role } });
    await audit({
      actorId: actor.id,
      action: 'user.role_changed',
      targetType: 'user',
      targetId,
      metadata: { from: target.role, to: role },
    });
    res.json({ id: targetId, role });
  }),
);
