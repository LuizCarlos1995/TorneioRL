import { formatDateTime } from '../../lib/time';
import { useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  IMAGE_ACCEPT,
  IMAGE_MAX_BYTES,
  MAX_IMAGES_PER_POST,
  POST_CATEGORIES,
  POST_CATEGORY_HINTS,
  POST_CATEGORY_LABELS,
  POST_MAX_LENGTH,
  VIDEO_PROVIDER_LABELS,
  createPostSchema,
  parseVideoUrl,
  type PostCategory,
} from '@camprl/shared';
import { feedApi } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo, validate } from '../../lib/forms';
import { CATEGORY_ICONS } from '../social';
import { Avatar, Button } from '../ui';

const PLACEHOLDERS: Record<PostCategory, string> = {
  GENERAL: 'Mandou um aéreo absurdo? Conta pra galera...',
  PLAY: 'Conta o lance e cole o link do clipe 🎬',
  LFG: 'Ex.: Diamante 2 procurando dupla pra 2v2 à noite, jogo de goleiro. Steam.',
  TIP: 'Compartilhe uma dica: rotação, mecânica, câmera...',
  SETUP: 'Mostra o carro, o decalque ou o setup 🚗',
};

interface Pending {
  key: string;
  preview: string;
  id?: string;
  error?: string;
}

export function Composer() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<PostCategory>('GENERAL');
  const [images, setImages] = useState<Pending[]>([]);
  const [showVideo, setShowVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!me) return null;
  if (me.suspension) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
        Sua conta está suspensa até {formatDateTime(me.suspension.until)}. Você pode ler o feed, mas
        não postar.
      </div>
    );
  }
  const video = videoUrl.trim() ? parseVideoUrl(videoUrl) : null;
  const uploading = images.some((i) => !i.id && !i.error);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const room = MAX_IMAGES_PER_POST - images.length;
    for (const file of Array.from(files).slice(0, room)) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      const item: Pending = { key, preview: URL.createObjectURL(file) };
      if (!(IMAGE_ACCEPT as readonly string[]).includes(file.type)) {
        item.error = 'Formato não suportado';
      } else if (file.size > IMAGE_MAX_BYTES) {
        item.error = 'Maior que 8 MB';
      }
      setImages((list) => [...list, item]);
      if (item.error) continue;
      feedApi
        .uploadImage(file)
        .then((img) =>
          setImages((list) => list.map((i) => (i.key === key ? { ...i, id: img.id } : i))),
        )
        .catch((err) =>
          setImages((list) =>
            list.map((i) => (i.key === key ? { ...i, error: errorInfo(err).message } : i)),
          ),
        );
    }
  }

  function removeImage(key: string) {
    setImages((list) => {
      const item = list.find((i) => i.key === key);
      if (item) URL.revokeObjectURL(item.preview);
      return list.filter((i) => i.key !== key);
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const payload = {
      category,
      body,
      imageIds: images.flatMap((i) => (i.id ? [i.id] : [])),
      videoUrl: showVideo && videoUrl.trim() ? videoUrl.trim() : null,
    };
    const { data, fields } = validate(createPostSchema, payload);
    if (!data) {
      setError(Object.values(fields).flat()[0] ?? 'Confira o post.');
      return;
    }
    setBusy(true);
    try {
      await feedApi.create(payload);
      images.forEach((i) => URL.revokeObjectURL(i.preview));
      setBody('');
      setCategory('GENERAL');
      setImages([]);
      setVideoUrl('');
      setShowVideo(false);
      void qc.invalidateQueries({ queryKey: ['feed'] });
      void qc.invalidateQueries({ queryKey: ['user-posts'] });
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5"
    >
      <div className="flex gap-3">
        <Avatar url={me.profile.avatarUrl} name={me.profile.gamertag} size={40} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div role="radiogroup" aria-label="Assunto do post" className="flex flex-wrap gap-1.5">
            {POST_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                title={POST_CATEGORY_HINTS[c]}
                onClick={() => setCategory(c)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  category === c
                    ? 'border-brand-blue bg-brand-blue/20 text-white'
                    : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                }`}
              >
                <span aria-hidden="true">{CATEGORY_ICONS[c]}</span> {POST_CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={POST_MAX_LENGTH}
            rows={3}
            placeholder={PLACEHOLDERS[category]}
            aria-label="Texto do post"
            className="w-full resize-y rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/40"
          />

          {images.length > 0 && (
            <ul className="grid grid-cols-4 gap-2">
              {images.map((img) => (
                <li
                  key={img.key}
                  className="relative aspect-square overflow-hidden rounded-lg bg-slate-800"
                >
                  <img
                    src={img.preview}
                    alt=""
                    className={`h-full w-full object-cover ${img.id ? '' : 'opacity-50'}`}
                  />
                  {!img.id && !img.error && (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    </span>
                  )}
                  {img.error && (
                    <span className="absolute inset-x-0 bottom-0 bg-red-600/90 px-1 py-0.5 text-center text-[10px] text-white">
                      {img.error}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeImage(img.key)}
                    className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/70 text-xs text-white hover:bg-black"
                    aria-label="Remover imagem"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}

          {showVideo && (
            <div className="flex flex-col gap-1">
              <input
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="Cole o link do YouTube, Twitch ou Streamable"
                aria-label="Link do vídeo"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none"
              />
              {videoUrl.trim() && (
                <p className={`text-xs ${video ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {video
                    ? `✓ Vídeo do ${VIDEO_PROVIDER_LABELS[video.provider]} reconhecido`
                    : 'Link não reconhecido. Aceitamos YouTube, Twitch (clipes e vídeos) e Streamable.'}
                </p>
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-400">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1">
              <input
                ref={fileInput}
                type="file"
                accept={IMAGE_ACCEPT.join(',')}
                multiple
                hidden
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <Button
                type="button"
                variant="ghost"
                disabled={showVideo || images.length >= MAX_IMAGES_PER_POST}
                onClick={() => fileInput.current?.click()}
              >
                📷 Imagens
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={images.length > 0}
                onClick={() => {
                  setShowVideo((v) => !v);
                  setVideoUrl('');
                }}
              >
                🎬 {showVideo ? 'Remover vídeo' : 'Vídeo'}
              </Button>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500">
                {body.length}/{POST_MAX_LENGTH}
              </span>
              <Button type="submit" loading={busy} disabled={uploading}>
                Publicar
              </Button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
