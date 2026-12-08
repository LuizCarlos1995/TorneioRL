import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bracket } from '../../components/Bracket';
import { Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { tournamentMeta } from './common';

/**
 * Chave em tela cheia, sem menus, para capturar na live (ex.: fonte de navegador no OBS).
 * Atualiza sozinha a cada 5 segundos.
 */
export function BracketLivePage() {
  const { id = '' } = useParams();
  const { data: t, isPending } = useQuery({
    queryKey: ['tournament', id, 'live'],
    queryFn: () => api.tournament(id),
    refetchInterval: 5_000,
  });

  if (isPending) return <Spinner />;
  if (!t) return <p className="p-10 text-center text-slate-400">Campeonato não encontrado.</p>;

  return (
    <div className="min-h-screen p-8">
      <header className="mb-8 text-center">
        <p className="text-sm font-bold uppercase tracking-[0.3em] text-slate-500">
          Camp <span className="text-brand-blue">Rocket</span>{' '}
          <span className="text-brand-orange">League</span>
        </p>
        <h1 className="mt-2 text-4xl font-extrabold">{t.name}</h1>
        <p className="mt-1 text-slate-400">{tournamentMeta(t)}</p>
      </header>
      {t.bracketSize ? (
        <div className="flex justify-center">
          <Bracket tournament={{ ...t, viewer: { ...t.viewer, teamId: null } }} live />
        </div>
      ) : (
        <p className="text-center text-xl text-slate-400">
          A chave aparece aqui assim que o sorteio for feito. Inscritos: {t.teamsCount}/{t.maxTeams}
        </p>
      )}
    </div>
  );
}
