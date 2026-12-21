import { Inject, Injectable } from '@nestjs/common';
import type { InviteView } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { ReferralsService } from './referrals.service';

const DAY = 86_400_000;
/** Only people who joined this recently are looked at (48 hours to become friends, then time to add a photo). */
const LOOK_BACK_MS = 14 * DAY;

/**
 * Bring a friend, both get extra Interested (ADR 0071).
 *
 * Who brought whom is ADR 0066's rule: the earliest friend made within 48 hours of joining, who
 * joined before them. The reward is earned when the friend has added their main photo (ADR 0069),
 * not when a message is sent, so sending to nobody or to a second address of your own earns little.
 * The friend always gets theirs; whoever brought them, at most `inviteBonusPerWeek` friends a week.
 * Staff, hosted profiles and the review world never count. Nothing to do with Plus or money, so it
 * works whether or not the paywall is on.
 */
@Injectable()
export class InviteBonusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly referrals: ReferralsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get amount(): number {
    return this.config.plus.inviteBonus;
  }

  /** What the app needs to offer it: the bonus each side gets, what you have banked, this week's count. */
  async view(userId: string, now = new Date()): Promise<InviteView> {
    const [me, thisWeek] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { bonusInterests: true } }),
      this.invitedThisWeek(userId, now),
    ]);
    return {
      bonus: this.amount,
      bonusLeft: me.bonusInterests,
      friendsThisWeek: thisWeek,
      friendsPerWeek: this.config.plus.inviteBonusPerWeek,
    };
  }

  /** Give any rewards now due. Safe to run often: each reward has its own unique ref. */
  async sweep(now = new Date()): Promise<number> {
    const amount = this.amount;
    if (!amount) return 0;
    const joined = await this.prisma.user.findMany({
      where: {
        ...this.referrals.realMember(),
        createdAt: { gt: new Date(now.getTime() - LOOK_BACK_MS) },
        participantProfile: { photos: { some: { position: 0 } } },
        inviteBonuses: { none: { ref: { startsWith: 'joined:' } } },
      },
      select: { id: true, createdAt: true },
    });
    let given = 0;
    for (const f of joined) {
      const referrerId = await this.referrals.referrerOf(f.id, f.createdAt);
      if (!referrerId) continue;
      given += await this.prisma.$transaction(async (tx) => {
        let n = 0;
        const inRef = `joined:${f.id}`;
        if (await tx.inviteBonus.findUnique({ where: { ref: inRef }, select: { id: true } })) return 0;
        await tx.inviteBonus.create({ data: { userId: f.id, friendId: referrerId, amount, ref: inRef } });
        await tx.user.update({ where: { id: f.id }, data: { bonusInterests: { increment: amount } } });
        n++;
        if ((await this.invitedThisWeek(referrerId, now, tx)) < this.config.plus.inviteBonusPerWeek) {
          await tx.inviteBonus.create({ data: { userId: referrerId, friendId: f.id, amount, ref: `invited:${referrerId}:${f.id}` } });
          await tx.user.update({ where: { id: referrerId }, data: { bonusInterests: { increment: amount } } });
          n++;
        }
        return n;
      });
    }
    return given;
  }

  private invitedThisWeek(userId: string, now: Date, db: Pick<PrismaService, 'inviteBonus'> = this.prisma): Promise<number> {
    return db.inviteBonus.count({ where: { userId, ref: { startsWith: 'invited:' }, createdAt: { gt: new Date(now.getTime() - 7 * DAY) } } });
  }
}
