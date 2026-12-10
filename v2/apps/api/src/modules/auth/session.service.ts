import type { CookieOptions, Request, Response } from 'express';
import { env, useSecureCookies } from '../../config/env';
import { generateToken, hashToken } from '../../lib/crypto';
import { prisma } from '../../lib/prisma';

export const SESSION_COOKIE = 'crl_session';
const DAY_MS = 24 * 60 * 60 * 1000;
const sessionTtlMs = () => env.SESSION_TTL_DAYS * DAY_MS;

function cookieOptions(expires: Date): CookieOptions {
  return {
    httpOnly: true, // inacessível para JavaScript (protege contra roubo via XSS)
    secure: useSecureCookies, // só quando o site usa HTTPS
    sameSite: 'lax', // não é enviado em requisições POST vindas de outros sites (CSRF)
    path: '/',
    expires,
  };
}

/** Cria a sessão no banco e grava o cookie. O cookie leva o token; o banco, só o hash. */
export async function startSession(req: Request, res: Response, userId: string): Promise<void> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + sessionTtlMs());

  await prisma.session.create({
    data: {
      id: hashToken(token),
      userId,
      expiresAt,
      userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
      ip: req.ip ?? null,
    },
  });

  res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions(new Date(0)), expires: undefined });
}

export async function endSession(sessionId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { id: sessionId } });
}

/** Encerra todas as sessões do usuário (ex.: após trocar/redefinir a senha), exceto a atual, se informada. */
export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await prisma.session.deleteMany({
    where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
  });
}

/**
 * Lê o cookie e devolve a sessão válida com usuário e perfil. Sessão expirada ou
 * de usuário banido é apagada. Sessões ativas são renovadas (janela deslizante),
 * no máximo uma vez por hora para não gravar no banco a cada requisição.
 */
export async function resolveSession(req: Request, res: Response) {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length < 16 || token.length > 100) return null;

  const id = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { id },
    include: { user: { include: { profile: true } } },
  });

  if (!session) {
    clearSessionCookie(res);
    return null;
  }

  const now = Date.now();
  if (session.expiresAt.getTime() <= now || session.user.status === 'BANNED') {
    await endSession(id);
    clearSessionCookie(res);
    return null;
  }

  if (now - session.lastSeenAt.getTime() > 60 * 60 * 1000) {
    const expiresAt = new Date(now + sessionTtlMs());
    await prisma.session.update({
      where: { id },
      data: { lastSeenAt: new Date(now), expiresAt },
    });
    res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
  }

  return { sessionId: id, user: session.user };
}
