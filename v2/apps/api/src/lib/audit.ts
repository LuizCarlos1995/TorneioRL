import type { Prisma } from '@prisma/client';
import { newId } from './ids';
import { logger } from './logger';
import { prisma } from './prisma';

interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Registra uma ação sensível. Falha no log de auditoria não derruba a operação
 * principal, mas fica registrada no log da aplicação.
 */
export async function audit(entry: AuditEntry, tx: Prisma.TransactionClient = prisma) {
  try {
    await tx.auditLog.create({ data: { id: newId(), ...entry } });
  } catch (err) {
    logger.error({ err, entry }, 'Falha ao gravar audit_log');
  }
}
