import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AUDIT_ACTION_LABELS, type AuditEntry } from '@camprl/shared';
import { Alert, Button, Spinner } from '../../components/ui';
import { moderationApi } from '../../lib/api';
import { errorInfo } from '../../lib/forms';

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Resumo legível dos detalhes (motivo, dias, papel...). */
function summary(e: AuditEntry) {
  const m = (e.metadata ?? {}) as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof m.reason === 'string') parts.push(`motivo: ${m.reason}`);
  if (typeof m.days === 'number') parts.push(`${m.days} dia(s)`);
  if (typeof m.from === 'string' && typeof m.to === 'string') parts.push(`${m.from} → ${m.to}`);
  if (typeof m.reports === 'number') parts.push(`${m.reports} denúncia(s)`);
  if (typeof m.note === 'string' && m.note) parts.push(`“${m.note}”`);
  return parts.join(' · ');
}

/** Registro de ações sensíveis (admin). */
export function AdminAuditPage() {
  const { data, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery({
      queryKey: ['audit'],
      queryFn: ({ pageParam }) => moderationApi.audit(pageParam),
      initialPageParam: null as string | null,
      getNextPageParam: (last) => last.nextCursor,
    });
  const entries = data?.pages.flatMap((p) => p.entries) ?? [];

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Auditoria</h1>
        <p className="mt-1 text-sm text-slate-400">
          Ações de moderação, administração e mudanças de resultado, da mais recente para a mais
          antiga. O registro não pode ser editado pelo painel.
        </p>
      </div>
      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert>{errorInfo(error).message}</Alert>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Quando</th>
                <th className="px-4 py-3">Quem</th>
                <th className="px-4 py-3">Ação</th>
                <th className="px-4 py-3">Alvo</th>
                <th className="px-4 py-3">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {entries.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Nenhum registro ainda.
                  </td>
                </tr>
              )}
              {entries.map((e) => (
                <tr key={e.id} className="bg-slate-950 align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-slate-400">
                    {dateFmt.format(new Date(e.createdAt))}
                  </td>
                  <td className="px-4 py-2">
                    {e.actor ? (
                      <Link to={`/u/${e.actor.gamertag}`} className="hover:text-brand-blue">
                        @{e.actor.gamertag}
                      </Link>
                    ) : (
                      <span className="text-slate-500">sistema</span>
                    )}
                  </td>
                  <td className="px-4 py-2">{AUDIT_ACTION_LABELS[e.action] ?? e.action}</td>
                  <td className="px-4 py-2 font-mono text-xs text-slate-400">
                    {e.targetType}:{e.targetId.slice(-8)}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-400">{summary(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
