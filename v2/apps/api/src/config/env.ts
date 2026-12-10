import 'dotenv/config';
import { z } from 'zod';

// Valida as variáveis de ambiente na subida: se algo estiver errado, a API
// nem inicia (falha rápida), em vez de quebrar no meio de uma requisição.
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  /** Interface de rede. Em produção use 127.0.0.1: só o Caddy (na mesma máquina) acessa a API. */
  HOST: z.string().min(1).optional(),
  /**
   * invite = cadastro só com convite; open = qualquer pessoa pode criar conta.
   * Padrão: invite em produção, open em desenvolvimento/testes.
   */
  REGISTRATION_MODE: z.enum(['invite', 'open']).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().startsWith('mysql://', 'DATABASE_URL deve começar com mysql://'),
  /** Endereço público do site. Usado nos links de e-mail, no redirect do OAuth e na checagem de origem (CSRF). */
  APP_URL: z.string().url().default('http://localhost:5173'),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  /** Login com Discord: opcional. Sem as duas variáveis, o botão some e a rota responde 503. */
  DISCORD_CLIENT_ID: z.string().min(1).optional(),
  DISCORD_CLIENT_SECRET: z.string().min(1).optional(),
  /** Pasta das imagens enviadas (armazenamento local até migrar para o Cloudflare R2). */
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  /** E-mail por SMTP (ex.: Gmail com senha de app). Sem SMTP_HOST, os e-mails vão para o log. */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  /** Remetente, ex.: "Camp RL <seu.email@gmail.com>". Padrão: SMTP_USER. */
  MAIL_FROM: z.string().min(1).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Variáveis de ambiente inválidas:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Copie apps/api/.env.example para apps/api/.env e ajuste os valores.');
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
export const APP_VERSION = process.env.npm_package_version ?? '0.1.0';
export const APP_ORIGIN = new URL(env.APP_URL).origin;
/** Cookies com a flag Secure só quando o site é servido por HTTPS (no PC local ele roda em http://). */
export const useSecureCookies = new URL(env.APP_URL).protocol === 'https:';
export const isInviteRequired =
  (env.REGISTRATION_MODE ?? (isProduction ? 'invite' : 'open')) === 'invite';
export const isDiscordEnabled = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
