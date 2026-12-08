import { PrismaClient } from '@prisma/client';
// Garante que o .env foi carregado e validado antes de conectar, mesmo quando
// este módulo é importado sozinho (scripts, seeds, migrações de dados).
import '../config/env';

// Uma única instância do cliente para todo o processo (pool de conexões compartilhado).
export const prisma = new PrismaClient();
