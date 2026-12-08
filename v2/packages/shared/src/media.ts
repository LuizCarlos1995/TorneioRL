/**
 * Vídeos incorporados (embeds). Só aceitamos provedores conhecidos, com o id
 * extraído da URL por regras fixas: o navegador mostra a prévia na hora e a
 * API valida com a mesma função. Nada de HTML vindo de terceiros.
 */

export const VIDEO_PROVIDERS = ['YOUTUBE', 'TWITCH_CLIP', 'TWITCH_VOD', 'STREAMABLE'] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export const VIDEO_PROVIDER_LABELS: Record<VideoProvider, string> = {
  YOUTUBE: 'YouTube',
  TWITCH_CLIP: 'Twitch',
  TWITCH_VOD: 'Twitch',
  STREAMABLE: 'Streamable',
};

export interface ParsedVideo {
  provider: VideoProvider;
  externalId: string;
  /** URL canônica (normalizada) do vídeo. */
  url: string;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const TWITCH_CLIP = /^[A-Za-z0-9_-]{3,100}$/;
const DIGITS = /^\d{1,15}$/;
const STREAMABLE_ID = /^[a-z0-9]{3,12}$/i;

function host(u: URL) {
  return u.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
}

/** Reconhece uma URL de vídeo suportada. Devolve null se não for de um provedor aceito. */
export function parseVideoUrl(raw: string): ParsedVideo | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const h = host(u);
  const parts = u.pathname.split('/').filter(Boolean);

  // YouTube: watch?v=, youtu.be/, shorts/, embed/, live/
  if (h === 'youtube.com' || h === 'youtube-nocookie.com' || h === 'music.youtube.com') {
    const id =
      parts[0] === 'watch'
        ? u.searchParams.get('v')
        : ['shorts', 'embed', 'live'].includes(parts[0] ?? '')
          ? parts[1]
          : null;
    if (id && YT_ID.test(id)) {
      return { provider: 'YOUTUBE', externalId: id, url: `https://www.youtube.com/watch?v=${id}` };
    }
    return null;
  }
  if (h === 'youtu.be') {
    const id = parts[0];
    if (id && YT_ID.test(id)) {
      return { provider: 'YOUTUBE', externalId: id, url: `https://www.youtube.com/watch?v=${id}` };
    }
    return null;
  }

  // Twitch: clips.twitch.tv/<slug>, twitch.tv/<canal>/clip/<slug>, twitch.tv/videos/<id>
  if (h === 'clips.twitch.tv') {
    const slug = parts[0];
    if (slug && slug !== 'embed' && TWITCH_CLIP.test(slug)) {
      return { provider: 'TWITCH_CLIP', externalId: slug, url: `https://clips.twitch.tv/${slug}` };
    }
    return null;
  }
  if (h === 'twitch.tv') {
    if (parts[0] === 'videos' && parts[1] && DIGITS.test(parts[1])) {
      return {
        provider: 'TWITCH_VOD',
        externalId: parts[1],
        url: `https://www.twitch.tv/videos/${parts[1]}`,
      };
    }
    if (parts[1] === 'clip' && parts[2] && TWITCH_CLIP.test(parts[2])) {
      return {
        provider: 'TWITCH_CLIP',
        externalId: parts[2],
        url: `https://clips.twitch.tv/${parts[2]}`,
      };
    }
    return null;
  }

  // Streamable: streamable.com/<id> (ou /e/<id>, /o/<id>)
  if (h === 'streamable.com') {
    const id = ['e', 'o'].includes(parts[0] ?? '') ? parts[1] : parts[0];
    if (id && STREAMABLE_ID.test(id)) {
      return { provider: 'STREAMABLE', externalId: id, url: `https://streamable.com/${id}` };
    }
    return null;
  }

  return null;
}

/**
 * Endereço do player para o iframe. A Twitch exige `parent` com o domínio da
 * página onde o player aparece.
 */
export function videoEmbedSrc(
  video: { provider: VideoProvider; externalId: string },
  parentHost: string,
): string {
  const id = encodeURIComponent(video.externalId);
  switch (video.provider) {
    case 'YOUTUBE':
      return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    case 'TWITCH_CLIP':
      return `https://clips.twitch.tv/embed?clip=${id}&parent=${encodeURIComponent(parentHost)}&autoplay=true`;
    case 'TWITCH_VOD':
      return `https://player.twitch.tv/?video=${id}&parent=${encodeURIComponent(parentHost)}&autoplay=true`;
    case 'STREAMABLE':
      return `https://streamable.com/e/${id}?autoplay=1`;
  }
}

/** Domínios que o iframe pode carregar (usado na Content-Security-Policy do site). */
export const VIDEO_FRAME_ORIGINS = [
  'https://www.youtube-nocookie.com',
  'https://clips.twitch.tv',
  'https://player.twitch.tv',
  'https://streamable.com',
] as const;

// ─────────── Imagens ───────────

export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const IMAGE_ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const MAX_IMAGES_PER_POST = 4;
