export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsMessage {
  /** E.164 recipient. */
  to: string;
  /** Message text. Must be discreet: never mention dating, matches or relationships. */
  body: string;
}

export interface SmsSendResult {
  /** Provider message reference, if any. */
  providerRef: string | null;
}

/**
 * Replaceable SMS provider (ADR 0008). Implementations must throw on failure —
 * callers rely on that to avoid claiming a message was sent when it was not.
 */
export interface SmsProvider {
  readonly name: string;
  send(message: SmsMessage): Promise<SmsSendResult>;
}

export class SmsDeliveryError extends Error {
  constructor(provider: string) {
    super(`SMS delivery failed via ${provider}`);
    this.name = 'SmsDeliveryError';
  }
}
