import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Invitation, Nomination } from '@prisma/client';
import {
  maskEmail,
  emailProblem,
  normalizeEmail,
  maskPhone,
  type AcceptCodeSent,
  type InvitationView,
  type InviteOpenResult,
  type MeResponse,
} from '@alarina/shared';
import type { SignInContact } from '../auth/contact';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { FriendsService } from '../friends/friends.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { OtpService } from '../auth/otp.service';
import { AppError } from '../common/app-error';
import { lockKey } from '../common/db-lock';
import type { AcceptInvitationDto } from './dto';
import { effectiveStatus } from './nomination-summary';

type Loaded = Invitation & {
  nomination: Nomination & {
    nominator: { preferredName: string | null };
    circle: { name: string | null } | null;
  };
};

const NOT_FOUND = () =>
  new AppError(
    HttpStatus.NOT_FOUND,
    'INVITATION_NOT_FOUND',
    "This invitation link isn't valid. It may have been replaced by a newer link.",
  );
const LINK_GONE = () =>
  new AppError(HttpStatus.NOT_FOUND, 'INVITATION_NOT_FOUND', "This invite link isn't valid any more. Ask your friend to send a new one.");
const pairOf = (a: string, b: string) => (a < b ? { lowId: a, highId: b } : { lowId: b, highId: a });
const CLOSED = () =>
  new AppError(HttpStatus.CONFLICT, 'INVITATION_CLOSED', 'This invitation is no longer open.');

/**
 * Actions taken by the invitation's recipient, authorised by possession of the token.
 * Acceptance additionally requires proving ownership of the invited contact (see `contactOf`).
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly friends: FriendsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private async load(token: string): Promise<Loaded> {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: { nomination: { include: { nominator: { select: { preferredName: true } }, circle: { select: { name: true } } } } },
    });
    if (!inv) throw NOT_FOUND();
    return inv;
  }

  /**
   * Where the acceptance code goes: always the contact the nominator entered, never one the
   * visitor picks, so holding the link alone is never enough to accept (the nominator holds
   * WhatsApp links). Email invitations send the code to the invited address (ADRs 0022, 0023),
   * and that address becomes the account's sign-in — no SMS needed.
   */
  private contactOf(inv: Loaded, email?: string): SignInContact {
    // A shared link (ADR 0045) has no contact: whoever holds it signs up with their own email.
    if (inv.channel === 'LINK') {
      const value = normalizeEmail(email ?? '');
      const problem = emailProblem(email ?? '');
      if (!value || problem) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_EMAIL', problem ?? 'Enter your email address, like tolu@example.com.');
      return { kind: 'EMAIL', value };
    }
    // Any other invitation: the code always goes to the invited contact, never one the visitor picks.
    if (email !== undefined) throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'This invitation was sent to a specific contact.');
    if (!inv.nomination.contactEncrypted) throw CLOSED();
    const value = this.crypto.decrypt(inv.nomination.contactEncrypted);
    return inv.channel === 'EMAIL' ? { kind: 'EMAIL', value } : { kind: 'PHONE', value };
  }

  async view(token: string): Promise<InvitationView> {
    const inv = await this.load(token);
    const now = new Date();
    const status = effectiveStatus(inv, now);
    if (status === 'PENDING' && !inv.firstViewedAt) {
      await this.prisma.invitation.update({ where: { id: inv.id }, data: { firstViewedAt: now } });
    }
    const open = status === 'PENDING';
    const n = inv.nomination;
    const byEmail = inv.channel === 'EMAIL';
    const byLink = inv.channel === 'LINK';
    const contact = open && n.contactEncrypted ? this.crypto.decrypt(n.contactEncrypted) : null;
    return {
      state: open
        ? 'OPEN'
        : status === 'ACCEPTED'
          ? 'ACCEPTED'
          : status === 'EXPIRED'
            ? 'EXPIRED'
            : 'CLOSED',
      // The nominator may have chosen not to be named to the nominee.
      nominatorName: n.hideNominator ? null : n.nominator.preferredName,
      // Personal details only while the invitation is open (data minimisation).
      nomineeName:
        open && n.nomineeNameEncrypted ? this.crypto.decrypt(n.nomineeNameEncrypted) : null,
      personalMessage: open && n.messageEncrypted ? this.crypto.decrypt(n.messageEncrypted) : null,
      relationship: n.relationship,
      contactKind: byLink ? 'LINK' : byEmail ? 'EMAIL' : 'PHONE',
      phoneMasked: contact && !byEmail ? maskPhone(contact) : null,
      emailMasked: contact && byEmail ? maskEmail(contact) : null,
      expiresAt: inv.expiresAt.toISOString(),
      // A circle invite (ADR 0037): the page sends them to the app, where they say yes.
      circle: n.circleId
        ? { name: n.circle?.name ?? `${n.nominator.preferredName ?? 'Your friend'}’s circle` }
        : null,
    };
  }

  /** Sends a sign-in code to the invited contact — see `contactOf`. */
  async requestAcceptCode(token: string, email?: string): Promise<AcceptCodeSent> {
    const inv = await this.load(token);
    if (effectiveStatus(inv, new Date()) !== 'PENDING') throw CLOSED();
    const contact = this.contactOf(inv, email);
    await this.otp.issue(contact, 'SIGN_IN');
    return {
      channel: contact.kind,
      sentTo: contact.kind === 'EMAIL' ? maskEmail(contact.value) : maskPhone(contact.value),
      resendAfterSeconds: this.config.otp.resendSeconds,
    };
  }

  async accept(
    dto: AcceptInvitationDto,
    requestId?: string,
  ): Promise<{ token: string; me: MeResponse; isNewAccount: boolean }> {
    const inv = await this.load(dto.token);
    if (effectiveStatus(inv, new Date()) !== 'PENDING') throw CLOSED();
    return this.auth.verifyAndSignIn(
      {
        contact: this.contactOf(inv, dto.email),
        code: dto.code,
        acceptTerms: dto.acceptTerms,
        confirmAdult: dto.confirmAdult,
        deviceLabel: dto.deviceLabel,
      },
      requestId,
      {
        consentSource: 'INVITATION_ACCEPTANCE',
        onSignedIn: async (tx, userId) => {
          // A circle invite stays open: the app turns it into the circle invite they answer there.
          if (inv.nomination.circleId) return;
          // Your own link can't be used to sign yourself in as the person you invited.
          if (userId === inv.nomination.nominatorId) throw new AppError(HttpStatus.CONFLICT, 'SELF_NOMINATION', 'This is the invitation you sent. Share it with your friend instead.');
          const now = new Date();
          const { count } = await tx.invitation.updateMany({
            where: { id: inv.id, status: 'PENDING', expiresAt: { gt: now } },
            data: {
              status: 'ACCEPTED',
              respondedAt: now,
              closedAt: now,
              acceptedUserId: userId,
              shareJoinedWithNominator: dto.letNominatorKnow === true,
            },
          });
          if (count === 0) throw CLOSED(); // rolls back the whole sign-in
          // Letting the person who invited you know you joined also makes you friends (ADR 0032).
          if (dto.letNominatorKnow === true) await this.friends.fromInvitation(tx, inv.nomination.nominatorId, userId);
          await this.audit.record(
            {
              actorType: 'USER',
              actorUserId: userId,
              action: 'invitation.accepted',
              targetType: 'invitation',
              targetId: inv.id,
              metadata: { sharedWithNominator: dto.letNominatorKnow === true },
              requestId,
            },
            tx,
          );
        },
      },
    );
  }

  /**
   * A private invite link opened by someone already signed in (the app's /i/ screen). A circle
   * invite becomes their circle invite (ADR 0037). Any other link is accepted and, unless the
   * inviter chose to stay unnamed (ADR 0028), makes the two friends at once: opening a friend's
   * private link was the yes, and the app offers Undo. An email invite only works for the
   * address it was sent to, so a forwarded email can't be used by someone else.
   */
  async openSignedIn(userId: string, token: string, requestId?: string): Promise<InviteOpenResult> {
    const inv = await this.load(token).catch(() => {
      throw LINK_GONE();
    });
    // A circle invite: the app claims it through the circle's own route (ADR 0037).
    if (inv.nomination.circleId) return { kind: 'CIRCLE' };
    const nominatorId = inv.nomination.nominatorId;
    const named = !inv.nomination.hideNominator;
    const result = async (): Promise<InviteOpenResult> => {
      if (!named) return { kind: 'JOINED' };
      const friends = await this.prisma.friendship.count({ where: { ...pairOf(userId, nominatorId), status: 'ACCEPTED' } });
      return friends ? { kind: 'FRIEND', friendId: nominatorId, name: inv.nomination.nominator.preferredName ?? 'Your friend' } : { kind: 'JOINED' };
    };
    const status = effectiveStatus(inv, new Date());
    if (status === 'ACCEPTED' && inv.acceptedUserId === userId) return result(); // opened twice
    if (status !== 'PENDING' || userId === nominatorId) throw LINK_GONE();
    if (inv.channel !== 'LINK') {
      const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { emailHash: true, emailVerifiedAt: true, phoneHash: true } });
      const mine = [me?.emailVerifiedAt ? me.emailHash : null, me?.phoneHash].filter(Boolean);
      if (!mine.includes(inv.nomination.contactHash)) throw LINK_GONE();
    }
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const { count } = await tx.invitation.updateMany({
        where: { id: inv.id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'ACCEPTED', respondedAt: now, closedAt: now, acceptedUserId: userId, shareJoinedWithNominator: named },
      });
      if (count === 0) throw LINK_GONE();
      if (named) await this.friends.fromInvitation(tx, nominatorId, userId);
      await this.audit.record(
        { actorType: 'USER', actorUserId: userId, action: 'invitation.accepted', targetType: 'invitation', targetId: inv.id, metadata: { sharedWithNominator: named, signedIn: true }, requestId },
        tx,
      );
    });
    return result();
  }

  /** Declining needs no sign-in. Opting out closes every pending invitation to this number. */
  async decline(token: string, doNotContactAgain: boolean, requestId?: string): Promise<void> {
    const inv = await this.load(token);
    const status = effectiveStatus(inv, new Date());
    if (status === 'ACCEPTED') throw CLOSED();

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const contactHash = inv.nomination.contactHash;
      await lockKey(tx, `contact:${contactHash}`);

      if (status === 'PENDING') {
        await tx.invitation.updateMany({
          where: { id: inv.id, status: 'PENDING' },
          data: { status: 'DECLINED', respondedAt: now, closedAt: now },
        });
      }
      if (doNotContactAgain) {
        await tx.contactSuppression.upsert({
          where: { contactHash },
          update: {},
          create: { contactHash, reason: 'NOMINEE_OPT_OUT' },
        });
        await tx.invitation.updateMany({
          where: { status: 'PENDING', nomination: { contactHash } },
          data: { status: 'DECLINED', respondedAt: now, closedAt: now },
        });
      }
      await this.audit.record(
        {
          actorType: 'USER',
          actorUserId: null,
          action: doNotContactAgain ? 'invitation.declined_opted_out' : 'invitation.declined',
          targetType: 'invitation',
          targetId: inv.id,
          metadata: { via: 'invitation_token' },
          requestId,
        },
        tx,
      );
    });
  }
}
