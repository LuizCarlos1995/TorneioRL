import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler';
import { healthRouter } from './modules/health/health.routes';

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
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/health', healthRouter);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}
