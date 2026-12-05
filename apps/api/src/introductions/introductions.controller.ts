import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  AskableCircle,
  AskResult,
  BlockView,
  IntroductionDetail,
  IntroductionListItem,
  ReferralCreated,
  ReferralReceived,
  ReferralSent,
  SuggestablePerson,
  SuggestionSummary,
} from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import {
  AskCircleDto,
  CreateReferralDto,
  CreateSuggestionDto,
  ForwardReferralDto,
  HelpRequestDto,
  ReferralTokenDto,
  SuggestFromReferralDto,
} from './dto';
import { PhotosService } from '../participants/photos.service';
import { IntroductionsService } from './introductions.service';
import { ReferralsService } from './referrals.service';
import { SuggestionsService } from './suggestions.service';
import { CheckInsService } from '../conversations/check-ins.service';
import { Pausable } from '../operations/pauses.service';

const UUID = new ParseUUIDPipe();

/** A participant's own introductions. Anything they are not a party to is a 404. */
@ApiTags('introductions')
@Controller('introductions')
export class IntroductionsController {
  constructor(
    private readonly intros: IntroductionsService,
    private readonly photos: PhotosService,
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<IntroductionListItem[]> {
    return this.intros.list(auth.userId);
  }

  @Get(':id/photo')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      "The other person's photo, only after you have both said yes and only if they share it (ADR 0027).",
  })
  async photo(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<StreamableFile> {
    return new StreamableFile(await this.photos.forIntroduction(auth.userId, id), { type: 'image/jpeg' });
  }

  @Get(':id')
  detail(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
  ): Promise<IntroductionDetail> {
    return this.intros.detail(auth.userId, id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes. Details are shared only once you both have.' })
  approve(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<IntroductionDetail> {
    return this.intros.approve(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say no. Nobody is told who declined or why.' })
  decline(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<IntroductionDetail> {
    return this.intros.decline(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Step back from an introduction, before or after it is confirmed.' })
  withdraw(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<IntroductionDetail> {
    return this.intros.withdraw(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/block')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Block the other person. They will never be suggested to you again.' })
  block(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.intros.block(auth.userId, id, requestIdOf(req));
  }
}

@ApiTags('blocks')
@Controller('blocks')
export class BlocksController {
  constructor(private readonly intros: IntroductionsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<BlockView[]> {
    return this.intros.blocks(auth.userId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Unblock. This never re-proposes the introduction.' })
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.intros.unblock(auth.userId, id, requestIdOf(req));
  }
}

/** "Suggest two friends for an introduction" (CLAUDE.md §6.10 A). */
@ApiTags('introduction-proposals')
@Roles('MATCHMAKER')
@Controller('introduction-proposals')
export class SuggestionsController {
  constructor(
    private readonly suggestions: SuggestionsService,
    private readonly checkIns: CheckInsService,
  ) {}

  @Get('people')
  @ApiOperation({ summary: 'Friends you may suggest: people who trust you, and your nominees.' })
  people(@CurrentAuth() auth: AuthContext): Promise<SuggestablePerson[]> {
    return this.suggestions.people(auth.userId);
  }

  @Get('people/misfits')
  @ApiOperation({ summary: 'Which of your friends cannot be paired with this one (never says why).' })
  async misfits(@CurrentAuth() auth: AuthContext, @Query('ref') ref: string): Promise<{ refs: string[] }> {
    if (typeof ref !== 'string' || !/^(circle|trust|nomination):[0-9a-f-]{36}$/.test(ref)) return { refs: [] };
    return { refs: await this.suggestions.misfits(auth.userId, ref) };
  }

  @Get()
  list(@CurrentAuth() auth: AuthContext): Promise<SuggestionSummary[]> {
    return this.suggestions.list(auth.userId);
  }

  @Post()
  @Pausable('INTRODUCTION_PROPOSALS')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateSuggestionDto,
    @Req() req: AppRequest,
  ): Promise<SuggestionSummary> {
    return this.suggestions.create(auth.userId, dto, requestIdOf(req));
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<SuggestionSummary> {
    return this.suggestions.withdraw(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '"Can I check in?" on a past match you suggested (ADR 0043). Returns the group chat.' })
  checkIn(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<{ conversationId: string }> {
    return this.checkIns.start(auth.userId, id, requestIdOf(req));
  }
}

/** Cross-network referrals (CLAUDE.md §6.10 B) and participant help requests. */
@ApiTags('network-referrals')
@Controller('network-referrals')
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Get()
  async list(
    @CurrentAuth() auth: AuthContext,
  ): Promise<{ sent: ReferralSent[]; received: ReferralReceived[] }> {
    const [sent, received] = await Promise.all([
      this.referrals.sent(auth.userId),
      this.referrals.received(auth.userId),
    ]);
    return { sent, received };
  }

  @Get('circles')
  @Roles('MATCHMAKER')
  @ApiOperation({ summary: 'Circles you may ask for help: run by your friends or by members of your circle.' })
  circles(@CurrentAuth() auth: AuthContext): Promise<AskableCircle[]> {
    return this.referrals.askable(auth.userId);
  }

  @Post()
  @Pausable('INTRODUCTION_PROPOSALS')
  @Roles('MATCHMAKER')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Refer a friend who trusts you to another matchmaker.' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateReferralDto,
    @Req() req: AppRequest,
  ): Promise<ReferralCreated> {
    return this.referrals.create(auth.userId, dto, requestIdOf(req));
  }

  @Post('ask')
  @Pausable('INTRODUCTION_PROPOSALS')
  @Roles('MATCHMAKER')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask a circle’s coordinator about one to three people: a match, a pass, or an invitation to join (ADR 0044).' })
  ask(@CurrentAuth() auth: AuthContext, @Body() dto: AskCircleDto, @Req() req: AppRequest): Promise<AskResult> {
    return this.referrals.ask(auth.userId, dto, requestIdOf(req));
  }

  @Post(':id/grant')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes to a pass or join ask: they get the pass, or an invitation they answer themselves.' })
  grant(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<ReferralReceived[]> {
    return this.referrals.grant(auth.userId, id, requestIdOf(req));
  }

  @Post('requests')
  @Pausable('INTRODUCTION_PROPOSALS')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask one of your trusted matchmakers to help find someone.' })
  request(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: HelpRequestDto,
    @Req() req: AppRequest,
  ): Promise<ReferralSent[]> {
    return this.referrals.requestHelp(auth.userId, dto, requestIdOf(req));
  }

  @Post('view')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  view(@CurrentAuth() auth: AuthContext, @Body() dto: ReferralTokenDto): Promise<ReferralReceived> {
    return this.referrals.view(auth.userId, dto.token);
  }

  @Post('accept')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  accept(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: ReferralTokenDto,
    @Req() req: AppRequest,
  ): Promise<ReferralReceived> {
    return this.referrals.accept(auth.userId, dto.token, requestIdOf(req));
  }

  @Post(':id/decline')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  decline(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<ReferralReceived[]> {
    return this.referrals.decline(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    return this.referrals.revoke(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/suggest')
  @Pausable('INTRODUCTION_PROPOSALS')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  suggest(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: SuggestFromReferralDto,
    @Req() req: AppRequest,
  ): Promise<ReferralReceived[]> {
    return this.referrals.suggest(auth.userId, id, dto, requestIdOf(req));
  }

  @Post(':id/forward')
  @Pausable('INTRODUCTION_PROPOSALS')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  forward(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: ForwardReferralDto,
    @Req() req: AppRequest,
  ): Promise<ReferralCreated> {
    return this.referrals.forward(auth.userId, id, dto, requestIdOf(req));
  }
}
