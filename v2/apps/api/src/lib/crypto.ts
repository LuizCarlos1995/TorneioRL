import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/** Token aleatório (256 bits) para cookies de sessão e links de e-mail. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Guardamos só o SHA-256 dos tokens no banco: quem ler o banco não consegue
 * reutilizar sessões nem links de redefinição.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Parâmetros recomendados pela OWASP para argon2id.
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

// Hash de uma senha qualquer, usado para gastar o mesmo tempo quando o e-mail não
// existe no login (evita descobrir quais e-mails têm conta pelo tempo de resposta).
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('senha-inexistente-para-tempo-constante');
  await verifyPassword(await dummyHash, password);
}
