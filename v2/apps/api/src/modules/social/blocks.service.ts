import type { User } from '@prisma/client';
import type { BlockedUser } from '@camprl/shared';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { toUserRef } from '../tournaments/tournaments.serializers';
import { findPublicUser } from './follows.service';

/**
 * Bloquear: desfaz o "seguir" nos dois sentidos e some com os avisos entre os
 * dois. A pessoa bloqueada não é avisada.
 */
export async function block(user: Pick<User, 'id'>, gamertag: string) {
  const target = await findPublicUser(gamertag);
  if (target.id === user.id) {
    throw new AppError(400, 'Você não pode bloquear a si mesmo.', 'SELF_BLOCK');
  }
  await prisma.$transaction(async (tx) => {
    await tx.block.createMany({
      data: [{ blockerId: user.id, blockedId: target.id }],
      skipDuplicates: true,
    });
    const pair = [
      { followerId: user.id, followingId: target.id },
      { followerId: target.id, followingId: user.id },
    ];
    await tx.follow.deleteMany({ where: { OR: pair } });
    await tx.notification.deleteMany({
      where: {
        OR: [
          { recipientId: user.id, actorId: target.id },
          { recipientId: target.id, actorId: user.id },
        ],
      },
    });
  });
  return { blocked: true };
}

export async function unblock(user: Pick<User, 'id'>, gamertag: string) {
  const target = await findPublicUser(gamertag);
  await prisma.block.deleteMany({ where: { blockerId: user.id, blockedId: target.id } });
  return { blocked: false };
}

export async function listBlocked(userId: string): Promise<BlockedUser[]> {
  const rows = await prisma.block.findMany({
    where: { blockerId: userId },
    include: { blocked: { include: { profile: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => ({ ...toUserRef(r.blocked), blockedAt: r.createdAt.toISOString() }));
}
