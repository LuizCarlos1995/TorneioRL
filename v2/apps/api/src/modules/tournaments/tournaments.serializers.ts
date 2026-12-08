import type { Prisma, Profile, Season, User } from '@prisma/client';
import type {
  SeasonDto,
  TeamSize,
  TournamentDetail,
  TournamentSummary,
  UserRef,
} from '@camprl/shared';
import { canManageTournament } from '../../lib/permissions';
import { teamOf, type FullTournament } from './tournaments.service';

export function toUserRef(user: User & { profile: Profile | null }): UserRef {
  return {
    id: user.id,
    gamertag: user.profile?.gamertag ?? '',
    displayName: user.profile?.displayName ?? null,
    avatarUrl: user.profile?.avatarUrl ?? null,
  };
}

export function toSeason(s: Season): SeasonDto {
  return {
    id: s.id,
    name: s.name,
    isActive: s.isActive,
    startsAt: s.startsAt.toISOString(),
    endsAt: s.endsAt?.toISOString() ?? null,
  };
}

export const summaryInclude = {
  organizer: { include: { profile: true } },
  season: true,
  _count: { select: { teams: true } },
} satisfies Prisma.TournamentInclude;

type SummarySource = Prisma.TournamentGetPayload<{ include: typeof summaryInclude }>;

export function toSummary(t: SummarySource, championName: string | null): TournamentSummary {
  return {
    id: t.id,
    name: t.name,
    teamSize: t.teamSize as TeamSize,
    bestOf: t.bestOf,
    maxTeams: t.maxTeams,
    status: t.status,
    checkInRequired: t.checkInRequired,
    startsAt: t.startsAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    teamsCount: t._count.teams,
    organizer: t.organizer ? toUserRef(t.organizer) : null,
    season: t.season ? { id: t.season.id, name: t.season.name } : null,
    champion: championName,
  };
}

export function toDetail(
  t: FullTournament,
  viewer: { id: string; role: User['role'] } | undefined,
): TournamentDetail {
  const champion = t.teams.find((team) => team.id === t.championTeamId)?.name ?? null;
  return {
    ...toSummary({ ...t, _count: { teams: t.teams.length } }, champion),
    description: t.description,
    bracketSize: t.bracketSize,
    teams: t.teams.map((team) => ({
      id: team.id,
      name: team.name,
      seed: team.seed,
      checkedIn: !!team.checkedInAt,
      members: team.members.map((m) => ({ ...toUserRef(m.user), isCaptain: m.isCaptain })),
    })),
    matches: t.matches.map((m) => ({
      id: m.id,
      round: m.round,
      position: m.position,
      team1Id: m.team1Id,
      team2Id: m.team2Id,
      score1: m.score1,
      score2: m.score2,
      winnerTeamId: m.winnerTeamId,
      status: m.status,
      reportedByTeamId: m.reportedByTeamId,
    })),
    viewer: {
      canManage: canManageTournament(viewer, t),
      teamId: teamOf(t, viewer?.id)?.id ?? null,
    },
  };
}
