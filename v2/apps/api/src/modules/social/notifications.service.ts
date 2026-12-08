import type { NotificationType, Prisma } from '@prisma/client';
import { extractMentions, type NotificationDto, type NotificationsPage } from '@camprl/shared';
import { newId } from '../../lib/ids';
import { prisma } from '../../lib/prisma';
import { toUserRef } from '../tournaments/tournaments.serializers';

type Db = Prisma.TransactionClient | typeof prisma;

/** Tipos que não devem se acumular: curtir/descurtir ou seguir/deixar de seguir várias vezes gera uma só. */
const REPLACEABLE: NotificationType[] = ['POST_LIKE', 'FOLLOW'];

export async function notify(
  db: Db,
  n: {
    recipientId: string | null | undefined;
    actorId: string;
    type: NotificationType;
    postId?: string | null;
    commentId?: string | null;
  },
) {
  // Ninguém é notificado das próprias ações (nem posts do sistema, sem autor).
  if (!n.recipientId || n.recipientId === n.actorId) return;
  const data = {
    recipientId: n.recipientId,
    actorId: n.actorId,
    type: n.type,
    postId: n.postId ?? null,
    commentId: n.commentId ?? null,
  };
  if (REPLACEABLE.includes(n.type)) await db.notification.deleteMany({ where: data });
  await db.notification.create({ data: { id: newId(), ...data } });
}

/** Desfaz a notificação de uma curtida ou de um "seguir" desfeito. */
export async function unnotify(
  db: Db,
  where: { recipientId: string | null; actorId: string; type: NotificationType; postId?: string },
) {
  if (!where.recipientId) return;
  await db.notification.deleteMany({
    where: { ...where, recipientId: where.recipientId, readAt: null },
  });
}

/**
 * Notifica as pessoas mencionadas (@gamertag) no texto. Em edições, só quem
 * foi mencionado agora (previousText) e ninguém em `skip` (já notificado por
 * outro motivo, como resposta ao próprio comentário).
 */
export async function notifyMentions(
  db: Db,
  opts: {
    actorId: string;
    text: string;
    previousText?: string;
    postId: string;
    commentId?: string;
    skip?: Iterable<string | null | undefined>;
  },
) {
  const before = new Set(extractMentions(opts.previousText ?? '').map((t) => t.toLowerCase()));
  const tags = extractMentions(opts.text).filter((t) => !before.has(t.toLowerCase()));
  if (tags.length === 0) return;

  // A collation do MySQL não diferencia maiúsculas, então "@mika" acha "Mika".
  const profiles = await db.profile.findMany({
    where: {
      gamertag: { in: tags },
      user: { status: 'ACTIVE', termsAcceptedAt: { not: null } },
    },
    select: { userId: true },
  });
  const skip = new Set(opts.skip ?? []);
  for (const { userId } of profiles) {
    if (skip.has(userId)) continue;
    await notify(db, {
      recipientId: userId,
      actorId: opts.actorId,
      type: 'MENTION',
      postId: opts.postId,
      commentId: opts.commentId ?? null,
    });
  }
}

// ─────────── Leitura ───────────

const excerpt = (text: string) => (text.length > 90 ? `${text.slice(0, 87).trimEnd()}…` : text);

const include = {
  actor: { include: { profile: true } },
  post: {
    select: { id: true, body: true, deletedAt: true, tournament: { select: { name: true } } },
  },
  comment: { select: { id: true, body: true, deletedAt: true } },
} satisfies Prisma.NotificationInclude;

type Full = Prisma.NotificationGetPayload<{ include: typeof include }>;

function toNotification(n: Full): NotificationDto {
  const post = n.post && !n.post.deletedAt ? n.post : null;
  const comment = n.comment && !n.comment.deletedAt ? n.comment : null;
  return {
    id: n.id,
    type: n.type,
    actor: toUserRef(n.actor),
    post: post
      ? { id: post.id, excerpt: excerpt(post.body || post.tournament?.name || 'seu post') }
      : null,
    comment: comment ? { id: comment.id, excerpt: excerpt(comment.body) } : null,
    read: !!n.readAt,
    createdAt: n.createdAt.toISOString(),
  };
}

/** Só notificações de quem ainda está ativo e de conteúdo que não foi apagado. */
const visibleFor = (userId: string): Prisma.NotificationWhereInput => ({
  recipientId: userId,
  actor: { status: 'ACTIVE' },
  AND: [
    { OR: [{ postId: null }, { post: { deletedAt: null } }] },
    { OR: [{ commentId: null }, { comment: { deletedAt: null } }] },
  ],
});

export async function listNotifications(
  userId: string,
  cursor?: string,
): Promise<NotificationsPage> {
  const limit = 20;
  const rows = await prisma.notification.findMany({
    where: { ...visibleFor(userId), ...(cursor ? { id: { lt: cursor } } : {}) },
    include,
    orderBy: { id: 'desc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return {
    notifications: page.map(toNotification),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

export async function unreadCount(userId: string) {
  return prisma.notification.count({ where: { ...visibleFor(userId), readAt: null } });
}

/** Marca como lidas (todas, ou só os ids informados). */
export async function markRead(userId: string, ids?: string[]) {
  await prisma.notification.updateMany({
    where: { recipientId: userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
}
