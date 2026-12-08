import pino from 'pino';
import { env, isProduction } from '../config/env';

// Logs estruturados (JSON) em produção; legíveis no terminal em desenvolvimento.
export const logger = pino({
  level: env.LOG_LEVEL,
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss' },
        },
      }),
});
