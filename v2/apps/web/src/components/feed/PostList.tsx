import { useEffect, useRef } from 'react';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import type { FeedPage } from '@camprl/shared';
import { errorInfo } from '../../lib/forms';
import { Alert, Button, Spinner } from '../ui';
import { PostCard } from './PostCard';

/** Lista com rolagem infinita: carrega a próxima página ao chegar perto do fim. */
export function PostList({
  queryKey,
  fetchPage,
  empty,
}: {
  queryKey: QueryKey;
  fetchPage: (cursor: string | null) => Promise<FeedPage>;
  empty: string;
}) {
  const { data, error, isPending, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey,
      queryFn: ({ pageParam }) => fetchPage(pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (last) => last.nextCursor,
    });
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (isPending) return <Spinner />;
  if (error) return <Alert>{errorInfo(error).message}</Alert>;

  const posts = data.pages.flatMap((p) => p.posts);
  if (posts.length === 0) return <p className="py-12 text-center text-slate-500">{empty}</p>;

  return (
    <div className="flex flex-col gap-4">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
      <div ref={sentinel} />
      {hasNextPage ? (
        <Button
          variant="secondary"
          className="self-center"
          loading={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          Carregar mais
        </Button>
      ) : (
        <p className="py-4 text-center text-xs text-slate-500">Você chegou ao fim. 🚀</p>
      )}
    </div>
  );
}
