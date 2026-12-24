import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CIRCLE_OPENS_AT, companionFor, wordDayNumber, wordForDay, type CompanionCheckIn, type CompanionCheckInResponse, type CompanionNudge, type CompanionToday, type Gender } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { MatchingService } from '../matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';
import { CirclesService } from './circles.service';

const DAY = 86_400_000;
/** "New" in a circle means joined in the last week. */
const NEW_DAYS = 7;
/** A check-in about someone new is only worth it in their first few days. */
const CHECK_IN_NEW_DAYS = 3;
/** Ask how a match went once it's had a few days, and not after a fortnight. */
const FOLLOW_UP_AFTER_DAYS = 3;
const FOLLOW_UP_UNTIL_DAYS = 14;

const plural = (n: number, one: string, many: string) => (n === 1 ? `one new ${one}` : `${n === 2 ? 'two' : n === 3 ? 'three' : n} new ${many}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The companion (ADR 0039): a word for the day and how you're doing. Suggestions are not part of
 * the word: they arrive as check-ins (ADR 0044).
 *
 * Check-ins never identify a member. They give a count of people the member could see anyway
 * (every hard rule, genotype included, is applied first), and the name of a friend who
 * coordinates a circle the member can already see. The status line uses only the member's own
 * activity.
 */
@Injectable()
export class CompanionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly matching: MatchingService,
    private readonly circles: CirclesService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async today(userId: string, now = new Date()): Promise<CompanionToday> {
    const profile = await this.prisma.participantProfile.findUnique({
      where: { userId },
      select: { status: true, genderEncrypted: true },
    });
    const gender = profile?.genderEncrypted ? (this.crypto.decrypt(profile.genderEncrypted) as Gender) : null;
    // The same word all day (Lagos time), matching the app and the Home Screen widget.
    const word = wordForDay(gender, wordDayNumber(new Date(), 60));
    const active = profile?.status === 'ACTIVE';

    const [friendIds, myCircles, sentThisWeek, matches] = await Promise.all([
      this.friendIds(userId),
      this.prisma.circleMember.findMany({ where: { userId, status: 'ACTIVE' }, select: { circleId: true } }),
      this.prisma.interest.count({ where: { fromId: userId, createdAt: { gt: new Date(now.getTime() - NEW_DAYS * DAY) } } }),
      this.prisma.introductionProposal.count({ where: { status: 'CONFIRMED', parties: { some: { userId } } } }),
    ]);
    const owns = await this.prisma.circle.count({ where: { ownerId: userId } });

    return { companion: companionFor(gender), word, status: this.status({ started: !!profile, active, matches, sentThisWeek, friends: friendIds.length, circles: myCircles.length + owns }) };
  }

  /**
   * Something worth a quick check-in from the companion (ADR 0044), most timely first. Only about
   * the member's own app: someone new in a circle they run (named: they let them in), someone new
   * in a circle they're in (a count, after every hard rule), people Interested in them, or setup
   * to finish. The app adds its own friendly questions and decides how often to show anything.
   */
  async checkIn(userId: string, now = new Date()): Promise<CompanionCheckInResponse> {
    const profile = await this.prisma.participantProfile.findUnique({ where: { userId }, select: { status: true, genderEncrypted: true, seekingGenderEncrypted: true } });
    const gender = profile?.genderEncrypted ? (this.crypto.decrypt(profile.genderEncrypted) as Gender) : null;
    const seeking = profile?.seekingGenderEncrypted ? (this.crypto.decrypt(profile.seekingGenderEncrypted) as Gender) : null;
    const week = weekOf(now);
    const active = profile?.status === 'ACTIVE';
    const recent = new Date(now.getTime() - CHECK_IN_NEW_DAYS * DAY);
    let checkIn: CompanionCheckIn | null = careCheckIn(userId, now);

    // Someone joined a circle you run: match them while they're new.
    const joined = await this.prisma.circleMember.findFirst({
      where: { status: 'ACTIVE', joinedAt: { gt: recent }, circle: { ownerId: userId } },
      orderBy: { joinedAt: 'desc' },
      select: { id: true, user: { select: { preferredName: true } }, circle: { select: { name: true } } },
    });
    if (!checkIn && joined) {
      const first = joined.user.preferredName?.trim().split(/\s+/)[0] || 'Someone';
      checkIn = { key: `own:${joined.id}`, kind: 'NEW_IN_YOUR_CIRCLE', text: `${first} just joined ${joined.circle.name ?? 'your circle'}. Want to match them with someone while they’re new?`, action: { label: 'Match them', href: '/introduce' } };
    }
    if (!checkIn) checkIn = await this.coordinatorTip(userId, week);
    if (!checkIn && active) {
      const waiting = (await this.circles.incoming(userId, now)).length;
      if (waiting) checkIn = { key: `likes:${waiting}`, kind: 'INTERESTS_WAITING', text: waiting === 1 ? 'Someone said Interested in you. Fancy a look?' : `${waiting} people said Interested in you. Fancy a look?`, action: { label: 'See who', href: '/chats' } };
    }
    // A match a few days old: ask how it went. Only after a real match, never "met anyone yet?",
    // and the answer is a rating on introductions (ADR 0020), never about the person.
    if (!checkIn && active) {
      const match = await this.prisma.conversation.findFirst({
        where: { kind: 'MATCH', members: { some: { userId } }, createdAt: { gt: new Date(now.getTime() - FOLLOW_UP_UNTIL_DAYS * DAY), lt: new Date(now.getTime() - FOLLOW_UP_AFTER_DAYS * DAY) } },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (match) checkIn = { key: `follow-up:${match.id}`, kind: 'MATCH_FOLLOW_UP', text: 'How did it go with your match? One tap helps me find you better people.', action: null };
    }
    if (!checkIn && active) {
      const mine = await this.prisma.circleMember.findMany({ where: { userId, status: 'ACTIVE', circle: { membersBrowse: true } }, select: { circleId: true, circle: { select: { name: true } } } });
      for (const m of mine) {
        const rows = await this.prisma.circleMember.findMany({
          where: { circleId: m.circleId, status: 'ACTIVE', showInCircle: true, userId: { not: userId }, joinedAt: { gt: recent } },
          select: { userId: true, joinedAt: true },
          orderBy: { joinedAt: 'desc' },
        });
        if (!rows.length) continue;
        const fit = await this.circles.eligibleFor(this.prisma, userId, rows.map((r) => r.userId), now);
        if (!fit.length) continue;
        const newest = rows.find((r) => fit.includes(r.userId))!;
        checkIn = { key: `in:${m.circleId}:${newest.joinedAt?.getTime() ?? 0}`, kind: 'NEW_IN_A_CIRCLE', text: `Someone new just joined ${m.circle.name ?? 'one of your circles'}. Have a look before everyone else does.`, action: { label: 'Have a look', href: '/discover' } };
        break;
      }
    }
    const friendIds = active ? await this.friendIds(userId) : [];
    if (!checkIn && active) {
      const n = await this.newInFriendsCircle(userId, friendIds, seeking, now);
      if (n) checkIn = fromNudge(n, `friend-circle:${n.target.screen === 'circle' ? n.target.circleId : ''}:${week}`);
    }
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { relationshipStatus: true, relationshipStatusAt: true, reviewDemo: true, hostedAt: true, loveProfile: true } });
    // Married, engaged or partnered people are recommenders only (ADR 0048): nothing to finish.
    const recommenderOnly = !!u?.relationshipStatus && u.relationshipStatus !== 'SINGLE';
    // The Love profile (ADR 0072): days 1–3 after setup, if it hasn't been done (shown once per device;
    // the window keeps it from crowding out later check-ins).
    if (!checkIn && active && u && !u.reviewDemo && u.loveProfile === null && u.relationshipStatusAt && now.getTime() - u.relationshipStatusAt.getTime() >= DAY && now.getTime() - u.relationshipStatusAt.getTime() < 3 * DAY) {
      checkIn = { key: 'love-profile', kind: 'LOVE_PROFILE', text: 'Got a minute? Answer five quick questions and I’ll tell you your love type.', action: { label: 'Find out', href: '/love-profile' } };
    }
    // Bring a friend (ADR 0071), when it's natural: a week after setup, once; and for recommenders,
    // at most monthly, a matchmaker friend. Never the review world or a hosted profile.
    if (!checkIn) {
      const since = u?.relationshipStatusAt ? now.getTime() - u.relationshipStatusAt.getTime() : 0;
      const bonus = this.config.plus.inviteBonus;
      if (u && !u.reviewDemo && !u.hostedAt && since >= 7 * DAY) {
        if (active && since < 14 * DAY) {
          checkIn = {
            key: 'invite:week',
            kind: 'INVITE_MILESTONE',
            text: bonus ? `A whole week in. Know a single friend who’d like it here? Bring them in and you both get ${bonus} extra Interested.` : 'A whole week in. Know a single friend who’d like it here? Bring them in.',
            action: { label: 'Invite a friend', href: '/invite?moment=milestone' },
          };
        } else if (recommenderOnly) {
          checkIn = {
            key: `invite:matchmaker:${now.toISOString().slice(0, 7)}`,
            kind: 'INVITE_MATCHMAKER',
            text: 'Know someone who’s always matching their friends? Bring them in: they vouch for their singles, and yours get more people to meet.',
            action: { label: 'Invite them', href: '/invite?moment=matchmaker' },
          };
        }
      }
    }
    if (!checkIn && profile && !active && !recommenderOnly) {
      checkIn = { key: `setup:${now.toISOString().slice(0, 10)}`, kind: 'FINISH_SETUP', text: 'You’re nearly there. A few more answers and a photo, and your friends can bring you in.', action: { label: 'Finish setting up', href: '/journey' } };
    }
    if (!checkIn && active) {
      const circles = friendIds.length ? (await this.prisma.circleMember.count({ where: { userId, status: 'ACTIVE' } })) + (await this.prisma.circle.count({ where: { ownerId: userId } })) : 0;
      if (!friendIds.length) checkIn = fromNudge(ADD_FRIENDS, `add-friends:${week}`);
      else if (!circles) checkIn = fromNudge(FIND_A_CIRCLE, `find-circle:${week}`);
    }
    return { companion: companionFor(gender), checkIn, active };
  }

  private status(s: { started: boolean; active: boolean; matches: number; sentThisWeek: number; friends: number; circles: number }): string {
    if (!s.started) return 'Your friends are lucky to have you. Bring someone in today.';
    if (!s.active) return 'Let’s finish your profile. Your friends can bring you in once it’s done.';
    if (s.matches > 0) return s.matches === 1 ? 'You have a match. A kind first message goes a long way.' : `You have ${s.matches} matches. Keep the conversations warm.`;
    if (s.sentThisWeek > 0) return `You said Interested ${s.sentThisWeek === 1 ? 'once' : `${s.sentThisWeek} times`} this week. I like your energy.`;
    if (s.friends === 0) return 'Add a friend or two. Love finds you through your people.';
    if (s.circles === 0) return 'You’re set up. Join a friend’s circle and see who’s there.';
    return 'You’re doing well. Take a look around, someone new may be waiting.';
  }

  /**
   * A coordinator's tools, introduced when they become useful rather than all at once: once a
   * circle you run is open, Spotlight (if a member has agreed to one) and then a pass for a
   * friend, each until you've tried it, at most once a week. Counts only, never a name.
   */
  private async coordinatorTip(userId: string, week: string): Promise<CompanionCheckIn | null> {
    const circles = await this.prisma.circle.findMany({
      where: { ownerId: userId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        _count: { select: { spotlights: true, passOffers: true, passLinks: true } },
        members: { where: { status: 'ACTIVE', user: { participantProfile: { status: 'ACTIVE' } } }, select: { spotlightOptIn: true } },
      },
    });
    for (const c of circles) {
      if (c.members.length < CIRCLE_OPENS_AT) continue;
      const name = c.name ?? 'Your circle';
      if (!c._count.spotlights && c.members.some((m) => m.spotlightOptIn)) {
        return {
          key: `spotlight-tip:${c.id}:${week}`,
          kind: 'SPOTLIGHT_TIP',
          text: `${name} is open! Try a Spotlight: pick a member who said yes to one, and their card goes to up to 10 people who fit them.`,
          action: { label: 'Choose someone', href: `/circle/pick?action=spotlight&circle=${c.id}` },
        };
      }
      if (!c._count.passOffers && !c._count.passLinks) {
        return {
          key: `pass-tip:${c.id}:${week}`,
          kind: 'PASS_TIP',
          text: `Got a single friend outside ${c.name ?? 'your circle'}? Offer them a pass to look around for a few days. They say yes first.`,
          action: { label: 'Offer a pass', href: `/circle/offer-pass?circle=${c.id}` },
        };
      }
    }
    return null;
  }

  private async friendIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.friendship.findMany({
      where: { status: 'ACCEPTED', OR: [{ lowId: userId }, { highId: userId }] },
      select: { lowId: true, highId: true },
    });
    return rows.map((r) => (r.lowId === userId ? r.highId : r.lowId));
  }

  /** A friend's circle you're not in, with people who joined this week that you could see with a pass. */
  private async newInFriendsCircle(userId: string, friendIds: string[], seeking: Gender | null, now: Date): Promise<CompanionNudge | null> {
    if (!friendIds.length) return null;
    const circles = await this.prisma.circle.findMany({
      where: { ownerId: { in: friendIds }, members: { none: { userId, status: { in: ['ACTIVE', 'INVITED', 'REQUESTED'] } } } },
      select: { id: true, ownerId: true, visibility: true, owner: { select: { preferredName: true } }, passes: { where: { seekerId: userId, revokedAt: null, expiresAt: { gt: now } }, select: { id: true } } },
    });
    let best: { id: string; owner: string; n: number; pass: boolean } | null = null;
    for (const c of circles) {
      if (!(await this.circles.canSee(this.prisma, userId, c))) continue;
      const n = await this.newcomers(userId, c.id, true, now);
      if (n > (best?.n ?? 0)) best = { id: c.id, owner: c.owner.preferredName?.trim() || 'your friend', n, pass: c.passes.length > 0 };
    }
    if (!best) return null;
    const who = plural(best.n, noun(seeking, false), noun(seeking, true));
    return best.pass
      ? { kind: 'FRIEND_CIRCLE_NEW', text: `${cap(who)} joined ${best.owner}’s circle this week, and your pass is still on. Take a look.`, action: 'Take a look', target: { screen: 'circle', circleId: best.id } }
      : { kind: 'FRIEND_CIRCLE_NEW', text: `${cap(who)} joined ${best.owner}’s circle this week. Ask ${best.owner} for a pass. Don’t be shy.`, action: 'Ask for a pass', target: { screen: 'circle', circleId: best.id } };
  }

  private async newcomers(userId: string, circleId: string, visitor: boolean, now: Date): Promise<number> {
    const rows = await this.prisma.circleMember.findMany({
      where: { circleId, status: 'ACTIVE', showInCircle: true, ...(visitor ? { showToVisitors: true } : {}), userId: { not: userId }, joinedAt: { gt: new Date(now.getTime() - NEW_DAYS * DAY) } },
      select: { userId: true },
    });
    if (!rows.length) return 0;
    return (await this.circles.eligibleFor(this.prisma, userId, rows.map((r) => r.userId), now)).length;
  }
}

const noun = (seeking: Gender | null, many: boolean) => (seeking === 'MAN' ? (many ? 'men' : 'man') : seeking === 'WOMAN' ? (many ? 'women' : 'woman') : many ? 'people' : 'person');

/** A suggestion as a check-in, with the link the app opens. */
const fromNudge = (n: CompanionNudge, key: string): CompanionCheckIn => ({
  key,
  kind: n.kind as CompanionCheckIn['kind'],
  text: n.text,
  action: { label: n.action, href: n.target.screen === 'circle' ? `/circle/${n.target.circleId}` : n.target.screen === 'friends' ? '/friends/add' : n.target.screen === 'setup' ? '/journey' : `/${n.target.screen}` },
});
/** Monday's date, so a suggestion comes back at most once a week. */
const weekOf = (d: Date) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
const ADD_FRIENDS: CompanionNudge = { kind: 'ADD_FRIENDS', text: 'Add a friend you trust. They can bring you into their circle, and you into theirs.', action: 'Add a friend', target: { screen: 'friends' } };
const FIND_A_CIRCLE: CompanionNudge = { kind: 'FIND_A_CIRCLE', text: 'Your friends run circles of single people they know personally. Find one to visit.', action: 'Find a circle', target: { screen: 'circles' } };

/**
 * ADR 0053: twice a week the companion simply asks how things are going, on two days that differ by
 * member (one early in the week, one late) so it never feels like a broadcast. "Something's
 * bothering me" opens a note to the MyAlárinà team.
 */
const CARE_TEXTS = [
  'Just checking in on you. How’s MyAlárinà treating you this week?',
  'Hey, quick one. Is everything going okay here? If anything’s bothering you, tell me.',
  'How are you finding things? If something feels off, I’ll pass it to the team.',
  'Checking in. Anyone or anything making this harder than it should be?',
];
function careCheckIn(userId: string, now: Date): CompanionCheckIn | null {
  const week = weekOf(now);
  const h = createHash('sha256').update(`${userId}:${week}`).digest();
  // Lagos days: Monday = 0. One day in Mon–Wed, one in Thu–Sat.
  const today = (new Date(now.getTime() + 3_600_000).getUTCDay() + 6) % 7;
  const days = [h[0]! % 3, 3 + (h[1]! % 3)];
  const half = days.indexOf(today);
  if (half < 0) return null;
  return {
    key: `care:${week}:${half}`,
    kind: 'CARE',
    text: CARE_TEXTS[h[2]! % CARE_TEXTS.length]!,
    action: { label: 'Tell the team', href: '/help/new?via=COMPANION' },
  };
}
