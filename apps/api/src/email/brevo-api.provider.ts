import { Inject, Injectable, Logger } from '@nestjs/common';
import { EMAIL_LOGO_CID } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { isUndeliverable } from './brevo-smtp.provider';
import {
  EmailDeliveryError,
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from './email-provider';

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 15_000;

/** The layout's inline logo (`<img src="cid:…">`), which the web API can't embed. */
const LOGO_IMG = new RegExp(`<img[^>]*src="cid:${EMAIL_LOGO_CID.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`, 'g');

/**
 * Brevo transactional email over its web API (HTTPS), for hosts that block outgoing SMTP ports
 * (Railway's Hobby plan blocks 25, 465, 587 and 2525). Same contract as the SMTP provider: throws
 * on any failure so the job retries and nothing is marked sent; logs carry the HTTP status only,
 * never the recipient, subject, body or key.
 *
 * The API can't embed images by Content-ID, so the layout's inline logo is either pointed at
 * EMAIL_LOGO_URL (a public https image, loaded by the reader's mail app) or left out: the
 * "MyAlárinà" wordmark under it still says who it's from, and nothing loads from the web.
 */
@Injectable()
export class BrevoApiEmailProvider implements EmailProvider {
  readonly name = 'brevo-api';
  private readonly logger = new Logger(BrevoApiEmailProvider.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** ADR 0076: asks Brevo for the account (no email sent), which proves the key works. */
  async verify(): Promise<void> {
    const { apiKey } = this.config.email;
    if (!apiKey) throw new EmailDeliveryError(this.name, null);
    const res = await fetch('https://api.brevo.com/v3/account', {
      headers: { 'api-key': apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new EmailDeliveryError(this.name, res.status);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const { fromAddress, fromName, apiKey, logoUrl } = this.config.email;
    if (!fromAddress || !apiKey) throw new EmailDeliveryError(this.name, null);
    // Refused like a mailbox that doesn't exist, without contacting Brevo.
    if (isUndeliverable(message.to)) throw new EmailDeliveryError(this.name, 400);

    const html = message.html.replace(LOGO_IMG, (tag) =>
      logoUrl ? tag.replace(`cid:${EMAIL_LOGO_CID}`, logoUrl.replace(/"/g, '&quot;')) : '',
    );

    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: fromName, email: fromAddress },
          to: [{ email: message.to }],
          subject: message.subject,
          htmlContent: html,
          textContent: message.text,
          // Brevo groups transactional mail by tag; never personal data.
          tags: [message.tag],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      this.logger.warn({ status: null }, 'Brevo API could not be reached');
      throw new EmailDeliveryError(this.name, null);
    }

    if (res.status !== 201 && res.status !== 202) {
      // The body names the reason (e.g. invalid_parameter) but may echo the address: not logged.
      this.logger.warn({ status: res.status, permanent: res.status === 400 }, 'Brevo API refused the email');
      throw new EmailDeliveryError(this.name, res.status);
    }
    const body = (await res.json().catch(() => ({}))) as { messageId?: unknown };
    return { providerRef: typeof body.messageId === 'string' ? body.messageId : null };
  }
}
