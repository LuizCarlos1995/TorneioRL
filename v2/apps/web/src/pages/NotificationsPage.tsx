import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationDto } from '@camprl/shared';
import { Avatar, Button, Spinner } from '../components/ui';
import { notificationsApi } from '../lib/api';
import { errorInfo } from '../lib/forms';
import { timeAgo } from '../lib/time';

const ICONS: Record<NotificationDto['type'], string> = {
  POST_LIKE: '🔥',
  POST_COMMENT: '💬',
  COMMENT_REPLY: '↩️',
  FOLLOW: '➕',
  MENTION: '@',
  CONTENT_REMOVED: '🛡️',
  REPORT_RESOLVED: '🛡️',
};

function describe(n: NotificationDto): { text: ReactNode; quote: string | null; href: string } {
  // Avisos da moderação não têm autor visível.
  if (!n.actor) {
    return {
      text: <strong className="text-white">Moderação do Camp RL</strong>,
      quote: n.message,
      href: n.post ? `/p/${n.post.id}` : '/termos',
    };
  }
  const actor = n.actor;
  const who = actor.displayName ?? actor.gamertag;
  const name = <strong className="text-white">{who}</strong>;
  const postHref = n.post ? `/p/${n.post.id}` : `/u/${actor.gamertag}`;
  const commentHref = n.comment ? `${postHref}#c-${n.comment.id}` : postHref;
  switch (n.type) {
    case 'POST_LIKE':
      return { text: <>{name} curtiu seu post</>, quote: n.post?.excerpt ?? null, href: postHref };
    case 'POST_COMMENT':
      return {
        text: <>{name} comentou no seu post</>,
        quote: n.comment?.excerpt ?? null,
        href: commentHref,
      };
    case 'COMMENT_REPLY':
      return {
        text: <>{name} respondeu seu comentário</>,
        quote: n.comment?.excerpt ?? null,
        href: commentHref,
      };
    case 'FOLLOW':
      return {
        text: <>{name} começou a seguir você</>,
        quote: null,
        href: `/u/${actor.gamertag}`,
      };
    case 'MENTION':
      return {
        text: (
          <>
            {name} mencionou você {n.comment ? 'num comentário' : 'num post'}
          </>
        ),
        quote: n.comment?.excerpt ?? n.post?.excerpt ?? null,
        href: commentHref,
      };
    case 'CONTENT_REMOVED':
    case 'REPORT_RESOLVED':
      // Normalmente sem autor (tratado acima); por garantia, mostra só a mensagem.
      return { text: <>Moderação do Camp RL</>, quote: n.message, href: postHref };
  }
}

export function NotificationsPage() {
  const qc = useQueryClient();
  const { data, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ['notifications'],
      queryFn: ({ pageParam }) => notificationsApi.list(pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (last) => last.nextCursor,
    });

  // Abriu a página = viu tudo. A lista mantém o destaque das novas até sair dela.
  const marked = useRef(false);
  useEffect(() => {
    if (!data || marked.current) return;
    marked.current = true;
    if (data.pages[0]?.notifications.some((n) => !n.read)) {
      void notificationsApi
        .markRead()
        .then(() => qc.setQueryData(['notifications', 'unread'], { unread: 0 }));
    }
  }, [data, qc]);

  const items = data?.pages.flatMap((p) => p.notifications) ?? [];

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Notificações</h1>
      {isPending ? (
        <Spinner />
      ) : error ? (
        <p className="text-red-400">{errorInfo(error).message}</p>
      ) : items.length === 0 ? (
        <p className="py-12 text-center text-slate-500">
          Nada por aqui ainda. Poste, comente e siga a galera para movimentar!
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-slate-800">
          {items.map((n) => {
            const { text, quote, href } = describe(n);
            return (
              <li key={n.id} className="border-b border-slate-800 last:border-0">
                <Link
                  to={href}
                  className={`flex gap-3 px-4 py-3 transition hover:bg-slate-800/60 ${
                    n.read ? 'bg-slate-900/40' : 'bg-brand-blue/10'
                  }`}
                >
                  <div className="relative shrink-0">
                    {n.actor ? (
                      <Avatar url={n.actor.avatarUrl} name={n.actor.gamertag} size={40} />
                    ) : (
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-800 text-lg">
                        🛡️
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-brand-blue ring-2 ring-slate-950"
                    >
                      {ICONS[n.type]}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1 text-sm text-slate-300">
                    <p>
                      {text}
                      <span className="text-slate-500"> · {timeAgo(n.createdAt)}</span>
                    </p>
                    {quote &&
                      (n.actor ? (
                        <p className="mt-0.5 truncate text-slate-500">“{quote}”</p>
                      ) : (
                        <p className="mt-0.5 text-slate-300">{quote}</p>
                      ))}
                  </div>
                  {!n.read && (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand-blue">
                      <span className="sr-only">Nova</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {hasNextPage && (
        <Button
          variant="secondary"
          className="self-center"
          loading={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          Carregar mais
        </Button>
      )}
    </div>
  );
}
