import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { RANKING_POINTS, formatPoints } from '@camprl/shared';
import { Alert, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { errorInfo } from '../lib/forms';

const MEDALS = ['🥇', '🥈', '🥉'];

export function RankingPage() {
  const [params, setParams] = useSearchParams();
  const seasonParam = params.get('temporada') ?? undefined;
  const { data: seasons } = useQuery({ queryKey: ['seasons'], queryFn: api.seasons });
  const { data, isPending, error } = useQuery({
    queryKey: ['ranking', seasonParam ?? 'atual'],
    queryFn: () => api.ranking(seasonParam),
  });

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Ranking</h1>
          <p className="mt-1 text-sm text-slate-400">
            {formatPoints(RANKING_POINTS.participation)} ponto por campeonato, +
            {formatPoints(RANKING_POINTS.semifinal)} semifinal, +
            {formatPoints(RANKING_POINTS.finalist)} final e +{formatPoints(RANKING_POINTS.champion)}{' '}
            título.
          </p>
        </div>
        {seasons && seasons.seasons.length > 0 && (
          <label className="flex items-center gap-2 text-sm text-slate-300">
            Temporada
            <select
              value={data?.season?.id ?? ''}
              onChange={(e) => setParams({ temporada: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5"
            >
              {seasons.seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.isActive ? ' (atual)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && <Alert>{errorInfo(error).message}</Alert>}
      {isPending ? (
        <Spinner />
      ) : !data?.season ? (
        <p className="py-12 text-center text-slate-500">Nenhuma temporada criada ainda.</p>
      ) : data.rows.length === 0 ? (
        <p className="py-12 text-center text-slate-500">
          Ninguém pontuou na {data.season.name} ainda.{' '}
          <Link to="/campeonatos" className="text-brand-blue hover:underline">
            Ver campeonatos
          </Link>
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase text-slate-400">
              <tr>
                <th className="w-16 px-4 py-3 text-center">#</th>
                <th className="px-4 py-3">Jogador</th>
                <th className="px-4 py-3 text-right">Campeonatos</th>
                <th className="px-4 py-3 text-right">Pontos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {data.rows.map((row) => (
                <tr key={`${row.position}-${row.name}`} className="bg-slate-950">
                  <td className="px-4 py-3 text-center font-semibold text-slate-400">
                    {MEDALS[row.position - 1] ?? row.position}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {row.gamertag ? (
                      <Link to={`/u/${row.gamertag}`} className="hover:text-brand-blue">
                        {row.name}
                      </Link>
                    ) : (
                      row.name
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-400">
                    {row.tournaments}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-brand-gold">
                    {formatPoints(row.points)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
