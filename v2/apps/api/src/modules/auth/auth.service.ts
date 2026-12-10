import type { TokenType } from '@prisma/client';
import type { z } from 'zod';
import type {
  loginSchema,
  onboardingSchema,
  registerSchema,
  resetPasswordSchema,
} from '@camprl/shared';
import { env, isInviteRequired } from '../../config/env';
import { audit } from '../../lib/audit';
import {
  burnPasswordCheck,
  generateToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../../lib/crypto';
import { isUniqueViolation } from '../../lib/db-errors';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { mailer } from '../../lib/mailer';
import { prisma } from '../../lib/prisma';
import type { AuthUser } from '../../types/express';
import {
  consumeInvite,
  INVITE_INVALID,
  INVITE_REQUIRED,
  isInviteUsable,
} from '../invites/invites.service';
import { revokeAllSessions } from './session.service';

const HOUR_MS = 60 * 60 * 1000;
const TOKEN_TTL: Record<TokenType, number> = {
  EMAIL_VERIFICATION: 24 * HOUR_MS,
  PASSWORD_RESET: 1 * HOUR_MS,
};

const EMAIL_TAKEN = new AppError(409, 'Este e-mail já está cadastrado.', 'EMAIL_TAKEN');
const GAMERTAG_TAKEN = new AppError(409, 'Essa gamertag já está em uso.', 'GAMERTAG_TAKEN');
const INVALID_LINK = new AppError(400, 'Link inválido ou expirado.', 'INVALID_TOKEN');

export const userWithProfile = { profile: true } as const;

export async function assertGamertagAvailable(gamertag: string, exceptUserId?: string) {
  const existing = await prisma.profile.findUnique({ where: { gamertag } });
  if (existing && existing.userId !== exceptUserId) throw GAMERTAG_TAKEN;
}

/** Converte violação de chave única em mensagem amigável (corrida entre dois cadastros). */
export function mapUniqueErrors(err: unknown): never {
  if (isUniqueViolation(err, 'gamertag')) throw GAMERTAG_TAKEN;
  if (isUniqueViolation(err, 'email')) throw EMAIL_TAKEN;
  throw err;
}

// ─────────── Tokens de e-mail ───────────

async function issueToken(userId: string, type: TokenType): Promise<string> {
  const token = generateToken();
  await prisma.$transaction([
    // Só o link mais recente de cada tipo vale.
    prisma.userToken.deleteMany({ where: { userId, type, usedAt: null } }),
    prisma.userToken.create({
      data: {
        id: hashToken(token),
        userId,
        type,
        expiresAt: new Date(Date.now() + TOKEN_TTL[type]),
      },
    }),
  ]);
  return token;
}

async function consumeToken(token: string, type: TokenType) {
  const record = await prisma.userToken.findUnique({ where: { id: hashToken(token) } });
  if (!record || record.type !== type || record.usedAt || record.expiresAt <= new Date()) {
    throw INVALID_LINK;
  }
  // updateMany com usedAt: null garante uso único mesmo com duas requisições simultâneas.
  const { count } = await prisma.userToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (count === 0) throw INVALID_LINK;
  return record;
}

export async function sendVerificationEmail(user: { id: string; email: string }) {
  const token = await issueToken(user.id, 'EMAIL_VERIFICATION');
  await mailer.send({
    to: user.email,
    subject: 'Confirme seu e-mail — Camp Rocket League',
    text: `Confirme seu e-mail acessando: ${env.APP_URL}/verificar-email?token=${token}\nO link vale por 24 horas.`,
  });
}

// ─────────── Casos de uso ───────────

export async function register(input: z.output<typeof registerSchema>) {
  // Sem convite válido, nem chega a dizer se o e-mail/gamertag já existe.
  if (isInviteRequired) {
    if (!input.inviteCode) throw INVITE_REQUIRED;
    if (!(await isInviteUsable(input.inviteCode))) throw INVITE_INVALID;
  }
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw EMAIL_TAKEN;
  await assertGamertagAvailable(input.gamertag);

  const id = newId();
  const passwordHash = await hashPassword(input.password);
  // O convite é gasto na mesma transação: se a conta não for criada, o uso volta.
  const user = await prisma
    .$transaction(async (tx) => {
      const inviteId = await consumeInvite(tx, input.inviteCode);
      return tx.user.create({
        data: {
          id,
          email: input.email,
          passwordHash,
          termsAcceptedAt: new Date(),
          inviteId,
          profile: { create: { gamertag: input.gamertag } },
        },
        include: userWithProfile,
      });
    })
    .catch(mapUniqueErrors);

  await sendVerificationEmail(user);
  return user;
}

export async function login({ email, password }: z.output<typeof loginSchema>) {
  const user = await prisma.user.findUnique({ where: { email }, include: userWithProfile });

  if (!user?.passwordHash) {
    await burnPasswordCheck(password); // mesmo tempo de resposta com ou sem conta
    throw new AppError(401, 'E-mail ou senha incorretos.', 'INVALID_CREDENTIALS');
  }
  if (!(await verifyPassword(user.passwordHash, password))) {
    throw new AppError(401, 'E-mail ou senha incorretos.', 'INVALID_CREDENTIALS');
  }
  if (user.status === 'BANNED') {
    throw new AppError(403, 'Esta conta está suspensa.', 'ACCOUNT_BANNED');
  }
  return user;
}

export async function verifyEmail(token: string) {
  const record = await consumeToken(token, 'EMAIL_VERIFICATION');
  await prisma.user.update({
    where: { id: record.userId },
    data: { emailVerifiedAt: new Date() },
  });
}

/** Sempre "dá certo" para quem chama: não revela se o e-mail tem conta. */
export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status === 'BANNED') return;

  const token = await issueToken(user.id, 'PASSWORD_RESET');
  await mailer.send({
    to: user.email,
    subject: 'Redefinir senha — Camp Rocket League',
    text: `Para criar uma nova senha, acesse: ${env.APP_URL}/redefinir-senha?token=${token}\nO link vale por 1 hora. Se não foi você, ignore este e-mail.`,
  });
}

export async function resetPassword({ token, password }: z.output<typeof resetPasswordSchema>) {
  const record = await consumeToken(token, 'PASSWORD_RESET');
  await prisma.user.update({
    where: { id: record.userId },
    // Quem recebeu o link provou ter acesso ao e-mail.
    data: { passwordHash: await hashPassword(password), emailVerifiedAt: new Date() },
  });
  await revokeAllSessions(record.userId);
  await audit({
    actorId: record.userId,
    action: 'user.password_reset',
    targetType: 'user',
    targetId: record.userId,
  });
}

/** Conclusão do cadastro de quem entrou pelo Discord: gamertag + aceite dos termos/idade. */
export async function completeOnboarding(
  user: AuthUser,
  { gamertag }: z.output<typeof onboardingSchema>,
) {
  await assertGamertagAvailable(gamertag, user.id);
  return prisma.user
    .update({
      where: { id: user.id },
      data: {
        termsAcceptedAt: user.termsAcceptedAt ?? new Date(),
        profile: {
          upsert: { create: { gamertag }, update: { gamertag } },
        },
      },
      include: userWithProfile,
    })
    .catch(mapUniqueErrors);
}

export async function listProviders(userId: string): Promise<string[]> {
  const accounts = await prisma.oAuthAccount.findMany({
    where: { userId },
    select: { provider: true },
  });
  return accounts.map((a) => a.provider);
}
