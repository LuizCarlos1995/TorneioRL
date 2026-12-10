import { randomInt } from 'node:crypto';
import type { Invite, Prisma } from '@prisma/client';
import type { createInviteSchema } from '@camprl/shared';
import { inviteCodeSchema, type InviteDto } from '@camprl/shared';
import type { z } from 'zod';
import { env, isInviteRequired } from '../../config/env';
import { audit } from '../../lib/audit';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { prisma } from '../../lib/prisma';

type Tx = Prisma.TransactionClient;

/** Sem 0/O, 1/I/L: fácil de ditar numa call. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

function generateCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export const INVITE_REQUIRED = new AppError(
  403,
  'O cadastro está fechado: você precisa de um convite. Peça o link a um administrador.',
  'INVITE_REQUIRED',
);
export const INVITE_INVALID = new AppError(
  400,
  'Convite inválido, vencido ou já usado. Peça um novo link a um administrador.',
  'INVITE_INVALID',
);

export function inviteUrl(code: string) {
  return `${env.APP_URL}/cadastro?convite=${code}`;
}

function statusOf(i: Invite, now = new Date()): InviteDto['status'] {
  if (i.revokedAt) return 'REVOKED';
  if (i.expiresAt && i.expiresAt <= now) return 'EXPIRED';
  if (i.uses >= i.maxUses) return 'USED_UP';
  return 'ACTIVE';
}

/**
 * Valida e gasta um uso do convite dentro da transação do cadastro.
 * O FOR UPDATE garante que dois cadastros simultâneos não passem do limite.
 * Fora do modo convite, não exige nada (e ignora o código).
 */
export async function consumeInvite(tx: Tx, rawCode: string | undefined): Promise<string | null> {
  if (!isInviteRequired) return null;
  if (!rawCode) throw INVITE_REQUIRED;
  const parsed = inviteCodeSchema.safeParse(rawCode);
  if (!parsed.success) throw INVITE_INVALID;

  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM invites WHERE code = ${parsed.data} FOR UPDATE`;
  const locked = rows[0];
  if (!locked) throw INVITE_INVALID;
  const invite = await tx.invite.findUniqueOrThrow({ where: { id: locked.id } });
  if (statusOf(invite) !== 'ACTIVE') throw INVITE_INVALID;

  await tx.invite.update({ where: { id: invite.id }, data: { uses: { increment: 1 } } });
  return invite.id;
}

/** Confere sem gastar (ex.: antes de mandar a pessoa para o Discord). */
export async function isInviteUsable(rawCode: string): Promise<boolean> {
  const parsed = inviteCodeSchema.safeParse(rawCode);
  if (!parsed.success) return false;
  const invite = await prisma.invite.findUnique({ where: { code: parsed.data } });
  return !!invite && statusOf(invite) === 'ACTIVE';
}

const inviteInclude = {
  createdBy: { select: { profile: { select: { gamertag: true } } } },
  users: {
    select: { createdAt: true, profile: { select: { gamertag: true } } },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.InviteInclude;

function toDto(i: Prisma.InviteGetPayload<{ include: typeof inviteInclude }>): InviteDto {
  return {
    id: i.id,
    code: i.code,
    url: inviteUrl(i.code),
    note: i.note,
    maxUses: i.maxUses,
    uses: i.uses,
    expiresAt: i.expiresAt?.toISOString() ?? null,
    revokedAt: i.revokedAt?.toISOString() ?? null,
    createdAt: i.createdAt.toISOString(),
    createdBy: i.createdBy?.profile?.gamertag ?? null,
    status: statusOf(i),
    users: i.users.map((u) => ({
      gamertag: u.profile?.gamertag ?? '—',
      joinedAt: u.createdAt.toISOString(),
    })),
  };
}

export async function listInvites(): Promise<InviteDto[]> {
  const invites = await prisma.invite.findMany({
    include: inviteInclude,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return invites.map((i) => toDto(i));
}

export async function createInvite(
  actorId: string | null,
  input: z.output<typeof createInviteSchema>,
): Promise<InviteDto> {
  const expiresAt =
    input.expiresInDays === null ? null : new Date(Date.now() + input.expiresInDays * 86_400_000);
  // Colisão é praticamente impossível (31^10), mas tenta de novo se acontecer.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const invite = await prisma.invite.create({
        data: {
          id: newId(),
          code: generateCode(),
          note: input.note,
          maxUses: input.maxUses,
          expiresAt,
          createdById: actorId,
        },
        include: inviteInclude,
      });
      await audit({
        actorId,
        action: 'invite.created',
        targetType: 'invite',
        targetId: invite.id,
        metadata: { maxUses: input.maxUses, expiresInDays: input.expiresInDays, note: input.note },
      });
      return toDto(invite);
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err;
    }
  }
  throw new AppError(500, 'Não consegui gerar um código. Tente de novo.', 'INVITE_CODE');
}

export async function revokeInvite(actorId: string, id: string): Promise<InviteDto> {
  const found = await prisma.invite.findUnique({ where: { id } });
  if (!found) throw new AppError(404, 'Convite não encontrado.', 'NOT_FOUND');
  const invite = await prisma.invite.update({
    where: { id },
    data: { revokedAt: found.revokedAt ?? new Date() },
    include: inviteInclude,
  });
  if (!found.revokedAt) {
    await audit({ actorId, action: 'invite.revoked', targetType: 'invite', targetId: id });
  }
  return toDto(invite);
}
