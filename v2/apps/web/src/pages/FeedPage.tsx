import { Link } from 'react-router-dom';
import { Composer } from '../components/feed/Composer';
import { PostList } from '../components/feed/PostList';
import { feedApi } from '../lib/api';
import { useMe } from '../lib/auth';

export function FeedPage() {
  const { data: me } = useMe();
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Feed da comunidade</h1>
        <p className="mt-1 text-sm text-slate-400">
          Clipes, lances, prints e novidades dos campeonatos.
        </p>
      </div>
      {me ? (
        <Composer />
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-sm text-slate-300">
          <Link to="/entrar?voltar=/feed" className="font-semibold text-brand-blue hover:underline">
            Entre
          </Link>{' '}
          ou{' '}
          <Link to="/cadastro" className="font-semibold text-brand-blue hover:underline">
            crie sua conta
          </Link>{' '}
          para postar.
        </div>
      )}
      <PostList
        queryKey={['feed']}
        fetchPage={(cursor) => feedApi.feed(cursor)}
        empty="Nada por aqui ainda. Que tal ser o primeiro a postar?"
      />
    </div>
  );
}
