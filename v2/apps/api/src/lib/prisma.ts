import { PrismaClient } from '@prisma/client';

// Uma única instância do cliente para todo o processo (pool de conexões compartilhado).
export const prisma = new PrismaClient();
