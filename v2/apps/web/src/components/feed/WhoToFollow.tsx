import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { socialApi } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { UserRow } from '../social';

/** Sugestões por rank, plataforma, região e amigos em comum. */
export function WhoToFollow() {
  const { data: me } = useMe();
  const { data } = useQuery({
    queryKey: ['follows', 'suggestions'],
    queryFn: socialApi.suggestions,
    enabled: !!me,
    staleTime: 60_000,
  });
  if (!me || !data) return null;

  const incomplete = !me.profile.rlRank || !me.profile.platform;
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <h2 className="text-sm font-semibold">Quem seguir</h2>
      {data.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Você já segue todo mundo por aqui. 🚀</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {data.map((u) => (
            <li key={u.id}>
              <UserRow user={u} note={u.reason} compact />
            </li>
          ))}
        </ul>
      )}
      {incomplete && (
        <p className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-500">
          <Link to="/configuracoes" className="text-brand-blue hover:underline">
            Informe seu rank e plataforma
          </Link>{' '}
          para receber sugestões de quem joga no seu nível.
        </p>
      )}
    </section>
  );
}
