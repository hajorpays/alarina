import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  SmsDeliveryError,
  type SmsMessage,
  type SmsProvider,
  type SmsSendResult,
} from './sms-provider';

export interface OutboxEntry extends SmsMessage {
  id: string;
  sentAt: string;
}

/**
 * DEVELOPMENT/TEST MOCK — sends nothing. Messages are held in an in-memory outbox that is
 * readable only through the dev-only outbox endpoint (non-production) or in tests.
 * Startup validation forbids this provider in staging/production (ADR 0008).
 */
@Injectable()
export class MockSmsProvider implements SmsProvider {
  readonly name = 'mock';
  private readonly outbox: OutboxEntry[] = [];
  private failNext = false;

  send(message: SmsMessage): Promise<SmsSendResult> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new SmsDeliveryError(this.name));
    }
    const entry: OutboxEntry = { ...message, id: randomUUID(), sentAt: new Date().toISOString() };
    this.outbox.unshift(entry);
    this.outbox.length = Math.min(this.outbox.length, 50);
    return Promise.resolve({ providerRef: `mock-${entry.id}` });
  }

  list(): readonly OutboxEntry[] {
    return this.outbox;
  }

  latestFor(to: string): OutboxEntry | undefined {
    return this.outbox.find((m) => m.to === to);
  }

  clear(): void {
    this.outbox.length = 0;
  }

  /** Test hook: make the next send fail, to verify we never pretend delivery succeeded. */
  simulateFailureOnce(): void {
    this.failNext = true;
  }
}
