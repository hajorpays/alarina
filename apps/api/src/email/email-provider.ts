export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export interface EmailMessage {
  /** Recipient address (normalised, lower-case). */
  to: string;
  /** Must be discreet: inbox previews are as visible as a lock screen. */
  subject: string;
  text: string;
  html: string;
  /** Provider-side grouping, e.g. "invitation". Never personal data. */
  tag: string;
}

export interface EmailSendResult {
  providerRef: string | null;
}

/**
 * Replaceable email provider (ADR 0022). Implementations must throw on failure — callers rely
 * on that to avoid claiming an email was sent when it was not.
 */
export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
  /** ADR 0076: checks the provider can be reached and accepts our credentials, without sending. */
  verify?(): Promise<void>;
}

export class EmailDeliveryError extends Error {
  /** `status` is the provider's reply code (an SMTP code for Brevo), when there was one. */
  constructor(
    provider: string,
    readonly status: number | null,
  ) {
    super(`Email delivery failed via ${provider}${status ? ` (code ${status})` : ''}`);
    this.name = 'EmailDeliveryError';
  }
}
