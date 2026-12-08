import type { Prisma, ReportReason, ReportTarget, User } from '@prisma/client';
import {
  AUTO_HIDE_REPORTS,
  REPORT_REASON_LABELS,
  createReportSchema,
  resolveReportsSchema,
  sanctionSchema,
  type AuditPage,
  type CreateReportInput,
  type ModerationItem,
  type ModerationQueue,
  type ResolveReportsInput,
  type SanctionInput,
} from '@camprl/shared';
import { audit } from '../../lib/audit';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { can, hasRole } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { revokeAllSessions } from '../auth/session.service';
import { lockPost } from '../posts/posts.service';
import { notifySystem } from '../social/notifications.service';
import { toUserRef } from '../tournaments/tournaments.serializers';

type Actor = Pick<User, 'id' | 'role'>;

const notFound = () =>
  new AppError(
    404,
    'Não encontramos o conteúdo denunciado. Ele pode ter sido apagado.',
    'NOT_FOUND',
  );

/** Dono do alvo da denúncia (e confirma que o alvo existe e ainda está no ar). */
async function targetOwner(type: ReportTarget, id: string): Promise<string | null> {
  if (type === 'POST') {
    const p = await prisma.post.findFirst({
      where: { id, deletedAt: null },
      select: { authorId: true },
    });
    if (!p) throw notFound();
    return p.authorId;
  }
  if (type === 'COMMENT') {
    const c = await prisma.comment.findFirst({
      where: { id, deletedAt: null },
      select: { authorId: true },
    });
    if (!c) throw notFound();
    return c.authorId;
  }
  const u = await prisma.user.findFirst({ where: { id, status: 'ACTIVE' }, select: { id: true } });
  if (!u) throw notFound();
  return u.id;
}

/**
 * Registra a denúncia. A partir de AUTO_HIDE_REPORTS pessoas diferentes, o
 * post ou comentário sai do ar até a moderação decidir (protege a comunidade
 * fora do horário em que há moderador olhando).
 */
export async function createReport(user: Actor, raw: CreateReportInput) {
  const input = createReportSchema.parse(raw);
  const ownerId = await targetOwner(input.targetType, input.targetId);
  if (ownerId === user.id) {
    throw new AppError(400, 'Você não pode denunciar o próprio conteúdo.', 'SELF_REPORT');
  }

  const already = await prisma.report.findFirst({
    where: {
      reporterId: user.id,
      targetType: input.targetType,
      targetId: input.targetId,
      status: 'OPEN',
    },
    select: { id: true },
  });
  if (already) {
    throw new AppError(
      409,
      'Você já denunciou isso. A moderação vai analisar.',
      'ALREADY_REPORTED',
    );
  }

  await prisma.report.create({
    data: {
      id: newId(),
      reporterId: user.id,
      targetType: input.targetType,
      targetId: input.targetId,
      targetUserId: ownerId,
      reason: input.reason,
      details: input.details,
    },
  });

  if (input.targetType !== 'USER') {
    const reporters = await prisma.report.groupBy({
      by: ['reporterId'],
      where: { targetType: input.targetType, targetId: input.targetId, status: 'OPEN' },
    });
    if (reporters.length >= AUTO_HIDE_REPORTS) {
      const where = { id: input.targetId, hiddenAt: null };
      const { count } =
        input.targetType === 'POST'
          ? await prisma.post.updateMany({ where, data: { hiddenAt: new Date() } })
          : await prisma.comment.updateMany({ where, data: { hiddenAt: new Date() } });
      if (count > 0) {
        await audit({
          actorId: null,
          action: 'content.auto_hidden',
          targetType: input.targetType.toLowerCase(),
          targetId: input.targetId,
          metadata: { reports: reporters.length },
        });
      }
    }
  }
  return { message: 'Denúncia enviada. Obrigado por ajudar a manter a comunidade saudável.' };
}

// ─────────── Fila ───────────

const keyOf = (t: ReportTarget, id: string) => `${t}:${id}`;
const excerpt = (text: string) => (text.length > 280 ? `${text.slice(0, 277)}…` : text);

const userInclude = { profile: true } satisfies Prisma.UserInclude;
type FullUser = Prisma.UserGetPayload<{ include: typeof userInclude }>;

const authorOf = (u: FullUser | null) =>
  u
    ? {
        ...toUserRef(u),
        status: u.status,
        suspendedUntil:
          u.suspendedUntil && u.suspendedUntil.getTime() > Date.now()
            ? u.suspendedUntil.toISOString()
            : null,
      }
    : null;

/**
 * Denúncias agrupadas por alvo. Abertas: as mais denunciadas primeiro.
 * Resolvidas: as decididas mais recentemente (histórico para conferência).
 */
export async function listQueue(status: 'OPEN' | 'RESOLVED'): Promise<ModerationQueue> {
  const reports = await prisma.report.findMany({
    where: { status },
    orderBy: status === 'OPEN' ? { id: 'desc' } : { resolvedAt: 'desc' },
    take: 1000,
  });

  const groups = new Map<string, typeof reports>();
  for (const r of reports) {
    const k = keyOf(r.targetType, r.targetId);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }

  const idsOf = (t: ReportTarget) =>
    reports.filter((r) => r.targetType === t).map((r) => r.targetId);
  const [posts, comments, users, resolvers] = await Promise.all([
    prisma.post.findMany({
      where: { id: { in: idsOf('POST') } },
      include: { author: { include: userInclude }, _count: { select: { images: true } } },
    }),
    prisma.comment.findMany({
      where: { id: { in: idsOf('COMMENT') } },
      include: { author: { include: userInclude } },
    }),
    prisma.user.findMany({ where: { id: { in: idsOf('USER') } }, include: userInclude }),
    prisma.profile.findMany({
      where: { userId: { in: reports.flatMap((r) => (r.resolvedById ? [r.resolvedById] : [])) } },
      select: { userId: true, gamertag: true },
    }),
  ]);
  const postMap = new Map(posts.map((p) => [p.id, p]));
  const commentMap = new Map(comments.map((c) => [c.id, c]));
  const userMap = new Map(users.map((u) => [u.id, u]));
  const resolverName = new Map(resolvers.map((r) => [r.userId, r.gamertag]));

  const items: ModerationItem[] = [];
  for (const [key, list] of groups) {
    const first = list[0];
    if (!first) continue;
    const { targetType, targetId } = first;

    let author: ModerationItem['author'] = null;
    let preview: ModerationItem['preview'] = null;
    if (targetType === 'POST') {
      const p = postMap.get(targetId);
      if (p) {
        author = authorOf(p.author);
        preview = {
          text: excerpt(p.body),
          postId: p.id,
          imageCount: p._count.images,
          hasVideo: !!p.videoId,
          hidden: !!p.hiddenAt,
          removed: !!p.deletedAt,
        };
      }
    } else if (targetType === 'COMMENT') {
      const c = commentMap.get(targetId);
      if (c) {
        author = authorOf(c.author);
        preview = {
          text: excerpt(c.body),
          postId: c.postId,
          imageCount: 0,
          hasVideo: false,
          hidden: !!c.hiddenAt,
          removed: !!c.deletedAt,
        };
      }
    } else {
      const u = userMap.get(targetId);
      author = authorOf(u ?? null);
      if (u) {
        preview = {
          text: excerpt(u.profile?.bio ?? ''),
          postId: null,
          imageCount: 0,
          hasVideo: false,
          hidden: false,
          removed: u.status === 'BANNED',
        };
      }
    }

    const counts = new Map<ReportReason, number>();
    for (const r of list) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
    const times = list.map((r) => r.createdAt.getTime());
    const resolved = list.find((r) => r.resolvedAt);
    items.push({
      key,
      targetType,
      targetId,
      author,
      preview,
      reports: [...counts].map(([reason, count]) => ({ reason, count })),
      total: list.length,
      details: list.flatMap((r) => (r.details ? [r.details] : [])).slice(0, 5),
      firstReportedAt: new Date(Math.min(...times)).toISOString(),
      lastReportedAt: new Date(Math.max(...times)).toISOString(),
      status,
      resolution:
        resolved && resolved.action && resolved.resolvedAt
          ? {
              action: resolved.action,
              note: resolved.note,
              at: resolved.resolvedAt.toISOString(),
              by: (resolved.resolvedById && resolverName.get(resolved.resolvedById)) ?? '—',
            }
          : null,
    });
  }

  if (status === 'OPEN') {
    items.sort((a, b) => b.total - a.total || b.lastReportedAt.localeCompare(a.lastReportedAt));
  } else {
    items.sort((a, b) => (b.resolution?.at ?? '').localeCompare(a.resolution?.at ?? ''));
  }
  const openCount = status === 'OPEN' ? items.length : (await listOpenKeys()).size;
  return { items: items.slice(0, 50), openCount };
}

async function listOpenKeys() {
  const rows = await prisma.report.groupBy({
    by: ['targetType', 'targetId'],
    where: { status: 'OPEN' },
  });
  return new Set(rows.map((r) => keyOf(r.targetType, r.targetId)));
}

export async function openReportsCount() {
  return (await listOpenKeys()).size;
}

/**
 * Decide todas as denúncias abertas de um alvo de uma vez.
 * - DISMISS: mantém o conteúdo (e o devolve ao ar se estava escondido).
 * - REMOVE: tira o conteúdo do ar e avisa o autor com o motivo.
 * Quem denunciou recebe um aviso de que a denúncia foi analisada.
 */
export async function resolveTarget(
  mod: Actor,
  targetType: ReportTarget,
  targetId: string,
  raw: ResolveReportsInput,
) {
  const { action, note } = resolveReportsSchema.parse(raw);
  const open = await prisma.report.findMany({
    where: { targetType, targetId, status: 'OPEN' },
  });
  if (open.length === 0) {
    throw new AppError(404, 'Não há denúncias abertas para isso.', 'NOT_FOUND');
  }
  if (action === 'REMOVE' && targetType === 'USER') {
    throw new AppError(400, 'Para perfis, use suspensão ou banimento.', 'USE_SANCTION');
  }
  const ownerId = open[0]?.targetUserId ?? null;
  if (ownerId === mod.id) {
    throw new AppError(400, 'Outra pessoa da moderação deve decidir sobre o seu conteúdo.', 'SELF');
  }

  const reasons = [...new Set(open.map((r) => REPORT_REASON_LABELS[r.reason].toLowerCase()))];
  const what = targetType === 'POST' ? 'post' : targetType === 'COMMENT' ? 'comentário' : 'perfil';

  await prisma.$transaction(async (tx) => {
    await tx.report.updateMany({
      where: { id: { in: open.map((r) => r.id) } },
      data: {
        status: 'RESOLVED',
        action,
        note: note || null,
        resolvedById: mod.id,
        resolvedAt: new Date(),
      },
    });

    let postId: string | null = null;
    if (targetType === 'POST') {
      postId = targetId;
      await tx.post.updateMany({
        where: { id: targetId },
        data:
          action === 'REMOVE' ? { deletedAt: new Date(), deletedById: mod.id } : { hiddenAt: null },
      });
    } else if (targetType === 'COMMENT') {
      const c = await tx.comment.findUnique({ where: { id: targetId } });
      postId = c?.postId ?? null;
      if (c && action === 'REMOVE' && !c.deletedAt) {
        await lockPost(tx, c.postId);
        await tx.comment.update({
          where: { id: targetId },
          data: { deletedAt: new Date(), deletedById: mod.id },
        });
        await tx.post.update({
          where: { id: c.postId },
          data: { commentCount: { decrement: 1 } },
        });
        await tx.notification.deleteMany({
          where: { commentId: targetId, actorId: { not: null } },
        });
      } else if (c && action === 'DISMISS') {
        await tx.comment.update({ where: { id: targetId }, data: { hiddenAt: null } });
      }
    }

    if (action === 'REMOVE') {
      await notifySystem(tx, {
        recipientId: ownerId,
        type: 'CONTENT_REMOVED',
        message: `A moderação removeu seu ${what} (${reasons.join(', ')}).${note ? ` ${note}` : ''} Releia as regras da comunidade.`,
      });
    }
    const reporters = new Set(open.flatMap((r) => (r.reporterId ? [r.reporterId] : [])));
    for (const reporterId of reporters) {
      await notifySystem(tx, {
        recipientId: reporterId,
        type: 'REPORT_RESOLVED',
        message:
          action === 'REMOVE'
            ? `Analisamos sua denúncia e o ${what} foi removido. Obrigado por ajudar!`
            : `Analisamos sua denúncia e o ${what} não viola as regras. Obrigado por avisar!`,
        postId: action === 'DISMISS' ? postId : null,
      });
    }

    await audit(
      {
        actorId: mod.id,
        action: action === 'REMOVE' ? 'reports.content_removed' : 'reports.dismissed',
        targetType: targetType.toLowerCase(),
        targetId,
        metadata: { reports: open.length, authorId: ownerId, note: note || null },
      },
      tx,
    );
  });
}

// ─────────── Sanções ───────────

/**
 * Suspensão (moderação, só membros) ou banimento (admin). Ninguém age sobre a
 * própria conta nem sobre alguém de papel igual ou maior.
 */
export async function sanctionUser(mod: Actor, userId: string, raw: SanctionInput) {
  const input = sanctionSchema.parse(raw);
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new AppError(404, 'Usuário não encontrado.', 'NOT_FOUND');
  if (target.id === mod.id) {
    throw new AppError(400, 'Você não pode aplicar isso à própria conta.', 'SELF');
  }
  if (hasRole(target.role, mod.role)) {
    throw new AppError(
      403,
      'Você não pode aplicar sanções a alguém com papel igual ou maior.',
      'FORBIDDEN',
    );
  }
  const needsAdmin =
    input.type === 'BAN' || (input.type === 'RESTORE' && target.status === 'BANNED');
  if (needsAdmin && !can(mod, 'users.ban')) {
    throw new AppError(403, 'Só administradores banem ou desfazem banimentos.', 'FORBIDDEN');
  }

  if (input.type === 'SUSPEND') {
    const until = new Date(Date.now() + input.days * 24 * 60 * 60 * 1000);
    await prisma.user.update({
      where: { id: userId },
      data: { suspendedUntil: until, suspensionReason: input.reason },
    });
    await audit({
      actorId: mod.id,
      action: 'user.suspended',
      targetType: 'user',
      targetId: userId,
      metadata: { days: input.days, reason: input.reason },
    });
  } else if (input.type === 'BAN') {
    await prisma.user.update({
      where: { id: userId },
      data: { status: 'BANNED', suspensionReason: input.reason },
    });
    // Banido sai na hora de todos os dispositivos.
    await revokeAllSessions(userId);
    await audit({
      actorId: mod.id,
      action: 'user.banned',
      targetType: 'user',
      targetId: userId,
      metadata: { reason: input.reason },
    });
  } else {
    await prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE', suspendedUntil: null, suspensionReason: null },
    });
    await audit({ actorId: mod.id, action: 'user.restored', targetType: 'user', targetId: userId });
  }

  // Denúncias abertas contra o perfil ficam resolvidas pela sanção.
  if (input.type !== 'RESTORE') {
    await prisma.report.updateMany({
      where: { targetType: 'USER', targetId: userId, status: 'OPEN' },
      data: {
        status: 'RESOLVED',
        action: 'REMOVE',
        note: input.type === 'BAN' ? 'Conta banida' : `Conta suspensa por ${input.days} dia(s)`,
        resolvedById: mod.id,
        resolvedAt: new Date(),
      },
    });
  }

  const updated = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  return {
    id: updated.id,
    status: updated.status,
    suspendedUntil:
      updated.suspendedUntil && updated.suspendedUntil.getTime() > Date.now()
        ? updated.suspendedUntil.toISOString()
        : null,
  };
}

// ─────────── Auditoria ───────────

export async function listAudit(cursor?: string): Promise<AuditPage> {
  const limit = 50;
  const rows = await prisma.auditLog.findMany({
    where: cursor ? { id: { lt: cursor } } : {},
    orderBy: { id: 'desc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const actors = await prisma.user.findMany({
    where: { id: { in: page.flatMap((r) => (r.actorId ? [r.actorId] : [])) } },
    include: userInclude,
  });
  const actorMap = new Map(actors.map((a) => [a.id, toUserRef(a)]));
  return {
    entries: page.map((r) => ({
      id: r.id,
      action: r.action,
      actor: r.actorId ? (actorMap.get(r.actorId) ?? null) : null,
      targetType: r.targetType,
      targetId: r.targetId,
      metadata: r.metadata,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}
