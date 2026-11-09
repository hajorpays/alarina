import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import type { ApiErrorBody } from '@alarina/shared';

/**
 * Centralised error responses. Unknown errors become a generic 500 — no stack traces,
 * SQL, or entity data ever reach the client.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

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

    // Log the error class and message only; never request bodies.
    const err = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(
      { err: { name: err.name, message: err.message, stack: err.stack } },
      'Unhandled error',
    );
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Something went wrong on our side. Please try again.',
    } satisfies ApiErrorBody);
  }
}
