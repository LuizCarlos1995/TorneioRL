import type { Prisma, TournamentEvent, User } from '@prisma/client';
import {
  createPostSchema,
  parseVideoUrl,
  updatePostSchema,
  type CreatePostInput,
  type FeedPage,
  type PostDto,
  type UpdatePostInput,
} from '@camprl/shared';
import { audit } from '../../lib/audit';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { storage } from '../../lib/storage';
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
const visible: Prisma.PostWhereInput = {
  deletedAt: null,
  OR: [{ authorId: null }, { author: { status: 'ACTIVE' } }],
};

export function toPost(p: FullPost, viewer: Viewer): PostDto {
  const isAuthor = !!viewer && p.authorId === viewer.id;
  return {
    id: p.id,
    type: p.type,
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
    viewer: {
      canEdit: isAuthor && p.type === 'USER',
      canDelete: (isAuthor && p.type === 'USER') || can(viewer, 'posts.moderate'),
    },
  };
}

const notFound = () => new AppError(404, 'Post não encontrado.', 'NOT_FOUND');

export async function getPost(id: string, viewer: Viewer) {
  const p = await prisma.post.findFirst({ where: { id, ...visible }, include: postInclude });
  if (!p) throw notFound();
  return toPost(p, viewer);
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
}): Promise<FeedPage> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const rows = await prisma.post.findMany({
    where: {
      ...visible,
      ...(opts.authorId ? { authorId: opts.authorId, type: 'USER' } : {}),
      ...(opts.cursor ? { id: { lt: opts.cursor } } : {}),
    },
    include: postInclude,
    orderBy: { id: 'desc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  return {
    posts: page.map((p) => toPost(p, opts.viewer)),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

export async function createPost(user: Pick<User, 'id' | 'role'>, raw: CreatePostInput) {
  const input = createPostSchema.parse(raw);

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
  });
  return getPost(id, user);
}

async function loadOwnPost(user: Pick<User, 'id' | 'role'>, id: string) {
  const p = await prisma.post.findFirst({ where: { id, deletedAt: null }, include: postInclude });
  if (!p) throw notFound();
  return p;
}

export async function updatePost(
  user: Pick<User, 'id' | 'role'>,
  id: string,
  raw: UpdatePostInput,
) {
  const { body } = updatePostSchema.parse(raw);
  const p = await loadOwnPost(user, id);
  if (p.authorId !== user.id || p.type !== 'USER') {
    throw new AppError(403, 'Você só pode editar os seus posts.', 'FORBIDDEN');
  }
  if (!body && p.images.length === 0 && !p.videoId) {
    throw new AppError(400, 'O post não pode ficar vazio.', 'VALIDATION_ERROR');
  }
  await prisma.post.update({ where: { id }, data: { body, editedAt: new Date() } });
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
