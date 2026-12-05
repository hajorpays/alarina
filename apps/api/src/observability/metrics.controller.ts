import { Controller, Get, Headers, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../auth/decorators';
import { AppError } from '../common/app-error';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { MetricsService } from './metrics.service';

/**
 * Prometheus scrape endpoint. Disabled (404) unless METRICS_TOKEN is set; then it needs
 * `Authorization: Bearer <token>`. It never uses the session cookie.
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('health/metrics')
export class MetricsController {
  constructor(
    private readonly metrics: MetricsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  async scrape(@Headers('authorization') auth: string | undefined, @Res() res: Response) {
    const token = this.config.metricsToken;
    if (!token) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
    const given = Buffer.from(auth?.startsWith('Bearer ') ? auth.slice(7) : '');
    const want = Buffer.from(token);
    if (given.length !== want.length || !timingSafeEqual(given, want)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Not authorised.');
    }
    res.setHeader('Content-Type', this.metrics.registry.contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(await this.metrics.registry.metrics());
  }
}
