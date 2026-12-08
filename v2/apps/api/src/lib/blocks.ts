import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Pessoas que não devem aparecer para o usuário: as que ele bloqueou e as que
 * o bloquearam (o bloqueio vale nos dois sentidos para conteúdo e interação).
 */
export async function hiddenUserIds(userId: string | undefined, db: Db = prisma) {
  if (!userId) return [];
  const rows = await db.block.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  return [...new Set(rows.map((r) => (r.blockerId === userId ? r.blockedId : r.blockerId)))];
}

/** Há bloqueio entre as duas pessoas (em qualquer sentido)? */
export async function isBlockedBetween(
  a: string | null | undefined,
  b: string | null | undefined,
  db: Db = prisma,
) {
  if (!a || !b || a === b) return false;
  const found = await db.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
    select: { blockerId: true },
  });
  return !!found;
}
