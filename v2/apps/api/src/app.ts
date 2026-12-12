import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger';
import { loadSession } from './middlewares/auth';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { verifyOrigin } from './middlewares/security';
import { adminRouter } from './modules/admin/admin.routes';
import { authRouter } from './modules/auth/auth.routes';
import { healthRouter } from './modules/health/health.routes';
import { invitesRouter } from './modules/invites/invites.routes';
import { moderationRouter, reportsRouter } from './modules/moderation/moderation.routes';
import { mediaFiles, mediaRouter } from './modules/posts/media.routes';
import { postsRouter } from './modules/posts/posts.routes';
import { rankingRouter, seasonsRouter } from './modules/seasons/seasons.routes';
import { commentsRouter, notificationsRouter } from './modules/social/social.routes';
import { tournamentsRouter } from './modules/tournaments/tournaments.routes';
import { meRouter, usersRouter } from './modules/users/users.routes';

/**
 * Monta a aplicação Express (sem abrir porta), o que facilita testes e reuso.
 * Cada domínio (auth, users, posts, tournaments...) entra como um módulo em
 * src/modules/<dominio>, registrado aqui sob /api/<dominio>.
 */
export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Nunca registrar cookies (contêm o token de sessão).
      redact: ['req.headers.cookie', 'res.headers["set-cookie"]'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  // Imagens públicas (antes da sessão: não precisam de cookie).
  app.use('/api/media', (req, res, next) =>
    req.method === 'GET' ? mediaFiles(req, res, next) : next(),
  );

  app.use('/api', verifyOrigin, loadSession);
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/me', meRouter);
  app.use('/api/admin/invites', invitesRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/tournaments', tournamentsRouter);
  app.use('/api/seasons', seasonsRouter);
  app.use('/api/ranking', rankingRouter);
  app.use('/api/posts', postsRouter);
  app.use('/api/media', mediaRouter);
  app.use('/api/comments', commentsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/moderation', moderationRouter);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
