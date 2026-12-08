import type { Prisma, User } from '@prisma/client';
import {
  createCommentSchema,
  type CommentDto,
  type CommentsPage,
  type CreateCommentInput,
} from '@camprl/shared';
import { assertLinkLimit, duplicateError } from '../../lib/antispam';
import { audit } from '../../lib/audit';
import { hiddenUserIds, isBlockedBetween } from '../../lib/blocks';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { can } from '../../lib/permissions';
import { prisma } from '../../lib/prisma';
import { lockPost, visiblePost } from '../posts/posts.service';
import { toUserRef } from '../tournaments/tournaments.serializers';
import { notify, notifyMentions } from './notifications.service';

type Viewer = Pick<User, 'id' | 'role'> | undefined;

const author = { include: { profile: true } } as const;
const include = {
  author,
  replies: { orderBy: { id: 'asc' }, include: { author } },
} satisfies Prisma.CommentInclude;

type Root = Prisma.CommentGetPayload<{ include: typeof include }>;
type Base = Prisma.CommentGetPayload<{ include: { author: typeof author } }>;

const isVisible = (c: Base) => !c.deletedAt && !c.hiddenAt && c.author.status === 'ACTIVE';

/** Pode apagar: quem escreveu, o autor do post (no próprio post) ou a moderação. */
function canDelete(c: Base, viewer: Viewer, postAuthorId: string | null) {
  if (!viewer) return false;
  return c.authorId === viewer.id || postAuthorId === viewer.id || can(viewer, 'posts.moderate');
}

function toComment(
  c: Base,
  viewer: Viewer,
  postAuthorId: string | null,
  visible = isVisible(c),
): CommentDto {
  return {
    id: c.id,
    postId: c.postId,
    parentId: c.parentId,
    author: visible ? toUserRef(c.author) : null,
    body: visible ? c.body : '',
    deleted: !visible,
    createdAt: c.createdAt.toISOString(),
    viewer: { canDelete: visible && canDelete(c, viewer, postAuthorId) },
    replies: [],
  };
}

async function loadPost(postId: string, viewerId: string | undefined) {
  const post = await prisma.post.findFirst({
    where: { id: postId, ...visiblePost },
    select: { id: true, authorId: true },
  });
  if (!post || (await isBlockedBetween(viewerId, post.authorId)))
    throw new AppError(404, 'Post não encontrado.', 'NOT_FOUND');
  return post;
}

/**
 * Comentários em ordem de chegada (conversa), paginados pelos comentários raiz.
 * Um comentário apagado que tem respostas vira "comentário removido" para o
 * fio continuar fazendo sentido; sem respostas, ele simplesmente some.
 */
export async function listComments(
  postId: string,
  viewer: Viewer,
  cursor?: string,
): Promise<CommentsPage> {
  const post = await loadPost(postId, viewer?.id);
  // Comentários de quem tem bloqueio com o leitor não aparecem para ele.
  const hidden = new Set(await hiddenUserIds(viewer?.id));
  const shown = (c: Base) => isVisible(c) && !hidden.has(c.authorId);
  const limit = 30;
  const rows: Root[] = await prisma.comment.findMany({
    where: { postId, parentId: null, ...(cursor ? { id: { gt: cursor } } : {}) },
    include,
    orderBy: { id: 'asc' },
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const comments = page.flatMap((root) => {
    const replies = root.replies.filter(shown);
    if (!shown(root) && replies.length === 0) return [];
    return [
      {
        ...toComment(root, viewer, post.authorId, shown(root)),
        replies: replies.map((r) => toComment(r, viewer, post.authorId)),
      },
    ];
  });
  return { comments, nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null };
}

export async function createComment(
  user: Pick<User, 'id' | 'role' | 'createdAt'>,
  postId: string,
  raw: CreateCommentInput,
): Promise<CommentDto> {
  const input = createCommentSchema.parse(raw);
  const post = await loadPost(postId, user.id);
  assertLinkLimit(user, input.body, { max: 3, newAccountMax: 1 });
  const repeated = await prisma.comment.findFirst({
    where: {
      authorId: user.id,
      body: input.body,
      deletedAt: null,
      createdAt: { gt: new Date(Date.now() - 2 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (repeated) throw duplicateError();

  // Respostas ficam num nível só: responder a uma resposta entra no mesmo fio.
  let parent: { id: string; parentId: string | null; authorId: string } | null = null;
  if (input.parentId) {
    parent = await prisma.comment.findFirst({
      where: { id: input.parentId, postId, deletedAt: null },
      select: { id: true, parentId: true, authorId: true },
    });
    if (!parent)
      throw new AppError(404, 'O comentário que você respondeu foi apagado.', 'NOT_FOUND');
    if (await isBlockedBetween(user.id, parent.authorId)) {
      throw new AppError(403, 'Você não pode responder a esta pessoa.', 'BLOCKED');
    }
  }

  const id = newId();
  await prisma.$transaction(async (tx) => {
    await lockPost(tx, postId);
    await tx.comment.create({
      data: {
        id,
        postId,
        authorId: user.id,
        parentId: parent ? (parent.parentId ?? parent.id) : null,
        body: input.body,
      },
    });
    await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });

    // Quem recebeu a resposta é avisado como "respondeu"; o dono do post, como "comentou".
    const notified = new Set<string | null>([user.id]);
    if (parent) {
      await notify(tx, {
        recipientId: parent.authorId,
        actorId: user.id,
        type: 'COMMENT_REPLY',
        postId,
        commentId: id,
      });
      notified.add(parent.authorId);
    }
    if (!notified.has(post.authorId)) {
      await notify(tx, {
        recipientId: post.authorId,
        actorId: user.id,
        type: 'POST_COMMENT',
        postId,
        commentId: id,
      });
      notified.add(post.authorId);
    }
    await notifyMentions(tx, {
      actorId: user.id,
      text: input.body,
      postId,
      commentId: id,
      skip: notified,
    });
  });

  const created = await prisma.comment.findUniqueOrThrow({ where: { id }, include: { author } });
  return toComment(created, user, post.authorId);
}

export async function deleteComment(user: Pick<User, 'id' | 'role'>, id: string) {
  const c = await prisma.comment.findFirst({
    where: { id, deletedAt: null },
    include: { author, post: { select: { authorId: true } } },
  });
  if (!c) throw new AppError(404, 'Comentário não encontrado.', 'NOT_FOUND');
  if (!canDelete(c, user, c.post.authorId)) {
    throw new AppError(403, 'Você não pode apagar este comentário.', 'FORBIDDEN');
  }

  await prisma.$transaction(async (tx) => {
    await lockPost(tx, c.postId);
    await tx.comment.update({
      where: { id },
      data: { deletedAt: new Date(), deletedById: user.id },
    });
    await tx.post.update({ where: { id: c.postId }, data: { commentCount: { decrement: 1 } } });
    await tx.notification.deleteMany({ where: { commentId: id } });
    // Remoção feita pela moderação (não pelo autor nem pelo dono do post) fica registrada.
    if (c.authorId !== user.id && c.post.authorId !== user.id) {
      await audit(
        {
          actorId: user.id,
          action: 'comment.removed_by_moderator',
          targetType: 'comment',
          targetId: id,
          metadata: { authorId: c.authorId, postId: c.postId },
        },
        tx,
      );
    }
  });
}
