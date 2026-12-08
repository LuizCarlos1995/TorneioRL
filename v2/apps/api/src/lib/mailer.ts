import { logger } from './logger';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Enquanto não há provedor de e-mail (fase sem nuvem), as mensagens vão para o log
 * da API — o link de verificação/redefinição aparece no terminal.
 * Trocar por SMTP/Resend/SES depois é só implementar a interface Mailer.
 */
class ConsoleMailer implements Mailer {
  async send({ to, subject, text }: MailMessage): Promise<void> {
    logger.info({ mail: { to, subject } }, `📧 E-mail (modo console)\n${text}`);
  }
}

export const mailer: Mailer = new ConsoleMailer();
