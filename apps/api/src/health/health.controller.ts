import { Controller, Get, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { JobQueueService } from '../jobs/job-queue.service';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobQueueService,
  ) {}

  /** Liveness: the process is up. */
  @Get()
  live() {
    return { status: 'ok' };
  }

  /** Readiness: dependencies reachable. Reveals no internal detail on failure. */
  @Get('ready')
  async ready() {
    const database = await this.prisma.$queryRaw`SELECT 1`.then(
      () => 'ok' as const,
      () => 'unavailable' as const,
    );
    const queue = (await this.jobs.ping()) ? ('ok' as const) : ('unavailable' as const);
    const checks = { database, queue };
    if (database !== 'ok' || queue !== 'ok') {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Not ready',
        checks,
      });
    }
    return { status: 'ready', checks };
  }
}
