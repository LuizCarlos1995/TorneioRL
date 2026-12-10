import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { APP_ORIGIN } from '../config/env';
import { AppError } from '../lib/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Proteção CSRF (em conjunto com o cookie SameSite=Lax): requisições que alteram
 * dados só são aceitas se vierem do próprio site. Navegadores sempre enviam o
 * cabeçalho Origin em POST/PUT/PATCH/DELETE; clientes sem navegador (curl,
 * scripts) não enviam e não carregam cookies de outro site, então passam.
 */
export const verifyOrigin: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== APP_ORIGIN) {
    return next(new AppError(403, 'Origem da requisição não permitida.', 'BAD_ORIGIN'));
  }
  next();
};

/**
 * Limita tentativas por IP em rotas sensíveis. Cada chamada cria um contador
 * próprio: errar a senha no login não bloqueia o "esqueci minha senha".
 * Com onlyFailures, só tentativas que falharam contam (ideal para login).
 * Com perEmail, o contador é por IP + e-mail digitado: atrás de um túnel (ex.:
 * Tailscale Funnel) várias pessoas podem chegar com o mesmo IP, e o erro de
 * senha de uma não deve bloquear o login das outras.
 */
export function authRateLimit(
  options: { limit?: number; onlyFailures?: boolean; perEmail?: boolean } = {},
) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.limit ?? 10,
    skipSuccessfulRequests: options.onlyFailures ?? false,
    ...(options.perEmail && {
      keyGenerator: (req) => {
        const email: unknown = (req.body as { email?: unknown } | undefined)?.email;
        const normalized =
          typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : '';
        return `${req.ip ?? 'anon'}|${normalized}`;
      },
    }),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
          'RATE_LIMITED',
        ),
      ),
  });
}

/**
 * Limita ações de usuário logado (postar, enviar imagem) por conta, não por IP.
 * Use depois de requireAuth/requireOnboarded.
 */
export function userRateLimit(options: { limit: number; windowMinutes: number; message: string }) {
  return rateLimit({
    windowMs: options.windowMinutes * 60 * 1000,
    limit: options.limit,
    keyGenerator: (req) => req.auth?.user.id ?? req.ip ?? 'anon',
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, options.message, 'RATE_LIMITED')),
  });
}
