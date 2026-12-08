import { AppError } from './errors';

const LINK_RE = /https?:\/\//gi;
const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;

/** Contas novas (menos de 24 h) podem pôr menos links: é o padrão mais comum de spam. */
export function assertLinkLimit(
  user: { createdAt: Date },
  text: string,
  limits: { max: number; newAccountMax: number },
) {
  const links = text.match(LINK_RE)?.length ?? 0;
  const isNew = Date.now() - user.createdAt.getTime() < NEW_ACCOUNT_MS;
  const max = isNew ? limits.newAccountMax : limits.max;
  if (links > max) {
    throw new AppError(
      400,
      isNew
        ? `Contas novas podem colocar no máximo ${max} link(s) por mensagem nas primeiras 24 horas.`
        : `Use no máximo ${max} links por mensagem.`,
      'TOO_MANY_LINKS',
    );
  }
}

/** Mensagem repetida em pouco tempo (copiar e colar em vários lugares). */
export function duplicateError() {
  return new AppError(
    429,
    'Você acabou de enviar essa mesma mensagem. Evite repetir.',
    'DUPLICATE',
  );
}
