import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MATCH_STATUS_LABELS,
  validateSeriesScore,
  winsNeeded,
  type MatchDto,
  type TournamentDetail,
} from '@camprl/shared';
import { Bracket } from '../../components/Bracket';
import { Alert, Avatar, Button, Card, Spinner, TextField } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { useMe } from '../../lib/auth';
import { errorInfo } from '../../lib/forms';
import { StatusBadge, formatDateTime, tournamentMeta } from './common';

type Run = (fn: () => Promise<TournamentDetail>, success?: string) => Promise<boolean>;

/** Executa uma ação, atualiza o campeonato em cache e devolve mensagens. */
function useTournamentAction(id: string) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const run: Run = async (fn, success) => {
    setBusy(true);
    setMsg(null);
    try {
      qc.setQueryData(['tournament', id], await fn());
      void qc.invalidateQueries({ queryKey: ['tournaments'] });
      if (success) setMsg({ kind: 'success', text: success });
      return true;
    } catch (err) {
      setMsg({ kind: 'error', text: errorInfo(err).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy, msg };
}

// ───────────────────────── Placar ─────────────────────────

function ScoreForm({
  t,
  match,
  submitLabel,
  onSubmit,
  busy,
}: {
  t: TournamentDetail;
  match: MatchDto;
  submitLabel: string;
  onSubmit: (score1: number, score2: number) => void;
  busy: boolean;
}) {
  const names = new Map(t.teams.map((team) => [team.id, team.name]));
  const max = winsNeeded(t.bestOf);
  const [s1, setS1] = useState(match.score1 ?? max);
  const [s2, setS2] = useState(match.score2 ?? 0);
  const error = validateSeriesScore(t.bestOf, s1, s2);

  const select = (value: number, set: (v: number) => void, label: string) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="truncate">{label}</span>
      <select
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1"
      >
        {Array.from({ length: max + 1 }, (_, i) => (
          <option key={i} value={i}>
            {i}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form
      className="flex flex-col gap-3 sm:max-w-xs"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!error) onSubmit(s1, s2);
      }}
    >
      {select(s1, setS1, names.get(match.team1Id ?? '') ?? 'Time 1')}
      {select(s2, setS2, names.get(match.team2Id ?? '') ?? 'Time 2')}
      <p className="text-xs text-slate-500">
        {error ?? `Placar da série em jogos vencidos (melhor de ${t.bestOf}).`}
      </p>
      <Button type="submit" loading={busy} disabled={!!error} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}

function MatchPanel({
  t,
  match,
  run,
  busy,
}: {
  t: TournamentDetail;
  match: MatchDto;
  run: Run;
  busy: boolean;
}) {
  const names = new Map(t.teams.map((team) => [team.id, team.name]));
  const myTeam = t.viewer.teamId;
  const isPlayer = !!myTeam && (match.team1Id === myTeam || match.team2Id === myTeam);
  const reportedByMe = match.reportedByTeamId === myTeam;
  const playing = t.status === 'IN_PROGRESS';
  const reported = `${names.get(match.team1Id ?? '')} ${match.score1} x ${match.score2} ${names.get(match.team2Id ?? '')}`;
  const report = (s1: number, s2: number) =>
    run(() => api.reportScore(t.id, match.id, { score1: s1, score2: s2 }), 'Placar enviado.');

  const blocks: ReactNode[] = [];
  if (isPlayer && playing) {
    if (match.status === 'READY') {
      blocks.push(
        <div key="report">
          <p className="mb-3 text-sm text-slate-300">
            Terminou? Informe o placar; o adversário confirma.
          </p>
          <ScoreForm
            t={t}
            match={match}
            submitLabel="Enviar placar"
            onSubmit={report}
            busy={busy}
          />
        </div>,
      );
    } else if (match.status === 'REPORTED' && reportedByMe) {
      blocks.push(
        <p key="wait" className="text-sm text-amber-200">
          Você informou <strong>{reported}</strong>. Aguardando o adversário confirmar.
        </p>,
      );
    } else if (match.status === 'REPORTED') {
      blocks.push(
        <div key="answer" className="flex flex-col gap-3">
          <p className="text-sm text-amber-200">
            O adversário informou <strong>{reported}</strong>. Está certo?
          </p>
          <div className="flex gap-2">
            <Button
              loading={busy}
              onClick={() =>
                run(
                  () => api.tournamentAction(t.id, `/matches/${match.id}/confirm`),
                  'Resultado confirmado.',
                )
              }
            >
              Confirmar
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                run(
                  () => api.tournamentAction(t.id, `/matches/${match.id}/dispute`),
                  'Placar contestado: o organizador vai decidir.',
                )
              }
            >
              Contestar
            </Button>
          </div>
        </div>,
      );
    } else if (match.status === 'DISPUTED') {
      blocks.push(
        <p key="disputed" className="text-sm text-red-300">
          Placar em disputa ({reported}). O organizador vai decidir o resultado.
        </p>,
      );
    }
  }

  const canDecide =
    t.viewer.canManage &&
    (t.status === 'IN_PROGRESS' || t.status === 'FINISHED') &&
    !!match.team1Id &&
    !!match.team2Id &&
    match.status !== 'BYE';
  if (canDecide) {
    blocks.push(
      <div key="decide" className="rounded-lg border border-slate-800 p-4">
        <p className="mb-1 text-sm font-semibold">Organização: definir resultado</p>
        <p className="mb-3 text-xs text-slate-500">
          {match.status === 'COMPLETED'
            ? 'Corrigir um resultado limpa as partidas seguintes que dependiam dele e recalcula o ranking.'
            : 'Use para resolver disputas ou lançar o resultado direto.'}
        </p>
        <ScoreForm
          key={`${match.id}-${match.score1}-${match.score2}`}
          t={t}
          match={match}
          submitLabel="Salvar resultado"
          onSubmit={(s1, s2) =>
            run(() => api.setResult(t.id, match.id, { score1: s1, score2: s2 }), 'Resultado salvo.')
          }
          busy={busy}
        />
      </div>,
    );
  }

  return (
    <Card
      title={`${names.get(match.team1Id ?? '') ?? 'A definir'} x ${names.get(match.team2Id ?? '') ?? 'A definir'}`}
      description={MATCH_STATUS_LABELS[match.status]}
    >
      {blocks.length ? (
        <div className="flex flex-col gap-4">{blocks}</div>
      ) : (
        <p className="text-sm text-slate-500">
          {match.status === 'COMPLETED'
            ? `Resultado: ${reported}.`
            : 'Nenhuma ação disponível para você nesta partida.'}
        </p>
      )}
    </Card>
  );
}

// ───────────────────────── Inscrição ─────────────────────────

function RegistrationPanel({ t, run, busy }: { t: TournamentDetail; run: Run; busy: boolean }) {
  const { data: me } = useMe();
  const [teamName, setTeamName] = useState('');
  const [mates, setMates] = useState<string[]>(Array(t.teamSize - 1).fill(''));
  const myTeam = t.teams.find((team) => team.id === t.viewer.teamId);
  const open = t.status === 'REGISTRATION';

  if (t.status !== 'REGISTRATION' && t.status !== 'CHECK_IN') return null;

  if (!me) {
    return (
      <Card title="Inscrição">
        <p className="text-sm text-slate-300">
          <Link
            to={`/entrar?voltar=/campeonatos/${t.id}`}
            className="font-semibold text-brand-blue hover:underline"
          >
            Entre na sua conta
          </Link>{' '}
          para se inscrever.
        </p>
      </Card>
    );
  }

  if (myTeam) {
    const leave = () => {
      const text =
        t.teamSize === 1
          ? 'Cancelar sua inscrição?'
          : 'Sair cancela a inscrição do time inteiro. Continuar?';
      if (window.confirm(text)) {
        void run(() => api.tournamentAction(t.id, '/teams/mine', 'DELETE'), 'Inscrição cancelada.');
      }
    };
    return (
      <Card title="Sua inscrição">
        <div className="flex flex-col gap-3">
          <p className="text-sm text-slate-300">
            {t.teamSize === 1 ? (
              'Você está inscrito.'
            ) : (
              <>
                Você está no time <strong>{myTeam.name}</strong>.
              </>
            )}
          </p>
          {t.status === 'CHECK_IN' &&
            (myTeam.checkedIn ? (
              <Alert kind="success">Check-in feito. Agora é só aguardar o sorteio.</Alert>
            ) : (
              <div className="flex flex-col gap-2">
                <Alert kind="info">
                  O check-in está aberto: confirme presença ou fica de fora do sorteio.
                </Alert>
                <Button
                  loading={busy}
                  className="self-start"
                  onClick={() =>
                    run(() => api.tournamentAction(t.id, '/teams/mine/check-in'), 'Check-in feito!')
                  }
                >
                  Fazer check-in
                </Button>
              </div>
            ))}
          <Button variant="ghost" className="self-start" disabled={busy} onClick={leave}>
            Cancelar inscrição
          </Button>
        </div>
      </Card>
    );
  }

  if (!open) {
    return (
      <Card title="Inscrição">
        <p className="text-sm text-slate-400">As inscrições estão encerradas.</p>
      </Card>
    );
  }
  if (t.teamsCount >= t.maxTeams) {
    return (
      <Card title="Inscrição">
        <p className="text-sm text-slate-400">Todas as vagas foram preenchidas.</p>
      </Card>
    );
  }

  if (t.teamSize === 1) {
    return (
      <Card title="Inscrição" description={`Você entra como ${me.profile.gamertag}.`}>
        <Button
          loading={busy}
          onClick={() => run(() => api.registerTeam(t.id, {}), 'Inscrição feita! Boa sorte.')}
        >
          Inscrever-me
        </Button>
      </Card>
    );
  }

  return (
    <Card
      title="Inscrever time"
      description={`Você é o capitão. Informe a gamertag de ${t.teamSize - 1 === 1 ? 'seu companheiro' : 'seus companheiros'} (eles precisam ter conta).`}
    >
      <form
        className="flex flex-col gap-4 sm:max-w-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => api.registerTeam(t.id, { teamName, teammates: mates.map((m) => m.trim()) }),
            'Time inscrito! Boa sorte.',
          );
        }}
      >
        <TextField
          label="Nome do time"
          value={teamName}
          maxLength={32}
          onChange={(e) => setTeamName(e.target.value)}
        />
        {mates.map((value, i) => (
          <TextField
            key={i}
            label={`Companheiro ${i + 1} (gamertag)`}
            value={value}
            onChange={(e) => setMates(mates.map((m, j) => (j === i ? e.target.value : m)))}
          />
        ))}
        <Button type="submit" loading={busy} className="self-start">
          Inscrever time
        </Button>
      </form>
    </Card>
  );
}

// ───────────────────────── Organização ─────────────────────────

function OrganizerPanel({ t, run, busy }: { t: TournamentDetail; run: Run; busy: boolean }) {
  if (!t.viewer.canManage || t.status === 'FINISHED' || t.status === 'CANCELED') return null;
  const notCheckedIn = t.teams.filter((team) => !team.checkedIn).length;

  const start = () => {
    const warn =
      t.status === 'CHECK_IN' && notCheckedIn > 0
        ? `\n\n${notCheckedIn} inscrição(ões) sem check-in ficarão de fora.`
        : '';
    if (window.confirm(`Sortear a chave e iniciar o campeonato?${warn}`)) {
      void run(() => api.tournamentAction(t.id, '/start'), 'Chave sorteada. Bom campeonato!');
    }
  };
  const cancel = () => {
    if (window.confirm('Cancelar o campeonato? Isso não pode ser desfeito.')) {
      void run(() => api.tournamentAction(t.id, '/cancel'), 'Campeonato cancelado.');
    }
  };

  return (
    <Card title="Organização">
      <div className="flex flex-wrap gap-2">
        {t.status === 'REGISTRATION' && t.checkInRequired && (
          <Button
            loading={busy}
            onClick={() =>
              run(() => api.tournamentAction(t.id, '/check-in/open'), 'Check-in aberto.')
            }
          >
            Fechar inscrições e abrir check-in
          </Button>
        )}
        {(t.status === 'CHECK_IN' || (t.status === 'REGISTRATION' && !t.checkInRequired)) && (
          <Button loading={busy} onClick={start}>
            Sortear e iniciar
          </Button>
        )}
        <Button variant="danger" disabled={busy} onClick={cancel}>
          Cancelar campeonato
        </Button>
      </div>
    </Card>
  );
}

// ───────────────────────── Página ─────────────────────────

export function TournamentPage() {
  const { id = '' } = useParams();
  const { run, busy, msg } = useTournamentAction(id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const {
    data: t,
    isPending,
    error,
  } = useQuery({
    queryKey: ['tournament', id],
    queryFn: () => api.tournament(id),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 1,
    // Atualiza sozinho enquanto há coisa acontecendo (placar do adversário, check-ins...).
    refetchInterval: (q) =>
      q.state.data && ['CHECK_IN', 'IN_PROGRESS'].includes(q.state.data.status) ? 10_000 : false,
  });

  if (isPending) return <Spinner />;
  if (error || !t) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Campeonato não encontrado</h1>
        <Link to="/campeonatos" className="mt-4 inline-block text-brand-blue hover:underline">
          Ver campeonatos
        </Link>
      </div>
    );
  }

  const selected = t.matches.find((m) => m.id === selectedId) ?? null;
  const myMatch = t.matches.find(
    (m) =>
      !!t.viewer.teamId &&
      (m.team1Id === t.viewer.teamId || m.team2Id === t.viewer.teamId) &&
      (m.status === 'READY' || (m.status === 'REPORTED' && m.reportedByTeamId !== t.viewer.teamId)),
  );
  const canRemove = t.viewer.canManage && (t.status === 'REGISTRATION' || t.status === 'CHECK_IN');

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-3">
        <Link to="/campeonatos" className="text-sm text-slate-400 hover:text-white">
          ← Campeonatos
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold">{t.name}</h1>
          <StatusBadge status={t.status} />
        </div>
        <p className="text-slate-400">
          {tournamentMeta(t)}
          {t.startsAt && <> · 📅 {formatDateTime(t.startsAt)}</>}
          {t.checkInRequired && ' · Check-in obrigatório'}
        </p>
        <p className="text-xs text-slate-500">
          {t.organizer && (
            <>
              Organização:{' '}
              <Link to={`/u/${t.organizer.gamertag}`} className="hover:text-slate-300">
                {t.organizer.gamertag}
              </Link>
            </>
          )}
          {t.season ? ` · Vale pontos na ${t.season.name}` : ' · Não vale pontos no ranking'}
          {t.bracketSize && (
            <>
              {' · '}
              <Link
                to={`/campeonatos/${t.id}/chave`}
                target="_blank"
                className="text-brand-blue hover:underline"
              >
                Chave em tela cheia (para a live) ↗
              </Link>
            </>
          )}
        </p>
        {t.description && (
          <p className="whitespace-pre-line text-sm text-slate-300">{t.description}</p>
        )}
      </div>

      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {t.champion && (
        <Alert kind="success">
          🏆 Campeão: <strong>{t.champion}</strong>
        </Alert>
      )}
      {myMatch && t.status === 'IN_PROGRESS' && selectedId !== myMatch.id && (
        <Alert kind="info">
          Você tem uma partida para resolver.{' '}
          <button className="font-semibold underline" onClick={() => setSelectedId(myMatch.id)}>
            Abrir partida
          </button>
        </Alert>
      )}

      <OrganizerPanel t={t} run={run} busy={busy} />

      {t.bracketSize ? (
        <>
          <Card
            title="Chave"
            description="Clique numa partida para ver detalhes e informar o placar."
          >
            <Bracket tournament={t} selectedId={selectedId} onSelect={(m) => setSelectedId(m.id)} />
          </Card>
          {selected && (
            <MatchPanel key={selected.id} t={t} match={selected} run={run} busy={busy} />
          )}
        </>
      ) : (
        <RegistrationPanel t={t} run={run} busy={busy} />
      )}

      <Card title={`${t.teamSize === 1 ? 'Jogadores' : 'Times'} (${t.teams.length}/${t.maxTeams})`}>
        {t.teams.length === 0 ? (
          <p className="text-sm text-slate-500">Ninguém inscrito ainda.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {t.teams.map((team) => (
              <li
                key={team.id}
                className={`flex items-start justify-between gap-2 rounded-lg border p-3 ${
                  team.id === t.viewer.teamId ? 'border-brand-blue/50' : 'border-slate-800'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {team.name}
                    {t.status === 'CHECK_IN' && (
                      <span
                        className={`ml-2 text-xs ${team.checkedIn ? 'text-emerald-400' : 'text-slate-500'}`}
                      >
                        {team.checkedIn ? '✓ check-in' : 'sem check-in'}
                      </span>
                    )}
                  </p>
                  {t.teamSize > 1 && (
                    <ul className="mt-2 flex flex-col gap-1">
                      {team.members.map((m) => (
                        <li key={m.id} className="flex items-center gap-2 text-sm text-slate-300">
                          <Avatar url={m.avatarUrl} name={m.gamertag} size={20} />
                          <Link to={`/u/${m.gamertag}`} className="hover:text-white">
                            {m.gamertag}
                          </Link>
                          {m.isCaptain && (
                            <span className="text-xs text-brand-orange">capitão</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canRemove && (
                  <button
                    className="text-xs text-red-300 hover:text-red-200"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Remover ${team.name} do campeonato?`)) {
                        void run(
                          () => api.tournamentAction(t.id, `/teams/${team.id}`, 'DELETE'),
                          'Inscrição removida.',
                        );
                      }
                    }}
                  >
                    Remover
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
