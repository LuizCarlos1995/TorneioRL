import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { hasRoleAtLeast } from '../../lib/roles';
import { Alert, Button, Spinner } from '../../components/ui';
import { api, type TournamentFilter } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';
import { StatusBadge, formatDateTime, tournamentMeta } from './common';

const TABS: { key: TournamentFilter; label: string }[] = [
  { key: 'ativos', label: 'Abertos e em andamento' },
  { key: 'encerrados', label: 'Encerrados' },
];

export function TournamentsPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const filter: TournamentFilter = params.get('aba') === 'encerrados' ? 'encerrados' : 'ativos';
  const { data, isPending, error } = useQuery({
    queryKey: ['tournaments', filter],
    queryFn: () => api.tournaments(filter),
  });

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Campeonatos</h1>
          <p className="mt-1 text-sm text-slate-400">
            Inscreva-se, faça o check-in e informe seus resultados.
          </p>
        </div>
        {me && hasRoleAtLeast(me.role, 'MODERATOR') && (
          <Link to="/campeonatos/novo">
            <Button>Criar campeonato</Button>
          </Link>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-800" role="tablist">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            aria-selected={filter === tab.key}
            onClick={() => setParams(tab.key === 'ativos' ? {} : { aba: tab.key })}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              filter === tab.key
                ? 'border-brand-blue text-white'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <Alert>{errorInfo(error).message}</Alert>}
      {isPending ? (
        <Spinner />
      ) : data?.tournaments.length === 0 ? (
        <p className="py-12 text-center text-slate-500">
          {filter === 'ativos'
            ? 'Nenhum campeonato aberto no momento.'
            : 'Nenhum campeonato encerrado ainda.'}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data?.tournaments.map((t) => (
            <li key={t.id}>
              <Link
                to={`/campeonatos/${t.id}`}
                className="flex h-full flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-slate-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{t.name}</h2>
                  <StatusBadge status={t.status} />
                </div>
                <p className="text-sm text-slate-400">{tournamentMeta(t)}</p>
                <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  {t.startsAt && <span>📅 {formatDateTime(t.startsAt)}</span>}
                  {t.organizer && <span>Organização: {t.organizer.gamertag}</span>}
                  {t.season && <span>{t.season.name}</span>}
                </div>
                {t.champion && (
                  <p className="text-sm font-semibold text-brand-gold">🏆 {t.champion}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
