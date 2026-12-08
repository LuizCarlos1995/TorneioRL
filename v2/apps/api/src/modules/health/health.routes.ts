import { Router } from 'express';
import type { HealthResponse } from '@camprl/shared';
import { APP_VERSION } from '../../config/env';
import { prisma } from '../../lib/prisma';

export const healthRouter = Router();

async function isDatabaseUp(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

// Usado pelo monitoramento/plataforma de deploy para saber se a API está saudável.
healthRouter.get('/', async (_req, res) => {
  const databaseUp = await isDatabaseUp();

  const body: HealthResponse = {
    status: databaseUp ? 'ok' : 'degraded',
    version: APP_VERSION,
    uptimeSeconds: Math.round(process.uptime()),
    checks: { database: databaseUp ? 'up' : 'down' },
    timestamp: new Date().toISOString(),
  };

  res.status(databaseUp ? 200 : 503).json(body);
});
