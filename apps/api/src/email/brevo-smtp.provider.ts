import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPPool from 'nodemailer/lib/smtp-pool';
import { EMAIL_LOGO_CID } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import {
  EmailDeliveryError,
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from './email-provider';
import { EMAIL_LOGO_PNG_BASE64 } from './logo';

/** The logo, attached inline to every email and shown by the layout as `cid:` (no web fetch). */
const LOGO = Buffer.from(EMAIL_LOGO_PNG_BASE64, 'base64');

/**
 * Domains reserved for tests and examples (RFC 2606/6761): they can never receive mail, so we
 * never hand them to Brevo, where they would only bounce and hurt the sender's reputation.
 */
const RESERVED = /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|[^@]+\.(?:invalid|test|example|localhost))$|@(?:invalid|test|example|localhost)$/i;
export const isUndeliverable = (address: string) => RESERVED.test(address.trim());

/** SMTP reply codes worth no retry: the address or the message itself was refused. */
const isPermanent = (code: number | undefined) => code !== undefined && code >= 500 && code < 600;

/**
 * Brevo transactional email over its SMTP relay (ADR 0022), the same way as AY Sync Labs'
 * other apps: nodemailer to smtp-relay.brevo.com:587 with STARTTLS and the account's SMTP login.
 * Throws on any failure so the job retries and nothing is marked sent. Logs carry the SMTP reply
 * code only, never the recipient, subject, body or credentials.
 */
@Injectable()
export class BrevoSmtpEmailProvider implements EmailProvider, OnModuleDestroy {
  readonly name = 'brevo';
  private readonly logger = new Logger(BrevoSmtpEmailProvider.name);
  private transporter: Transporter<SMTPPool.SentMessageInfo> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private transport(): Transporter<SMTPPool.SentMessageInfo> {
    const { smtp } = this.config.email;
    if (!smtp.user || !smtp.pass) throw new EmailDeliveryError(this.name, null);
    this.transporter ??= nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465, // 587 upgrades with STARTTLS, which is then required
      requireTLS: smtp.port !== 465,
      auth: { user: smtp.user, pass: smtp.pass },
      pool: true,
      maxConnections: 3,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    return this.transporter;
  }

  /** ADR 0076: connects and signs in to the relay without sending anything. */
  async verify(): Promise<void> {
    await this.transport().verify();
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const { fromAddress, fromName } = this.config.email;
    if (!fromAddress) throw new EmailDeliveryError(this.name, null);
    // Refused like a mailbox that doesn't exist (550), without contacting Brevo.
    if (isUndeliverable(message.to)) throw new EmailDeliveryError(this.name, 550);
    try {
      const info = await this.transport().sendMail({
        from: { name: fromName, address: fromAddress },
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
        // Brevo groups transactional mail by this header; never personal data.
        headers: { 'X-Mailin-Tag': message.tag },
        attachments: message.html.includes(`cid:${EMAIL_LOGO_CID}`)
          ? [{ filename: 'alarina.png', content: LOGO, contentType: 'image/png', cid: EMAIL_LOGO_CID, contentDisposition: 'inline' }]
          : [],
      });
      return { providerRef: info.messageId ?? null };
    } catch (e) {
      if (e instanceof EmailDeliveryError) throw e;
      const code = (e as { responseCode?: number }).responseCode;
      this.logger.warn({ code: code ?? null, permanent: isPermanent(code) }, 'Brevo SMTP refused or failed the email');
      throw new EmailDeliveryError(this.name, code ?? null);
    }
  }

  onModuleDestroy() {
    this.transporter?.close();
  }
}
