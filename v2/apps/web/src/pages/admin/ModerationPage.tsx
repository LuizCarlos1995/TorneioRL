import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AUTO_HIDE_REPORTS, REPORT_REASON_LABELS, type ModerationItem } from '@camprl/shared';
import { SanctionDialog } from '../../components/moderation';
import { Alert, Avatar, Button, Spinner } from '../../components/ui';
import { moderationApi } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';
import { hasRoleAtLeast } from '../../lib/roles';
import { timeAgo } from '../../lib/time';

const TYPE_LABEL = { POST: 'Post', COMMENT: 'Comentário', USER: 'Perfil' } as const;

function ItemCard({ item, onChanged }: { item: ModerationItem; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'DISMISS' | 'REMOVE' | null>(null);
  const [error, setError] = useState('');
  const [sanction, setSanction] = useState(false);
  const open = item.status === 'OPEN';
  const author = item.author;

  async function resolve(action: 'DISMISS' | 'REMOVE') {
    setBusy(action);
    setError('');
    try {
      await moderationApi.resolve(item.targetType, item.targetId, { action, note: note || null });
      onChanged();
    } catch (err) {
      setError(errorInfo(err).message);
    } finally {
      setBusy(null);
    }
  }

  const link =
    item.targetType === 'USER'
      ? author && `/u/${author.gamertag}`
      : item.preview?.postId &&
        `/p/${item.preview.postId}${item.targetType === 'COMMENT' ? `#c-${item.targetId}` : ''}`;

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <header className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
          {TYPE_LABEL[item.targetType]}
        </span>
        <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-bold text-red-300">
          {item.total} {item.total === 1 ? 'denúncia' : 'denúncias'}
        </span>
        {item.preview?.hidden && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
            Escondido automaticamente
          </span>
        )}
        {item.preview?.removed && (
          <span className="rounded-full bg-slate-700 px-2 py-0.5 text-xs text-slate-300">
            Já removido
          </span>
        )}
        <span className="ml-auto text-xs text-slate-500">
          última {timeAgo(item.lastReportedAt)}
        </span>
      </header>

      {author ? (
        <div className="flex items-center gap-2 text-sm">
          <Avatar url={author.avatarUrl} name={author.gamertag} size={28} />
          <Link to={`/u/${author.gamertag}`} className="font-semibold hover:underline">
            @{author.gamertag}
          </Link>
          {author.status === 'BANNED' && <span className="text-xs text-red-400">banido</span>}
          {author.suspendedUntil && (
            <span className="text-xs text-amber-300">
              suspenso até {new Date(author.suspendedUntil).toLocaleDateString('pt-BR')}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm italic text-slate-500">Autor não encontrado (conta excluída).</p>
      )}

      {item.preview && (
        <blockquote className="whitespace-pre-line break-words rounded-lg border-l-4 border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-slate-200">
          {item.preview.text || (
            <span className="italic text-slate-500">
              {item.targetType === 'USER' ? 'Sem bio.' : 'Sem texto.'}
            </span>
          )}
          {(item.preview.imageCount > 0 || item.preview.hasVideo) && (
            <span className="mt-1 block text-xs text-slate-500">
              {item.preview.imageCount > 0 && `🖼️ ${item.preview.imageCount} imagem(ns) `}
              {item.preview.hasVideo && '🎬 vídeo'}
            </span>
          )}
        </blockquote>
      )}
      {link && (
        <Link to={link} className="self-start text-xs text-brand-blue hover:underline">
          Ver no contexto →
        </Link>
      )}

      <ul className="flex flex-wrap gap-1.5">
        {item.reports.map((r) => (
          <li
            key={r.reason}
            className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
          >
            {REPORT_REASON_LABELS[r.reason]} · {r.count}
          </li>
        ))}
      </ul>
      {item.details.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-slate-400">
          {item.details.map((d, i) => (
            <li key={i}>“{d}”</li>
          ))}
        </ul>
      )}

      {open ? (
        <div className="flex flex-col gap-2 border-t border-slate-800 pt-3">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Observação (opcional): vai para a auditoria e, ao remover, para o aviso ao autor"
            aria-label="Observação"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-blue focus:outline-none"
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              loading={busy === 'DISMISS'}
              disabled={!!busy}
              onClick={() => resolve('DISMISS')}
            >
              Manter (não viola)
            </Button>
            {item.targetType !== 'USER' && (
              <Button
                variant="danger"
                loading={busy === 'REMOVE'}
                disabled={!!busy}
                onClick={() => resolve('REMOVE')}
              >
                Remover {item.targetType === 'POST' ? 'post' : 'comentário'}
              </Button>
            )}
            {author && (
              <Button variant="ghost" onClick={() => setSanction(true)}>
                Suspender ou banir autor
              </Button>
            )}
          </div>
        </div>
      ) : (
        item.resolution && (
          <p className="border-t border-slate-800 pt-3 text-xs text-slate-400">
            {item.resolution.action === 'REMOVE' ? '🗑️ Removido' : '✅ Mantido'} por @
            {item.resolution.by} · {timeAgo(item.resolution.at)}
            {item.resolution.note && ` · “${item.resolution.note}”`}
          </p>
        )
      )}

      {sanction && author && (
        <SanctionDialog
          userId={author.id}
          gamertag={author.gamertag}
          current={{ banned: author.status === 'BANNED', suspendedUntil: author.suspendedUntil }}
          onClose={() => setSanction(false)}
          onDone={onChanged}
        />
      )}
    </article>
  );
}

export function ModerationPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') === 'resolvidas' ? 'resolvidas' : 'abertas';
  const isMod = !!me && hasRoleAtLeast(me.role, 'MODERATOR');
  const { data, isPending, error } = useQuery({
    queryKey: ['moderation', status],
    queryFn: () => moderationApi.queue(status),
    enabled: isMod,
  });
  if (!isMod) return <Navigate to="/" replace />;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['moderation'] });
  };
  const tab = (active: boolean) =>
    `flex-1 border-b-2 px-4 py-2.5 text-sm font-semibold ${
      active
        ? 'border-brand-blue text-white'
        : 'border-transparent text-slate-400 hover:text-slate-200'
    }`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-10">
      <div>
        <h1 className="text-2xl font-bold">Moderação</h1>
        <p className="mt-1 text-sm text-slate-400">
          Denúncias agrupadas por conteúdo, das mais denunciadas para as menos. Com{' '}
          {AUTO_HIDE_REPORTS} denúncias de pessoas diferentes, o conteúdo sai do ar até você
          decidir. Toda decisão fica na auditoria.
        </p>
      </div>
      <div role="tablist" className="flex border-b border-slate-800">
        <button
          role="tab"
          aria-selected={status === 'abertas'}
          className={tab(status === 'abertas')}
          onClick={() => setParams({}, { replace: true })}
        >
          Pendentes{data ? ` (${data.openCount})` : ''}
        </button>
        <button
          role="tab"
          aria-selected={status === 'resolvidas'}
          className={tab(status === 'resolvidas')}
          onClick={() => setParams({ status: 'resolvidas' }, { replace: true })}
        >
          Resolvidas
        </button>
      </div>
      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert>{errorInfo(error).message}</Alert>
      ) : data.items.length === 0 ? (
        <p className="py-12 text-center text-slate-500">
          {status === 'abertas' ? 'Nenhuma denúncia pendente. 🎉' : 'Nada resolvido ainda.'}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {data.items.map((item) => (
            <ItemCard key={item.key} item={item} onChanged={refresh} />
          ))}
        </div>
      )}
    </div>
  );
}
