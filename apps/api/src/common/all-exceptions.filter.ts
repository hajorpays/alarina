import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { ApiErrorBody } from '@alarina/shared';
import { ErrorReporter } from '../observability/error-reporter';
import { FailureLogService } from '../observability/failure-log.service';
import { MetricsService } from '../observability/metrics.service';
import { routeOf } from '../observability/observability.module';

/**
 * Centralised error responses. Unknown errors become a generic 500 â€” no stack traces,
 * SQL, or entity data ever reach the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly reporter: ErrorReporter,
    private readonly metrics: MetricsService,
    private readonly failures: FailureLogService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof ThrottlerException) {
      res.status(HttpStatus.TOO_MANY_REQUESTS).json({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      } satisfies ApiErrorBody);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const obj = typeof raw === 'string' ? { message: raw } : (raw as Record<string, unknown>);
      const message = Array.isArray(obj.message)
        ? obj.message.join('; ')
        : typeof obj.message === 'string'
          ? obj.message
          : exception.message;
      const { message: _m, error: _e, statusCode: _s, ...rest } = obj;
      res.status(status).json({
        statusCode: status,
        error: HttpStatus[status]?.replace(/_/g, ' ') ?? 'Error',
        message,
        ...rest,
      });
      return;
    }

    // Report the error type, code and stack only â€” never bodies, raw URLs or database messages,
    // which can quote personal data from the failed query (ADR 0018).
    const req = host.switchToHttp().getRequest<Request & { id?: unknown }>();
    const type = exception instanceof Error ? exception.name : 'NonError';
    this.metrics.errors.inc({ type: type.slice(0, 40) });
    this.failures.record('api', req ? `${req.method} ${routeOf(req)}` : undefined, type);
    this.reporter.report(exception, {
      requestId: typeof req?.id === 'string' ? req.id : undefined,
      method: req?.method,
      route: req ? routeOf(req) : undefined,
    });
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Something went wrong on our side. Please try again.',
    } satisfies ApiErrorBody);
  }
}
