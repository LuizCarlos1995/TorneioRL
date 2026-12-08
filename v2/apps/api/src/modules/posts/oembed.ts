import type { ParsedVideo } from '@camprl/shared';
import { logger } from '../../lib/logger';

/**
 * Busca título e miniatura do vídeo no oEmbed oficial do provedor.
 * Só endpoints fixos (sem URL controlada pelo usuário no host: nada de SSRF).
 * Se falhar ou demorar, o post sai sem título/miniatura.
 */
const ENDPOINTS: Partial<Record<ParsedVideo['provider'], (url: string) => string>> = {
  YOUTUBE: (url) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
  STREAMABLE: (url) => `https://api.streamable.com/oembed.json?url=${encodeURIComponent(url)}`,
};

const httpsOnly = (v: unknown, max: number) =>
  typeof v === 'string' && v.startsWith('https://') && v.length <= max ? v : null;

export async function fetchVideoInfo(video: ParsedVideo) {
  const endpoint = ENDPOINTS[video.provider];
  if (!endpoint) return { title: null, thumbnailUrl: null };
  try {
    const res = await fetch(endpoint(video.url), { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { title: null, thumbnailUrl: null };
    const data = (await res.json()) as { title?: unknown; thumbnail_url?: unknown };
    return {
      title: typeof data.title === 'string' ? data.title.slice(0, 200) : null,
      thumbnailUrl: httpsOnly(data.thumbnail_url, 500),
    };
  } catch (err) {
    logger.warn({ err, provider: video.provider }, 'oEmbed indisponível');
    return { title: null, thumbnailUrl: null };
  }
}
