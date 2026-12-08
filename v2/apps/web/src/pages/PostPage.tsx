import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PostCard } from '../components/feed/PostCard';
import { Spinner } from '../components/ui';
import { ApiError, feedApi } from '../lib/api';

/** Post individual (link para compartilhar), já com os comentários abertos. */
export function PostPage() {
  const { id = '' } = useParams();
  const { data, isPending, error } = useQuery({
    queryKey: ['post', id],
    queryFn: () => feedApi.post(id),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
  });

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-10">
      <Link to="/feed" className="text-sm text-slate-400 hover:text-white">
        ← Feed
      </Link>
      {isPending ? (
        <Spinner />
      ) : error || !data ? (
        <p className="py-12 text-center text-slate-400">Este post não existe ou foi apagado.</p>
      ) : (
        <PostCard post={data} showComments />
      )}
    </div>
  );
}
