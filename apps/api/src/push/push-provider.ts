export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushTarget {
  /** Our push_devices row id. */
  deviceId: string;
  /** Decrypted provider token. Never logged. */
  token: string;
}

export interface PushSendResult {
  /** Devices the provider accepted the message for. */
  delivered: string[];
  /** Devices whose token is no longer valid (app removed, permission revoked); delete them. */
  invalid: string[];
}

/**
 * Replaceable push provider (ADR 0026). Every message carries the same generic title and body
 * (`notificationPush`), never names or anything about matches. Implementations throw when the
 * provider itself can't be reached, so the caller never claims a send that didn't happen.
 */
export interface PushProvider {
  readonly name: string;
  send(targets: PushTarget[], message: { title: string; body: string }): Promise<PushSendResult>;
}

export class PushDeliveryError extends Error {
  constructor(provider: string) {
    super(`Push delivery failed via ${provider}`);
    this.name = 'PushDeliveryError';
  }
}
