import type { Prisma, Profile, User } from '@prisma/client';
import {
  PLATFORM_LABELS,
  RL_RANKS,
  type FollowResponse,
  type ProfilePageDto,
  type Suggestion,
  type UserCard,
  type UserListPage,
} from '@camprl/shared';
import { hiddenUserIds } from '../../lib/blocks';
import { AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import type { AuthUser } from '../../types/express';
import { visiblePost } from '../posts/posts.service';
import { toUserRef } from '../tournaments/tournaments.serializers';
import { toPublicProfile } from '../users/users.serializers';
import { notify, unnotify } from './notifications.service';

type Viewer = Pick<User, 'id'> | undefined;
type WithProfile = User & { profile: Profile | null };

/** Conta que aparece publicamente: ativa e com cadastro concluído. */
export const publicUser: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  termsAcceptedAt: { not: null },
};

export async function findPublicUser(gamertag: string): Promise<AuthUser> {
  const profile = await prisma.profile.findUnique({
    where: { gamertag },
    include: { user: { include: { profile: true } } },
  });
  if (!profile || profile.user.status !== 'ACTIVE' || !profile.user.termsAcceptedAt) {
    throw new AppError(404, 'Jogador não encontrado.', 'NOT_FOUND');
  }
  return profile.user;
}

async function counts(userId: string) {
  const [posts, followers, following] = await Promise.all([
    prisma.post.count({ where: { ...visiblePost, authorId: userId, type: 'USER' } }),
    prisma.follow.count({ where: { followingId: userId, follower: publicUser } }),
    prisma.follow.count({ where: { followerId: userId, following: publicUser } }),
  ]);
  return { posts, followers, following };
}

export async function getProfilePage(gamertag: string, viewer: Viewer): Promise<ProfilePageDto> {
  const user = await findPublicUser(gamertag);
  const isSelf = viewer?.id === user.id;
  const other = viewer && !isSelf;
  const [stats, isFollowing, followsYou, blocks] = await Promise.all([
    counts(user.id),
    other ? isFollowingUser(viewer.id, user.id) : false,
    other ? isFollowingUser(user.id, viewer.id) : false,
    other
      ? prisma.block.findMany({
          where: {
            OR: [
              { blockerId: viewer.id, blockedId: user.id },
              { blockerId: user.id, blockedId: viewer.id },
            ],
          },
        })
      : [],
  ]);
  return {
    ...toPublicProfile(user),
    id: user.id,
    stats,
    viewer: {
      isSelf,
      isFollowing,
      followsYou,
      blocked: blocks.some((b) => b.blockerId === viewer?.id),
      blockedBy: blocks.some((b) => b.blockedId === viewer?.id),
    },
  };
}

async function isFollowingUser(followerId: string, followingId: string) {
  const f = await prisma.follow.findUnique({
    where: { followerId_followingId: { followerId, followingId } },
  });
  return !!f;
}

export async function follow(user: Pick<User, 'id'>, gamertag: string): Promise<FollowResponse> {
  const target = await findPublicUser(gamertag);
  if (target.id === user.id) {
    throw new AppError(400, 'Você não pode seguir a si mesmo.', 'SELF_FOLLOW');
  }
  if ((await hiddenUserIds(user.id)).includes(target.id)) {
    throw new AppError(403, 'Não é possível seguir esta pessoa.', 'BLOCKED');
  }
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.follow.createMany({
      data: [{ followerId: user.id, followingId: target.id }],
      skipDuplicates: true,
    });
    if (count > 0) await notify(tx, { recipientId: target.id, actorId: user.id, type: 'FOLLOW' });
  });
  return { following: true, followers: (await counts(target.id)).followers };
}

export async function unfollow(user: Pick<User, 'id'>, gamertag: string): Promise<FollowResponse> {
  const target = await findPublicUser(gamertag);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.follow.deleteMany({
      where: { followerId: user.id, followingId: target.id },
    });
    if (count > 0) {
      await unnotify(tx, { recipientId: target.id, actorId: user.id, type: 'FOLLOW' });
    }
  });
  return { following: false, followers: (await counts(target.id)).followers };
}

// ─────────── Listas ───────────

async function followingSet(viewer: Viewer, ids: string[]) {
  if (!viewer || ids.length === 0) return new Set<string>();
  const rows = await prisma.follow.findMany({
    where: { followerId: viewer.id, followingId: { in: ids } },
    select: { followingId: true },
  });
  return new Set(rows.map((r) => r.followingId));
}

function toCard(u: WithProfile, isFollowing: boolean): UserCard {
  return {
    ...toUserRef(u),
    platform: u.profile?.platform ?? null,
    rlRank: u.profile?.rlRank ?? null,
    region: u.profile?.region ?? null,
    isFollowing,
  };
}

/** Seguidores (ou quem a pessoa segue), paginados pelo id do usuário listado. */
export async function listFollows(
  gamertag: string,
  kind: 'followers' | 'following',
  viewer: Viewer,
  cursor?: string,
): Promise<UserListPage> {
  const user = await findPublicUser(gamertag);
  const limit = 30;
  const take = limit + 1;
  const profile = { include: { profile: true } } as const;
  const after = cursor ? { gt: cursor } : undefined;
  const rows: WithProfile[] =
    kind === 'followers'
      ? (
          await prisma.follow.findMany({
            where: { followingId: user.id, follower: publicUser, followerId: after },
            include: { follower: profile },
            orderBy: { followerId: 'asc' },
            take,
          })
        ).map((r) => r.follower)
      : (
          await prisma.follow.findMany({
            where: { followerId: user.id, following: publicUser, followingId: after },
            include: { following: profile },
            orderBy: { followingId: 'asc' },
            take,
          })
        ).map((r) => r.following);
  const page = rows.slice(0, limit);
  const followed = await followingSet(
    viewer,
    page.map((u) => u.id),
  );
  return {
    users: page.map((u) => toCard(u, followed.has(u.id))),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

// ─────────── Quem seguir ───────────

const rankIndex = (r: string | null | undefined) =>
  r && r !== 'UNRANKED' ? RL_RANKS.indexOf(r as (typeof RL_RANKS)[number]) : -1;

/**
 * Sugestões com cara de Rocket League: prioriza quem joga no seu nível (rank
 * próximo), na mesma plataforma e região, e quem é seguido por quem você segue.
 */
export async function suggestions(me: AuthUser, limit = 5): Promise<Suggestion[]> {
  const myFollows = await prisma.follow.findMany({
    where: { followerId: me.id },
    select: { followingId: true },
  });
  const followed = new Set(myFollows.map((f) => f.followingId));

  const candidates = await prisma.user.findMany({
    where: {
      ...publicUser,
      id: { notIn: [me.id, ...followed, ...(await hiddenUserIds(me.id))] },
    },
    include: { profile: true, _count: { select: { followers: true } } },
    orderBy: { id: 'desc' },
    take: 200,
  });
  if (candidates.length === 0) return [];

  // Quantas pessoas que você segue seguem cada candidato.
  const mutual = new Map<string, number>();
  if (followed.size > 0) {
    const rows = await prisma.follow.groupBy({
      by: ['followingId'],
      where: {
        followerId: { in: [...followed] },
        followingId: { in: candidates.map((c) => c.id) },
      },
      _count: { _all: true },
    });
    for (const r of rows) mutual.set(r.followingId, r._count._all);
  }

  const mine = me.profile;
  const myRank = rankIndex(mine?.rlRank);
  const scored = candidates.map((c) => {
    const p = c.profile;
    const reasons: string[] = [];
    let score = Math.min(c._count.followers, 20) / 10; // um empurrão para perfis ativos

    const rank = rankIndex(p?.rlRank);
    if (myRank >= 0 && rank >= 0) {
      const diff = Math.abs(myRank - rank);
      if (diff === 0) {
        score += 4;
        reasons.push('Mesmo rank');
      } else if (diff === 1) {
        score += 2;
        reasons.push('Rank parecido');
      }
    }
    if (mine?.platform && p?.platform === mine.platform) {
      score += 2;
      reasons.push(PLATFORM_LABELS[p.platform]);
    }
    if (mine?.region && p?.region && p.region.toLowerCase() === mine.region.toLowerCase()) {
      score += 2;
      reasons.push('Mesma região');
    }
    const m = mutual.get(c.id) ?? 0;
    if (m > 0) {
      score += 3 * m;
      reasons.unshift(m === 1 ? '1 amigo em comum' : `${m} amigos em comum`);
    }
    return { c, score, reason: reasons.slice(0, 2).join(' · ') || null };
  });

  scored.sort((a, b) => b.score - a.score || (a.c.id < b.c.id ? 1 : -1));
  return scored.slice(0, limit).map(({ c, reason }) => ({ ...toCard(c, false), reason }));
}
