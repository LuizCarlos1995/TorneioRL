import type { ZodType } from 'zod';
import { ApiError, type FieldErrors } from './api';

/**
 * Valida no navegador com o MESMO schema da API (packages/shared):
 * o usuário vê o erro na hora, e a API continua validando por segurança.
 */
export function validate<T>(schema: ZodType<T>, data: unknown) {
  const result = schema.safeParse(data);
  if (result.success) return { data: result.data, fields: {} as FieldErrors };
  return { data: null, fields: result.error.flatten().fieldErrors as FieldErrors };
}

/** Mensagem e erros por campo a partir de qualquer erro (API ou rede). */
export function errorInfo(err: unknown): { message: string; fields: FieldErrors } {
  if (err instanceof ApiError) return { message: err.message, fields: err.fields };
  return { message: 'Algo deu errado. Tente novamente.', fields: {} };
}
