import {
  MATCH_STATUS_LABELS,
  roundLabel,
  roundsFor,
  teamsInRound,
  type MatchDto,
  type TournamentDetail,
} from '@camprl/shared';

interface BracketProps {
  tournament: TournamentDetail;
  selectedId?: string | null;
  onSelect?: (match: MatchDto) => void;
  /** Versão grande e sem interação, para exibir na live. */
  live?: boolean;
}

const STATUS_STYLE: Record<MatchDto['status'], string> = {
  PENDING: 'text-slate-500',
  READY: 'text-sky-300',
  REPORTED: 'text-amber-300',
  DISPUTED: 'text-red-300',
  COMPLETED: 'text-emerald-300',
  BYE: 'text-slate-500',
};

function TeamRow({
  name,
  score,
  winner,
  mine,
  live,
}: {
  name: string | null;
  score: number | null;
  winner: boolean;
  mine: boolean;
  live?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3 ${live ? 'py-2 text-lg' : 'py-1.5 text-sm'} ${
        winner ? 'font-bold text-brand-gold' : name ? 'text-slate-200' : 'italic text-slate-500'
      } ${mine ? 'bg-brand-blue/15' : ''}`}
    >
      <span className="truncate">{name ?? 'A definir'}</span>
      <span className="tabular-nums">{score ?? ''}</span>
    </div>
  );
}

export function Bracket({ tournament: t, selectedId, onSelect, live }: BracketProps) {
  if (!t.bracketSize) return null;
  const names = new Map(t.teams.map((team) => [team.id, team.name]));
  const rounds = Array.from({ length: roundsFor(t.bracketSize) }, (_, r) =>
    t.matches.filter((m) => m.round === r).sort((a, b) => a.position - b.position),
  );
  const myTeam = t.viewer.teamId;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-6">
        {rounds.map((matches, r) => (
          <div key={r} className={`flex flex-col ${live ? 'w-72' : 'w-56'}`}>
            <h3
              className={`mb-3 text-center font-semibold uppercase tracking-wide text-slate-400 ${live ? 'text-base' : 'text-xs'}`}
            >
              {roundLabel(teamsInRound(t.bracketSize as number, r))}
            </h3>
            <div className="flex flex-1 flex-col justify-around gap-4">
              {matches.map((m) => {
                const isBye = m.status === 'BYE';
                const interactive = !!onSelect && !live && !isBye;
                const mine = !!myTeam && (m.team1Id === myTeam || m.team2Id === myTeam);
                // Na live, só placar oficial (confirmado ou decidido pela organização).
                const showScore = !live || m.status === 'COMPLETED';
                const Tag = interactive ? 'button' : 'div';
                return (
                  <Tag
                    key={m.id}
                    type={interactive ? 'button' : undefined}
                    onClick={interactive ? () => onSelect?.(m) : undefined}
                    className={`overflow-hidden rounded-lg border text-left transition ${
                      selectedId === m.id
                        ? 'border-brand-blue ring-2 ring-brand-blue/40'
                        : mine
                          ? 'border-brand-blue/50'
                          : 'border-slate-800'
                    } ${isBye ? 'opacity-50' : 'bg-slate-900'} ${interactive ? 'hover:border-slate-600' : ''}`}
                  >
                    <TeamRow
                      name={m.team1Id ? (names.get(m.team1Id) ?? '?') : null}
                      score={showScore ? m.score1 : null}
                      winner={!!m.winnerTeamId && m.winnerTeamId === m.team1Id && !isBye}
                      mine={!!myTeam && m.team1Id === myTeam}
                      live={live}
                    />
                    <div className="border-t border-slate-800" />
                    <TeamRow
                      name={isBye ? 'BYE' : m.team2Id ? (names.get(m.team2Id) ?? '?') : null}
                      score={showScore ? m.score2 : null}
                      winner={!!m.winnerTeamId && m.winnerTeamId === m.team2Id}
                      mine={!!myTeam && m.team2Id === myTeam}
                      live={live}
                    />
                    {!live && !isBye && (
                      <p
                        className={`border-t border-slate-800 px-3 py-1 text-[11px] ${STATUS_STYLE[m.status]}`}
                      >
                        {MATCH_STATUS_LABELS[m.status]}
                      </p>
                    )}
                  </Tag>
                );
              })}
            </div>
          </div>
        ))}
        {t.champion && (
          <div className={`flex flex-col justify-center ${live ? 'w-72' : 'w-48'}`}>
            <div className="rounded-xl border border-brand-gold/50 bg-brand-gold/10 p-4 text-center">
              <p className={live ? 'text-4xl' : 'text-3xl'} aria-hidden="true">
                🏆
              </p>
              <p className="mt-1 text-xs uppercase tracking-wide text-brand-gold">Campeão</p>
              <p className={`mt-1 font-bold ${live ? 'text-2xl' : 'text-lg'}`}>{t.champion}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
