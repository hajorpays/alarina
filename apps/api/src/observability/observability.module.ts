import { Global, Injectable, Module, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ErrorReporter, LogErrorReporter } from './error-reporter';
import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';
import { SentryErrorReporter } from './sentry';

/** Route template for a finished request (never the raw URL, which can contain ids or tokens). */
export function routeOf(req: Request): string {
  const route = (req.route as { path?: string } | undefined)?.path;
  // Nest's 404 fallback is a wildcard route ("{/*splat}"); report it as unmatched.
  return route && !route.includes('*') ? `${req.baseUrl}${route}` : 'unmatched';
}

@Injectable()
export class HttpMetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction) {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      this.metrics.observe(req.method, routeOf(req), res.statusCode, seconds);
    });
    next();
  }
}

@Global()
@Module({
  controllers: [MetricsController],
  providers: [
    MetricsService,
    HttpMetricsMiddleware,
    // Sentry when SENTRY_DSN is set (ADR 0075), otherwise a structured log line.
    { provide: ErrorReporter, useClass: process.env.SENTRY_DSN ? SentryErrorReporter : LogErrorReporter },
  ],
  exports: [MetricsService, ErrorReporter, HttpMetricsMiddleware],
})
export class ObservabilityModule {}
