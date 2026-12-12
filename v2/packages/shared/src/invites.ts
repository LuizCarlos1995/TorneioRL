import { z } from 'zod';

/** Código do convite: letras e números, sem caracteres confundíveis. */
export const INVITE_CODE_RE = /^[A-Z0-9]{6,32}$/;

export const inviteCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(INVITE_CODE_RE, 'Convite inválido.');

export const createInviteSchema = z.object({
  note: z
    .string()
    .trim()
    .max(100, 'Use no máximo 100 caracteres.')
    .optional()
    .nullable()
    .transform((v) => v || null),
  maxUses: z.coerce
    .number()
    .int('Use um número inteiro.')
    .min(1, 'Pelo menos 1 uso.')
    .max(50, 'No máximo 50 usos.')
    .default(1),
  /** Dias até vencer; null = não vence. */
  expiresInDays: z.coerce.number().int().min(1).max(90).nullable().default(7),
});
export type CreateInviteInput = z.input<typeof createInviteSchema>;

export interface InviteDto {
  id: string;
  code: string;
  /** Link pronto para mandar no Discord/WhatsApp. */
  url: string;
  note: string | null;
  maxUses: number;
  uses: number;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  createdBy: string | null;
  status: 'ACTIVE' | 'USED_UP' | 'EXPIRED' | 'REVOKED';
  /** Quem entrou com este convite. */
  users: { gamertag: string; joinedAt: string }[];
}
