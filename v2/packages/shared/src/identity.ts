import { z } from 'zod';

// ─────────── Enumerações (espelham os enums do Prisma) ───────────

export const ROLES = ['MEMBER', 'MODERATOR', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  MEMBER: 'Membro',
  MODERATOR: 'Moderador',
  ADMIN: 'Administrador',
};

export const PLATFORMS = ['EPIC', 'STEAM', 'PLAYSTATION', 'XBOX', 'SWITCH'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<Platform, string> = {
  EPIC: 'Epic Games',
  STEAM: 'Steam',
  PLAYSTATION: 'PlayStation',
  XBOX: 'Xbox',
  SWITCH: 'Nintendo Switch',
};

export const RL_RANKS = [
  'UNRANKED',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'DIAMOND',
  'CHAMPION',
  'GRAND_CHAMPION',
  'SUPERSONIC_LEGEND',
] as const;
export type RlRank = (typeof RL_RANKS)[number];
export const RL_RANK_LABELS: Record<RlRank, string> = {
  UNRANKED: 'Sem rank',
  BRONZE: 'Bronze',
  SILVER: 'Prata',
  GOLD: 'Ouro',
  PLATINUM: 'Platina',
  DIAMOND: 'Diamante',
  CHAMPION: 'Campeão',
  GRAND_CHAMPION: 'Grande Campeão',
  SUPERSONIC_LEGEND: 'Lenda Supersônica',
};

/** Idade mínima para criar conta (confirmada pelo próprio usuário no cadastro). */
export const MIN_AGE = 13;

// ─────────── Campos ───────────

export const emailSchema = z
  .string({ required_error: 'Informe o e-mail.' })
  .trim()
  .toLowerCase()
  .max(254, 'E-mail muito longo.')
  .email('E-mail inválido.');

export const passwordSchema = z
  .string({ required_error: 'Informe a senha.' })
  .min(8, 'A senha precisa ter pelo menos 8 caracteres.')
  .max(128, 'A senha pode ter no máximo 128 caracteres.');

export const gamertagSchema = z
  .string({ required_error: 'Informe a gamertag.' })
  .trim()
  .min(3, 'A gamertag precisa ter pelo menos 3 caracteres.')
  .max(32, 'A gamertag pode ter no máximo 32 caracteres.')
  .regex(/^[A-Za-z0-9_.-]+$/, 'Use apenas letras, números, ponto, hífen e sublinhado.');

const mustBeTrue = (message: string) => z.literal(true, { errorMap: () => ({ message }) });

const consentSchema = {
  acceptTerms: mustBeTrue('É preciso aceitar os Termos de Uso e a Política de Privacidade.'),
  ageConfirmed: mustBeTrue(`É preciso ter ${MIN_AGE} anos ou mais.`),
};

/** Texto opcional: string vazia vira null (limpa o campo). */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} pode ter no máximo ${max} caracteres.`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

// ─────────── Requisições ───────────

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  gamertag: gamertagSchema,
  /** Obrigatório quando o cadastro é só por convite (REGISTRATION_MODE=invite). */
  inviteCode: z
    .string()
    .trim()
    .max(32)
    .optional()
    .transform((v) => v?.toUpperCase() || undefined),
  ...consentSchema,
});
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ required_error: 'Informe a senha.' }).min(1, 'Informe a senha.').max(128),
});
export type LoginInput = z.input<typeof loginSchema>;

/** Conclusão de cadastro para quem entrou pelo Discord. */
export const onboardingSchema = z.object({ gamertag: gamertagSchema, ...consentSchema });
export type OnboardingInput = z.input<typeof onboardingSchema>;

export const tokenSchema = z.string().trim().min(16, 'Link inválido.').max(200, 'Link inválido.');
export const verifyEmailSchema = z.object({ token: tokenSchema });
export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({ token: tokenSchema, password: passwordSchema });
export type ResetPasswordInput = z.input<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  /** Obrigatória quando a conta já tem senha; ausente para contas só-Discord criando a primeira senha. */
  currentPassword: z.string().max(128).optional(),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  gamertag: gamertagSchema.optional(),
  displayName: optionalText(50, 'O nome de exibição'),
  platform: z.enum(PLATFORMS, { message: 'Plataforma inválida.' }).nullable().optional(),
  rlRank: z.enum(RL_RANKS, { message: 'Rank inválido.' }).nullable().optional(),
  region: optionalText(32, 'A região'),
  bio: optionalText(280, 'A bio'),
});
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;

export const deleteAccountSchema = z.object({
  /** O usuário digita a própria gamertag para confirmar. */
  confirmation: z.string().trim().min(1, 'Digite sua gamertag para confirmar.'),
  /** Obrigatória quando a conta tem senha. */
  password: z.string().max(128).optional(),
});
export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;

export const changeRoleSchema = z.object({ role: z.enum(ROLES, { message: 'Papel inválido.' }) });

// ─────────── Respostas ───────────

export interface PublicProfile {
  gamertag: string;
  displayName: string | null;
  platform: Platform | null;
  rlRank: RlRank | null;
  region: string | null;
  bio: string | null;
  avatarUrl: string | null;
  role: Role;
  memberSince: string;
}

export interface MeResponse {
  id: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  /** false = precisa concluir o cadastro (aceitar termos/escolher gamertag). */
  onboarded: boolean;
  hasPassword: boolean;
  providers: string[];
  profile: PublicProfile;
  /** Suspensão temporária em vigor: dá para ler, mas não postar nem interagir. */
  suspension: { until: string; reason: string | null } | null;
}

export interface AuthProvidersResponse {
  discord: boolean;
  /** Cadastro só com convite (link enviado por um admin). */
  inviteRequired: boolean;
}

export interface AdminUserRow {
  id: string;
  email: string;
  gamertag: string;
  role: Role;
  status: 'ACTIVE' | 'BANNED';
  suspendedUntil: string | null;
  emailVerified: boolean;
  createdAt: string;
}
