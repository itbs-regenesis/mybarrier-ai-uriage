import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';
import { logger } from '../logger';

/**
 * Email delivery behind one interface (DECISIONS.md D071). EMAIL_PROVIDER selects:
 *   mock    nothing leaves the server; logs only that a message was "sent" (no address, no content)
 *   resend  Resend HTTPS API (RESEND_API_KEY)
 *   smtp    any SMTP server (SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS), e.g. Google Workspace
 * The recipient address and the PDF exist only in memory for the duration of the call.
 */

export type OutgoingEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachment: { filename: string; content: Buffer; contentType: 'application/pdf' };
};

export interface EmailProvider {
  readonly name: 'mock' | 'resend' | 'smtp';
  send(m: OutgoingEmail): Promise<void>;
}

export class EmailSendError extends Error {
  override readonly name = 'EmailSendError';
}

class MockEmailProvider implements EmailProvider {
  readonly name = 'mock' as const;
  async send(m: OutgoingEmail): Promise<void> {
    logger.info(
      { event: 'email.mock', bytes: m.attachment.content.length },
      'mock email accepted (nothing sent)',
    );
  }
}

class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend' as const;
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly replyTo: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}
  async send(m: OutgoingEmail): Promise<void> {
    const res = await this.fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        to: [m.to],
        ...(this.replyTo ? { reply_to: this.replyTo } : {}),
        subject: m.subject,
        html: m.html,
        text: m.text,
        attachments: [{ filename: m.attachment.filename, content: m.attachment.content.toString('base64') }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new EmailSendError(`Resend responded ${res.status}`);
  }
}

class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp' as const;
  private readonly transport: Transporter;
  constructor(
    private readonly from: string,
    private readonly replyTo: string,
  ) {
    const e = env();
    this.transport = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_SECURE,
      auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined,
      connectionTimeout: 15_000,
      socketTimeout: 20_000,
    });
  }
  async send(m: OutgoingEmail): Promise<void> {
    try {
      const login = env().SMTP_USER;
      await this.transport.sendMail({
        from: this.from,
        to: m.to,
        // The envelope sender is the mailbox we log in with (D106): cPanel (Exim) verifies the envelope
        // sender and refuses with "550 Sender verify failed" when EMAIL_FROM names an address that has
        // no mailbox. The visible From header stays EMAIL_FROM.
        ...(login.includes('@') ? { envelope: { from: login, to: m.to } } : {}),
        replyTo: this.replyTo || undefined,
        subject: m.subject,
        html: m.html,
        text: m.text,
        attachments: [
          {
            filename: m.attachment.filename,
            content: m.attachment.content,
            contentType: m.attachment.contentType,
          },
        ],
      });
    } catch (err) {
      throw new EmailSendError(err instanceof Error ? err.message : 'smtp error');
    }
  }
}

let instance: EmailProvider | null = null;

export function emailProvider(): EmailProvider {
  if (instance) return instance;
  const e = env();
  instance =
    e.EMAIL_PROVIDER === 'resend'
      ? new ResendEmailProvider(e.RESEND_API_KEY, e.EMAIL_FROM, e.EMAIL_REPLY_TO)
      : e.EMAIL_PROVIDER === 'smtp'
        ? new SmtpEmailProvider(e.EMAIL_FROM, e.EMAIL_REPLY_TO)
        : new MockEmailProvider();
  return instance;
}

/** For contract tests only. */
export function createResendProvider(apiKey: string, from: string, fetchFn: typeof fetch): EmailProvider {
  return new ResendEmailProvider(apiKey, from, '', fetchFn);
}
