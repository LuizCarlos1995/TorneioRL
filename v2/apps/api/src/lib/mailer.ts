import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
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
 * Sem SMTP configurado (desenvolvimento), as mensagens vão para o log da API:
 * o link de verificação/redefinição aparece no terminal.
 */
class ConsoleMailer implements Mailer {
  async send({ to, subject, text }: MailMessage): Promise<void> {
    logger.info({ mail: { to, subject } }, `📧 E-mail (modo console)\n${text}`);
  }
}

/**
 * Envio real por SMTP (ex.: Gmail com senha de app). Uma falha de envio vira log
 * de erro e não derruba a ação que pediu o e-mail (cadastro, "esqueci a senha"):
 * a pessoa pode pedir o reenvio depois.
 */
class SmtpMailer implements Mailer {
  constructor(
    private readonly transporter: Transporter,
    private readonly from: string,
  ) {}

  async send({ to, subject, text }: MailMessage): Promise<void> {
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, text });
      logger.info({ mail: { subject } }, 'E-mail enviado');
    } catch (err) {
      logger.error({ err, mail: { subject } }, 'Falha ao enviar e-mail');
    }
  }
}

function createMailer(): Mailer {
  if (!env.SMTP_HOST) return new ConsoleMailer();
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465, // 465 = TLS direto; 587 = STARTTLS
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  return new SmtpMailer(transporter, env.MAIL_FROM ?? env.SMTP_USER ?? 'Camp RL');
}

export const mailer: Mailer = createMailer();
