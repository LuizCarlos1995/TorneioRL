import { Prisma } from '@prisma/client';

/**
 * true quando o erro é violação de chave única no campo/índice informado
 * (ex.: duas pessoas pegando a mesma gamertag ao mesmo tempo).
 */
export function isUniqueViolation(err: unknown, field: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  const target = err.meta?.target;
  const text = Array.isArray(target) ? target.join(',') : String(target ?? '');
  return text.includes(field);
}
