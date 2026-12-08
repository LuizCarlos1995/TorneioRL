import type { PostCategory, Prisma, TournamentEvent, User } from '@prisma/client';
import {
  createPostSchema,
  parseVideoUrl,
  updatePostSchema,
  type CreatePostInput,
  type FeedPage,
  type FeedTab,
  type LikeResponse,
  type PostDto,
  type UpdatePostInput,
} from '@camprl/shared';
import { assertLinkLimit, duplicateError } from '../../lib/antispam';
import { audit } from '../../lib/audit';
import { hiddenUserIds, isBlockedBetween } from '../../lib/blocks';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { storage } from '../../lib/storage';
import { notify, notifyMentions, unnotify } from '../social/notifications.service';
import { toUserRef } from '../tournaments/tournaments.serializers';
import { fetchVideoInfo } from './oembed';

type Viewer = Pick<User, 'id' | 'role'> | undefined;
type Tx = Prisma.TransactionClient;

export const postInclude = {
  author: { include: { profile: true } },
  images: { orderBy: { position: 'asc' } },
  tournament: { select: { id: true, name: true } },
} satisfies Prisma.PostInclude;

type FullPost = Prisma.PostGetPayload<{ include: typeof postInclude }>;

/** Posts visíveis: não excluídos e de autores ativos (ou do sistema). */
export const visiblePost: Prisma.PostWhereInput = {
  deletedAt: null,
  // Escondido por denúncias: só volta se a moderação mantiver.
  hiddenAt: null,
  OR: [{ authorId: null }, { author: { status: 'ACTIVE' } }],
};

export function toPost(p: FullPost, viewer: Viewer, liked = false): PostDto {
  const isAuthor = !!viewer && p.authorId === viewer.id;
  return {
    id: p.id,
    type: p.type,
    category: p.category,
    author: p.author ? toUserRef(p.author) : null,
    body: p.body,
    images: p.images.map((i) => ({
      id: i.id,
      url: storage.publicUrl(i.storageKey),
      width: i.width,
      height: i.height,
    })),
    video:
      p.videoProvider && p.videoId && p.videoUrl
        ? {
            provider: p.videoProvider,
            externalId: p.videoId,
            url: p.videoUrl,
            title: p.videoTitle,
            thumbnailUrl: p.videoThumbnail,
          }
        : null,
    tournament: p.tournament,
    createdAt: p.createdAt.toISOString(),
    editedAt: p.editedAt?.toISOString() ?? null,
    likeCount: p.likeCount,
    commentCount: p.commentCount,
    viewer: {
      liked,
      canEdit: isAuthor && p.type === 'USER',
      canDelete: (isAuthor && p.type === 'USER') || can(viewer, 'posts.moderate'),
    },
  };
}

const notFound = () => new AppError(404, 'Post não encontrado.', 'NOT_FOUND');

export async function getPost(id: string, viewer: Viewer) {
  const p = await prisma.post.findFirst({ where: { id, ...visiblePost }, include: postInclude });
  if (!p || (await isBlockedBetween(viewer?.id, p.authorId))) throw notFound();
  return toPost(p, viewer, (await likedSet(viewer, [p.id])).has(p.id));
}

/** Quais destes posts o usuário curtiu (uma consulta para a página inteira). */
async function likedSet(viewer: Viewer, postIds: string[]) {
  if (!viewer || postIds.length === 0) return new Set<string>();
  const likes = await prisma.postLike.findMany({
    where: { userId: viewer.id, postId: { in: postIds } },
    select: { postId: true },
  });
  return new Set(likes.map((l) => l.postId));
}

/**
 * Feed paginado por cursor: o id (ULID) é ordenado pelo tempo, então
 * "id < cursor" traz os posts mais antigos que o último da página anterior,
 * sem pular nem repetir itens quando chegam posts novos.
 */
export async function listPosts(opts: {
  viewer: Viewer;
  cursor?: string;
  limit?: number;
  authorId?: string;
  tab?: FeedTab;
  category?: PostCategory;
}): Promise<FeedPage> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);

  // "Seguindo": posts de quem você segue e os seus.
  let authorIds: string[] | undefined;
  if (opts.tab === 'following') {
    if (!opts.viewer) throw new AppError(401, 'Entre para ver quem você segue.', 'UNAUTHENTICATED');
    const follows = await prisma.follow.findMany({
      where: { followerId: opts.viewer.id },
      select: { followingId: true },
    });
    authorIds = [opts.viewer.id, ...follows.map((f) => f.followingId)];
  }

  // Quem bloqueou ou foi bloqueado some do feed (posts do sistema, sem autor, ficam).
  const hidden = await hiddenUserIds(opts.viewer?.id);
  const rows = await prisma.post.findMany({
    where: {
      ...visiblePost,
      ...(hidden.length
        ? { AND: [{ OR: [{ authorId: null }, { authorId: { notIn: hidden } }] }] }
        : {}),
      ...(opts.authorId ? { authorId: opts.authorId, type: 'USER' } : {}),
      ...(authorIds ? { authorId: { in: authorIds } } : {}),
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.cursor ? { id: { lt: opts.cursor } } : {}),
    },
    include: postInclude,
    orderBy: { id: 'desc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const liked = await likedSet(
    opts.viewer,
    page.map((p) => p.id),
  );
  return {
    posts: page.map((p) => toPost(p, opts.viewer, liked.has(p.id))),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

type Poster = Pick<User, 'id' | 'role' | 'createdAt'>;

export async function createPost(user: Poster, raw: CreatePostInput) {
  const input = createPostSchema.parse(raw);
  assertLinkLimit(user, input.body, { max: 5, newAccountMax: 1 });
  if (input.body) {
    const recent = await prisma.post.findFirst({
      where: {
        authorId: user.id,
        body: input.body,
        deletedAt: null,
        createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (recent) throw duplicateError();
  }

  // Só imagens enviadas por este usuário e ainda não usadas em outro post.
  const images = input.imageIds.length
    ? await prisma.postImage.findMany({
        where: { id: { in: input.imageIds }, uploaderId: user.id, postId: null },
      })
    : [];
  if (images.length !== new Set(input.imageIds).size) {
    throw new AppError(400, 'Uma das imagens não está disponível. Envie de novo.', 'BAD_IMAGE');
  }

  const video = input.videoUrl ? parseVideoUrl(input.videoUrl) : null;
  const info = video ? await fetchVideoInfo(video) : null;

  const id = newId();
  await prisma.$transaction(async (tx) => {
    await tx.post.create({
      data: {
        id,
        authorId: user.id,
        category: input.category,
        body: input.body,
        videoProvider: video?.provider ?? null,
        videoId: video?.externalId ?? null,
        videoUrl: video?.url ?? null,
        videoTitle: info?.title ?? null,
        videoThumbnail: info?.thumbnailUrl ?? null,
      },
    });
    for (const [position, imageId] of input.imageIds.entries()) {
      await tx.postImage.update({ where: { id: imageId }, data: { postId: id, position } });
    }
    await notifyMentions(tx, { actorId: user.id, text: input.body, postId: id });
  });
  return getPost(id, user);
}

async function loadOwnPost(user: Pick<User, 'id' | 'role'>, id: string) {
  const p = await prisma.post.findFirst({ where: { id, deletedAt: null }, include: postInclude });
  if (!p) throw notFound();
  return p;
}

export async function updatePost(user: Poster, id: string, raw: UpdatePostInput) {
  const { body, category } = updatePostSchema.parse(raw);
  assertLinkLimit(user, body, { max: 5, newAccountMax: 1 });
  const p = await loadOwnPost(user, id);
  if (p.authorId !== user.id || p.type !== 'USER') {
    throw new AppError(403, 'Você só pode editar os seus posts.', 'FORBIDDEN');
  }
  if (!body && p.images.length === 0 && !p.videoId) {
    throw new AppError(400, 'O post não pode ficar vazio.', 'VALIDATION_ERROR');
  }
  await prisma.$transaction(async (tx) => {
    await tx.post.update({
      where: { id },
      data: { body, ...(category ? { category } : {}), editedAt: new Date() },
    });
    // Só quem foi mencionado agora é avisado (não repete para quem já estava no texto).
    await notifyMentions(tx, { actorId: user.id, text: body, previousText: p.body, postId: id });
  });
  return getPost(id, user);
}

/** Autor apaga o próprio post; moderadores apagam qualquer um (registrado na auditoria). */
export async function deletePost(user: Pick<User, 'id' | 'role'>, id: string) {
  const p = await loadOwnPost(user, id);
  const isAuthor = p.authorId === user.id && p.type === 'USER';
  const isModerator = can(user, 'posts.moderate');
  if (!isAuthor && !isModerator) {
    throw new AppError(403, 'Você só pode apagar os seus posts.', 'FORBIDDEN');
  }
  await prisma.post.update({
    where: { id },
    data: { deletedAt: new Date(), deletedById: user.id },
  });
  if (!isAuthor) {
    await audit({
      actorId: user.id,
      action: 'post.removed_by_moderator',
      targetType: 'post',
      targetId: id,
      metadata: { authorId: p.authorId },
    });
  }
}

// ─────────── Curtidas ───────────

async function loadVisiblePost(id: string, viewerId: string) {
  const p = await prisma.post.findFirst({
    where: { id, ...visiblePost },
    select: { id: true, authorId: true },
  });
  if (!p || (await isBlockedBetween(viewerId, p.authorId))) throw notFound();
  return p;
}

/**
 * Trava a linha do post até o fim da transação. Sem isso, duas curtidas ao
 * mesmo tempo entram em deadlock no MySQL (a chave estrangeira da curtida pega
 * um lock compartilhado no post e as duas tentam atualizar o contador).
 */
export async function lockPost(tx: Tx, postId: string) {
  await tx.$queryRaw`SELECT id FROM posts WHERE id = ${postId} FOR UPDATE`;
}

/** Curtir é idempotente: curtir de novo não duplica nem conta duas vezes. */
export async function likePost(user: Pick<User, 'id'>, postId: string): Promise<LikeResponse> {
  const post = await loadVisiblePost(postId, user.id);
  return prisma.$transaction(async (tx) => {
    await lockPost(tx, postId);
    const { count } = await tx.postLike.createMany({
      data: [{ postId, userId: user.id }],
      skipDuplicates: true,
    });
    if (count > 0) {
      await tx.post.update({ where: { id: postId }, data: { likeCount: { increment: 1 } } });
      await notify(tx, { recipientId: post.authorId, actorId: user.id, type: 'POST_LIKE', postId });
    }
    const { likeCount } = await tx.post.findUniqueOrThrow({
      where: { id: postId },
      select: { likeCount: true },
    });
    return { liked: true, likeCount };
  });
}

export async function unlikePost(user: Pick<User, 'id'>, postId: string): Promise<LikeResponse> {
  const post = await loadVisiblePost(postId, user.id);
  return prisma.$transaction(async (tx) => {
    await lockPost(tx, postId);
    const { count } = await tx.postLike.deleteMany({ where: { postId, userId: user.id } });
    if (count > 0) {
      await tx.post.update({ where: { id: postId }, data: { likeCount: { decrement: 1 } } });
      await unnotify(tx, {
        recipientId: post.authorId,
        actorId: user.id,
        type: 'POST_LIKE',
        postId,
      });
    }
    const { likeCount } = await tx.post.findUniqueOrThrow({
      where: { id: postId },
      select: { likeCount: true },
    });
    return { liked: false, likeCount };
  });
}

/**
 * Recalcula os contadores a partir das tabelas. Usado quando muitas linhas
 * somem de uma vez (exclusão de conta), em vez de decrementar uma a uma.
 */
export async function recountPosts(postIds: string[]) {
  for (const id of new Set(postIds)) {
    const [likeCount, commentCount] = await Promise.all([
      prisma.postLike.count({ where: { postId: id } }),
      prisma.comment.count({ where: { postId: id, deletedAt: null } }),
    ]);
    await prisma.post.updateMany({ where: { id }, data: { likeCount, commentCount } });
  }
}

/** Posts cujos contadores mudam se o usuário sair: os que ele curtiu ou comentou. */
export async function postsTouchedBy(userId: string) {
  const [likes, comments] = await Promise.all([
    prisma.postLike.findMany({ where: { userId }, select: { postId: true } }),
    prisma.comment.findMany({ where: { authorId: userId }, select: { postId: true } }),
  ]);
  return [...likes, ...comments].map((r) => r.postId);
}

// ─────────── Posts automáticos dos campeonatos ───────────

/**
 * Cria (ou atualiza) o post de um evento do campeonato. Um por evento: se o
 * resultado for corrigido, o post de campeão é reescrito em vez de duplicado.
 */
export async function upsertTournamentPost(
  tx: Tx,
  t: { id: string; organizerId: string | null },
  event: TournamentEvent,
  body: string,
) {
  await tx.post.upsert({
    where: { tournamentId_tournamentEvent: { tournamentId: t.id, tournamentEvent: event } },
    create: {
      id: newId(),
      type: 'TOURNAMENT',
      authorId: t.organizerId,
      tournamentId: t.id,
      tournamentEvent: event,
      body,
    },
    update: { body, deletedAt: null, deletedById: null },
  });
}

export async function removeTournamentPost(tx: Tx, tournamentId: string, event: TournamentEvent) {
  await tx.post.deleteMany({ where: { tournamentId, tournamentEvent: event } });
}

/** Apaga os arquivos de imagem de um usuário (usado na exclusão da conta). */
export async function deleteUserImageFiles(userId: string) {
  const images = await prisma.postImage.findMany({
    where: { uploaderId: userId },
    select: { storageKey: true },
  });
  return () => Promise.all(images.map((i) => storage.remove(i.storageKey)));
}
