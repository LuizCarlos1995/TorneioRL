import { z } from 'zod';
import type { UserRef } from './tournaments';

// ─────────── Denúncias ───────────

export const REPORT_REASONS = [
  'SPAM',
  'HARASSMENT',
  'HATE',
  'SEXUAL',
  'SCAM',
  'CHEATING',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam ou propaganda',
  HARASSMENT: 'Ofensa, assédio ou intimidação',
  HATE: 'Discurso de ódio ou preconceito',
  SEXUAL: 'Conteúdo sexual ou impróprio',
  SCAM: 'Golpe, venda de conta ou de itens',
  CHEATING: 'Trapaça, hack ou boosting',
  OTHER: 'Outro motivo',
};

export const REPORT_TARGETS = ['POST', 'COMMENT', 'USER'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_DETAILS_MAX = 500;

export const createReportSchema = z
  .object({
    targetType: z.enum(REPORT_TARGETS, { message: 'Tipo de denúncia inválido.' }),
    targetId: z.string().length(26, 'Conteúdo inválido.'),
    reason: z.enum(REPORT_REASONS, { message: 'Escolha um motivo.' }),
    details: z
      .string()
      .trim()
      .max(REPORT_DETAILS_MAX, `Use no máximo ${REPORT_DETAILS_MAX} caracteres.`)
      .optional()
      .nullable()
      .transform((v) => v || null),
  })
  .refine((r) => r.reason !== 'OTHER' || !!r.details, {
    message: 'Conte rapidamente o que aconteceu.',
    path: ['details'],
  });
export type CreateReportInput = z.input<typeof createReportSchema>;

/** Denúncias de pessoas diferentes que escondem o conteúdo até a moderação olhar. */
export const AUTO_HIDE_REPORTS = 3;

// ─────────── Fila de moderação ───────────

export const MODERATION_ACTIONS = ['DISMISS', 'REMOVE'] as const;
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];

export const resolveReportsSchema = z.object({
  action: z.enum(MODERATION_ACTIONS, { message: 'Ação inválida.' }),
  /** Explicação curta: vai para a auditoria e, ao remover, para o aviso ao autor. */
  note: z.string().trim().max(300, 'Use no máximo 300 caracteres.').optional().nullable(),
});
export type ResolveReportsInput = z.input<typeof resolveReportsSchema>;

export const SUSPENSION_DAYS = [1, 3, 7, 30] as const;

export const sanctionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('SUSPEND'),
    days: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(30)], {
      errorMap: () => ({ message: 'Escolha 1, 3, 7 ou 30 dias.' }),
    }),
    reason: z.string().trim().min(3, 'Informe o motivo.').max(300),
  }),
  z.object({
    type: z.literal('BAN'),
    reason: z.string().trim().min(3, 'Informe o motivo.').max(300),
  }),
  z.object({ type: z.literal('RESTORE') }),
]);
export type SanctionInput = z.input<typeof sanctionSchema>;

export interface ReportCount {
  reason: ReportReason;
  count: number;
}

/** Um item da fila: o conteúdo (ou perfil) denunciado e o resumo das denúncias. */
export interface ModerationItem {
  /** Chave do alvo, ex.: "POST:01H...". */
  key: string;
  targetType: ReportTarget;
  targetId: string;
  /** Dono do conteúdo (ou o próprio perfil denunciado). */
  author: (UserRef & { status: AccountStatus; suspendedUntil: string | null }) | null;
  preview: {
    text: string;
    postId: string | null;
    imageCount: number;
    hasVideo: boolean;
    hidden: boolean;
    removed: boolean;
  } | null;
  reports: ReportCount[];
  total: number;
  /** Trechos que quem denunciou escreveu (sem identificar a pessoa). */
  details: string[];
  firstReportedAt: string;
  lastReportedAt: string;
  status: 'OPEN' | 'RESOLVED';
  resolution: { action: ModerationAction; note: string | null; at: string; by: string } | null;
}

export interface ModerationQueue {
  items: ModerationItem[];
  openCount: number;
}

export type AccountStatus = 'ACTIVE' | 'BANNED';

export interface AuditEntry {
  id: string;
  action: string;
  actor: UserRef | null;
  targetType: string;
  targetId: string;
  metadata: unknown;
  createdAt: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  nextCursor: string | null;
}

/** Ações do audit_log com rótulo legível no painel. */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'post.removed_by_moderator': 'Removeu um post',
  'comment.removed_by_moderator': 'Removeu um comentário',
  'reports.dismissed': 'Arquivou denúncias',
  'reports.content_removed': 'Removeu conteúdo denunciado',
  'user.suspended': 'Suspendeu uma conta',
  'user.banned': 'Baniu uma conta',
  'user.restored': 'Reativou uma conta',
  'user.role_changed': 'Mudou o papel de alguém',
  'user.deleted': 'Conta excluída pelo dono',
  'user.password_changed': 'Trocou a senha',
  'user.password_reset': 'Redefiniu a senha',
  'content.auto_hidden': 'Escondeu conteúdo (3+ denúncias)',
  'season.created': 'Criou uma temporada',
  'season.activated': 'Ativou uma temporada',
  'tournament.created': 'Criou um campeonato',
  'tournament.started': 'Iniciou um campeonato',
  'tournament.canceled': 'Cancelou um campeonato',
  'tournament.match.result_set': 'Definiu/corrigiu um resultado',
};

// ─────────── Bloqueios ───────────

export interface BlockedUser extends UserRef {
  blockedAt: string;
}
