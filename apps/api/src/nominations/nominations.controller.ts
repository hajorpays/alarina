import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  type CreateNominationResponse,
  type InvitationView,
  type InviteOpenResult,
  type NominationSummary,
  type SignInResponse,
} from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CurrentAuth, Public, Roles } from '../auth/decorators';
import { SessionService } from '../auth/session.service';
import { deliverSession } from '../auth/session-transport';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import {
  AcceptInvitationDto,
  CreateNominationDto,
  DeclineInvitationDto,
  AcceptCodeDto,
  InvitationTokenDto,
} from './dto';
import { InvitationsService } from './invitations.service';
import { NominationsService } from './nominations.service';
import { Pausable } from '../operations/pauses.service';
import { SendsEmail } from '../common/throttle';

@ApiTags('nominations')
@Roles('MATCHMAKER')
@Controller('nominations')
export class NominationsController {
  constructor(private readonly nominations: NominationsService) {}

  @Post()
  @Pausable('NOMINATIONS')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Nominate a friend. Creates a pending invitation — never a profile.' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateNominationDto,
    @Req() req: AppRequest,
  ): Promise<CreateNominationResponse> {
    return this.nominations.create(auth.userId, dto, requestIdOf(req));
  }

  @Get()
  @ApiOperation({ summary: 'Your nominations, with privacy-preserving statuses.' })
  list(@CurrentAuth() auth: AuthContext): Promise<NominationSummary[]> {
    return this.nominations.list(auth.userId);
  }

  @Post(':id/resend')
  @Pausable('NOMINATIONS')
  resend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<CreateNominationResponse> {
    return this.nominations.resend(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<NominationSummary> {
    return this.nominations.withdraw(auth.userId, id, requestIdOf(req));
  }
}

/** Recipient endpoints, authorised by the invitation token carried in the request body. */
@ApiTags('invitations')
@Public()
@Controller('invitations')
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly sessions: SessionService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('view')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  view(@Body() dto: InvitationTokenDto): Promise<InvitationView> {
    return this.invitations.view(dto.token);
  }

  @Post('accept/code')
  @SendsEmail()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary:
      'Send a code to the invited contact to confirm acceptance: by email for email invitations, by SMS otherwise.',
  })
  requestCode(@Body() dto: AcceptCodeDto) {
    return this.invitations.requestAcceptCode(dto.token, dto.email);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async accept(
    @Body() dto: AcceptInvitationDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.invitations.accept(dto, requestIdOf(req));
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  @Post('decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async decline(@Body() dto: DeclineInvitationDto, @Req() req: AppRequest): Promise<void> {
    await this.invitations.decline(dto.token, dto.doNotContactAgain === true, requestIdOf(req));
  }
}

/** A private invite link opened by someone signed in (the app's /i/ screen). */
@ApiTags('invitations')
@Controller('invitations')
export class SignedInInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post('open')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Open a private invite link: a friend's link makes you friends at once; a circle invite is claimed next." })
  open(@CurrentAuth() auth: AuthContext, @Body() dto: InvitationTokenDto, @Req() req: AppRequest): Promise<InviteOpenResult> {
    return this.invitations.openSignedIn(auth.userId, dto.token, requestIdOf(req));
  }
}
