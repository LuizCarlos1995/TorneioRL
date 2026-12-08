import {
  TEAM_SIZE_LABELS,
  TOURNAMENT_STATUS_LABELS,
  type TournamentStatus,
  type TournamentSummary,
} from '@camprl/shared';

const dateTimeFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function formatDateTime(iso: string) {
  return dateTimeFmt.format(new Date(iso));
}

/** "1v1 · Melhor de 3 · 5/8 vagas" */
export function tournamentMeta(t: TournamentSummary) {
  return [
    TEAM_SIZE_LABELS[t.teamSize],
    `Melhor de ${t.bestOf}`,
    `${t.teamsCount}/${t.maxTeams} ${t.teamSize === 1 ? 'jogadores' : 'times'}`,
  ].join(' · ');
}

const STATUS_STYLE: Record<TournamentStatus, string> = {
  REGISTRATION: 'bg-emerald-500/15 text-emerald-300',
  CHECK_IN: 'bg-amber-500/15 text-amber-300',
  IN_PROGRESS: 'bg-sky-500/15 text-sky-300',
  FINISHED: 'bg-slate-700/60 text-slate-300',
  CANCELED: 'bg-red-500/15 text-red-300',
};

export function StatusBadge({ status }: { status: TournamentStatus }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {TOURNAMENT_STATUS_LABELS[status]}
    </span>
  );
}
