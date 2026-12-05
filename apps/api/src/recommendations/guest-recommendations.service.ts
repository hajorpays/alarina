import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  CreateGuestRecommendationResponse,
  GuestRecommendationView,
  TrustInviteView,
} from '@alarina/shared';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import { GuestIdentityService } from '../auth/guest-identity.service';
import { TrustedCircleService } from '../participants/trusted-circle.service';
import type { CreateGuestRecommendationDto } from './dto';
import { RecommendationsService, toGiven } from './recommendations.service';

const FALLBACK_NAME = 'Your friend';
const notFound = () =>
  new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'This link is not valid any more.');

/**
 * Guest recommendations (ADR 0030). A participant shares their recommender link; a friend
 * without an account confirms their own email with a code and writes the recommendation. It
 * then follows the normal rules: the participant accepts or declines it, the author never learns
 * which, and the author can withdraw it through a private link.
 *
 * Only RECOMMENDER links work this way. Suggesting introductions happens inside the app, so the
 * other permission levels still need an account.
 */
@Injectable()
export class GuestRecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guests: GuestIdentityService,
    private readonly circle: TrustedCircleService,
    private readonly recommendations: RecommendationsService,
  ) {}

  requestCode(email: string) {
    return this.guests.requestCode(email);
  }

  async viewInvite(token: string): Promise<TrustInviteView> {
    const { participantName, permission } = await this.circle.inviteForGuest(token);
    return { participantName, permission };
  }

  async create(
    dto: CreateGuestRecommendationDto,
    requestId?: string,
  ): Promise<CreateGuestRecommendationResponse> {
    const invite = await this.circle.inviteForGuest(dto.token);
    if (invite.permission !== 'RECOMMENDER') {
      throw new AppError(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_REQUIRED',
        'This link needs an account. Sign in or create one to accept it.',
      );
    }
    const guest = await this.guests.confirm(
      { ...dto, name: dto.name },
      'GUEST_RECOMMENDATION',
      requestId,
    );

    // Check before using up the link: one recommendation per friend, and never for yourself.
    if (invite.participantId === guest.userId) {
      throw new AppError(
        HttpStatus.CONFLICT,
        'TRUST_SELF',
        'This is your own link — send it to a friend.',
      );
    }
    const existing = await this.prisma.recommendation.findUnique({
      where: {
        participantId_recommenderId: {
          participantId: invite.participantId,
          recommenderId: guest.userId,
        },
      },
      select: { status: true },
    });
    if (existing && existing.status !== 'REVOKED') {
      throw new AppError(
        HttpStatus.CONFLICT,
        'ALREADY_RECOMMENDED',
        "You've already written a recommendation for them.",
      );
    }

    const entry = await this.circle.acceptInvite(guest.userId, dto.token, requestId);
    const given = await this.recommendations.create(
      guest.userId,
      {
        trustId: entry.id,
        relationship: dto.relationship,
        acquaintance: dto.acquaintance,
        note: dto.note,
        hideMyName: dto.hideMyName,
      },
      requestId,
    );
    const manageUrl = await this.guests.finish(guest, '/g/r', (guestManageTokenHash, tx) =>
      tx.recommendation.update({ where: { id: given.id }, data: { guestManageTokenHash } }),
    );
    return {
      recommendation: { ...given, participantName: invite.participantName },
      manageUrl,
    };
  }

  async view(token: string): Promise<GuestRecommendationView> {
    const r = await this.find(token);
    return { ...toGiven(r), participantName: r.participant.preferredName ?? FALLBACK_NAME };
  }

  async revoke(token: string, requestId?: string): Promise<GuestRecommendationView> {
    const r = await this.find(token);
    const given = await this.recommendations.revoke(r.recommenderId, r.id, requestId);
    return { ...given, participantName: r.participant.preferredName ?? FALLBACK_NAME };
  }

  private async find(token: string) {
    const r = await this.prisma.recommendation.findUnique({
      where: { guestManageTokenHash: this.guests.tokenHash(token) },
      include: { participant: { select: { preferredName: true } } },
    });
    if (!r) throw notFound();
    return r;
  }
}
