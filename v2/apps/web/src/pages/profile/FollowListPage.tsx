import { Link, NavLink, useParams } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { UserRow } from '../../components/social';
import { Button, Spinner } from '../../components/ui';
import { socialApi } from '../../lib/api';
import { errorInfo } from '../../lib/forms';

/** /u/:gamertag/seguidores e /u/:gamertag/seguindo */
export function FollowListPage({ kind }: { kind: 'followers' | 'following' }) {
  const { gamertag = '' } = useParams();
  const { data, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ['follows', kind, gamertag.toLowerCase()],
      queryFn: ({ pageParam }) => socialApi.follows(gamertag, kind, pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (last) => last.nextCursor,
    });

  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex-1 border-b-2 px-4 py-2.5 text-center text-sm font-semibold ${
      isActive
        ? 'border-brand-blue text-white'
        : 'border-transparent text-slate-400 hover:text-slate-200'
    }`;
  const users = data?.pages.flatMap((p) => p.users) ?? [];

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-10">
      <Link to={`/u/${gamertag}`} className="text-sm text-slate-400 hover:text-white">
        ← @{gamertag}
      </Link>
      <nav className="flex border-b border-slate-800">
        <NavLink to={`/u/${gamertag}/seguidores`} className={tab}>
          Seguidores
        </NavLink>
        <NavLink to={`/u/${gamertag}/seguindo`} className={tab}>
          Seguindo
        </NavLink>
      </nav>
      {isPending ? (
        <Spinner />
      ) : error ? (
        <p className="py-12 text-center text-slate-400">{errorInfo(error).message}</p>
      ) : users.length === 0 ? (
        <p className="py-12 text-center text-slate-500">
          {kind === 'followers' ? 'Ninguém segue ainda.' : 'Ainda não segue ninguém.'}
        </p>
      ) : (
        <ul className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          {users.map((u) => (
            <li key={u.id}>
              <UserRow user={u} />
            </li>
          ))}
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
