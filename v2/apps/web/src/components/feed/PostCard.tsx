import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  POST_CATEGORIES,
  POST_CATEGORY_LABELS,
  POST_MAX_LENGTH,
  VIDEO_PROVIDER_LABELS,
  videoEmbedSrc,
  type ImageDto,
  type PostCategory,
  type PostDto,
  type VideoDto,
} from '@camprl/shared';
import { feedApi } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';
import { timeAgo } from '../../lib/time';
import { ReportButton } from '../moderation';
import { CategoryChip, RichText } from '../social';
import { Avatar, Button } from '../ui';
import { Comments } from './Comments';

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

/** Curtir com resposta imediata na tela; o servidor confirma o número final. */
function useLike(post: PostDto) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [state, setState] = useState({ liked: post.viewer.liked, count: post.likeCount });
  const [synced, setSynced] = useState(post);
  const [busy, setBusy] = useState(false);
  if (post !== synced) {
    // Post recarregado do servidor: passa a valer o que veio de lá.
    setSynced(post);
    setState({ liked: post.viewer.liked, count: post.likeCount });
  }

  async function toggle() {
    if (!me) {
      navigate(`/entrar?voltar=${encodeURIComponent(pathname)}`);
      return;
    }
    if (busy) return;
    const previous = state;
    const liked = !state.liked;
    setState({ liked, count: state.count + (liked ? 1 : -1) });
    setBusy(true);
    try {
      const r = await feedApi.like(post.id, liked);
      setState({ liked: r.liked, count: r.likeCount });
    } catch {
      setState(previous);
    } finally {
      setBusy(false);
    }
  }
  return { ...state, toggle };
}

export function PostCard({
  post,
  showComments = false,
}: {
  post: PostDto;
  showComments?: boolean;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [draftCategory, setDraftCategory] = useState<PostCategory>(post.category);
  const [commentsOpen, setCommentsOpen] = useState(showComments);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [serverCount, setServerCount] = useState(post.commentCount);
  if (post.commentCount !== serverCount) {
    setServerCount(post.commentCount);
    setCommentCount(post.commentCount);
  }
  const like = useLike(post);
  const { data: me } = useMe();
  const isOwn = !!me && !!post.author && post.author.id === me.id;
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
          {post.type === 'TOURNAMENT' ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-gold">
              Campeonatos
            </p>
          ) : (
            post.category !== 'GENERAL' && (
              <div className="mt-1">
                <CategoryChip category={post.category} />
              </div>
            )
          )}
        </div>
        {!editing && (
          <div className="flex gap-1">
            {!isOwn && (
              <ReportButton
                targetType="POST"
                targetId={post.id}
                className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-800 hover:text-slate-200"
              />
            )}
            {post.viewer.canEdit && (
              <button
                className="rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
                onClick={() => {
                  setDraft(post.body);
                  setDraftCategory(post.category);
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
            <select
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value as PostCategory)}
              aria-label="Assunto"
              className="self-start rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-sm text-slate-100"
            >
              {POST_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {POST_CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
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
                    () => feedApi.update(post.id, { body: draft, category: draftCategory }),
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

      <footer className="mt-3 flex items-center gap-1 text-sm">
        <button
          onClick={like.toggle}
          aria-pressed={like.liked}
          aria-label={like.liked ? 'Descurtir' : 'Curtir'}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-slate-800 ${
            like.liked ? 'text-brand-orange' : 'text-slate-400 hover:text-white'
          }`}
        >
          <span aria-hidden="true" className={like.liked ? '' : 'grayscale'}>
            🔥
          </span>
          <span className="font-medium tabular-nums">{like.count > 0 ? like.count : 'Curtir'}</span>
        </button>
        <button
          onClick={() => setCommentsOpen((v) => !v)}
          aria-expanded={commentsOpen}
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <span aria-hidden="true">💬</span>
          <span className="font-medium tabular-nums">
            {commentCount > 0
              ? `${commentCount} ${commentCount === 1 ? 'comentário' : 'comentários'}`
              : 'Comentar'}
          </span>
        </button>
      </footer>
      {commentsOpen && (
        <div className="mt-2">
          <Comments
            postId={post.id}
            onCountChange={(d) => setCommentCount((n) => Math.max(0, n + d))}
          />
        </div>
      )}
    </article>
  );
}
