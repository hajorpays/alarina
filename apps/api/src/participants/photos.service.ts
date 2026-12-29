import { safetyFriendSees } from '../date-plans/rules';
import { DISCOVER_PHOTOS } from '@alarina/shared';
import { HttpStatus, Injectable } from '@nestjs/common';
import { MatchingService } from '../matching/matching.service';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { ConsentService } from '../consent/consent.service';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService, type Db } from '../prisma/prisma.service';
import { InvalidJpegError, sanitiseJpeg } from './jpeg';
import { PhotoScreenService } from '../safety/photo-screen.service';
import { FACE_MESSAGES, FaceCheckService } from '../safety/face-check.service';
import { AudienceService } from '../plus/audience.service';

/** Upload cap. The apps resize to about 1080px before upload, so real photos are far smaller. */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
/** Up to six photos; position 0 is the main one (ADR 0031). */
export const MAX_PHOTOS = 6;
const MIN_SIDE = 320;
const MAX_SIDE = 6000;

/** One generic answer for every "you can't see this photo" case, so nothing can be inferred. */
const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
const invalid = (message: string) =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'VALIDATION_FAILED', message);
/** A main photo without one clear face (ADR 0074). The code tells the app which hint to show. */
const faceRefused = (verdict: keyof typeof FACE_MESSAGES) =>
  new AppError(HttpStatus.UNPROCESSABLE_ENTITY, verdict, FACE_MESSAGES[verdict]);

/**
 * Members' own photos (ADRs 0027, 0031). Stored encrypted in Postgres for the pilot; never served
 * by URL. Who may see them is decided in one place, `canView`, and re-checked on every request.
 */
@Injectable()
export class PhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly consent: ConsentService,
    private readonly audit: AuditService,
    private readonly matching: MatchingService,
    private readonly screen: PhotoScreenService,
    private readonly audience: AudienceService,
    private readonly faces: FaceCheckService,
  ) {}

  /**
   * Adds or replaces the photo at `position`. A new photo goes to the next free slot, so the
   * positions always run 0..n-1 without gaps.
   */
  async upload(userId: string, body: unknown, requestId?: string, position = 0): Promise<void> {
    if (!Number.isInteger(position) || position < 0 || position >= MAX_PHOTOS) {
      throw invalid(`You can add up to ${MAX_PHOTOS} photos.`);
    }
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw invalid('Send the photo as a JPEG image.');
    }
    if (body.length > MAX_PHOTO_BYTES) throw invalid('That photo is too large. Please choose a smaller one.');
    let img;
    try {
      img = sanitiseJpeg(body);
    } catch (e) {
      if (e instanceof InvalidJpegError) throw invalid("That file doesn't look like a photo we can use.");
      throw e;
    }
    if (Math.min(img.width, img.height) < MIN_SIDE || Math.max(img.width, img.height) > MAX_SIDE) {
      throw invalid('Please choose a clearer photo, at least 320 pixels on each side.');
    }
    // Our own photo check (ADR 0058): a profile photo must not be sexual.
    if (await this.screen.sexual(img.data)) {
      throw invalid('This photo can’t be used on your profile. Choose one that shows you clearly and fully dressed.');
    }
    // Our own face check (ADR 0074): detection only. Null when it couldn't run: never refused then.
    const verdict = await this.faces.check(img.data, img.width, img.height);
    const face = verdict === null ? null : verdict === 'ONE_FACE';
    const dataEncrypted = this.crypto.encrypt(img.data.toString('base64'));
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      // Everyone has a photo (ADR 0069), recommenders too. Without matchmaking it lives on a bare
      // profile (no preferences, never activated): "not started" to everyone, as the seed's
      // coordinators. Starting matchmaking later fills it in.
      const p = await tx.participantProfile.findUnique({ where: { userId }, select: { status: true } });
      if (!p) await tx.participantProfile.create({ data: { userId } });
      const count = await tx.profilePhoto.count({ where: { userId } });
      // Never leave a gap: a position past the end becomes "add at the end".
      const at = Math.min(position, count);
      if (at >= MAX_PHOTOS) throw invalid(`You can add up to ${MAX_PHOTOS} photos.`);
      // The main photo shows one clear face (ADR 0074); the others can be anything screening allows.
      if (at === 0 && verdict && verdict !== 'ONE_FACE') throw faceRefused(verdict);
      const data = { dataEncrypted, width: img.width, height: img.height, sizeBytes: img.data.length, face };
      // A new photo shows in Discover while there's room.
      const shown = await tx.profilePhoto.count({ where: { userId, position: { gt: 0 }, discover: true } });
      await tx.profilePhoto.upsert({
        where: { userId_position: { userId, position: at } },
        create: { userId, position: at, discover: at > 0 && shown < DISCOVER_PHOTOS - 1, ...data },
        update: data,
      });
      await this.record(tx, userId, 'photo.uploaded', requestId);
      // Adding your photo is agreeing it shows wherever your name does (the screen says so, ADR 0069).
      if (!(await this.consent.isActive(tx, userId, 'PROFILE_PHOTO_DISCLOSURE'))) {
        await this.consent.grant(tx, userId, 'PROFILE_PHOTO_DISCLOSURE', 'WEB_SETTINGS', requestId);
      }
    });
  }

  /**
   * Deletes one photo (or all of them when `position` is omitted) and closes the gap. With no
   * photos left, photo-sharing consent is withdrawn. Idempotent.
   */
  async remove(userId: string, requestId?: string, position?: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const { count } = await tx.profilePhoto.deleteMany({
        where: { userId, ...(position === undefined ? {} : { position }) },
      });
      const rest = await tx.profilePhoto.findMany({
        where: { userId },
        orderBy: { position: 'asc' },
        select: { position: true },
      });
      // Ascending, each row moves into a slot that is already free.
      for (const [i, r] of rest.entries()) {
        if (r.position !== i) {
          await tx.profilePhoto.update({
            where: { userId_position: { userId, position: r.position } },
            data: { position: i },
          });
        }
      }
      // Deleting the main photo moves the next one up: make sure it shows a face (ADR 0074).
      if (rest.length > 1) {
        const faces = await tx.profilePhoto.findMany({ where: { userId }, orderBy: { position: 'asc' }, select: { position: true, face: true } });
        const firstFace = faces.find((f) => f.face !== false);
        if (faces[0]?.face === false && firstFace) await this.swapIntoMain(tx, userId, firstFace.position);
      }
      if (rest.length === 0) {
        await tx.disclosurePermission.updateMany({ where: { userId, field: 'PHOTO' }, data: { level: 'HIDDEN' } });
        await this.consent.withdraw(tx, userId, ['PROFILE_PHOTO_DISCLOSURE'], requestId);
      }
      if (count) await this.record(tx, userId, 'photo.deleted', requestId);
    });
  }

  /** Makes the photo at `position` the main one (position 0). It must show one clear face. */
  async makeMain(userId: string, position: number, requestId?: string): Promise<void> {
    if (position === 0) return;
    const chosen = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId, position } },
      select: { dataEncrypted: true, width: true, height: true, face: true },
    });
    if (!chosen) throw notFound();
    // Older photos weren't checked at upload: check now, and remember the answer.
    let face = chosen.face;
    if (face === null) {
      const verdict = await this.faces.check(this.decode(chosen.dataEncrypted), chosen.width, chosen.height);
      if (verdict === null) face = null;
      else {
        face = verdict === 'ONE_FACE';
        await this.prisma.profilePhoto.updateMany({ where: { userId, position, dataEncrypted: chosen.dataEncrypted }, data: { face } });
        if (verdict !== 'ONE_FACE') throw faceRefused(verdict);
      }
    }
    if (face === false) throw faceRefused('NO_FACE');
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      await this.swapIntoMain(tx, userId, position);
      await this.record(tx, userId, 'photo.reordered', requestId);
    });
  }

  /** Swaps the photo at `position` with the main one. The old main keeps showing in Discover. */
  private async swapIntoMain(tx: Db, userId: string, position: number): Promise<void> {
    const [main, chosen] = await Promise.all([
      tx.profilePhoto.findUnique({ where: { userId_position: { userId, position: 0 } } }),
      tx.profilePhoto.findUnique({ where: { userId_position: { userId, position } } }),
    ]);
    if (!main || !chosen) throw notFound();
    const swap = (from: typeof main, to: number) =>
      tx.profilePhoto.update({
        where: { userId_position: { userId, position: from.position } },
        data: {
          dataEncrypted: to === 0 ? chosen.dataEncrypted : main.dataEncrypted,
          width: to === 0 ? chosen.width : main.width,
          height: to === 0 ? chosen.height : main.height,
          sizeBytes: to === 0 ? chosen.sizeBytes : main.sizeBytes,
          face: to === 0 ? chosen.face : main.face,
          discover: to === 0 ? false : true,
        },
      });
    await swap(main, 0);
    await swap(chosen, position);
  }

  /** Show or hide one photo in Discover. The main photo always shows; at most DISCOVER_PHOTOS. */
  async setDiscover(userId: string, position: number, on: boolean, requestId?: string): Promise<void> {
    if (position === 0) {
      if (!on) throw new AppError(HttpStatus.CONFLICT, 'MAIN_PHOTO', 'Your main photo always shows. Make another photo your main one first.');
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      await lockKey(tx, `participant:${userId}`);
      const row = await tx.profilePhoto.findUnique({ where: { userId_position: { userId, position } }, select: { discover: true } });
      if (!row) throw notFound();
      if (row.discover === on) return;
      if (on && (await tx.profilePhoto.count({ where: { userId, position: { gt: 0 }, discover: true } })) >= DISCOVER_PHOTOS - 1) {
        throw new AppError(HttpStatus.CONFLICT, 'DISCOVER_LIMIT', `Up to ${DISCOVER_PHOTOS} photos show in Discover. Turn one off first.`);
      }
      await tx.profilePhoto.update({ where: { userId_position: { userId, position } }, data: { discover: on } });
      await this.record(tx, userId, on ? 'photo.discover_on' : 'photo.discover_off', requestId);
    });
  }

  async own(userId: string, position = 0): Promise<Buffer> {
    const row = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId, position } },
    });
    if (!row) throw notFound();
    return this.decode(row.dataEncrypted);
  }

  /**
   * Another person's photo. `canView` is re-run on every request, so leaving a circle, a pass
   * ending, blocking, deleting photos or withdrawing consent takes effect immediately.
   */
  async forPerson(viewerId: string, subjectId: string, position = 0): Promise<Buffer> {
    const access = await this.access(this.prisma, viewerId, subjectId);
    if (!access) throw notFound();
    const row = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId: subjectId, position } },
    });
    // Browsing a circle only ever reaches the photos they chose for Discover; knowing someone, their main one.
    if (!row || (access === 'DISCOVER' && position > 0 && !row.discover) || (access === 'MAIN' && position > 0)) throw notFound();
    return this.decode(row.dataEncrypted);
  }

  /**
   * Who may see a person's photos (ADR 0031). Always: the subject shares photos
   * (PROFILE_PHOTO_DISCLOSURE active), is still taking part, and neither has blocked the other.
   * Then at least one of:
   * - the viewer holds an unexpired, unrevoked pass to a circle the subject is an ACTIVE member
   *   of and chose to be shown in;
   * - the viewer owns a circle the subject is an ACTIVE member of (their recommender), or has
 *   applied to join (the application shares their card with that recommender);
 * - both chose to be open and fit each other (ADR 0034): Discover photos only;
   * - the subject sent the viewer an "Interested" that is still pending, or the viewer sent one;
   * - the two were introduced (a CONFIRMED introduction of any kind).
   */
  async canView(db: Db, viewerId: string, subjectId: string, now = new Date()): Promise<boolean> {
    return (await this.access(db, viewerId, subjectId, now)) !== null;
  }

  /**
   * How much of someone's photos a viewer may see: `ALL`, only the ones they chose for Discover
   * (`DISCOVER`, when the only way in is browsing a circle), or nothing (`null`).
   */
  async access(db: Db, viewerId: string, subjectId: string, now = new Date()): Promise<'ALL' | 'DISCOVER' | 'MAIN' | null> {
    if (viewerId === subjectId) return 'ALL';
    const matchmaking = await this.matchmakingAccess(db, viewerId, subjectId, now);
    if (matchmaking) return matchmaking;
    // Everyone's face (ADR 0069): wherever someone's name shows to you, their main photo does too.
    return (await this.knows(db, viewerId, subjectId)) ? 'MAIN' : null;
  }

  /**
   * People who see each other's names in the app (ADR 0069): friends (and whoever asked to be
   * yours, while the request waits), a coordinator and the
   * people in their circles, and anyone sharing an open chat. Never across a block, never once
   * they stopped sharing photos or their account isn't active.
   */
  private async knows(db: Db, viewerId: string, subjectId: string): Promise<boolean> {
    const [consented, blocked, subject] = await Promise.all([
      this.consent.isActive(db, subjectId, 'PROFILE_PHOTO_DISCLOSURE'),
      db.block.count({ where: { OR: [{ blockerId: viewerId, blockedId: subjectId }, { blockerId: subjectId, blockedId: viewerId }] } }),
      db.user.findUnique({ where: { id: subjectId }, select: { status: true } }),
    ]);
    if (!consented || blocked || subject?.status !== 'ACTIVE') return false;
    const [lo, hi] = viewerId < subjectId ? [viewerId, subjectId] : [subjectId, viewerId];
    const [friends, circles, chats] = await Promise.all([
      // Friends, or someone whose friend request to you is waiting: you see who's asking.
      db.friendship.count({ where: { lowId: lo, highId: hi, OR: [{ status: 'ACCEPTED' }, { status: 'PENDING', askedById: subjectId }] } }),
      db.circleMember.count({
        where: {
          status: 'ACTIVE',
          OR: [
            { userId: viewerId, circle: { ownerId: subjectId } },
            { userId: subjectId, circle: { ownerId: viewerId } },
          ],
        },
      }),
      db.conversation.count({ where: { status: 'OPEN', AND: [{ members: { some: { userId: viewerId } } }, { members: { some: { userId: subjectId } } }] } }),
    ]);
    // A safety friend sees the date's main photo while the plan runs (ADR 0078).
    return friends + circles + chats > 0 || (await safetyFriendSees(db, viewerId, subjectId));
  }

  /** The matchmaking routes to someone's photos (ADRs 0031–0034, 0038, 0065). */
  private async matchmakingAccess(db: Db, viewerId: string, subjectId: string, now: Date): Promise<'ALL' | 'DISCOVER' | null> {
    const [consented, blocked, subject] = await Promise.all([
      this.consent.isActive(db, subjectId, 'PROFILE_PHOTO_DISCLOSURE'),
      db.block.count({
        where: {
          OR: [
            { blockerId: viewerId, blockedId: subjectId },
            { blockerId: subjectId, blockedId: viewerId },
          ],
        },
      }),
      db.participantProfile.findUnique({
        where: { userId: subjectId },
        select: { status: true, user: { select: { status: true } } },
      }),
    ]);
    if (!consented || blocked || !subject || subject.status === 'WITHDRAWN') return null;
    if (subject.user.status !== 'ACTIVE') return null;

    const [lo, hi] = viewerId < subjectId ? [viewerId, subjectId] : [subjectId, viewerId];
    const [viaPass, viaOwner, viaInterest, viaIntro, viaMember, viaFriend] = await Promise.all([
      db.circlePass.count({
        where: {
          seekerId: viewerId,
          revokedAt: null,
          expiresAt: { gt: now },
          // A visitor only sees members who chose "Show me to visitors" (ADR 0032).
          OR: [
            { visitor: false, circle: { members: { some: { userId: subjectId, status: 'ACTIVE', showInCircle: true } } } },
            { visitor: true, circle: { members: { some: { userId: subjectId, status: 'ACTIVE', showInCircle: true, showToVisitors: true } } } },
          ],
        },
      }),
      db.circleMember.count({
        // Their recommender, or a recommender they asked to join (that shares their card).
        where: { userId: subjectId, status: { in: ['ACTIVE', 'REQUESTED'] }, circle: { ownerId: viewerId } },
      }).then(async (n) => n + (await db.circleVisitRequest.count({ where: { seekerId: subjectId, status: 'PENDING', circle: { ownerId: viewerId } } }))),
      db.interest.count({
        where: {
          status: 'PENDING',
          OR: [
            { fromId: subjectId, toId: viewerId },
            { fromId: viewerId, toId: subjectId },
          ],
        },
      }),
      db.introductionProposal.count({
        where: {
          status: 'CONFIRMED',
          AND: [{ parties: { some: { userId: viewerId } } }, { parties: { some: { userId: subjectId } } }],
        },
      }),
      // Fellow members of a circle where members browse freely (ADR 0032), if they're shown there.
      db.circleMember.count({
        where: {
          userId: subjectId,
          status: 'ACTIVE',
          showInCircle: true,
          circle: { membersBrowse: true, members: { some: { userId: viewerId, status: 'ACTIVE' } } },
        },
      }),
      // A friend who chose "Friends can see my photos and basics" (ADR 0032).
      db.friendship.count({ where: { lowId: lo, highId: hi, status: 'ACCEPTED', ...(lo === subjectId ? { low: { shareWithFriends: true } } : { high: { shareWithFriends: true } }) } }),
    ]);
    if (viaOwner + viaIntro + viaFriend > 0) return 'ALL';
    // Browsing and interests never reach someone whose genotype doesn't fit yours (ADR 0038).
    if (viaInterest + viaPass + viaMember > 0 && !(await this.matching.genotypeFits(db, viewerId, subjectId))) return null;
    if (viaInterest > 0) return 'ALL';
    if (viaPass + viaMember > 0) return 'DISCOVER';
    // Both open and a fit for each other (ADR 0034): the photos they chose for Discover.
    if (!(await this.matching.openPair(db, viewerId, subjectId, now))) return null;
    // ADR 0065: someone in Private Mode isn't reachable through the open pool (nor past the viewer's trust filters).
    return (await this.audience.filter(db, viewerId, [{ userId: subjectId, circleId: null }], now)).has(subjectId) ? 'DISCOVER' : null;
  }

  /**
   * Your friend's main photo in your open chat with them (ADR 0036): the one their circles see,
   * only while they share photos at all. Their other photos still follow
   * "Friends can see my photos". Anyone else gets a 404.
   */
  async forFriendChat(viewerId: string, conversationId: string): Promise<Buffer> {
    const c = await this.prisma.conversation.findFirst({
      where: { id: conversationId, kind: { in: ['FRIEND', 'CIRCLE'] }, status: 'OPEN', members: { some: { userId: viewerId } } },
      select: { members: { select: { userId: true } } },
    });
    const subjectId = c?.members.find((m) => m.userId !== viewerId)?.userId;
    if (!subjectId) throw notFound();
    const [consented, blocked, subject] = await Promise.all([
      this.consent.isActive(this.prisma, subjectId, 'PROFILE_PHOTO_DISCLOSURE'),
      this.prisma.block.count({
        where: { OR: [{ blockerId: viewerId, blockedId: subjectId }, { blockerId: subjectId, blockedId: viewerId }] },
      }),
      this.prisma.user.findUnique({ where: { id: subjectId }, select: { status: true, participantProfile: { select: { status: true } } } }),
    ]);
    // Recommenders too (ADR 0069): everyone in a chat shows their face.
    if (!consented || blocked || subject?.status !== 'ACTIVE') throw notFound();
    const row = await this.prisma.profilePhoto.findUnique({ where: { userId_position: { userId: subjectId, position: 0 } } });
    if (!row) throw notFound();
    return this.decode(row.dataEncrypted);
  }

  /**
   * The other person's main photo in a confirmed introduction the viewer belongs to (ADR 0027).
   */
  async forIntroduction(viewerId: string, proposalId: string): Promise<Buffer> {
    const subjectId = await this.visibleSubject(viewerId, proposalId);
    if (!subjectId) throw notFound();
    const row = await this.prisma.profilePhoto.findUnique({
      where: { userId_position: { userId: subjectId, position: 0 } },
    });
    if (!row) throw notFound();
    await this.prisma.disclosureEvent.createMany({
      data: [{ proposalId, viewerId, subjectId, stage: 'MUTUAL', fields: ['Photo'] }],
      skipDuplicates: true,
    });
    return this.decode(row.dataEncrypted);
  }

  /** Whose photo `viewerId` may see in `proposalId`, or null. Used for the `theirPhoto` flag too. */
  async visibleSubject(viewerId: string, proposalId: string): Promise<string | null> {
    const p = await this.prisma.introductionProposal.findFirst({
      where: { id: proposalId, status: 'CONFIRMED', parties: { some: { userId: viewerId } } },
      select: { type: true, parties: { select: { userId: true } } },
    });
    const subjectId = p?.parties.find((x) => x.userId && x.userId !== viewerId)?.userId;
    if (!subjectId) return null;
    // Circle and open matches already saw each other's photos; others need the PHOTO setting.
    if (p.type !== 'CIRCLE_MATCH' && p.type !== 'OPEN_MATCH') {
      const permission = await this.prisma.disclosurePermission.findUnique({
        where: { userId_field: { userId: subjectId, field: 'PHOTO' } },
      });
      if (permission?.level !== 'AFTER_MUTUAL') return null;
    }
    return (await this.canView(this.prisma, viewerId, subjectId)) ? subjectId : null;
  }

  private decode(dataEncrypted: string): Buffer {
    return Buffer.from(this.crypto.decrypt(dataEncrypted), 'base64');
  }

  private async record(tx: Parameters<AuditService['record']>[1], userId: string, action: string, requestId?: string) {
    await this.audit.record(
      { actorType: 'USER', actorUserId: userId, action, targetType: 'profile_photo', targetId: userId, requestId },
      tx,
    );
  }
}
