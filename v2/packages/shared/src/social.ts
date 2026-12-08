import { z } from 'zod';
import type { Platform, PublicProfile, RlRank } from './identity';
import type { UserRef } from './tournaments';

// ─────────── Comentários ───────────

export const COMMENT_MAX_LENGTH = 500;

export const createCommentSchema = z.object({
  body: z
    .string({ required_error: 'Escreva o comentário.' })
    .trim()
    .min(1, 'Escreva o comentário.')
    .max(COMMENT_MAX_LENGTH, `O comentário pode ter no máximo ${COMMENT_MAX_LENGTH} caracteres.`),
  /** Resposta a um comentário (só 1 nível: responder a uma resposta vira resposta do mesmo fio). */
  parentId: z.string().length(26).nullable().optional(),
});
export type CreateCommentInput = z.input<typeof createCommentSchema>;

export interface CommentDto {
  id: string;
  postId: string;
  parentId: string | null;
  /** null quando o comentário foi removido mas ainda tem respostas. */
  author: UserRef | null;
  body: string;
  deleted: boolean;
  createdAt: string;
  viewer: { canDelete: boolean };
  replies: CommentDto[];
}

export interface CommentsPage {
  comments: CommentDto[];
  nextCursor: string | null;
}

// ─────────── Curtidas ───────────

export interface LikeResponse {
  liked: boolean;
  likeCount: number;
}

// ─────────── Menções ───────────

/** Máximo de pessoas notificadas por menção num único post ou comentário. */
export const MAX_MENTIONS = 10;

/** Mesmo alfabeto da gamertag; não pega e-mails (exige início ou espaço antes do @). */
export const MENTION_RE = /(^|[^A-Za-z0-9_.@-])@([A-Za-z0-9_.-]{3,32})/g;

/** Gamertags mencionadas no texto (sem repetição, sem diferenciar maiúsculas). */
export function extractMentions(text: string): string[] {
  const seen = new Map<string, string>();
  for (const m of text.matchAll(MENTION_RE)) {
    // Ponto final colado na menção ("valeu @Mika.") não faz parte da gamertag.
    const tag = (m[2] ?? '').replace(/[.-]+$/, '');
    if (tag.length >= 3 && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    if (seen.size >= MAX_MENTIONS) break;
  }
  return [...seen.values()];
}

// ─────────── Seguir ───────────

export interface ProfileStats {
  posts: number;
  followers: number;
  following: number;
}

/** Perfil público com contadores e a relação com quem está vendo. */
export interface ProfilePageDto extends PublicProfile {
  id: string;
  stats: ProfileStats;
  viewer: {
    isSelf: boolean;
    isFollowing: boolean;
    followsYou: boolean;
    /** Você bloqueou esta pessoa. */
    blocked: boolean;
    /** Esta pessoa bloqueou você: não dá para interagir. */
    blockedBy: boolean;
  };
}

export interface FollowResponse {
  following: boolean;
  followers: number;
}

export interface UserCard extends UserRef {
  platform: Platform | null;
  rlRank: RlRank | null;
  region: string | null;
  isFollowing: boolean;
}

export interface UserListPage {
  users: UserCard[];
  nextCursor: string | null;
}

export interface Suggestion extends UserCard {
  /** Por que sugerimos, ex.: "Mesmo rank · Steam". */
  reason: string | null;
}

// ─────────── Notificações ───────────

export const NOTIFICATION_TYPES = [
  'POST_LIKE',
  'POST_COMMENT',
  'COMMENT_REPLY',
  'FOLLOW',
  'MENTION',
  /** Avisos da moderação (sem autor visível). */
  'CONTENT_REMOVED',
  'REPORT_RESOLVED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDto {
  id: string;
  type: NotificationType;
  /** null nos avisos da moderação: quem moderou não é identificado. */
  actor: UserRef | null;
  /** Texto do aviso da moderação (motivo da remoção etc.). */
  message: string | null;
  post: { id: string; excerpt: string } | null;
  comment: { id: string; excerpt: string } | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationsPage {
  notifications: NotificationDto[];
  nextCursor: string | null;
}

export interface UnreadCount {
  unread: number;
}
