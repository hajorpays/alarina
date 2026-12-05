import { Injectable, Logger } from '@nestjs/common';

export interface ErrorContext {
  requestId?: string;
  /** Route template, e.g. /api/v1/introductions/:id — never the raw URL. */
  route?: string;
  method?: string;
}

/**
 * Replaceable error-monitoring provider (CLAUDE.md §7 "replaceable provider interfaces"). The
 * default writes a structured log line; a hosted service (e.g. Sentry) can be added behind the
 * same interface once an account and a data-processing agreement exist (ADR 0018).
 */
export abstract class ErrorReporter {
  abstract report(error: unknown, context: ErrorContext): void;
}

/**
 * What we are willing to send anywhere: the error type, a code if it has one and the stack frames.
 * The message is dropped for database errors and truncated otherwise, because driver and ORM
 * messages can quote the values of a failed query — which may be personal data.
 */
export function sanitiseError(error: unknown): {
  type: string;
  code?: string;
  message?: string;
  stack?: string;
} {
  const err = error instanceof Error ? error : new Error('Non-error thrown');
  const code = (err as { code?: unknown }).code;
  const isDb = /^Prisma|Postgres|Database/i.test(err.name) || /^P\d{4}$/.test(String(code));
  const stack = err.stack
    ?.split('\n')
    .filter((l) => l.trim().startsWith('at '))
    .slice(0, 15)
    .join('\n');
  return {
    type: err.name,
    code: typeof code === 'string' ? code : undefined,
    message: isDb ? undefined : err.message.slice(0, 200),
    stack,
  };
}

@Injectable()
export class LogErrorReporter extends ErrorReporter {
  private readonly logger = new Logger('Errors');

  report(error: unknown, context: ErrorContext): void {
    this.logger.error({ err: sanitiseError(error), ...context }, 'Unhandled error');
  }
}
