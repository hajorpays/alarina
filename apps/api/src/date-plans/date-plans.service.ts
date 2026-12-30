import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { DatePlan, DatePlanShare, Prisma } from '@prisma/client';
import {
  DATE_PLACE_MAX,
  DATE_PLAN_MAX_DAYS_AHEAD,
  DATE_PLANS_ACTIVE_MAX,
  SAFE_DATE_LOCATION_LEAD_MS,
  SAFE_DATE_TEXT,
  pairKey,
  safeDateEmail,
  type DatePlanState,
  type DatePlanView,
  type SafeCheckIn,
  type SafeDateHome,
  type SafeDateLocation,
  type WatchStep,
  type WatchView,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { ConversationsService, cleanMessage } from '../conversations/conversations.service';
import { CryptoService } from '../crypto/crypto.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { PUSH_PROVIDER, type PushProvider } from '../push/push-provider';
import { PushDevicesService } from '../push/push-devices.service';
import { RealtimeService } from '../realtime/realtime.service';

import { PLAN_LENGTH, planRunning } from './rules';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Everything goes this long after a plan ends (ADR 0078). */
const KEEP_AFTER_END = 7 * DAY;
/** "Still out (+1 hour)" at most this many times. */
const MAX_EXTENSIONS = 6;
/** The ask, the second ask and the friend's nudge go out under this route (no ids in a push). */
const ROUTE = '/safe-date';
/** Notification buttons the app registers: "I'm home safe" and "Still out". */
const CHECK_IN_CATEGORY = 'safeDateCheckIn';

const firstName = (n?: string | null) => n?.trim().split(/\s+/)[0] || 'Your friend';
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const invalid = (message: string) => new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', message);

/** A plan with its shares and who's in its chat (so the picker can leave the date out). */
const PLAN_INCLUDE = { shares: true, conversation: { select: { members: { select: { userId: true } } } } } as const;
type PlanWithShares = DatePlan & { shares: DatePlanShare[]; conversation: { members: { userId: string }[] } };

/**
 * Safe First Date (ADR 0078). A plan lives in a match or circle chat and needs both people's yes;
 * agreeing to it includes "either of you can share this with one friend". Each person may then
 * share it with one mutual friend, who sees who shared it, the date's first name and main photo,
 * the day, the time and the place, never the chat. "Home safe?" follows; the friend is nudged
 * only if there's no answer. A block or cancellation after the start never stops a check-in.
 */
@Injectable()
export class DatePlansService {
  private readonly logger = new Logger(DatePlansService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeService,
    private readonly pushDevices: PushDevicesService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ─── In the chat ──────────────────────────────────────────────────────────

  /** Sends a plan card. Any card still waiting (or agreed but not started) in this chat is replaced. */
  async propose(userId: string, conversationId: string, startsAtRaw: string, placeRaw: string): Promise<DatePlanView> {
    const startsAt = new Date(startsAtRaw);
    const place = cleanMessage(placeRaw).replace(/\s+/g, ' ');
    const now = new Date();
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() < now.getTime() - 5 * MINUTE) throw invalid('Pick a time that hasn’t passed yet.');
    if (startsAt.getTime() > now.getTime() + DATE_PLAN_MAX_DAYS_AHEAD * DAY) throw invalid(`Plans can be up to ${DATE_PLAN_MAX_DAYS_AHEAD} days ahead.`);
    if (place.length < 2 || place.length > DATE_PLACE_MAX) throw invalid(`Say where, in up to ${DATE_PLACE_MAX} characters.`);

    const out = await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `conversation:${conversationId}`);
      const { c, to } = await this.conversations.sendGuard(tx, userId, conversationId);
      if (c.kind !== 'MATCH' && c.kind !== 'CIRCLE') throw notFound();
      const underway = await tx.datePlan.count({
        where: { conversationId, status: 'CONFIRMED', startsAt: { lte: now, gt: new Date(now.getTime() - PLAN_LENGTH) } },
      });
      if (underway) throw new AppError(HttpStatus.CONFLICT, 'PLAN_UNDERWAY', 'Your plan is happening now. You can make a new one once it’s over.');
      const others = c.members.map((m) => m.userId);
      const active = await tx.datePlan.count({
        where: {
          status: { in: ['PROPOSED', 'CONFIRMED'] },
          startsAt: { gt: now },
          conversationId: { not: conversationId },
          conversation: { members: { some: { userId } } },
        },
      });
      if (active >= DATE_PLANS_ACTIVE_MAX) {
        throw new AppError(HttpStatus.TOO_MANY_REQUESTS, 'PLAN_LIMIT', `You can have up to ${DATE_PLANS_ACTIVE_MAX} plans at a time.`);
      }
      // A new card takes the place of any earlier one here; whoever was told about it sees "Plans changed".
      await tx.datePlan.updateMany({
        where: { conversationId, status: { in: ['PROPOSED', 'CONFIRMED'] }, startsAt: { gt: now } },
        data: { status: 'REPLACED', endedAt: now },
      });
      const plan = await tx.datePlan.create({
        data: { conversationId, proposerId: userId, startsAt, placeEncrypted: this.crypto.encrypt(place) },
        include: PLAN_INCLUDE,
      });
      await this.conversations.write(tx, c, userId, to, { kind: 'DATE_PLAN', text: plan.id });
      return { plan, members: others };
    });
    this.realtime.messageSent(conversationId, out.members);
    return this.view(out.plan, userId);
  }

  /** "Sounds good": only the other person, only while it's waiting and still ahead. */
  async confirm(userId: string, planId: string): Promise<DatePlanView> {
    const out = await this.prisma.$transaction(async (tx) => {
      const plan = await this.memberPlan(tx, userId, planId);
      await lockKey(tx, `conversation:${plan.conversationId}`);
      await this.conversations.sendGuard(tx, userId, plan.conversationId);
      if (plan.proposerId === userId) throw new AppError(HttpStatus.CONFLICT, 'OWN_PLAN', 'They’ll say yes on their side.');
      if (plan.status !== 'PROPOSED' || plan.startsAt <= new Date()) throw new AppError(HttpStatus.CONFLICT, 'PLAN_CLOSED', 'This plan has changed.');
      const updated = await tx.datePlan.update({ where: { id: plan.id }, data: { status: 'CONFIRMED', confirmedAt: new Date() }, include: PLAN_INCLUDE });
      return { updated, members: await this.memberIds(tx, plan.conversationId) };
    });
    this.realtime.messagesChanged(out.updated.conversationId, out.members);
    return this.view(out.updated, userId);
  }

  /** Either person. Before the start it simply goes; after the start, check-ins keep running. */
  async cancel(userId: string, planId: string): Promise<void> {
    const out = await this.prisma.$transaction(async (tx) => {
      const plan = await this.memberPlan(tx, userId, planId);
      await lockKey(tx, `conversation:${plan.conversationId}`);
      if (plan.status !== 'PROPOSED' && plan.status !== 'CONFIRMED') return plan.conversationId;
      const now = new Date();
      await tx.datePlan.update({ where: { id: plan.id }, data: { status: 'CANCELLED', cancelledAt: now, endedAt: now } });
      return plan.conversationId;
    });
    this.realtime.messagesChanged(out, await this.memberIds(this.prisma, out));
  }

  /** The plans in one chat, for its cards. */
  async forConversation(userId: string, conversationId: string): Promise<DatePlanView[]> {
    await this.conversations.membership(this.prisma, userId, conversationId);
    const plans = await this.prisma.datePlan.findMany({
      where: { conversationId },
      include: PLAN_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const friends = await this.names(plans.flatMap((p) => p.shares.filter((s) => s.userId === userId).map((s) => s.friendId)));
    return plans.map((p) => this.view(p, userId, friends));
  }

  // ─── Sharing ──────────────────────────────────────────────────────────────

  /** Share an agreed plan with one mutual friend (choosing again changes the friend). */
  async share(userId: string, planId: string, friendId: string): Promise<DatePlanView> {
    const out = await this.prisma.$transaction(async (tx) => {
      const plan = await this.memberPlan(tx, userId, planId);
      await lockKey(tx, `date-plan:${plan.id}`);
      if (plan.status !== 'CONFIRMED' || plan.startsAt.getTime() + PLAN_LENGTH <= Date.now()) {
        throw new AppError(HttpStatus.CONFLICT, 'PLAN_CLOSED', 'This plan has changed.');
      }
      const members = await this.memberIds(tx, plan.conversationId);
      if (friendId === userId || members.includes(friendId)) throw invalid('Choose a friend who isn’t on this date.');
      if (!(await this.areFriends(tx, userId, friendId))) throw notFound();
      const askAt = new Date(plan.startsAt.getTime() + this.config.safety.safeDate.checkInHours * HOUR);
      const existing = plan.shares.find((s) => s.userId === userId);
      const changed = existing?.friendId !== friendId;
      if (existing) {
        await tx.datePlanShare.update({
          where: { id: existing.id },
          data: changed ? { friendId, friendAlertedAt: null, locationEncrypted: null, locationAt: null } : {},
        });
      } else {
        await tx.datePlanShare.create({ data: { planId: plan.id, userId, friendId, askAt } });
      }
      const fresh = await tx.datePlan.findUniqueOrThrow({ where: { id: plan.id }, include: PLAN_INCLUDE });
      return { fresh, members, changed };
    });
    this.realtime.messagesChanged(out.fresh.conversationId, out.members);
    if (out.changed) {
      const sharer = await this.prisma.user.findUnique({ where: { id: userId }, select: { preferredName: true } });
      const name = firstName(sharer?.preferredName);
      await this.tell(friendId, { title: SAFE_DATE_TEXT.sharedTitle, body: SAFE_DATE_TEXT.shared(name) }, safeDateEmail('shared', name, this.link()));
    }
    return this.view(out.fresh, userId, await this.names([friendId]));
  }

  /** Stop sharing: the friend no longer sees it. */
  async unshare(userId: string, planId: string): Promise<void> {
    const plan = await this.memberPlan(this.prisma, userId, planId);
    await this.prisma.datePlanShare.deleteMany({ where: { planId: plan.id, userId } });
    this.realtime.messagesChanged(plan.conversationId, await this.memberIds(this.prisma, plan.conversationId));
  }

  // ─── Location for the safety friend (ADR 0080) ─────────────────────────

  /**
   * Send your current location to your safety friend. Only the sharer, only from 2 hours before
   * the start until they check in, only while the plan runs. Each point replaces the last.
   */
  async shareLocation(userId: string, planId: string, lat: number, lng: number, accuracy: number | null): Promise<DatePlanView> {
    const share = await this.prisma.datePlanShare.findUnique({ where: { planId_userId: { planId, userId } }, include: { plan: true } });
    if (!share) throw notFound();
    if (!this.locationWindow(share)) throw new AppError(HttpStatus.CONFLICT, 'LOCATION_CLOSED', 'You can share your location from 2 hours before the date until you’re home safe.');
    const point = `${lat.toFixed(6)},${lng.toFixed(6)},${accuracy === null ? '' : Math.round(accuracy)}`;
    await this.prisma.datePlanShare.update({ where: { id: share.id }, data: { locationEncrypted: this.crypto.encrypt(point), locationAt: new Date() } });
    const plan = await this.prisma.datePlan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE });
    return this.view(plan, userId, await this.names([share.friendId]));
  }

  /** Stop sharing your location: the point is deleted at once. */
  async stopLocation(userId: string, planId: string): Promise<void> {
    const { count } = await this.prisma.datePlanShare.updateMany({ where: { planId, userId }, data: { locationEncrypted: null, locationAt: null } });
    if (!count) throw notFound();
  }

  // ─── Home safe? ───────────────────────────────────────────────────────────

  /** "I'm home safe", or "Still out (+1 hour)". */
  async checkIn(userId: string, planId: string, safe: boolean): Promise<DatePlanView> {
    const share = await this.prisma.datePlanShare.findUnique({ where: { planId_userId: { planId, userId } }, include: { plan: true } });
    if (!share) throw notFound();
    const now = new Date();
    if (!share.safeAt) {
      if (safe) {
        await this.prisma.datePlanShare.update({ where: { id: share.id }, data: { safeAt: now, locationEncrypted: null, locationAt: null } });
      } else {
        if (share.extensions >= MAX_EXTENSIONS) throw new AppError(HttpStatus.CONFLICT, 'EXTENSION_LIMIT', 'Tap “I’m home safe” when you’re back.');
        const from = Math.max(now.getTime(), share.askAt.getTime());
        await this.prisma.datePlanShare.update({
          where: { id: share.id },
          data: { askAt: new Date(from + HOUR), askedAt: null, secondAskAt: null, extensions: { increment: 1 } },
        });
      }
    }
    this.realtime.messagesChanged(share.plan.conversationId, await this.memberIds(this.prisma, share.plan.conversationId));
    const plan = await this.prisma.datePlan.findUniqueOrThrow({ where: { id: planId }, include: PLAN_INCLUDE });
    return this.view(plan, userId, await this.names([share.friendId]));
  }

  /** The Safe Date screen: your own check-ins still to do, and the friends you're backing up. */
  async home(userId: string): Promise<SafeDateHome> {
    const now = Date.now();
    const mine = await this.prisma.datePlanShare.findMany({
      where: { userId, safeAt: null, plan: { confirmedAt: { not: null }, startsAt: { gt: new Date(now - PLAN_LENGTH) } } },
      include: { plan: { include: { conversation: { include: { members: { include: { user: { select: { preferredName: true } } } } } } } } },
      orderBy: { askAt: 'asc' },
    });
    const friends = await this.names(mine.map((s) => s.friendId));
    const checkIns = mine
      .filter((s) => this.running(s.plan))
      .map((s) => {
        const date = s.plan.conversation.members.find((m) => m.userId !== userId);
        return {
          planId: s.planId,
          startsAt: s.plan.startsAt.toISOString(),
          place: this.crypto.decrypt(s.plan.placeEncrypted),
          dateName: firstName(date?.user.preferredName),
          state: this.checkInState(s),
          sharedWith: friends.get(s.friendId) ?? 'your friend',
        };
      });
    const watching = await this.prisma.datePlanShare.findMany({
      where: { friendId: userId, createdAt: { gt: new Date(now - 2 * DAY) } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    const views = (await Promise.all(watching.map((w) => this.watch(userId, w.id).catch(() => null)))).filter((v): v is WatchView => !!v);
    return { checkIns, watching: views };
  }

  /** What a safety friend sees (ADR 0078): never the chat, details only while the plan runs. */
  async watch(viewerId: string, shareId: string): Promise<WatchView> {
    const s = await this.prisma.datePlanShare.findUnique({
      where: { id: shareId },
      include: {
        user: { select: { preferredName: true, status: true } },
        plan: { include: { conversation: { include: { members: { include: { user: { select: { preferredName: true } } } } } } } },
      },
    });
    if (!s || s.friendId !== viewerId || s.user.status !== 'ACTIVE') throw notFound();
    if (!(await this.areFriends(this.prisma, viewerId, s.userId))) throw notFound();
    const step = this.step(s);
    const date = s.plan.conversation.members.find((m) => m.userId !== s.userId);
    const chat = await this.prisma.conversation.findUnique({ where: { friendKey: pairKey(viewerId, s.userId) }, select: { id: true, status: true } });
    return {
      id: s.id,
      step,
      sharer: { userId: s.userId, name: firstName(s.user.preferredName) },
      details:
        step === 'PLANNED' || step === 'OUT'
          ? {
              startsAt: s.plan.startsAt.toISOString(),
              place: this.crypto.decrypt(s.plan.placeEncrypted),
              date: { userId: date?.userId ?? '', firstName: firstName(date?.user.preferredName) },
            }
          : null,
      conversationId: chat?.status === 'OPEN' ? chat.id : null,
      location: (step === 'PLANNED' || step === 'OUT') && this.locationWindow(s) ? this.point(s) : null,
    };
  }

  // ─── The sweep (every minute, with the outbox) ────────────────────────────

  /** Asks, second asks and the friend's nudge; then tidies plans away. Safe to run anywhere, any time. */
  async sweep(now = new Date()): Promise<{ asked: number; nudged: number; deleted: number }> {
    const { graceMinutes, friendAfterMinutes } = this.config.safety.safeDate;
    let asked = 0;
    let nudged = 0;
    const due = await this.prisma.datePlanShare.findMany({
      where: {
        safeAt: null,
        friendAlertedAt: null,
        askAt: { lte: now },
        plan: { confirmedAt: { not: null }, startsAt: { gt: new Date(now.getTime() - PLAN_LENGTH) } },
      },
      include: { plan: true, user: { select: { preferredName: true } } },
      take: 200,
    });
    for (const s of due) {
      if (!this.running(s.plan, now)) continue;
      // Claim the step first, so two sweeps never send the same thing twice.
      if (!s.askedAt) {
        if (await this.claim(s.id, { askedAt: null }, { askedAt: now })) {
          asked++;
          await this.tell(s.userId, { title: SAFE_DATE_TEXT.askTitle, body: SAFE_DATE_TEXT.ask, category: CHECK_IN_CATEGORY }, safeDateEmail('ask', '', this.link()));
        }
      } else if (!s.secondAskAt && now.getTime() >= s.askedAt.getTime() + graceMinutes * MINUTE) {
        if (await this.claim(s.id, { secondAskAt: null }, { secondAskAt: now })) {
          asked++;
          await this.tell(s.userId, { title: SAFE_DATE_TEXT.askTitle, body: SAFE_DATE_TEXT.ask, category: CHECK_IN_CATEGORY }, null);
        }
      } else if (s.secondAskAt && now.getTime() >= s.secondAskAt.getTime() + friendAfterMinutes * MINUTE) {
        if ((await this.areFriends(this.prisma, s.userId, s.friendId)) && (await this.claim(s.id, { friendAlertedAt: null }, { friendAlertedAt: now }))) {
          nudged++;
          const name = firstName(s.user.preferredName);
          await this.tell(s.friendId, { title: SAFE_DATE_TEXT.lateTitle, body: SAFE_DATE_TEXT.late(name) }, safeDateEmail('late', name, this.link()));
        }
      }
    }
    const deleted = await this.tidy(now);
    return { asked, nudged, deleted };
  }

  /**
   * Retention (ADR 0078): a plan cancelled, replaced or left unanswered before it started goes at
   * once, as does one whose chat closed before it started; anything else goes 7 days after it ends.
   * Shares between people who are no longer friends go too.
   */
  private async tidy(now: Date): Promise<number> {
    const before = await this.prisma.datePlan.deleteMany({
      where: {
        OR: [
          { status: { in: ['CANCELLED', 'REPLACED'] }, OR: [{ cancelledAt: null }, { cancelledAt: { lt: this.prisma.datePlan.fields.startsAt } }] },
          { status: 'PROPOSED', startsAt: { lte: now } },
          { status: { in: ['PROPOSED', 'CONFIRMED'] }, startsAt: { gt: now }, conversation: { status: 'CLOSED' } },
        ],
      },
    });
    // A chat that closed after the start: the plan stops, check-ins don't.
    await this.prisma.datePlan.updateMany({
      where: { status: 'CONFIRMED', startsAt: { lte: now }, conversation: { status: 'CLOSED' } },
      data: { status: 'CANCELLED', cancelledAt: now, endedAt: now },
    });
    await this.prisma.datePlan.updateMany({
      where: { status: 'CONFIRMED', startsAt: { lte: new Date(now.getTime() - PLAN_LENGTH) } },
      data: { status: 'ENDED', endedAt: now },
    });
    // Location stops the moment there's no reason for it (ADR 0080): home safe, or the plan is over or changed.
    await this.prisma.datePlanShare.updateMany({
      where: {
        locationAt: { not: null },
        OR: [
          { safeAt: { not: null } },
          { plan: { startsAt: { lte: new Date(now.getTime() - PLAN_LENGTH) } } },
          { plan: { status: { in: ['REPLACED', 'PROPOSED', 'ENDED'] } } },
          { plan: { status: 'CANCELLED', OR: [{ cancelledAt: null }, { cancelledAt: { lt: this.prisma.datePlan.fields.startsAt } }] } },
        ],
      },
      data: { locationEncrypted: null, locationAt: null },
    });
    const old = await this.prisma.datePlan.deleteMany({
      where: { endedAt: { lte: new Date(now.getTime() - KEEP_AFTER_END) } },
    });
    const shares = await this.prisma.datePlanShare.findMany({ where: { safeAt: null }, select: { id: true, userId: true, friendId: true }, take: 500 });
    const gone: string[] = [];
    for (const s of shares) if (!(await this.areFriends(this.prisma, s.userId, s.friendId))) gone.push(s.id);
    if (gone.length) await this.prisma.datePlanShare.deleteMany({ where: { id: { in: gone } } });
    return before.count + old.count;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async claim(id: string, where: Prisma.DatePlanShareWhereInput, data: Prisma.DatePlanShareUpdateInput): Promise<boolean> {
    const r = await this.prisma.datePlanShare.updateMany({ where: { id, safeAt: null, ...where }, data });
    return r.count === 1;
  }

  /**
   * A safety message goes straight out, at any hour (ADR 0078: safety ignores quiet hours), by push
   * where the person has the app, otherwise by email. Never throws: a failed send is logged and the
   * next step still comes.
   */
  private async tell(userId: string, push: { title: string; body: string; category?: string }, mail: { subject: string; text: string; html: string } | null) {
    try {
      const targets = await this.pushDevices.targets(userId);
      if (targets.length) {
        const r = await this.push.send(targets, { ...push, url: ROUTE });
        if (r.invalid.length) await this.pushDevices.remove(r.invalid);
        if (r.delivered.length) return;
      }
      if (!mail) return;
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailEncrypted: true, status: true } });
      if (!u?.emailEncrypted || u.status !== 'ACTIVE') return;
      await this.email.send({ to: this.crypto.decrypt(u.emailEncrypted), tag: 'safe-date', ...mail });
    } catch (e) {
      this.logger.warn({ err: (e as Error).name }, 'Safe Date message not sent');
    }
  }

  private link(): string {
    return `${this.config.webBaseUrl}${ROUTE}`;
  }

  private async memberPlan(db: Db, userId: string, planId: string): Promise<PlanWithShares> {
    const plan = await db.datePlan.findFirst({
      where: { id: planId, conversation: { members: { some: { userId } } } },
      include: PLAN_INCLUDE,
    });
    if (!plan) throw notFound();
    return plan;
  }

  private async memberIds(db: Db, conversationId: string): Promise<string[]> {
    return (await db.conversationMember.findMany({ where: { conversationId }, select: { userId: true } })).map((m) => m.userId);
  }

  private async areFriends(db: Db, a: string, b: string): Promise<boolean> {
    const [lowId, highId] = pairKey(a, b).split(':') as [string, string];
    return (await db.friendship.count({ where: { lowId, highId, status: 'ACCEPTED' } })) > 0;
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, preferredName: true } });
    return new Map(users.map((u) => [u.id, firstName(u.preferredName)]));
  }

  /** From 2 hours before the start until home safe, while the plan runs. */
  private locationWindow(s: DatePlanShare & { plan: DatePlan }, now = new Date()): boolean {
    if (s.safeAt) return false;
    if (s.plan.startsAt.getTime() - SAFE_DATE_LOCATION_LEAD_MS > now.getTime()) return false;
    return this.running(s.plan, now);
  }

  private point(s: DatePlanShare): SafeDateLocation | null {
    if (!s.locationEncrypted || !s.locationAt) return null;
    const [lat, lng, acc] = this.crypto.decrypt(s.locationEncrypted).split(',');
    return { lat: Number(lat), lng: Number(lng), accuracy: acc ? Number(acc) : null, at: s.locationAt.toISOString() };
  }

  private running(plan: DatePlan, now = new Date()): boolean {
    return planRunning(plan, now);
  }

  private checkInState(s: DatePlanShare): SafeCheckIn {
    if (s.safeAt) return 'SAFE';
    return s.askedAt ? 'ASKED' : 'NOT_YET';
  }

  private step(s: DatePlanShare & { plan: DatePlan }): WatchStep {
    if (s.safeAt) return 'SAFE';
    if (!this.running(s.plan)) return 'CHANGED';
    return s.plan.startsAt.getTime() <= Date.now() ? 'OUT' : 'PLANNED';
  }

  private state(plan: DatePlan, now = new Date()): DatePlanState {
    if (plan.status === 'REPLACED' || plan.status === 'CANCELLED') return 'CHANGED';
    if (plan.status === 'ENDED') return 'ENDED';
    if (plan.status === 'PROPOSED') return plan.startsAt <= now ? 'CHANGED' : 'WAITING';
    if (plan.startsAt.getTime() + PLAN_LENGTH <= now.getTime()) return 'ENDED';
    return plan.startsAt <= now ? 'UNDERWAY' : 'CONFIRMED';
  }

  private view(plan: PlanWithShares, userId: string, friends = new Map<string, string>()): DatePlanView {
    const now = new Date();
    const state = this.state(plan, now);
    const mineShare = plan.shares.find((s) => s.userId === userId) ?? null;
    const live = state === 'CONFIRMED' || state === 'UNDERWAY';
    return {
      id: plan.id,
      withUserId: plan.conversation.members.find((m) => m.userId !== userId)?.userId ?? null,
      mine: plan.proposerId === userId,
      state,
      startsAt: plan.startsAt.toISOString(),
      place: this.crypto.decrypt(plan.placeEncrypted),
      canConfirm: state === 'WAITING' && plan.proposerId !== userId,
      canChange: state === 'WAITING' || state === 'CONFIRMED',
      sharedWith: mineShare ? { userId: mineShare.friendId, name: friends.get(mineShare.friendId) ?? 'your friend' } : null,
      otherShared: plan.shares.some((s) => s.userId !== userId),
      canShare: live,
      checkIn: mineShare ? { state: this.checkInState(mineShare), askAt: mineShare.askAt.toISOString() } : null,
      location: {
        canShare: !!mineShare && this.locationWindow({ ...mineShare, plan }, now),
        sharedAt: mineShare?.locationAt && !mineShare.safeAt ? mineShare.locationAt.toISOString() : null,
      },
    };
  }
}
