import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PhotosService } from '../participants/photos.service';
import type { Response } from 'express';
import {
  SESSION_COOKIE,
  type CheckInRequest, type ConversationSummary,
  type ConversationView,
  type MessageView,
  type PrivacyRequestAdminView,
  type PrivacyRequestView,
  type ReportReceipt,
  type SafetyCaseView,
  type SafetyQueueItem,
} from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import type { ConsentSummary } from '../consent/consent.service';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { ConversationsService } from '../conversations/conversations.service';
import { CheckInsService } from '../conversations/check-ins.service';
import { IntroductionsService } from '../introductions/introductions.service';
import { PrivacyService } from '../privacy/privacy.service';
import {
  CreateReportDto,
  DeleteAccountDto,
  LegalHoldDto,
  OpenCaseDto,
  PrivacyRequestDto,
  ReinstateDto,
  ResolveCaseDto,
  SendMessageDto,
  UpdatePrivacyRequestDto,
  WithdrawConsentDto,
} from './dto';
import { ReportsService } from './reports.service';
import { SafetyReviewService } from './safety-review.service';
import { Pausable } from '../operations/pauses.service';
import { RecentSignIn } from '../operations/operations.guards';

const UUID = new ParseUUIDPipe();

/** Private conversations. Only the two introduced people are members; anyone else gets a 404. */
@ApiTags('conversations')
@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly introductions: IntroductionsService,
    private readonly photos: PhotosService,
    private readonly checkIns: CheckInsService,
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<ConversationSummary[]> {
    return this.conversations.list(auth.userId);
  }

  @Get('check-ins')
  @ApiOperation({ summary: '"Can I check in?" questions waiting for you (ADR 0043).' })
  checkInRequests(@CurrentAuth() auth: AuthContext): Promise<CheckInRequest[]> {
    return this.checkIns.requests(auth.userId);
  }

  @Post('check-ins/:inviteId/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes: join the check-in group chat.' })
  acceptCheckIn(@CurrentAuth() auth: AuthContext, @Param('inviteId', UUID) inviteId: string): Promise<{ conversationId: string }> {
    return this.checkIns.accept(auth.userId, inviteId);
  }

  @Post('check-ins/:inviteId/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '"Not now". Nobody is told.' })
  async declineCheckIn(@CurrentAuth() auth: AuthContext, @Param('inviteId', UUID) inviteId: string): Promise<void> {
    await this.checkIns.decline(auth.userId, inviteId);
  }

  @Post(':id/leave')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Leave a check-in. If the matchmaker leaves, or nobody else is left, it ends.' })
  async leave(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<void> {
    await this.checkIns.leave(auth.userId, id);
  }

  @Post('friends/:friendId')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Open (or return) your chat with a mutual friend (ADR 0036). 404 unless you are friends.' })
  withFriend(
    @CurrentAuth() auth: AuthContext,
    @Param('friendId', ParseUUIDPipe) friendId: string,
  ): Promise<{ conversationId: string }> {
    return this.conversations.withFriend(auth.userId, friendId);
  }

  @Get(':id/photo')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: "Your friend's main photo in your chat with them (ADR 0036)." })
  async friendPhoto(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    return new StreamableFile(await this.photos.forFriendChat(auth.userId, id), { type: 'image/jpeg' });
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Block a friend from your chat with them: unfriends and hides the chat for both.' })
  async blockFriend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.conversations.blockFriend(auth.userId, id, requestIdOf(req));
  }

  @Post('close-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End every conversation at once (ADR 0010).' })
  async closeAll(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest) {
    return { ended: await this.introductions.endAll(auth.userId, requestIdOf(req)) };
  }

  @Get(':id/messages')
  view(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Query('before') before?: string,
  ): Promise<ConversationView> {
    if (before !== undefined && !/^[0-9a-f-]{36}$/i.test(before)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Invalid cursor.');
    }
    return this.conversations.view(auth.userId, id, before);
  }

  @Post(':id/agree')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Agree to how messaging works (separate MESSAGING consent).' })
  agree(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<ConversationView> {
    return this.conversations.agree(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/messages')
  @Pausable('MESSAGING')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  send(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: SendMessageDto,
  ): Promise<MessageView> {
    return this.conversations.send(auth.userId, id, dto.text);
  }
}

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Report someone you were introduced to. They are never told who.' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateReportDto,
    @Req() req: AppRequest,
  ): Promise<ReportReceipt> {
    return this.reports.create(auth.userId, dto, requestIdOf(req));
  }

  @Get('mine')
  mine(@CurrentAuth() auth: AuthContext): Promise<ReportReceipt[]> {
    return this.reports.mine(auth.userId);
  }
}

@ApiTags('privacy')
@Controller('privacy')
export class PrivacyRightsController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('export')
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Download a copy of your data (JSON).' })
  async exportData(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Content-Disposition', 'attachment; filename="alarina-my-data.json"');
    res.setHeader('Cache-Control', 'no-store');
    return this.privacy.exportData(auth.userId, requestIdOf(req));
  }

  @Get('requests')
  requests(@CurrentAuth() auth: AuthContext): Promise<PrivacyRequestView[]> {
    return this.privacy.requests(auth.userId);
  }

  @Post('requests')
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  createRequest(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: PrivacyRequestDto,
    @Req() req: AppRequest,
  ): Promise<PrivacyRequestView[]> {
    return this.privacy.createRequest(auth.userId, dto, requestIdOf(req));
  }

  @Post('withdraw-consent')
  @HttpCode(HttpStatus.OK)
  withdrawConsent(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: WithdrawConsentDto,
    @Req() req: AppRequest,
  ): Promise<ConsentSummary[]> {
    return this.privacy.withdrawConsent(auth.userId, dto.type, requestIdOf(req));
  }

  @Post('delete-account')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Delete your account now. Requires a recent sign-in.' })
  async deleteAccount(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: DeleteAccountDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.privacy.deleteAccount(
      auth.userId,
      auth.sessionId,
      dto.confirmation,
      requestIdOf(req),
    );
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }
}

/** Safety console: SAFETY_REVIEWER and SUPER_ADMIN only (CLAUDE.md §5.4). */
@ApiTags('admin')
@Roles('SAFETY_REVIEWER', 'SUPER_ADMIN')
@Controller('admin')
export class SafetyAdminController {
  constructor(private readonly safety: SafetyReviewService) {}

  @Get('reports')
  queue(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Query('status') status?: string,
  ): Promise<SafetyQueueItem[]> {
    return this.safety.queue(
      auth.userId,
      status === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
      requestIdOf(req),
    );
  }

  @Post('reports/:id/open')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Open a case. A coded purpose is required and audited.' })
  open(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: OpenCaseDto,
    @Req() req: AppRequest,
  ): Promise<SafetyCaseView> {
    return this.safety.open(auth.userId, id, dto.purpose, requestIdOf(req));
  }

  @Post('reports/:id/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: ResolveCaseDto,
    @Req() req: AppRequest,
  ): Promise<SafetyCaseView> {
    return this.safety.resolve(auth.userId, id, dto, requestIdOf(req));
  }

  @Post('safety/reinstate')
  @HttpCode(HttpStatus.NO_CONTENT)
  reinstate(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ReinstateDto,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.safety.reinstate(auth.userId, dto.subjectRef, dto.reasonCode, requestIdOf(req));
  }

  @Post('reports/:id/legal-hold')
  @Roles('SUPER_ADMIN')
  @RecentSignIn()
  @HttpCode(HttpStatus.NO_CONTENT)
  legalHold(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: LegalHoldDto,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.safety.setLegalHold(auth.userId, id, dto.hold, requestIdOf(req));
  }
}

/** Support queue for correction and objection requests: SUPPORT_AGENT and SUPER_ADMIN. */
@ApiTags('admin')
@Roles('SUPPORT_AGENT', 'SUPER_ADMIN')
@Controller('admin/privacy-requests')
export class PrivacyAdminController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Req() req: AppRequest,
    @Query('status') status?: string,
  ): Promise<PrivacyRequestAdminView[]> {
    return this.privacy.adminList(auth.userId, status !== 'CLOSED', requestIdOf(req));
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: UpdatePrivacyRequestDto,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.privacy.adminUpdate(auth.userId, id, dto, requestIdOf(req));
  }
}
