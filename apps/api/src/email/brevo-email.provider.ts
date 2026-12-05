import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/env';
import {
  EmailDeliveryError,
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from './email-provider';

const ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10_000;

/**
 * Brevo transactional email (ADR 0022), via the v3 HTTP API rather than SMTP so failures come
 * back as status codes. Throws on any non-2xx so the job retries and nothing is marked sent.
 * Logs carry the HTTP status only — never the recipient, subject, body or API key.
 */
@Injectable()
export class BrevoEmailProvider implements EmailProvider {
  readonly name = 'brevo';
  private readonly logger = new Logger(BrevoEmailProvider.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const { brevoApiKey, fromAddress, fromName } = this.config.email;
    if (!brevoApiKey || !fromAddress) throw new EmailDeliveryError(this.name, null);

    let res: Response;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': brevoApiKey,
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromAddress },
          to: [{ email: message.to }],
          subject: message.subject,
          htmlContent: message.html,
          textContent: message.text,
          tags: [message.tag],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      this.logger.warn('Brevo request failed before a response (network or timeout)');
      throw new EmailDeliveryError(this.name, null);
    }
    if (!res.ok) {
      this.logger.warn({ status: res.status }, 'Brevo rejected the email');
      throw new EmailDeliveryError(this.name, res.status);
    }
    const body = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { providerRef: body.messageId ?? null };
  }
}
