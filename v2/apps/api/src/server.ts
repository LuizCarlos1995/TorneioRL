import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';

const app = createApp();

const onListen = () => {
  logger.info(
    `API Camp RL v2 rodando em http://${env.HOST ?? 'localhost'}:${env.PORT} (${env.NODE_ENV})`,
  );
};
const server = env.HOST ? app.listen(env.PORT, env.HOST, onListen) : app.listen(env.PORT, onListen);

// Encerramento gracioso: para de aceitar conexões, termina as em andamento
// e fecha o pool do banco (importante em deploys e reinícios na nuvem).
function shutdown(signal: string) {
  logger.info(`${signal} recebido, encerrando...`);
  server.close(async () => {
    await prisma.$disconnect();
    logger.info('Encerrado.');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
