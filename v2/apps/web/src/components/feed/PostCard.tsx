import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  POST_MAX_LENGTH,
  VIDEO_PROVIDER_LABELS,
  videoEmbedSrc,
  type ImageDto,
  type PostDto,
  type VideoDto,
} from '@camprl/shared';
import { feedApi } from '../../lib/api';
import { errorInfo } from '../../lib/forms';
import { timeAgo } from '../../lib/time';
import { Avatar, Button } from '../ui';

const URL_RE = /(https?:\/\/[^\s<>"]+)/g;

/** Texto puro com links clicáveis (o React escapa todo o resto). */
function RichText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <p className="whitespace-pre-line break-words text-slate-200">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            className="text-brand-blue hover:underline"
          >
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

/**
 * O player do provedor só carrega depois do clique: a página fica leve e
 * nenhum cookie de terceiro é criado sem a pessoa querer ver o vídeo.
 */
export function VideoEmbed({ video }: { video: VideoDto }) {
  const [playing, setPlaying] = useState(false);
  const label = VIDEO_PROVIDER_LABELS[video.provider];

  if (playing) {
    return (
      <div className="aspect-video overflow-hidden rounded-lg bg-black">
        <iframe
          src={videoEmbedSrc(video, window.location.hostname)}
          title={video.title ?? `Vídeo do ${label}`}
          className="h-full w-full"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className="group relative block aspect-video w-full overflow-hidden rounded-lg bg-gradient-to-br from-slate-800 to-slate-900 text-left"
      aria-label={`Assistir: ${video.title ?? `vídeo do ${label}`}`}
    >
      {video.thumbnailUrl && (
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-80 transition group-hover:opacity-100"
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/70 text-3xl text-white transition group-hover:scale-110">
          ▶
        </span>
      </span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-4 pb-3 pt-8">
        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-300">
          {label}
        </span>
        {video.title && (
          <span className="block truncate font-medium text-white">{video.title}</span>
        )}
      </span>
    </button>
  );
}

function ImageGrid({ images }: { images: ImageDto[] }) {
  if (images.length === 1) {
    const img = images[0] as ImageDto;
    return (
      <a href={img.url} target="_blank" rel="noopener noreferrer">
        <img
          src={img.url}
          alt=""
          width={img.width}
          height={img.height}
          loading="lazy"
          className="max-h-[32rem] w-full rounded-lg object-contain bg-slate-950"
        />
      </a>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-1 overflow-hidden rounded-lg">
      {images.map((img) => (
        <a key={img.id} href={img.url} target="_blank" rel="noopener noreferrer">
          <img src={img.url} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        </a>
      ))}
    </div>
  );
}

export function PostCard({ post }: { post: PostDto }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['feed'] });
    void qc.invalidateQueries({ queryKey: ['user-posts'] });
    void qc.invalidateQueries({ queryKey: ['post', post.id] });
  };

  async function act(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await fn();
      after?.();
      refresh();
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  const author = post.author;
  let header: ReactNode = <span className="font-semibold">Camp RL</span>;
  if (author) {
    header = (
      <Link to={`/u/${author.gamertag}`} className="font-semibold hover:underline">
        {author.displayName ?? author.gamertag}
      </Link>
    );
  }

  return (
    <article
      className={`rounded-xl border bg-slate-900/60 p-4 sm:p-5 ${
        post.type === 'TOURNAMENT' ? 'border-brand-gold/30' : 'border-slate-800'
      }`}
    >
      <header className="flex items-start gap-3">
        {author ? (
          <Link to={`/u/${author.gamertag}`} className="shrink-0">
            <Avatar url={author.avatarUrl} name={author.gamertag} size={40} />
          </Link>
        ) : (
          <Avatar url={null} name="RL" size={40} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            {header}
            {author && <span className="text-slate-500">@{author.gamertag}</span>}
            <span className="text-slate-500">·</span>
            <Link
              to={`/p/${post.id}`}
              className="text-slate-500 hover:underline"
              title={new Date(post.createdAt).toLocaleString('pt-BR')}
            >
              {timeAgo(post.createdAt)}
            </Link>
            {post.editedAt && <span className="text-xs text-slate-500">(editado)</span>}
          </div>
          {post.type === 'TOURNAMENT' && (
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-gold">
              Campeonatos
            </p>
          )}
        </div>
        {(post.viewer.canEdit || post.viewer.canDelete) && !editing && (
          <div className="flex gap-1">
            {post.viewer.canEdit && (
              <button
                className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => {
                  setDraft(post.body);
                  setEditing(true);
                }}
              >
                Editar
              </button>
            )}
            {post.viewer.canDelete && (
              <button
                className="rounded px-2 py-1 text-xs text-red-300 hover:bg-slate-800"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Apagar este post?')) void act(() => feedApi.remove(post.id));
                }}
              >
                Apagar
              </button>
            )}
          </div>
        )}
      </header>

      <div className="mt-3 flex flex-col gap-3">
        {editing ? (
          <div className="flex flex-col gap-2">
            <textarea
              value={draft}
              maxLength={POST_MAX_LENGTH}
              rows={3}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/40"
            />
            <div className="flex gap-2">
              <Button
                loading={busy}
                onClick={() =>
                  act(
                    () => feedApi.update(post.id, draft),
                    () => setEditing(false),
                  )
                }
              >
                Salvar
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          post.body && <RichText text={post.body} />
        )}
        {post.images.length > 0 && <ImageGrid images={post.images} />}
        {post.video && <VideoEmbed video={post.video} />}
        {post.tournament && (
          <Link
            to={`/campeonatos/${post.tournament.id}`}
            className="self-start rounded-lg border border-slate-700 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Ver campeonato: {post.tournament.name} →
          </Link>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>
    </article>
  );
}
