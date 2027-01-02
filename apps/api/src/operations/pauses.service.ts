import { HttpStatus, Inject, Injectable, SetMetadata } from '@nestjs/common';
import {
  PAUSABLE_SURFACE_KEYS,
  PAUSABLE_SURFACES,
  type PausableSurface,
  type PauseView,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

/** Stored in `feature_flags` as `pause.<SURFACE>`; enabled = paused. */
const key = (s: PausableSurface) => `pause.${s}`;
const CACHE_MS = 10_000;

export const PAUSABLE = 'pausableSurface';
/** Marks a route as part of a surface that operators can pause (ADR 0020). */
export const Pausable = (surface: PausableSurface) => SetMetadata(PAUSABLE, surface);

export const pausedError = () =>
  new AppError(
    HttpStatus.SERVICE_UNAVAILABLE,
    'SERVICE_PAUSED',
    'This is paused for a short while. Please try again later.',
  );

/**
 * Incident pause switches (ADR 0020). Reads are cached for 10 seconds per instance, so a pause
 * takes effect everywhere within that time. Changes are audited.
 */
@Injectable()
export class PausesService {
  private cache?: { at: number; paused: Set<PausableSurface> };

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async isPaused(surface: PausableSurface): Promise<boolean> {
    const now = Date.now();
    if (!this.cache || now - this.cache.at > CACHE_MS) {
      const rows = await this.prisma.featureFlag.findMany({
        where: { key: { in: PAUSABLE_SURFACE_KEYS.map(key) }, enabled: true },
        select: { key: true },
      });
      this.cache = {
        at: now,
        paused: new Set(rows.map((r) => r.key.slice('pause.'.length) as PausableSurface)),
      };
    }
    return this.cache.paused.has(surface);
  }

  async assertOpen(surface: PausableSurface): Promise<void> {
    if (await this.isPaused(surface)) throw pausedError();
  }

  async list(): Promise<PauseView[]> {
    const rows = await this.prisma.featureFlag.findMany({
      where: { key: { in: PAUSABLE_SURFACE_KEYS.map(key) } },
    });
    // With anonymous proposals off (ADR 0034) there are no matching runs to pause, so that switch
    // would do nothing: it isn't offered.
    const shown = PAUSABLE_SURFACE_KEYS.filter((s) => s !== 'MATCHING_ENGINE' || this.config.matching.platformProposals);
    return shown.map((surface) => {
      const row = rows.find((r) => r.key === key(surface));
      return {
        surface,
        label: PAUSABLE_SURFACES[surface],
        paused: row?.enabled ?? false,
        updatedAt: row?.updatedAt.toISOString() ?? null,
      };
    });
  }

  async set(
    adminId: string,
    surface: PausableSurface,
    paused: boolean,
    requestId?: string,
  ): Promise<PauseView[]> {
    await this.prisma.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key: key(surface) },
        create: { key: key(surface), enabled: paused, description: PAUSABLE_SURFACES[surface] },
        update: { enabled: paused },
      });
      await this.audit.record(
        {
          actorType: 'ADMIN',
          actorUserId: adminId,
          action: paused ? 'operations.paused' : 'operations.resumed',
          targetType: 'surface',
          metadata: { surface },
          requestId,
        },
        tx,
      );
    });
    this.cache = undefined;
    return this.list();
  }

  /** Test hook: forget the cache so a change applies at once. */
  clearCache() {
    this.cache = undefined;
  }
}
