import { z } from 'zod';
import { gamertagSchema, type Role } from './identity';

// ─────────── Enumerações (espelham os enums do Prisma) ───────────

export const TEAM_SIZES = [1, 2, 3] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];
export const TEAM_SIZE_LABELS: Record<TeamSize, string> = { 1: '1v1', 2: '2v2', 3: '3v3' };

export const BEST_OF_OPTIONS = [1, 3, 5, 7] as const;
export type BestOf = (typeof BEST_OF_OPTIONS)[number];

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 64;

export const TOURNAMENT_STATUSES = [
  'REGISTRATION',
  'CHECK_IN',
  'IN_PROGRESS',
  'FINISHED',
  'CANCELED',
] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];
export const TOURNAMENT_STATUS_LABELS: Record<TournamentStatus, string> = {
  REGISTRATION: 'Inscrições abertas',
  CHECK_IN: 'Check-in',
  IN_PROGRESS: 'Em andamento',
  FINISHED: 'Encerrado',
  CANCELED: 'Cancelado',
};

export const MATCH_STATUSES = [
  'PENDING',
  'READY',
  'REPORTED',
  'DISPUTED',
  'COMPLETED',
  'BYE',
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  PENDING: 'Aguardando adversários',
  READY: 'A jogar',
  REPORTED: 'Aguardando confirmação',
  DISPUTED: 'Em disputa',
  COMPLETED: 'Finalizada',
  BYE: 'Avança direto',
};

// ─────────── Entradas ───────────

const intIn = <T extends readonly number[]>(values: T, message: string) =>
  z.coerce
    .number({ invalid_type_error: message })
    .refine((v): v is T[number] => (values as readonly number[]).includes(v), { message });

export const createTournamentSchema = z.object({
  name: z
    .string({ required_error: 'Informe o nome.' })
    .trim()
    .min(3, 'O nome precisa ter pelo menos 3 caracteres.')
    .max(100, 'O nome pode ter no máximo 100 caracteres.'),
  description: z
    .string()
    .trim()
    .max(1000, 'A descrição pode ter no máximo 1000 caracteres.')
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
  teamSize: intIn(TEAM_SIZES, 'Formato inválido.'),
  bestOf: intIn(BEST_OF_OPTIONS, 'Escolha melhor de 1, 3, 5 ou 7.'),
  maxTeams: z.coerce
    .number({ invalid_type_error: 'Informe o limite de vagas.' })
    .int('Use um número inteiro.')
    .min(MIN_TEAMS, `Mínimo de ${MIN_TEAMS} vagas.`)
    .max(MAX_TEAMS, `Máximo de ${MAX_TEAMS} vagas.`),
  checkInRequired: z.boolean().default(false),
  startsAt: z
    .string()
    .datetime({ offset: true, message: 'Data inválida.' })
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});
export type CreateTournamentInput = z.input<typeof createTournamentSchema>;

export const updateTournamentSchema = createTournamentSchema.partial();
export type UpdateTournamentInput = z.input<typeof updateTournamentSchema>;

export const teamNameSchema = z
  .string({ required_error: 'Informe o nome do time.' })
  .trim()
  .min(2, 'O nome do time precisa ter pelo menos 2 caracteres.')
  .max(32, 'O nome do time pode ter no máximo 32 caracteres.');

export const registerTeamSchema = z.object({
  /** Obrigatório em 2v2/3v3; em 1v1 o time leva a gamertag do jogador. */
  teamName: teamNameSchema.optional(),
  /** Gamertags dos companheiros (o capitão é quem inscreve). */
  teammates: z.array(gamertagSchema).max(2, 'Times têm no máximo 3 jogadores.').default([]),
});
export type RegisterTeamInput = z.input<typeof registerTeamSchema>;

const scoreField = z.coerce
  .number({ invalid_type_error: 'Placar inválido.' })
  .int('Placar inválido.')
  .min(0, 'Placar inválido.')
  .max(9, 'Placar inválido.');

export const matchScoreSchema = z.object({ score1: scoreField, score2: scoreField });
export type MatchScoreInput = z.input<typeof matchScoreSchema>;

export const createSeasonSchema = z.object({
  name: z
    .string({ required_error: 'Informe o nome.' })
    .trim()
    .min(3, 'O nome precisa ter pelo menos 3 caracteres.')
    .max(60, 'O nome pode ter no máximo 60 caracteres.'),
  activate: z.boolean().default(true),
});
export type CreateSeasonInput = z.input<typeof createSeasonSchema>;

// ─────────── Respostas ───────────

export interface UserRef {
  id: string;
  gamertag: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface TeamMemberDto extends UserRef {
  isCaptain: boolean;
}

export interface TeamDto {
  id: string;
  name: string;
  seed: number | null;
  checkedIn: boolean;
  members: TeamMemberDto[];
}

export interface MatchDto {
  id: string;
  round: number;
  position: number;
  team1Id: string | null;
  team2Id: string | null;
  score1: number | null;
  score2: number | null;
  winnerTeamId: string | null;
  status: MatchStatus;
  reportedByTeamId: string | null;
}

export interface SeasonDto {
  id: string;
  name: string;
  isActive: boolean;
  startsAt: string;
  endsAt: string | null;
}

export interface TournamentSummary {
  id: string;
  name: string;
  teamSize: TeamSize;
  bestOf: number;
  maxTeams: number;
  status: TournamentStatus;
  checkInRequired: boolean;
  startsAt: string | null;
  createdAt: string;
  teamsCount: number;
  organizer: UserRef | null;
  season: { id: string; name: string } | null;
  champion: string | null;
}

export interface TournamentDetail extends TournamentSummary {
  description: string | null;
  bracketSize: number | null;
  teams: TeamDto[];
  matches: MatchDto[];
  /** O que quem está vendo pode fazer (calculado no servidor). */
  viewer: {
    canManage: boolean;
    teamId: string | null;
  };
}

export interface RankingRow {
  position: number;
  name: string;
  /** null para jogadores importados do app antigo que ainda não têm conta. */
  gamertag: string | null;
  points: number;
  tournaments: number;
}

export interface RankingResponse {
  season: SeasonDto | null;
  rows: RankingRow[];
}

/** Papel mínimo para criar campeonatos. */
export const TOURNAMENT_CREATOR_ROLE: Role = 'MODERATOR';
