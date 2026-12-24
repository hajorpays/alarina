import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { ErrorReporter, sanitiseError, type ErrorContext } from './error-reporter';

/** Text that may leave the server: no email addresses, bearer tokens or long link tokens. */
export function scrubText(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]');
}

const isDbError = (type?: string) => !!type && /^Prisma|Postgres|Database/i.test(type);

/**
 * Sentry for the API (ADR 0075), only when SENTRY_DSN is set. Called once, before the app is
 * built. Errors only (no tracing, no profiling), and nothing personal: the request (URL, headers,
 * cookies, body) and user are removed from every event, database messages are dropped (they can
 * quote a failed query's values), and other text is scrubbed.
 */
export function startSentry(): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? 'production',
    release: process.env.RAILWAY_GIT_COMMIT_SHA,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeBreadcrumb: (b) => (b.category === 'console' || b.category === 'http' ? null : b),
    beforeSend: (event) => {
      delete event.request;
      delete event.user;
      delete event.server_name;
      for (const ex of event.exception?.values ?? []) {
        if (isDbError(ex.type)) delete ex.value;
        else if (ex.value) ex.value = scrubText(ex.value.slice(0, 200));
      }
      if (event.message) event.message = scrubText(event.message);
      return event;
    },
  });
  return true;
}

/** Sends the cleaned error to Sentry and still writes the log line. */
@Injectable()
export class SentryErrorReporter extends ErrorReporter {
  private readonly logger = new Logger('Errors');

  report(error: unknown, context: ErrorContext): void {
    const clean = sanitiseError(error);
    this.logger.error({ err: clean, ...context }, 'Unhandled error');
    // A new error carrying only what sanitiseError allows, never the original object.
    const sent = new Error(clean.message ? scrubText(clean.message) : clean.type);
    sent.name = clean.type;
    sent.stack = `${clean.type}: ${sent.message}\n${clean.stack ?? ''}`;
    Sentry.captureException(sent, {
      tags: { route: context.route ?? 'unknown', method: context.method ?? 'unknown', ...(clean.code ? { code: clean.code } : {}) },
      extra: context.requestId ? { requestId: context.requestId } : undefined,
    });
  }
}
