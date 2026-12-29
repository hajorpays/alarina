import { Injectable } from '@nestjs/common';
import { PushDeliveryError, type PushMessage, type PushProvider, type PushSendResult, type PushTarget } from './push-provider';

export interface PushOutboxEntry {
  deviceId: string;
  token: string;
  title: string;
  body: string;
  url?: string;
  category?: string;
  sentAt: string;
}

/**
 * DEVELOPMENT/TEST MOCK — sends nothing. Startup validation refuses it in staging/production.
 * Tokens containing "Invalid" are reported as no longer registered, to exercise clean-up.
 */
@Injectable()
export class MockPushProvider implements PushProvider {
  readonly name = 'mock';
  private readonly outbox: PushOutboxEntry[] = [];
  private failNext = false;

  send(targets: PushTarget[], message: PushMessage): Promise<PushSendResult> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new PushDeliveryError(this.name));
    }
    const result: PushSendResult = { delivered: [], invalid: [] };
    for (const t of targets) {
      if (t.token.includes('Invalid')) {
        result.invalid.push(t.deviceId);
        continue;
      }
      this.outbox.unshift({ ...t, ...message, sentAt: new Date().toISOString() });
      result.delivered.push(t.deviceId);
    }
    this.outbox.length = Math.min(this.outbox.length, 50);
    return Promise.resolve(result);
  }

  list(): readonly PushOutboxEntry[] {
    return this.outbox;
  }

  clear(): void {
    this.outbox.length = 0;
  }

  simulateFailureOnce(): void {
    this.failNext = true;
  }
}
