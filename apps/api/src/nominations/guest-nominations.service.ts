import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CreateGuestNominationResponse, NominationSummary } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AppError } from '../common/app-error';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { GuestIdentityService } from '../auth/guest-identity.service';
import type { CreateGuestNominationDto } from './guest.dto';
import { NominationsService } from './nominations.service';
import { toNominationSummary } from './nomination-summary';

const NOT_FOUND = () =>
  new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'This link is not valid any more.');

/**
 * Guest matchmakers (ADR 0030): nominate a friend with no account. The guest confirms their own
 * email with a code, then the nomination runs through the normal NominationsService, with the
 * same limits, opt-outs and anonymity. A private link lets them check on it or withdraw it.
 */
@Injectable()
export class GuestNominationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly guests: GuestIdentityService,
    private readonly nominations: NominationsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  requestCode(email: string) {
    return this.guests.requestCode(email);
  }

  async create(
    dto: CreateGuestNominationDto,
    requestId?: string,
  ): Promise<CreateGuestNominationResponse> {
    const guest = await this.guests.confirm(
      { ...dto, name: dto.nominatorName },
      'GUEST_NOMINATION',
      requestId,
    );

    // Every rule an account holder meets applies here too.
    const { nomination } = await this.nominations.create(
      guest.userId,
      {
        nomineeName: dto.nomineeName,
        email: dto.nomineeEmail,
        relationship: dto.relationship,
        acquaintance: dto.acquaintance,
        message: dto.message,
        channel: 'EMAIL',
        hideMyName: dto.hideMyName,
      },
      requestId,
    );

    const manageUrl = await this.guests.finish(guest, '/g', (guestManageTokenHash, tx) =>
      tx.nomination.update({ where: { id: nomination.id }, data: { guestManageTokenHash } }),
    );
    return { nomination: { ...nomination, canResend: false }, manageUrl };
  }

  /** What the guest sees through their private link: the nominator view, nothing more. */
  async view(token: string): Promise<NominationSummary> {
    const n = await this.find(token);
    return { ...toNominationSummary(n, this.crypto, this.config), canResend: false };
  }

  async withdraw(token: string, requestId?: string): Promise<NominationSummary> {
    const n = await this.find(token);
    const summary = await this.nominations.withdraw(n.nominatorId, n.id, requestId);
    return { ...summary, canResend: false };
  }

  private async find(token: string) {
    const n = await this.prisma.nomination.findUnique({
      where: { guestManageTokenHash: this.crypto.sha256(token) },
      include: { invitation: true },
    });
    if (!n?.invitation) throw NOT_FOUND();
    return n;
  }
}
