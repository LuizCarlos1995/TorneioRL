import type { RequestHandler } from 'express';
import type { Role } from '@prisma/client';
import { AppError } from '../lib/errors';
import { hasRole } from '../lib/permissions';
import { resolveSession } from '../modules/auth/session.service';

/** Anexa req.auth quando há sessão válida. Não bloqueia nada sozinho. */
export const loadSession: RequestHandler = async (req, res, next) => {
  try {
    const session = await resolveSession(req, res);
    if (session) req.auth = session;
    next();
  } catch (err) {
    next(err);
  }
};

/** Exige login. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth)
    return next(new AppError(401, 'Você precisa entrar na sua conta.', 'UNAUTHENTICATED'));
  next();
};

/** Exige login e cadastro concluído (termos aceitos e gamertag escolhida). */
export const requireOnboarded: RequestHandler = (req, _res, next) => {
  if (!req.auth)
    return next(new AppError(401, 'Você precisa entrar na sua conta.', 'UNAUTHENTICATED'));
  if (!req.auth.user.termsAcceptedAt) {
    return next(new AppError(403, 'Conclua seu cadastro para continuar.', 'ONBOARDING_REQUIRED'));
  }
  next();
};

/** Exige um papel mínimo (MEMBER < MODERATOR < ADMIN). */
export function requireRole(minimum: Role): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth)
      return next(new AppError(401, 'Você precisa entrar na sua conta.', 'UNAUTHENTICATED'));
    if (!hasRole(req.auth.user.role, minimum)) {
      return next(new AppError(403, 'Você não tem permissão para isso.', 'FORBIDDEN'));
    }
    next();
  };
}
