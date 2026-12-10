import { Router } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  onboardingSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type AuthProvidersResponse,
} from '@camprl/shared';
import { env, isDiscordEnabled, isInviteRequired, useSecureCookies } from '../../config/env';
import { generateToken } from '../../lib/crypto';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { logger } from '../../lib/logger';
import { requireAuth } from '../../middlewares/auth';
import { authRateLimit } from '../../middlewares/security';
import { toMe } from '../users/users.serializers';
import * as authService from './auth.service';
import { buildAuthorizeUrl, fetchDiscordUser, loginWithDiscord } from './discord.service';
import { clearSessionCookie, endSession, startSession } from './session.service';

export const authRouter = Router();

const OAUTH_STATE_COOKIE = 'crl_oauth_state';
/** Convite guardado durante a ida ao Discord (cadastro só por convite). */
const OAUTH_INVITE_COOKIE = 'crl_oauth_invite';

authRouter.get('/providers', (_req, res) => {
  const body: AuthProvidersResponse = {
    discord: isDiscordEnabled,
    inviteRequired: isInviteRequired,
  };
  res.json(body);
});

authRouter.post(
  '/register',
  authRateLimit(),
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const user = await authService.register(input);
    await startSession(req, res, user.id);
    res.status(201).json(toMe(user, []));
  }),
);

authRouter.post(
  '/login',
  authRateLimit({ limit: 10, onlyFailures: true, perEmail: true }),
  asyncHandler(async (req, res) => {
    const user = await authService.login(loginSchema.parse(req.body));
    if (req.auth) await endSession(req.auth.sessionId); // troca a sessão a cada login
    await startSession(req, res, user.id);
    res.json(toMe(user, await authService.listProviders(user.id)));
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.auth) await endSession(req.auth.sessionId);
    clearSessionCookie(res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    res.json(toMe(user, await authService.listProviders(user.id)));
  }),
);

authRouter.post(
  '/verify-email',
  authRateLimit(),
  asyncHandler(async (req, res) => {
    await authService.verifyEmail(verifyEmailSchema.parse(req.body).token);
    res.json({ message: 'E-mail confirmado!' });
  }),
);

authRouter.post(
  '/resend-verification',
  authRateLimit(),
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    if (user.emailVerifiedAt) throw new AppError(409, 'Seu e-mail já está confirmado.');
    await authService.sendVerificationEmail(user);
    res.json({ message: 'Enviamos um novo link de confirmação.' });
  }),
);

authRouter.post(
  '/forgot-password',
  authRateLimit(),
  asyncHandler(async (req, res) => {
    await authService.forgotPassword(forgotPasswordSchema.parse(req.body).email);
    res.status(202).json({
      message: 'Se houver uma conta com esse e-mail, enviamos um link para redefinir a senha.',
    });
  }),
);

authRouter.post(
  '/reset-password',
  authRateLimit(),
  asyncHandler(async (req, res) => {
    await authService.resetPassword(resetPasswordSchema.parse(req.body));
    clearSessionCookie(res);
    res.json({ message: 'Senha redefinida. Entre com a nova senha.' });
  }),
);

authRouter.post(
  '/onboarding',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    const updated = await authService.completeOnboarding(user, onboardingSchema.parse(req.body));
    res.json(toMe(updated, await authService.listProviders(user.id)));
  }),
);

// ─────────── Discord (OAuth 2.0) ───────────

authRouter.get('/discord', (req, res, next) => {
  if (!isDiscordEnabled) {
    return next(new AppError(503, 'Login com Discord não configurado.', 'DISCORD_DISABLED'));
  }
  // "state" aleatório num cookie: garante que o retorno do Discord é da mesma pessoa que iniciou.
  const state = generateToken();
  res.cookie(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: useSecureCookies,
    sameSite: 'lax',
    path: '/api/auth/discord',
    maxAge: 10 * 60 * 1000,
  });
  const invite = typeof req.query.convite === 'string' ? req.query.convite.slice(0, 32) : '';
  if (invite) {
    res.cookie(OAUTH_INVITE_COOKIE, invite, {
      httpOnly: true,
      secure: useSecureCookies,
      sameSite: 'lax',
      path: '/api/auth/discord',
      maxAge: 10 * 60 * 1000,
    });
  }
  res.redirect(buildAuthorizeUrl(state));
});

authRouter.get(
  '/discord/callback',
  asyncHandler(async (req, res) => {
    const fail = (reason: string) => res.redirect(`${env.APP_URL}/entrar?erro=${reason}`);

    const expectedState: unknown = req.cookies?.[OAUTH_STATE_COOKIE];
    res.clearCookie(OAUTH_STATE_COOKIE, { path: '/api/auth/discord' });
    const invite: unknown = req.cookies?.[OAUTH_INVITE_COOKIE];
    res.clearCookie(OAUTH_INVITE_COOKIE, { path: '/api/auth/discord' });

    const { code, state } = req.query;
    if (!isDiscordEnabled) return fail('discord_desativado');
    if (typeof code !== 'string' || typeof state !== 'string' || state !== expectedState) {
      return fail('discord_cancelado');
    }

    try {
      const user = await loginWithDiscord(
        await fetchDiscordUser(code),
        typeof invite === 'string' ? invite : undefined,
      );
      if (user.status === 'BANNED') return fail('conta_suspensa');
      if (req.auth) await endSession(req.auth.sessionId);
      await startSession(req, res, user.id);
      res.redirect(`${env.APP_URL}${user.termsAcceptedAt ? '/' : '/bem-vindo'}`);
    } catch (err) {
      if (err instanceof AppError) return fail(err.code.toLowerCase());
      logger.error({ err }, 'Falha no login com Discord');
      return fail('discord_erro');
    }
  }),
);
