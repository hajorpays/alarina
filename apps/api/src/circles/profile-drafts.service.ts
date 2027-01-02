import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ConsentType, Prisma } from '@prisma/client';
import {
  ageOn,
  HOSTED_PROFILE_DAYS,
  hostedInterestEmail,
  RELATIONSHIP_INTENTIONS,
  setUpLink,
  STATE_KEYS,
  type ProfileDraftView,
  type SendProfileDraft,
  type SetUpView,
  type ShowMyProfile,
  type ShowMyProfileResult,
} from '@alarina/shared';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../email/email-provider';
import { effectiveStatus } from '../nominations/nomination-summary';
import { NominationsService } from '../nominations/nominations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { InvalidJpegError, sanitiseJpeg } from '../participants/jpeg';
import { FACE_MESSAGES, FaceCheckService } from '../safety/face-check.service';
import { PhotoScreenService } from '../safety/photo-screen.service';
import { MAX_PHOTO_BYTES } from '../participants/photos.service';
import { RecommendersService } from '../recommenders/recommenders.service';
import { PrismaService, type Db } from '../prisma/prisma.service';

const DAY = 86_400_000;
const MIN_SIDE = 320;
const MAX_SIDE = 6000;
/** A photo nobody sent on is deleted after this. */
const UNSENT_HOURS = 24;
/** Interest emails go out at most once a day, in daytime Lagos (UTC+1). */
const DIGEST_EVERY_MS = DAY;
const DIGEST_HOURS_LAGOS = { from: 9, to: 20 };
const LAGOS_OFFSET_HOURS = 1;

const notFound = () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', "We couldn't find that.");
const LINK_NOT_VALID = () =>
  new AppError(HttpStatus.NOT_FOUND, 'INVITATION_NOT_FOUND', "This link isn't valid any more. Ask your friend to send a new one.");
const CLOSED = () => new AppError(HttpStatus.CONFLICT, 'INVITATION_CLOSED', 'This has already been answered.');
const invalid = (message: string) => new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', message);

const HOSTED_CONSENTS: ConsentType[] = ['ACCOUNT_REGISTRATION', 'MATCHMAKING_PARTICIPATION', 'PREFERENCE_PROCESSING', 'PROFILE_PHOTO_DISCLOSURE'];

const DRAFT_INCLUDE = {
  coordinator: { select: { preferredName: true } },
  circle: { select: { id: true, name: true, ownerId: true, state: true, owner: { select: { preferredName: true } } } },
  nomination: { include: { invitation: true } },
} satisfies Prisma.ProfileDraftInclude;
type DraftRow = Prisma.ProfileDraftGetPayload<{ include: typeof DRAFT_INCLUDE }>;

/**
 * A coordinator sets up a friend's profile; the friend says yes by email (ADR 0055).
 *
 * Nothing is shown until the friend agrees on the email page. Agreeing creates a hosted account
 * (users.hosted_at) shown only in that one circle, for HOSTED_PROFILE_DAYS, until they sign up.
 * The coordinator sees Waiting, Shown or Joined: never a "no".
 */
@Injectable()
export class ProfileDraftsService {
  private readonly logger = new Logger(ProfileDraftsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly nominations: NominationsService,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly recommenders: RecommendersService,
    private readonly screen: PhotoScreenService,
    private readonly faces: FaceCheckService,
  ) {}

  // ─── The coordinator ──────────────────────────────────────────────────────

  /** Step 1: the photo. Kept unsent (seen by nobody) until `send`. */
  async addPhoto(ownerId: string, body: unknown, circleId?: string, requestId?: string): Promise<{ id: string }> {
    const circle = await this.ownedCircle(ownerId, circleId);
    await this.recommenders.assertCanVouch(this.prisma, ownerId);
    if (!Buffer.isBuffer(body) || body.length === 0) throw invalid('Send the photo as a JPEG image.');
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
    // The same checks as a member's own main photo (ADRs 0058, 0074): never sexual, one clear face.
    if (await this.screen.sexual(img.data)) {
      throw invalid('This photo can’t be used. Choose one that shows your friend clearly and fully dressed.');
    }
    const verdict = await this.faces.check(img.data, img.width, img.height);
    if (verdict && verdict !== 'ONE_FACE') {
      const message = verdict === 'MORE_THAN_ONE_FACE' ? 'Choose a photo of just your friend.' : FACE_MESSAGES[verdict].replace('your face', 'their face').replace(' Your main photo is how people recognise you.', '');
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, verdict, message);
    }
    const draft = await this.prisma.profileDraft.create({
      data: {
        coordinatorId: ownerId,
        circleId: circle.id,
        photoEncrypted: this.crypto.encrypt(img.data.toString('base64')),
        photoWidth: img.width,
        photoHeight: img.height,
      },
      select: { id: true },
    });
    await this.audit.record({ actorType: 'USER', actorUserId: ownerId, action: 'circle.set_up_photo_added', targetType: 'profile_draft', targetId: draft.id, requestId });
    return draft;
  }

  /** Step 2: name and email. Rides on the circle email invite (ADR 0037): limits, opt-outs, expiry. */
  async send(ownerId: string, id: string, dto: SendProfileDraft, requestId?: string): Promise<ProfileDraftView[]> {
    const draft = await this.prisma.profileDraft.findFirst({ where: { id, coordinatorId: ownerId, nominationId: null, closedAt: null } });
    if (!draft) throw notFound();
    await this.nominations.create(
      ownerId,
      { channel: 'EMAIL', email: dto.email, nomineeName: dto.name.trim(), message: dto.message?.trim() || undefined, relationship: 'FRIEND' },
      requestId,
      draft.circleId,
      // In the same transaction as the invite, so the email job always finds the draft.
      async (tx, nominationId) => {
        const { count } = await tx.profileDraft.updateMany({ where: { id: draft.id, nominationId: null }, data: { nominationId } });
        if (!count) throw notFound();
      },
    );
    return this.list(ownerId, draft.circleId);
  }

  async list(ownerId: string, circleId?: string): Promise<ProfileDraftView[]> {
    const circle = await this.ownedCircle(ownerId, circleId);
    const now = new Date();
    const rows = await this.prisma.profileDraft.findMany({
      where: { coordinatorId: ownerId, circleId: circle.id, nominationId: { not: null } },
      include: { nomination: { include: { invitation: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.flatMap((d): ProfileDraftView[] => {
      const inv = d.nomination?.invitation;
      if (!d.nomination || !inv) return [];
      const status = d.claimedAt ? 'JOINED' : d.hostedUserId && !d.closedAt && d.expiresAt && d.expiresAt > now ? 'SHOWN' : null;
      // Waiting until the invite expires, whatever they chose. A "no" is never shown.
      if (!status && inv.expiresAt <= now) return [];
      return [
        {
          id: d.id,
          // A "no" deletes the name at once, so nobody waiting is named: a missing name would say it.
          name: status && d.nomination.nomineeNameEncrypted ? this.crypto.decrypt(d.nomination.nomineeNameEncrypted) : null,
          status: status ?? 'WAITING',
          createdAt: d.createdAt.toISOString(),
        },
      ];
    });
  }

  /** Take it back: the invite closes, and a profile shown but not yet claimed is deleted. */
  async withdraw(ownerId: string, id: string, requestId?: string): Promise<ProfileDraftView[]> {
    const d = await this.prisma.profileDraft.findFirst({ where: { id, coordinatorId: ownerId } });
    if (!d) throw notFound();
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      if (d.nominationId) {
        await tx.invitation.updateMany({ where: { nominationId: d.nominationId, status: { in: ['PENDING'] } }, data: { status: 'WITHDRAWN', closedAt: now } });
      }
      if (d.hostedUserId && !d.claimedAt) await this.removeHosted(tx, d.hostedUserId);
      if (d.nominationId && !d.claimedAt) await this.forget(tx, d.nominationId, now);
      // A profile they already joined with is theirs; only the coordinator's record goes.
      await tx.profileDraft.delete({ where: { id: d.id } });
      await this.audit.record({ actorType: 'USER', actorUserId: ownerId, action: 'circle.set_up_withdrawn', targetType: 'profile_draft', targetId: d.id, requestId }, tx);
    });
    return this.list(ownerId, d.circleId);
  }

  // ─── The friend, on the email page ────────────────────────────────────────

  async view(token: string): Promise<SetUpView> {
    const d = await this.byToken(this.prisma, token);
    const now = new Date();
    const status = this.status(d, now);
    const interested =
      status === 'SHOWN' && d.hostedUserId ? await this.prisma.interest.count({ where: { toId: d.hostedUserId, status: 'PENDING', expiresAt: { gt: now } } }) : 0;
    const n = d.nomination!;
    return {
      firstName: n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : 'there',
      coordinatorName: d.coordinator.preferredName ?? 'Your friend',
      circleName: circleName(d),
      circleState: d.circle.state,
      message: n.messageEncrypted ? this.crypto.decrypt(n.messageEncrypted) : null,
      status,
      shownUntil: status === 'SHOWN' && d.expiresAt ? d.expiresAt.toISOString() : null,
      interested,
    };
  }

  async friendPhoto(token: string): Promise<Buffer> {
    const d = await this.byToken(this.prisma, token);
    if (this.status(d, new Date()) === 'CLOSED' || !d.photoEncrypted) throw LINK_NOT_VALID();
    return Buffer.from(this.crypto.decrypt(d.photoEncrypted), 'base64');
  }

  /** "Show me in Lolade's circle": their own answers, then a hosted account in that circle only. */
  async show(dto: ShowMyProfile, requestId?: string): Promise<ShowMyProfileResult> {
    const now = new Date();
    const answers = this.checkAnswers(dto, now);
    return this.prisma.$transaction(async (tx) => {
      const d = await this.byToken(tx, dto.token);
      await lockKey(tx, `profile-draft:${d.id}`);
      const fresh = await this.byToken(tx, dto.token);
      if (this.status(fresh, now) !== 'OPEN') throw CLOSED();
      await this.recommenders.assertCanVouch(tx, fresh.coordinatorId, { forSomeoneElse: true });
      const n = fresh.nomination!;
      const inv = n.invitation!;
      // An address that already has an account answers in the app: its own settings stay in charge.
      if (await tx.user.findUnique({ where: { emailHash: n.contactHash }, select: { id: true } })) return { outcome: 'OPEN_APP' as const };
      const [blocked] = await Promise.all([tx.contactSuppression.findUnique({ where: { contactHash: n.contactHash } })]);
      if (blocked) throw CLOSED();

      const name = n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted).split(/\s+/)[0]!.slice(0, 60) : null;
      const policyVersion = this.config.policy.combined;
      const user = await tx.user.create({
        data: {
          emailHash: n.contactHash,
          emailEncrypted: n.contactEncrypted,
          // The link was sent to this address: opening it is the proof (as for 0037's page).
          emailVerifiedAt: now,
          preferredName: name,
          ageConfirmedAt: now,
          relationshipStatus: 'SINGLE',
          relationshipStatusAt: now,
          hostedAt: now,
          roles: { create: [{ role: 'MATCHMAKER' }, { role: 'PARTICIPANT' }] },
          consents: { create: HOSTED_CONSENTS.map((type) => ({ type, status: 'GRANTED' as const, policyVersion, source: 'HOSTED_PROFILE' as const })) },
          participantProfile: {
            create: {
              status: 'ACTIVE',
              activatedAt: now,
              dateOfBirthEncrypted: this.crypto.encrypt(dto.dateOfBirth),
              state: dto.state,
              genderEncrypted: this.crypto.encrypt(dto.gender),
              seekingGenderEncrypted: this.crypto.encrypt(answers.seeking),
              intention: { create: { intention: dto.intention, availableToMeet: true, confirmedAt: now } },
              preferences: {
                create: {
                  ageMin: dto.ageMin,
                  ageMax: dto.ageMax,
                  partnerStates: [],
                  hasChildren: dto.hasChildren,
                  wantsChildren: dto.wantsChildren,
                  smoking: dto.smoking,
                  drinking: dto.drinking,
                },
              },
              disclosure: { create: [{ field: 'PHOTO', level: 'AFTER_MUTUAL' }] },
              photos: {
                create: [
                  {
                    position: 0,
                    discover: false,
                    dataEncrypted: fresh.photoEncrypted,
                    width: fresh.photoWidth,
                    height: fresh.photoHeight,
                    sizeBytes: Buffer.from(this.crypto.decrypt(fresh.photoEncrypted), 'base64').length,
                  },
                ],
              },
              pool: { create: { status: 'OPTED_OUT', changedAt: now } },
            },
          },
        },
        select: { id: true },
      });
      await tx.circleMember.upsert({
        where: { circleId_userId: { circleId: fresh.circleId, userId: user.id } },
        update: {},
        create: {
          circleId: fresh.circleId,
          userId: user.id,
          status: 'ACTIVE',
          vouch: 'KNOWN_PERSONALLY',
          showInCircle: true,
          showToVisitors: false,
          spotlightOptIn: false,
          invitedAt: inv.createdAt,
          joinedAt: now,
          decidedAt: now,
        },
      });
      await tx.invitation.updateMany({
        where: { id: inv.id, status: 'PENDING' },
        data: { status: 'ACCEPTED', respondedAt: now, closedAt: now, acceptedUserId: user.id },
      });
      const shownUntil = new Date(now.getTime() + HOSTED_PROFILE_DAYS * DAY);
      await tx.profileDraft.update({ where: { id: fresh.id }, data: { hostedUserId: user.id, shownAt: now, expiresAt: shownUntil } });
      await this.notifications.record(tx, [fresh.coordinatorId], 'CIRCLE_UPDATE', fresh.circleId);
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: user.id,
          action: 'circle.set_up_shown',
          targetType: 'profile_draft',
          targetId: fresh.id,
          metadata: { consents: HOSTED_CONSENTS, policyVersion, source: 'HOSTED_PROFILE' },
          requestId,
        },
        tx,
      );
      return { outcome: 'SHOWN' as const, shownUntil: shownUntil.toISOString() };
    });
  }

  /** "No thanks" or "Hide my profile": their photo, name, email, note and any hosted profile are deleted at once. */
  async hide(token: string, doNotContactAgain: boolean, requestId?: string): Promise<{ status: 'CLOSED' }> {
    await this.prisma.$transaction(async (tx) => {
      const d = await this.byToken(tx, token);
      await lockKey(tx, `profile-draft:${d.id}`);
      const now = new Date();
      if (d.claimedAt) return; // it's an ordinary account now: they manage it in the app
      if (d.hostedUserId) await this.removeHosted(tx, d.hostedUserId);
      await tx.profileDraft.update({ where: { id: d.id }, data: { closedAt: d.closedAt ?? now, photoEncrypted: '', hostedUserId: null, manageTokenHash: null } });
      const n = d.nomination!;
      await tx.invitation.updateMany({ where: { nominationId: n.id, status: 'PENDING' }, data: { status: 'DECLINED', respondedAt: now, closedAt: now } });
      await this.forget(tx, n.id, now);
      if (doNotContactAgain) {
        await tx.contactSuppression.upsert({ where: { contactHash: n.contactHash }, update: {}, create: { contactHash: n.contactHash, reason: 'NOMINEE_OPT_OUT' } });
      }
      await this.audit.record({ actorType: 'SYSTEM', action: 'circle.set_up_hidden', targetType: 'profile_draft', targetId: d.id, metadata: { doNotContactAgain }, requestId }, tx);
    });
    return { status: 'CLOSED' };
  }

  // ─── Signing up ───────────────────────────────────────────────────────────

  // ─── Maintenance ──────────────────────────────────────────────────────────

  /** Interest emails, expiry and clean-up. Run from maintenance every few minutes. */
  async sweep(now = new Date()): Promise<{ digests: number; expired: number; unsent: number; forgotten: number }> {
    // Photos nobody sent on.
    const unsent = await this.prisma.profileDraft.deleteMany({ where: { nominationId: null, createdAt: { lt: new Date(now.getTime() - UNSENT_HOURS * 3_600_000) } } });

    // Shown for 30 days without signing up: removed.
    const ended = await this.prisma.profileDraft.findMany({
      where: { hostedUserId: { not: null }, claimedAt: null, expiresAt: { lte: now } },
      select: { id: true, hostedUserId: true },
    });
    for (const d of ended) {
      await this.prisma.$transaction(async (tx) => {
        await this.removeHosted(tx, d.hostedUserId!);
        await tx.profileDraft.update({ where: { id: d.id }, data: { closedAt: now, photoEncrypted: '', hostedUserId: null, manageTokenHash: null } });
        await this.audit.record({ actorType: 'SYSTEM', action: 'circle.set_up_expired', targetType: 'profile_draft', targetId: d.id }, tx);
      });
    }
    // Joined by opening the invite in the app instead: their own photo is used, not this one.
    await this.prisma.profileDraft.updateMany({
      where: { shownAt: null, photoEncrypted: { not: '' }, nomination: { invitation: { is: { status: 'ACCEPTED' } } } },
      data: { photoEncrypted: '' },
    });

    // No yes: a "no" given anywhere goes at once, and silence when the invite runs out.
    const over = await this.prisma.profileDraft.findMany({
      where: {
        claimedAt: null,
        hostedUserId: null,
        nominationId: { not: null },
        OR: [
          { closedAt: { not: null } },
          { nomination: { invitation: { is: { OR: [{ status: { in: ['DECLINED', 'WITHDRAWN', 'EXPIRED'] } }, { status: 'PENDING', expiresAt: { lte: now } }] } } } },
        ],
      },
      select: { id: true, nominationId: true, photoEncrypted: true, nomination: { select: { redactedAt: true, invitation: { select: { expiresAt: true } } } } },
    });
    let forgotten = 0;
    for (const d of over) {
      const ended = !d.nomination?.invitation || d.nomination.invitation.expiresAt <= now;
      if (!ended && d.nomination?.redactedAt && !d.photoEncrypted) continue; // already done; reads Waiting until the invite ends
      await this.prisma.$transaction(async (tx) => {
        await tx.invitation.updateMany({ where: { nominationId: d.nominationId!, status: 'PENDING' }, data: { status: 'EXPIRED', closedAt: now } });
        await this.forget(tx, d.nominationId!, now);
        // The bare row stays until then, so an early "no" never shows in the coordinator's list.
        if (ended) await tx.profileDraft.deleteMany({ where: { id: d.id } });
        else await tx.profileDraft.updateMany({ where: { id: d.id }, data: { photoEncrypted: '' } });
        await this.audit.record({ actorType: 'SYSTEM', action: 'circle.set_up_details_deleted', targetType: 'profile_draft', targetId: d.id }, tx);
      });
      forgotten++;
    }

    return { digests: await this.digests(now), expired: ended.length, unsent: unsent.count, forgotten };
  }

  private async digests(now: Date): Promise<number> {
    const hour = (now.getUTCHours() + LAGOS_OFFSET_HOURS) % 24;
    if (hour < DIGEST_HOURS_LAGOS.from || hour >= DIGEST_HOURS_LAGOS.to) return 0;
    const shown = await this.prisma.profileDraft.findMany({
      where: {
        hostedUserId: { not: null },
        claimedAt: null,
        closedAt: null,
        expiresAt: { gt: now },
        OR: [{ lastDigestAt: null }, { lastDigestAt: { lte: new Date(now.getTime() - DIGEST_EVERY_MS) } }],
      },
      include: DRAFT_INCLUDE,
    });
    let sent = 0;
    for (const d of shown) {
      const since = d.lastDigestAt ?? d.shownAt ?? d.createdAt;
      const [fresh, waiting] = await Promise.all([
        this.prisma.interest.count({ where: { toId: d.hostedUserId!, status: 'PENDING', createdAt: { gt: since } } }),
        this.prisma.interest.count({ where: { toId: d.hostedUserId!, status: 'PENDING', expiresAt: { gt: now } } }),
      ]);
      if (!fresh || !waiting) continue;
      const n = d.nomination!;
      if (!n.contactEncrypted) continue;
      if (await this.prisma.contactSuppression.findUnique({ where: { contactHash: n.contactHash } })) continue;
      const token = this.crypto.randomToken(32);
      // Claim the slot first, so two runs never both send.
      const { count } = await this.prisma.profileDraft.updateMany({
        where: { id: d.id, lastDigestAt: d.lastDigestAt },
        data: { lastDigestAt: now, manageTokenHash: this.crypto.sha256(token) },
      });
      if (!count) continue;
      const name = n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : 'there';
      try {
        await this.email.send({
          to: this.crypto.decrypt(n.contactEncrypted),
          tag: 'set-up-interest',
          ...hostedInterestEmail(name, waiting, circleName(d), setUpLink(this.config.webBaseUrl, token)),
        });
        sent++;
      } catch (e) {
        // Try again on a later run.
        await this.prisma.profileDraft.updateMany({ where: { id: d.id, lastDigestAt: now }, data: { lastDigestAt: d.lastDigestAt } });
        this.logger.warn(`Interest email not sent: ${(e as Error).message}`);
      }
    }
    return sent;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private status(d: DraftRow, now: Date): SetUpView['status'] {
    if (d.closedAt || d.claimedAt || !d.nomination?.invitation) return 'CLOSED';
    if (d.shownAt) return d.hostedUserId && d.expiresAt && d.expiresAt > now ? 'SHOWN' : 'CLOSED';
    return effectiveStatus(d.nomination.invitation, now) === 'PENDING' ? 'OPEN' : 'CLOSED';
  }

  private async byToken(db: Db, token: string): Promise<DraftRow> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw LINK_NOT_VALID();
    const hash = this.crypto.sha256(token);
    const d = await db.profileDraft.findFirst({
      where: { OR: [{ manageTokenHash: hash }, { nomination: { invitation: { is: { tokenHash: hash } } } }] },
      include: DRAFT_INCLUDE,
    });
    if (!d?.nomination?.invitation) throw LINK_NOT_VALID();
    return d;
  }

  private checkAnswers(dto: ShowMyProfile, now: Date): { seeking: string } {
    if (dto.confirmAdultAndSingle !== true || dto.acceptTerms !== true) {
      throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'CONSENT_REQUIRED', 'Please confirm and agree to continue.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.dateOfBirth) || Number.isNaN(Date.parse(`${dto.dateOfBirth}T00:00:00Z`))) throw invalid('Enter your date of birth.');
    const age = ageOn(dto.dateOfBirth, now);
    if (age < 18) throw new AppError(HttpStatus.UNPROCESSABLE_ENTITY, 'UNDER_18', 'MyAlárinà is for adults aged 18 and over.');
    if (age > 100) throw invalid('Enter your date of birth.');
    if (!STATE_KEYS.includes(dto.state)) throw invalid('Choose where you live.');
    if (!(RELATIONSHIP_INTENTIONS as readonly string[]).includes(dto.intention)) throw invalid('Choose what you are looking for.');
    if (!Number.isInteger(dto.ageMin) || !Number.isInteger(dto.ageMax) || dto.ageMin < 18 || dto.ageMax > 80 || dto.ageMin > dto.ageMax) {
      throw invalid('Choose an age range between 18 and 80.');
    }
    if (typeof dto.hasChildren !== 'boolean') throw invalid('Tell us whether you have children.');
    if (!['YES', 'NO', 'UNSURE'].includes(dto.wantsChildren)) throw invalid('Tell us whether you want children.');
    if (!['NEVER', 'SOMETIMES', 'REGULARLY'].includes(dto.smoking)) throw invalid('Tell us whether you smoke.');
    if (!['NEVER', 'SOCIALLY', 'REGULARLY'].includes(dto.drinking)) throw invalid('Tell us whether you drink.');
    // Who they meet follows the pilot's allowed pairings (ADR 0002).
    const pairing = this.config.participation.allowedPairings.find((p) => p.gender === dto.gender);
    if (!pairing) throw invalid('MyAlárinà can’t show this profile yet.');
    return { seeking: pairing.seekingGender };
  }

  /**
   * Without a yes nothing that identifies the friend is kept: name, email and note go. What's left
   * is the invite's keyed fingerprint, so the same address isn't asked again and again (ADR 0009).
   */
  private async forget(tx: Db, nominationId: string, now: Date): Promise<void> {
    await tx.nomination.update({
      where: { id: nominationId },
      data: { nomineeNameEncrypted: null, contactEncrypted: null, messageEncrypted: null, redactedAt: now },
    });
  }

  /** Everything the hosted account holds goes with it (consents, profile, photo, interests). */
  private async removeHosted(tx: Db, userId: string): Promise<void> {
    await tx.user.deleteMany({ where: { id: userId, hostedAt: { not: null } } });
  }

  private async ownedCircle(ownerId: string, circleId?: string) {
    const circle = await this.prisma.circle.findFirst({ where: { ownerId, ...(circleId ? { id: circleId } : {}) }, orderBy: { createdAt: 'asc' } });
    if (!circle) throw notFound();
    return circle;
  }
}

function circleName(d: { circle: { name: string | null; owner: { preferredName: string | null } } }): string {
  return d.circle.name ?? `${d.circle.owner.preferredName ?? 'Your friend'}'s Singles Circle`;
}

