import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { COMMENT_MAX_LENGTH, type CommentDto } from '@camprl/shared';
import { feedApi } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';
import { timeAgo } from '../../lib/time';
import { ReportButton } from '../moderation';
import { RichText } from '../social';
import { Avatar, Button, Spinner } from '../ui';

function CommentForm({
  postId,
  parent,
  autoFocus,
  onDone,
}: {
  postId: string;
  parent?: CommentDto;
  autoFocus?: boolean;
  onDone: (created: CommentDto) => void;
}) {
  const { data: me } = useMe();
  // Ao responder, já começa marcando quem escreveu o comentário.
  const [body, setBody] = useState(parent?.author ? `@${parent.author.gamertag} ` : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { pathname } = useLocation();

  if (!me) {
    return (
      <p className="text-sm text-slate-400">
        <Link
          to={`/entrar?voltar=${encodeURIComponent(pathname)}`}
          className="font-semibold text-brand-blue hover:underline"
        >
          Entre
        </Link>{' '}
        para comentar.
      </p>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError('');
    try {
      const created = await feedApi.comment(postId, { body, parentId: parent?.id ?? null });
      setBody('');
      onDone(created);
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex items-start gap-2">
      <Avatar url={me.profile.avatarUrl} name={me.profile.gamertag} size={parent ? 28 : 32} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex gap-2">
          <input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={COMMENT_MAX_LENGTH}
            autoFocus={autoFocus}
            placeholder={
              parent ? 'Escreva uma resposta...' : 'Comente algo... use @ para marcar alguém'
            }
            aria-label={parent ? 'Sua resposta' : 'Seu comentário'}
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none"
          />
          <Button type="submit" loading={busy} disabled={!body.trim()} className="px-3 py-1.5">
            {parent ? 'Responder' : 'Enviar'}
          </Button>
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  onReply,
  onDelete,
  highlight,
}: {
  comment: CommentDto;
  onReply?: () => void;
  onDelete: () => void;
  highlight: boolean;
}) {
  const { data: me } = useMe();
  const [busy, setBusy] = useState(false);
  const small = !!comment.parentId;

  if (comment.deleted) {
    return <p className="py-1 text-xs italic text-slate-500">Comentário removido.</p>;
  }
  const author = comment.author;
  if (!author) return null;

  return (
    <div
      id={`c-${comment.id}`}
      className={`flex gap-2 rounded-lg transition-colors ${highlight ? 'bg-brand-blue/10 ring-1 ring-brand-blue/40' : ''}`}
    >
      <Link to={`/u/${author.gamertag}`} className="shrink-0">
        <Avatar url={author.avatarUrl} name={author.gamertag} size={small ? 28 : 32} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="rounded-lg bg-slate-800/60 px-3 py-2">
          <Link to={`/u/${author.gamertag}`} className="text-sm font-semibold hover:underline">
            {author.displayName ?? author.gamertag}
          </Link>
          <RichText text={comment.body} className="text-sm" />
        </div>
        <div className="mt-1 flex gap-3 px-1 text-xs text-slate-500">
          <span title={new Date(comment.createdAt).toLocaleString('pt-BR')}>
            {timeAgo(comment.createdAt)}
          </span>
          {me && onReply && (
            <button onClick={onReply} className="font-semibold hover:text-slate-200">
              Responder
            </button>
          )}
          {me && me.id !== author.id && (
            <ReportButton
              targetType="COMMENT"
              targetId={comment.id}
              className="font-semibold hover:text-slate-200"
            />
          )}
          {comment.viewer.canDelete && (
            <button
              disabled={busy}
              className="font-semibold hover:text-red-300"
              onClick={() => {
                if (!window.confirm('Apagar este comentário?')) return;
                setBusy(true);
                feedApi
                  .removeComment(comment.id)
                  .then(onDelete)
                  .catch((err) => window.alert(errorInfo(err).message))
                  .finally(() => setBusy(false));
              }}
            >
              Apagar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Conversa do post: comentários em ordem de chegada, com respostas de 1 nível. */
export function Comments({
  postId,
  onCountChange,
}: {
  postId: string;
  onCountChange: (delta: number) => void;
}) {
  const qc = useQueryClient();
  const { hash } = useLocation();
  const [replyTo, setReplyTo] = useState<CommentDto | null>(null);
  const queryKey = ['comments', postId];
  const { data, isPending, error, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey,
      queryFn: ({ pageParam }) => feedApi.comments(postId, pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (last) => last.nextCursor,
    });

  // Link de notificação (/p/:id#c-<comentário>): rola até o comentário e destaca.
  const target = hash.startsWith('#c-') ? hash.slice(3) : null;
  useEffect(() => {
    if (target && data) document.getElementById(`c-${target}`)?.scrollIntoView({ block: 'center' });
  }, [target, data]);

  const refresh = (delta: number) => {
    onCountChange(delta);
    void qc.invalidateQueries({ queryKey });
  };

  const comments = data?.pages.flatMap((p) => p.comments) ?? [];

  return (
    <div className="flex flex-col gap-3 border-t border-slate-800 pt-3">
      {isPending ? (
        <Spinner label="Carregando comentários..." />
      ) : error ? (
        <p className="text-sm text-red-400">{errorInfo(error).message}</p>
      ) : (
        <>
          {comments.length === 0 && (
            <p className="text-sm text-slate-500">Ninguém comentou ainda. Comece a resenha!</p>
          )}
          {comments.map((c) => (
            <div key={c.id} className="flex flex-col gap-2">
              <CommentItem
                comment={c}
                highlight={target === c.id}
                onReply={() => setReplyTo(c)}
                onDelete={() => refresh(-1)}
              />
              {(c.replies.length > 0 || replyTo?.id === c.id || replyTo?.parentId === c.id) && (
                <div className="ml-10 flex flex-col gap-2 border-l border-slate-800 pl-3">
                  {c.replies.map((r) => (
                    <CommentItem
                      key={r.id}
                      comment={r}
                      highlight={target === r.id}
                      onReply={() => setReplyTo(r)}
                      onDelete={() => refresh(-1)}
                    />
                  ))}
                  {replyTo && (replyTo.id === c.id || replyTo.parentId === c.id) && (
                    <CommentForm
                      key={replyTo.id}
                      postId={postId}
                      parent={replyTo}
                      autoFocus
                      onDone={() => {
                        setReplyTo(null);
                        refresh(1);
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
          {hasNextPage && (
            <Button
              variant="ghost"
              className="self-start px-2 py-1 text-xs"
              loading={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              Ver mais comentários
            </Button>
          )}
        </>
      )}
      <CommentForm postId={postId} onDone={() => refresh(1)} />
    </div>
  );
}
