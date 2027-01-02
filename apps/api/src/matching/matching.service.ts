import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  ConsentType,
  Prisma,
  ProposalStatus,
  ProposalType,
  TrustPermission,
} from '@prisma/client';
import {
  ageOn,
  checkEligibility,
  genotypesCompatible,
  defaultDisclosure,
  MATCHING_ENGINE_VERSION,
  pairKey,
  scoreMatch,
  reasonsFor,
  type DisclosureSettings,
  type Faith,
  type FaithImportance,
  type Genotype,
  type City,
  type Gender,
  type NigerianState,
  type Interest,
  type MatchProfile,
  type MatchReason,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../crypto/crypto.service';
import { lockKey } from '../common/db-lock';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LaunchService } from '../operations/launch.service';
import { PausesService } from '../operations/pauses.service';
import { PlusService } from '../plus/plus.service';

const DAY = 86_400_000;
export const OPEN_STATUSES: ProposalStatus[] = ['QUEUED', 'AWAITING_RESPONSES', 'CONFIRMED'];
const PARTICIPATION: ConsentType[] = ['MATCHMAKING_PARTICIPATION', 'PREFERENCE_PROCESSING'];

/** A participant who may be introduced right now, with what the engine may use. */
export interface Ready {
  profile: MatchProfile;
  disclosure: DisclosureSettings;
  /** Also opted in to platform-wide discovery (CLAUDE.md §6.8, invariant 9). */
  discoverable: boolean;
  /** App Store review world: only ever paired with others in it (docs/app-store-submission.md). */
  reviewDemo: boolean;
}

export interface MatchingRunResult {
  ran: boolean;
  reason?: 'PAIRINGS_NOT_CONFIGURED' | 'PAUSED' | 'PROPOSALS_OFF';
  expired: number;
  activated: number;
  evaluated: number;
  eligible: number;
  proposed: number;
}

const PROFILE_INCLUDE = {
  user: { select: { reviewDemo: true } },
  intention: true,
  preferences: true,
  pool: true,
  disclosure: true,
} satisfies Prisma.ParticipantProfileInclude;

/**
 * The rules-based engine's runtime (CLAUDE.md §6.8, ADR 0015): builds eligible profiles, runs
 * platform-wide discovery across unrelated networks, activates queued friend suggestions once both
 * people are eligible, and expires what has run out of time. Decrypts sensitive answers
 * in-process only; nothing about a person's answers is logged or stored with a candidate.
 */
@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly notifications: NotificationsService,
    private readonly pauses: PausesService,
    private readonly plus: PlusService,
    private readonly launch: LaunchService,
  ) {}

  private get pairings() {
    return this.config.participation.allowedPairings;
  }

  // ─── Who is ready ──────────────────────────────────────────────────────────

  /**
   * Participants who may be introduced now: account and profile active, both participation
   * consents, identity VERIFIED (when required, ADR 0031), available to meet, not paused, and every required answer given.
   */
  async ready(db: Db, now: Date, userIds?: string[], opts: { travel?: boolean } = {}): Promise<Map<string, Ready>> {
    const rows = await db.participantProfile.findMany({
      where: {
        status: 'ACTIVE',
        // Removed from matching by a safety reviewer (ADR 0016).
        user: { status: 'ACTIVE', matchingRestrictedAt: null },
        ...(userIds ? { userId: { in: userIds } } : {}),
      },
      include: PROFILE_INCLUDE,
    });
    const ids = rows.map((r) => r.userId);
    const [verified, consents] = await Promise.all([
      db.verificationRecord.findMany({
        where: { userId: { in: ids }, status: 'VERIFIED', expiresAt: { gt: now } },
        select: { userId: true },
      }),
      db.consentRecord.findMany({
        where: {
          userId: { in: ids },
          status: 'GRANTED',
          withdrawnAt: null,
          type: { in: [...PARTICIPATION, 'PLATFORM_DISCOVERY'] },
        },
        select: { userId: true, type: true },
      }),
    ]);
    const verifiedSet = new Set(verified.map((v) => v.userId));
    const consentMap = new Map<string, Set<ConsentType>>();
    for (const c of consents) {
      const set = consentMap.get(c.userId) ?? new Set<ConsentType>();
      set.add(c.type);
      consentMap.set(c.userId, set);
    }

    const out = new Map<string, Ready>();
    for (const r of rows) {
      const granted = consentMap.get(r.userId);
      // ADR 0031: ID verification is required only when REQUIRE_ID_VERIFICATION=true.
      // The App Store review world has no NIN to check; those accounts show no "ID verified" chip.
      if (this.config.verification.required && !verifiedSet.has(r.userId) && !r.user.reviewDemo) continue;
      if (!PARTICIPATION.every((t) => granted?.has(t))) continue;
      if (!r.intention?.availableToMeet) continue;
      const pool = r.pool;
      const paused = pool?.status === 'PAUSED' && (!pool.pausedUntil || pool.pausedUntil > now);
      if (paused) continue;
      const profile = this.toProfile(r, now);
      if (!profile) continue;
      const disclosure = defaultDisclosure();
      for (const d of r.disclosure) disclosure[d.field] = d.level;
      const optedIn = pool?.status === 'OPTED_IN' || pool?.status === 'PAUSED'; // PAUSED here = pause over
      out.set(r.userId, {
        profile,
        disclosure,
        discoverable: optedIn && Boolean(granted?.has('PLATFORM_DISCOVERY')),
        reviewDemo: r.user.reviewDemo,
      });
    }
    return opts.travel ? this.withTravel(db, out, now) : out;
  }

  /**
   * Travel Mode (ADR 0065 §2.5), for open singles only: while a Plus member's travel is on, they
   * are placed at the travel state/city in both directions and want to meet people there. Others'
   * location preferences must accept that place. Every other rule is unchanged.
   * Lapsed Plus or an ended trip: home again. Returns a copy; `ready` is left as it was.
   */
  async withTravel(db: Db, ready: Map<string, Ready>, now: Date): Promise<Map<string, Ready>> {
    const out = new Map(ready);
    if (!ready.size) return out;
    const rows = await db.plusSettings.findMany({
      where: { travelState: { not: null }, travelUntil: { gt: now }, ...(ready.size <= 500 ? { userId: { in: [...ready.keys()] } } : {}) },
      select: { userId: true, travelState: true, travelCity: true },
    });
    const travelling = rows.filter((r) => ready.has(r.userId));
    if (!travelling.length) return out;
    const withPlus = await this.plus.withPlus(travelling.map((r) => r.userId), now);
    for (const t of travelling) {
      const r = ready.get(t.userId);
      if (!r || !withPlus.has(t.userId)) continue;
      // Owner, 2026-12-16: the trip is where they want to meet people, so the destination is
      // their location preference while it lasts ("Lagos only" at home still meets Abuja on a trip).
      const area = (t.travelCity ?? null) as City | null;
      out.set(t.userId, {
        ...r,
        profile: { ...r.profile, state: t.travelState as NigerianState, area, partnerStates: [t.travelState as NigerianState], partnerAreas: area ? [area] : [] },
      });
    }
    return out;
  }

  /** A trip that has ended leaves nothing behind: the place is cleared (data minimisation). */
  private async clearEndedTravel(now: Date): Promise<void> {
    await this.prisma.plusSettings.updateMany({
      where: { travelUntil: { lte: now } },
      data: { travelState: null, travelCity: null, travelFromAbroad: false, travelUntil: null },
    });
  }

  private toProfile(
    r: Prisma.ParticipantProfileGetPayload<{ include: typeof PROFILE_INCLUDE }>,
    now: Date,
  ): MatchProfile | null {
    const pr = r.preferences;
    const i = r.intention;
    if (
      !r.dateOfBirthEncrypted ||
      !r.state ||
      !r.genderEncrypted ||
      !r.seekingGenderEncrypted ||
      !i ||
      !pr ||
      pr.ageMin == null ||
      pr.ageMax == null ||
      pr.hasChildren == null ||
      !pr.wantsChildren ||
      !pr.smoking ||
      !pr.drinking
    ) {
      return null;
    }
    const dec = (v: string | null) => (v ? this.crypto.decrypt(v) : null);
    return {
      userId: r.userId,
      age: ageOn(this.crypto.decrypt(r.dateOfBirthEncrypted), now),
      state: r.state,
      area: (r.area ?? null) as City | null,
      gender: this.crypto.decrypt(r.genderEncrypted) as Gender,
      seekingGender: this.crypto.decrypt(r.seekingGenderEncrypted) as Gender,
      intention: i.intention,
      openToMarriage: i.openToMarriage,
      openToSerious: i.openToSerious,
      marriageTimeline: i.marriageTimeline,
      ageMin: pr.ageMin,
      ageMax: pr.ageMax,
      partnerStates: pr.partnerStates,
      partnerAreas: pr.partnerAreas as City[],
      hasChildren: pr.hasChildren,
      wantsChildren: pr.wantsChildren,
      smoking: pr.smoking,
      drinking: pr.drinking,
      relocation: pr.relocation,
      familyInvolvement: pr.familyInvolvement,
      intercultural: pr.intercultural,
      dealBreakers: pr.dealBreakers,
      interests: pr.interests as Interest[],
      faith: dec(pr.faithEncrypted) as Faith | null,
      faithImportance: dec(pr.faithImportanceEncrypted) as FaithImportance | null,
      genotype: dec(pr.genotypeEncrypted) as Genotype | null,
    };
  }

  /** ADR 0038: whether two people's genotypes let them see each other at all. */
  async genotypeFits(db: Db, a: string, b: string): Promise<boolean> {
    const rows = await db.participantPreferences.findMany({ where: { userId: { in: [a, b] } }, select: { userId: true, genotypeEncrypted: true } });
    const of = (id: string) => {
      const v = rows.find((r) => r.userId === id)?.genotypeEncrypted;
      return v ? (this.crypto.decrypt(v) as Genotype) : null;
    };
    return genotypesCompatible(of(a), of(b));
  }

  /**
   * Whether two people could ever be put forward to each other, for a matchmaker pairing them
   * (CLAUDE.md §6.10 A). False when a rule rules them out: who each is looking for, genotype
   * (ADR 0038), a block, or, once both have finished setup, any other hard constraint. Answers
   * not given yet aren't held against them; activation checks everything again later.
   * The caller only ever says "not a fit", never which rule.
   */
  async pairFit(db: Db, a: string, b: string, now = new Date()): Promise<boolean> {
    if (a === b) return false;
    if (!(await this.sameWorld(db, a, b))) return false;
    if (await this.isBlocked(db, a, b)) return false;
    const [profiles, prefs] = await Promise.all([
      db.participantProfile.findMany({ where: { userId: { in: [a, b] } }, select: { userId: true, genderEncrypted: true, seekingGenderEncrypted: true } }),
      db.participantPreferences.findMany({ where: { userId: { in: [a, b] } }, select: { userId: true, genotypeEncrypted: true } }),
    ]);
    const dec = (v: string | null | undefined) => (v ? this.crypto.decrypt(v) : null);
    const pa = profiles.find((p) => p.userId === a);
    const pb = profiles.find((p) => p.userId === b);
    const [ga, sa, gb, sb] = [dec(pa?.genderEncrypted), dec(pa?.seekingGenderEncrypted), dec(pb?.genderEncrypted), dec(pb?.seekingGenderEncrypted)];
    if ((sa && gb && sa !== gb) || (sb && ga && sb !== ga)) return false;
    const [ta, tb] = [dec(prefs.find((p) => p.userId === a)?.genotypeEncrypted), dec(prefs.find((p) => p.userId === b)?.genotypeEncrypted)];
    if (ta && tb && !genotypesCompatible(ta as Genotype, tb as Genotype)) return false;
    const ready = await this.ready(db, now, [a, b]);
    const ra = ready.get(a);
    const rb = ready.get(b);
    if (ra && rb && checkEligibility(ra.profile, rb.profile, this.pairings).length) return false;
    return true;
  }

  /**
   * Both real members, or both in the App Store review world: the two never meet
   * (docs/app-store-submission.md).
   */
  async sameWorld(db: Db, a: string, b: string): Promise<boolean> {
    const demo = await db.user.count({ where: { id: { in: [a, b] }, reviewDemo: true } });
    return demo === 0 || demo === (a === b ? 1 : 2);
  }

  async isBlocked(db: Db, a: string, b: string): Promise<boolean> {
    const n = await db.block.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    return n > 0;
  }

  private async openCount(db: Db, userId: string): Promise<number> {
    return db.introductionParty.count({
      where: { userId, proposal: { status: 'AWAITING_RESPONSES' } },
    });
  }

  /**
   * Full re-check for a pair, used before activation and again before anything is disclosed:
   * both ready, not blocked, and every hard constraint still met (CLAUDE.md §6.10 C).
   */
  async pairStillValid(
    db: Db,
    a: string,
    b: string,
    now: Date,
    requireDiscovery = false,
  ): Promise<{ ok: boolean; reasons: MatchReason[] }> {
    if (this.pairings.length === 0 || a === b) return { ok: false, reasons: [] };
    const ready = await this.ready(db, now, [a, b]);
    const ra = ready.get(a);
    const rb = ready.get(b);
    if (!ra || !rb) return { ok: false, reasons: [] };
    if (requireDiscovery && (!ra.discoverable || !rb.discoverable))
      return { ok: false, reasons: [] };
    if (ra.reviewDemo !== rb.reviewDemo) return { ok: false, reasons: [] };
    if (await this.isBlocked(db, a, b)) return { ok: false, reasons: [] };
    if (checkEligibility(ra.profile, rb.profile, this.pairings).length) {
      return { ok: false, reasons: [] };
    }
    return {
      ok: true,
      reasons: scoreMatch(ra.profile, rb.profile, this.config.matching.weights).reasons,
    };
  }

  // ─── Open singles (ADR 0034) ───────────────────────────────────────────────

  /** Who of `userIds` has at least one photo. */
  private async withPhotos(db: Db, userIds: string[]): Promise<Set<string>> {
    const rows = await db.profilePhoto.groupBy({ by: ['userId'], where: { userId: { in: userIds } } });
    return new Set(rows.map((r) => r.userId));
  }

  /**
   * Founding Circles (ADR 0083): while it's on, nobody sees anyone through the open pool. Circles
   * aren't touched, and the App Store review world always has the full app.
   */
  private async poolClosed(reviewDemo: boolean): Promise<boolean> {
    return !reviewDemo && (await this.launch.founding());
  }

  /**
   * Open = ready, opted in to being seen by other open singles (the pool setting and
   * PLATFORM_DISCOVERY consent), and has a photo.
   */
  async isOpen(db: Db, userId: string, now = new Date()): Promise<boolean> {
    const me = (await this.ready(db, now, [userId])).get(userId);
    if (!me || (await this.poolClosed(me.reviewDemo))) return false;
    return me.discoverable && (await this.withPhotos(db, [userId])).has(userId);
  }

  /**
   * Open singles `userId` may see, best fit first: both open, not blocked, and every hard
   * constraint met in both directions (age ranges, who each is looking for, intentions,
   * deal-breakers). Scores order the list and are never shown.
   */
  async openCandidates(db: Db, userId: string, now = new Date()): Promise<string[]> {
    if (this.pairings.length === 0) return [];
    const all = await this.ready(db, now, undefined, { travel: true });
    const me = all.get(userId);
    if (!me?.discoverable || (await this.poolClosed(me.reviewDemo))) return [];
    const others = [...all.values()].filter((r) => r.discoverable && r.profile.userId !== userId && r.reviewDemo === me.reviewDemo);
    const photos = await this.withPhotos(db, [userId, ...others.map((o) => o.profile.userId)]);
    if (!photos.has(userId)) return [];
    const blocks = await db.block.findMany({
      where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
      select: { blockerId: true, blockedId: true },
    });
    const blocked = new Set(blocks.map((b) => (b.blockerId === userId ? b.blockedId : b.blockerId)));
    return others
      .filter((o) => photos.has(o.profile.userId) && !blocked.has(o.profile.userId))
      .filter((o) => checkEligibility(me.profile, o.profile, this.pairings).length === 0)
      .map((o) => ({ id: o.profile.userId, score: scoreMatch(me.profile, o.profile, this.config.matching.weights).score }))
      .sort((a, b) => b.score - a.score)
      .map((o) => o.id);
  }

  /**
   * `candidates` (already filtered to people the viewer may see) ordered best fit first, each
   * with the reasons the subject lets be shown (their disclosure settings; values never).
   * Scores order the list and are never returned.
   */
  async rank(db: Db, viewer: string, candidates: string[], now = new Date(), opts: { travel?: boolean } = {}): Promise<{ id: string; reasons: string[] }[]> {
    const ready = await this.ready(db, now, [viewer, ...candidates], opts);
    const me = ready.get(viewer);
    if (!me) return [];
    return candidates
      .map((id) => ready.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r && checkEligibility(me.profile, r.profile, this.pairings).length === 0)
      .map((r) => {
        const result = scoreMatch(me.profile, r.profile, this.config.matching.weights);
        return { id: r.profile.userId, score: result.score, reasons: reasonsFor(result.reasons, r.disclosure, 'MUTUAL') };
      })
      .sort((a, b) => b.score - a.score)
      .map(({ id, reasons }) => ({ id, reasons }));
  }

  /** Whether `viewer` may see `subject` as an open single right now (same rules as above). */
  async openPair(db: Db, viewer: string, subject: string, now = new Date()): Promise<boolean> {
    if (this.pairings.length === 0 || viewer === subject) return false;
    const ready = await this.ready(db, now, [viewer, subject], { travel: true });
    const a = ready.get(viewer);
    const b = ready.get(subject);
    if (!a?.discoverable || !b?.discoverable || (await this.poolClosed(a.reviewDemo))) return false;
    if ((await this.withPhotos(db, [viewer, subject])).size < 2) return false;
    if (await this.isBlocked(db, viewer, subject)) return false;
    return checkEligibility(a.profile, b.profile, this.pairings).length === 0;
  }

  // ─── Platform discovery (CLAUDE.md §6.10 C) ────────────────────────────────

  /**
   * Evaluates every opted-in, eligible pair — regardless of who nominated whom — and proposes the
   * best new pairs, at most one new introduction per person per run and never above the open
   * limit. Pairs that were ever proposed or are blocked are skipped (no repeats).
   */
  async discover(now = new Date()): Promise<Omit<MatchingRunResult, 'expired' | 'activated'>> {
    if (this.pairings.length === 0) {
      // ADR 0002: the engine refuses to run until pairings are decided.
      return {
        ran: false,
        reason: 'PAIRINGS_NOT_CONFIGURED',
        evaluated: 0,
        eligible: 0,
        proposed: 0,
      };
    }
    if (!this.config.matching.platformProposals) {
      // ADR 0034: no more anonymous platform proposals. Any still waiting for an answer close
      // quietly, exactly like an expiry; open singles meet through Discover instead.
      await this.prisma.introductionProposal.updateMany({
        where: { type: 'PLATFORM_DISCOVERED', status: 'AWAITING_RESPONSES' },
        data: { status: 'EXPIRED', closedAt: now },
      });
      return { ran: false, reason: 'PROPOSALS_OFF', evaluated: 0, eligible: 0, proposed: 0 };
    }
    // Founding Circles (ADR 0083): nobody is suggested across networks until the pool opens.
    if ((await this.pauses.isPaused('MATCHING_ENGINE')) || (await this.launch.founding())) {
      // ADR 0020: an operator paused discovery. Expiry and queued activations still run.
      return { ran: false, reason: 'PAUSED', evaluated: 0, eligible: 0, proposed: 0 };
    }
    // Never the App Store review world: it only ever sees itself.
    const pool = [...(await this.ready(this.prisma, now)).values()].filter((r) => r.discoverable && !r.reviewDemo);
    const ids = pool.map((r) => r.profile.userId);
    const [blocks, history] = await Promise.all([
      this.prisma.block.findMany({
        where: { OR: [{ blockerId: { in: ids } }, { blockedId: { in: ids } }] },
        select: { blockerId: true, blockedId: true },
      }),
      this.prisma.introductionProposal.findMany({
        where: { pairKey: { not: null } },
        select: { pairKey: true },
      }),
    ]);
    const excluded = new Set<string>([
      ...blocks.map((b) => pairKey(b.blockerId, b.blockedId)),
      ...history.map((h) => h.pairKey!),
    ]);

    let evaluated = 0;
    let eligible = 0;
    const found: {
      a: Ready;
      b: Ready;
      key: string;
      score: number;
      result: ReturnType<typeof scoreMatch>;
    }[] = [];
    for (let i = 0; i < pool.length; i++) {
      for (let j = i + 1; j < pool.length; j++) {
        const a = pool[i]!;
        const b = pool[j]!;
        const key = pairKey(a.profile.userId, b.profile.userId);
        if (excluded.has(key)) continue;
        evaluated++;
        if (checkEligibility(a.profile, b.profile, this.pairings).length) continue;
        eligible++;
        const result = scoreMatch(a.profile, b.profile, this.config.matching.weights);
        if (result.score >= this.config.matching.minScore) {
          found.push({ a, b, key, score: result.score, result });
        }
      }
    }
    found.sort((x, y) => y.score - x.score);

    const usedThisRun = new Set<string>();
    let proposed = 0;
    for (const f of found) {
      const ua = f.a.profile.userId;
      const ub = f.b.profile.userId;
      if (usedThisRun.has(ua) || usedThisRun.has(ub)) continue;
      const created = await this.prisma.$transaction(async (tx) => {
        await lockKey(tx, `pair:${f.key}`);
        if (await tx.introductionProposal.count({ where: { pairKey: f.key } })) return false;
        const max = this.config.matching.maxOpen;
        if ((await this.openCount(tx, ua)) >= max || (await this.openCount(tx, ub)) >= max) {
          return false;
        }
        const [userAId, userBId] = ua < ub ? [ua, ub] : [ub, ua];
        const candidate = await tx.matchCandidate.create({
          data: {
            userAId,
            userBId,
            engineVersion: MATCHING_ENGINE_VERSION,
            score: f.score,
            dimensions: f.result.dimensions,
            reasons: f.result.reasons as unknown as Prisma.InputJsonValue,
            // Rule outcomes only — never the answers themselves.
            eligibility: {
              hardConstraints: 'ALL_PASSED',
              consents: true,
              verified: true,
              optedIn: true,
              available: true,
              checkedAt: now.toISOString(),
            },
          },
        });
        const proposal = await tx.introductionProposal.create({
          data: {
            type: 'PLATFORM_DISCOVERED',
            status: 'AWAITING_RESPONSES',
            pairKey: f.key,
            candidateId: candidate.id,
            engineVersion: MATCHING_ENGINE_VERSION,
            reasons: f.result.reasons as unknown as Prisma.InputJsonValue,
            activatedAt: now,
            expiresAt: new Date(now.getTime() + this.config.matching.responseDays * DAY),
            parties: { create: [{ userId: ua }, { userId: ub }] },
          },
        });
        await this.notifications.record(tx, [ua, ub], 'INTRODUCTION_WAITING', proposal.id);
        return true;
      });
      if (created) {
        usedThisRun.add(ua);
        usedThisRun.add(ub);
        proposed++;
      }
    }

    await this.audit.record({
      actorType: 'SYSTEM',
      action: 'matching.discovery_run',
      metadata: {
        engineVersion: MATCHING_ENGINE_VERSION,
        pool: pool.length,
        evaluated,
        eligible,
        proposed,
      },
    });
    return { ran: true, evaluated, eligible, proposed };
  }

  // ─── Queued suggestions (friend introductions and referrals) ───────────────

  /**
   * Moves a QUEUED proposal to AWAITING_RESPONSES once both people are known and eligible.
   * Never reveals anything to the suggesting matchmaker: if it cannot activate it simply waits,
   * and expires quietly. A pair that already has a proposal is never proposed twice; an open one
   * gains this proposal's matchmakers as facilitators instead.
   */
  async activate(proposalId: string, now = new Date()): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `proposal:${proposalId}`);
      const p = await tx.introductionProposal.findUnique({
        where: { id: proposalId },
        include: {
          parties: { include: { nomination: { include: { invitation: true } } } },
          facilitators: true,
        },
      });
      if (!p || p.status !== 'QUEUED' || p.expiresAt <= now || this.pairings.length === 0) {
        return false;
      }
      for (const party of p.parties) {
        const inv = party.nomination?.invitation;
        if (!party.userId && inv?.status === 'ACCEPTED' && inv.acceptedUserId) {
          await tx.introductionParty.update({
            where: { id: party.id },
            data: { userId: inv.acceptedUserId },
          });
          party.userId = inv.acceptedUserId;
        }
      }
      const [a, b] = p.parties.map((x) => x.userId);
      if (!a || !b) return false;
      if (a === b) {
        await tx.introductionProposal.update({
          where: { id: p.id },
          data: { status: 'CANCELLED', closedAt: now },
        });
        return false;
      }
      const key = pairKey(a, b);
      await lockKey(tx, `pair:${key}`);
      // A pair is never proposed twice. The duplicate simply waits and expires quietly, so the
      // suggesting matchmaker cannot learn that the two people were already introduced.
      if (await tx.introductionProposal.count({ where: { pairKey: key, id: { not: p.id } } })) {
        return false;
      }
      const max = this.config.matching.maxOpen;
      if ((await this.openCount(tx, a)) >= max || (await this.openCount(tx, b)) >= max)
        return false;
      const check = await this.pairStillValid(tx, a, b, now);
      if (!check.ok) return false;
      await tx.introductionProposal.update({
        where: { id: p.id },
        data: {
          status: 'AWAITING_RESPONSES',
          pairKey: key,
          activatedAt: now,
          expiresAt: new Date(now.getTime() + this.config.matching.responseDays * DAY),
          engineVersion: MATCHING_ENGINE_VERSION,
          reasons: check.reasons as unknown as Prisma.InputJsonValue,
        },
      });
      await this.notifications.record(tx, [a, b], 'INTRODUCTION_WAITING', p.id);
      await this.audit.record(
        {
          actorType: 'SYSTEM',
          action: 'introduction.activated',
          targetType: 'introduction',
          targetId: p.id,
          metadata: { type: p.type },
        },
        tx,
      );
      return true;
    });
  }

  async activateQueued(now = new Date()): Promise<number> {
    const queued = await this.prisma.introductionProposal.findMany({
      where: { status: 'QUEUED', expiresAt: { gt: now } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    let n = 0;
    for (const q of queued) if (await this.activate(q.id, now)) n++;
    return n;
  }

  async expire(now = new Date()): Promise<number> {
    const [proposals, referrals] = await Promise.all([
      this.prisma.introductionProposal.updateMany({
        where: { status: { in: ['QUEUED', 'AWAITING_RESPONSES'] }, expiresAt: { lte: now } },
        data: { status: 'EXPIRED', closedAt: now },
      }),
      this.prisma.networkReferral.updateMany({
        where: { status: { in: ['PENDING', 'EXPLORING'] }, expiresAt: { lte: now } },
        data: { status: 'EXPIRED', closedAt: now, tokenHash: null },
      }),
    ]);
    return proposals.count + referrals.count;
  }

  /** The scheduled job: expire, activate waiting suggestions, then discover. Idempotent. */
  async tick(now = new Date()): Promise<MatchingRunResult> {
    const expired = await this.expire(now);
    await this.clearEndedTravel(now);
    const activated = await this.activateQueued(now);
    const discovery = await this.discover(now);
    const result = { expired, activated, ...discovery };
    this.logger.log(result, 'Matching run complete');
    return result;
  }

  /**
   * Closes a person's open introductions (withdrawal, opting out). Shown to the other person as
   * "didn't move forward" like every other ending.
   */
  async closeOpenFor(db: Db, userId: string, types?: ProposalType[], statuses = OPEN_STATUSES) {
    await db.introductionProposal.updateMany({
      where: {
        status: { in: statuses },
        parties: { some: { userId } },
        ...(types ? { type: { in: types } } : {}),
      },
      data: { status: 'CANCELLED', closedAt: new Date() },
    });
  }

  /** Closes open referrals about a person (withdrawal). Their links stop working at once. */
  async revokeReferralsAbout(
    db: Db,
    subjectId: string,
    extra: Prisma.NetworkReferralWhereInput = {},
  ) {
    const now = new Date();
    const open = await db.networkReferral.findMany({
      where: { subjectId, status: { in: ['PENDING', 'EXPLORING'] }, ...extra },
      select: { id: true },
    });
    const ids = open.map((r) => r.id);
    if (!ids.length) return;
    await db.networkReferral.updateMany({
      where: {
        OR: [{ id: { in: ids } }, { parentId: { in: ids } }],
        status: { in: ['PENDING', 'EXPLORING'] },
      },
      data: { status: 'REVOKED', closedAt: now, tokenHash: null },
    });
  }

  /**
   * A participant removed or downgraded a trusted matchmaker (CLAUDE.md §6.7: revocation is
   * immediate). Below TRUSTED_MATCHMAKER their referrals stop; below MATCHMAKER their queued
   * suggestions of this person are cancelled too.
   */
  async revokeMatchmakerAccess(
    db: Db,
    participantId: string,
    matchmakerId: string,
    remaining: TrustPermission | null,
  ) {
    if (remaining !== 'TRUSTED_MATCHMAKER') {
      await this.revokeReferralsAbout(db, participantId, {
        OR: [
          { referrerId: matchmakerId },
          { kind: 'PARTICIPANT_REQUEST', recipientId: matchmakerId },
        ],
      });
    }
    if (remaining !== 'TRUSTED_MATCHMAKER' && remaining !== 'MATCHMAKER') {
      await db.introductionProposal.updateMany({
        where: {
          status: 'QUEUED',
          parties: { some: { userId: participantId, addedById: matchmakerId } },
        },
        data: { status: 'CANCELLED', closedAt: new Date() },
      });
    }
  }
}
