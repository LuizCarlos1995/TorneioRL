import { z } from 'zod';
import { MAX_IMAGES_PER_POST, parseVideoUrl, type VideoProvider } from './media';
import type { UserRef } from './tournaments';

export const POST_MAX_LENGTH = 2000;

/** Assuntos do feed, pensados para a comunidade de Rocket League. */
export const POST_CATEGORIES = ['GENERAL', 'PLAY', 'LFG', 'TIP', 'SETUP'] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];
export const POST_CATEGORY_LABELS: Record<PostCategory, string> = {
  GENERAL: 'Geral',
  PLAY: 'Lance',
  LFG: 'Procurando time',
  TIP: 'Dica',
  SETUP: 'Setup e carros',
};
export const POST_CATEGORY_HINTS: Record<PostCategory, string> = {
  GENERAL: 'Qualquer assunto de Rocket League',
  PLAY: 'Gol, defesa, aéreo ou jogada que merece replay',
  LFG: 'Procurando dupla ou trio? Diga rank, modo e horário',
  TIP: 'Mecânica, rotação, configuração de câmera...',
  SETUP: 'Carro, decalque, controle, periféricos',
};
const categorySchema = z.enum(POST_CATEGORIES, { message: 'Assunto inválido.' });

export const FEED_TABS = ['community', 'following'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

export const createPostSchema = z
  .object({
    category: categorySchema.default('GENERAL'),
    body: z
      .string()
      .trim()
      .max(POST_MAX_LENGTH, `O texto pode ter no máximo ${POST_MAX_LENGTH} caracteres.`)
      .default(''),
    imageIds: z
      .array(z.string().length(26))
      .max(MAX_IMAGES_PER_POST, `No máximo ${MAX_IMAGES_PER_POST} imagens por post.`)
      .default([]),
    videoUrl: z
      .string()
      .trim()
      .max(500)
      .optional()
      .nullable()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || parseVideoUrl(v) !== null, {
        message: 'Link de vídeo não suportado. Use YouTube, Twitch ou Streamable.',
      }),
  })
  .refine((p) => p.body.length > 0 || p.imageIds.length > 0 || p.videoUrl, {
    message: 'Escreva algo ou adicione uma imagem ou vídeo.',
    path: ['body'],
  })
  .refine((p) => !(p.imageIds.length > 0 && p.videoUrl), {
    message: 'Escolha imagens ou um vídeo (não os dois no mesmo post).',
    path: ['videoUrl'],
  });
export type CreatePostInput = z.input<typeof createPostSchema>;

export const updatePostSchema = z.object({
  category: categorySchema.optional(),
  body: z
    .string()
    .trim()
    .max(POST_MAX_LENGTH, `O texto pode ter no máximo ${POST_MAX_LENGTH} caracteres.`),
});
export type UpdatePostInput = z.input<typeof updatePostSchema>;

export const POST_TYPES = ['USER', 'TOURNAMENT'] as const;
export type PostType = (typeof POST_TYPES)[number];

export interface ImageDto {
  id: string;
  url: string;
  width: number;
  height: number;
}

export interface VideoDto {
  provider: VideoProvider;
  externalId: string;
  url: string;
  title: string | null;
  thumbnailUrl: string | null;
}

export interface PostDto {
  id: string;
  type: PostType;
  category: PostCategory;
  author: UserRef | null;
  body: string;
  images: ImageDto[];
  video: VideoDto | null;
  tournament: { id: string; name: string } | null;
  createdAt: string;
  editedAt: string | null;
  likeCount: number;
  commentCount: number;
  viewer: { canEdit: boolean; canDelete: boolean; liked: boolean };
}

export interface FeedPage {
  posts: PostDto[];
  /** Passe como ?cursor= para a próxima página; null = acabou. */
  nextCursor: string | null;
}
