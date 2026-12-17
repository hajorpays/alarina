import { HttpStatus, Injectable } from '@nestjs/common';
import type { NigerianState, PlusSettings } from '@prisma/client';
import { CITIES, type City, type PlusSettingsView } from '@alarina/shared';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { PlusSettingsDto } from './dto';
import { PlusService } from './plus.service';

const DAY = 86_400_000;

/**
 * A Plus member's own choices (ADR 0065 §2.3–2.5). Turning something on needs Plus; turning it
 * off never does. Kept when Plus lapses but applied only while they have Plus (`effective`).
 */
@Injectable()
export class PlusSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plus: PlusService,
    private readonly audit: AuditService,
  ) {}

  view(row: PlusSettings | null, now = new Date()): PlusSettingsView {
    const travelling = !!row?.travelState && !!row.travelUntil && row.travelUntil > now;
    return {
      privateMode: row?.privateMode ?? false,
      onlyVerifiedId: row?.onlyVerifiedId ?? false,
      onlyRecommendedTwice: row?.onlyRecommendedTwice ?? false,
      onlyVouchedInMyCircles: row?.onlyVouchedInMyCircles ?? false,
      travel: travelling ? { state: row.travelState!, city: row.travelCity, fromAbroad: row.travelFromAbroad, until: row.travelUntil!.toISOString() } : null,
    };
  }

  async get(userId: string, now = new Date()): Promise<PlusSettingsView> {
    let row = await this.prisma.plusSettings.findUnique({ where: { userId } });
    // A trip that has ended leaves nothing behind (the matching run also sweeps these).
    if (row?.travelUntil && row.travelUntil <= now) {
      row = await this.prisma.plusSettings.update({
        where: { userId },
        data: { travelState: null, travelCity: null, travelFromAbroad: false, travelUntil: null },
      });
    }
    return this.view(row, now);
  }

  /** Settings that apply right now: all off unless they have Plus. */
  async effective(userId: string, now = new Date()): Promise<PlusSettingsView> {
    if (!(await this.plus.has(userId, now))) return this.view(null, now);
    return this.get(userId, now);
  }

  /** Effective settings for many people at once (for filtering candidates). */
  async effectiveMany(userIds: string[], now = new Date()): Promise<Map<string, PlusSettingsView>> {
    const out = new Map<string, PlusSettingsView>();
    if (!userIds.length) return out;
    const withPlus = await this.plus.withPlus(userIds, now);
    const rows = await this.prisma.plusSettings.findMany({ where: { userId: { in: [...withPlus] } } });
    for (const r of rows) out.set(r.userId, this.view(r, now));
    return out;
  }

  async update(userId: string, dto: PlusSettingsDto, requestId?: string, now = new Date()): Promise<PlusSettingsView> {
    const turningOn =
      dto.privateMode === true || dto.onlyVerifiedId === true || dto.onlyRecommendedTwice === true || dto.onlyVouchedInMyCircles === true || !!dto.travel;
    if (turningOn) await this.plus.require(userId, dto.travel ? 'TRAVEL' : dto.privateMode ? 'PRIVATE_MODE' : 'TRUST_FILTERS', now);
    if (dto.travel?.city && (!dto.travel.state || CITIES[dto.travel.city as City]?.state !== dto.travel.state)) {
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', 'Choose a city in that state.');
    }
    const travel =
      dto.travel === undefined
        ? {}
        : dto.travel === null
          ? { travelState: null, travelCity: null, travelFromAbroad: false, travelUntil: null }
          : {
              travelState: dto.travel.state as NigerianState,
              travelCity: dto.travel.city ?? null,
              travelFromAbroad: dto.travel.fromAbroad ?? false,
              travelUntil: new Date(now.getTime() + dto.travel.days * DAY),
            };
    const data = {
      ...(dto.privateMode !== undefined && { privateMode: dto.privateMode }),
      ...(dto.onlyVerifiedId !== undefined && { onlyVerifiedId: dto.onlyVerifiedId }),
      ...(dto.onlyRecommendedTwice !== undefined && { onlyRecommendedTwice: dto.onlyRecommendedTwice }),
      ...(dto.onlyVouchedInMyCircles !== undefined && { onlyVouchedInMyCircles: dto.onlyVouchedInMyCircles }),
      ...travel,
    };
    const row = await this.prisma.plusSettings.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    // Which switches changed, never where someone is travelling to.
    await this.audit.record({ actorType: 'USER', actorUserId: userId, action: 'plus.settings_changed', metadata: { changed: Object.keys(data).filter((k) => !k.startsWith('travel') || k === 'travelState') }, requestId });
    return this.view(row, now);
  }
}
