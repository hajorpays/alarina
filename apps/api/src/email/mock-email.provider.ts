import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  EmailDeliveryError,
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from './email-provider';

export interface EmailOutboxEntry extends EmailMessage {
  id: string;
  sentAt: string;
}

/**
 * DEVELOPMENT/TEST MOCK — sends nothing. Emails are held in an in-memory outbox readable only
 * through the dev-only outbox endpoint (non-production) or in tests. Startup validation forbids
 * this provider in staging/production (ADR 0022).
 */
@Injectable()
export class MockEmailProvider implements EmailProvider {
  readonly name = 'mock';
  private readonly outbox: EmailOutboxEntry[] = [];
  private failNext = false;

  send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new EmailDeliveryError(this.name, null));
    }
    const entry: EmailOutboxEntry = {
      ...message,
      id: randomUUID(),
      sentAt: new Date().toISOString(),
    };
    this.outbox.unshift(entry);
    this.outbox.length = Math.min(this.outbox.length, 50);
    return Promise.resolve({ providerRef: `mock-${entry.id}` });
  }

  list(): readonly EmailOutboxEntry[] {
    return this.outbox;
  }

  latestFor(to: string): EmailOutboxEntry | undefined {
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
