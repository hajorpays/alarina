import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { GivenRecommendation, ReceivedRecommendation } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { CreateRecommendationDto, FriendRecommendationDto, ShareNoteDto } from './dto';
import { RecommendationsService } from './recommendations.service';

/**
 * Every route is scoped to the caller: a participant acts only on recommendations about
 * themselves, an author only on their own. Anything else is a 404.
 */
@ApiTags('recommendations')
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly recs: RecommendationsService) {}

  // ─── Author ────────────────────────────────────────────────────────────────

  @Post()
  @Roles('MATCHMAKER')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Recommend someone whose Trusted Circle you are in.' })
  create(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: CreateRecommendationDto,
    @Req() req: AppRequest,
  ): Promise<GivenRecommendation> {
    return this.recs.create(auth.userId, dto, requestIdOf(req));
  }

  @Post('friend')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Recommend a friend (ADR 0064). Approved recommenders, mutual friends only.' })
  recommendFriend(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: FriendRecommendationDto,
    @Req() req: AppRequest,
  ): Promise<GivenRecommendation> {
    return this.recs.createForFriend(auth.userId, dto, requestIdOf(req));
  }

  @Post(':id/revoke')
  @Roles('MATCHMAKER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a recommendation you wrote.' })
  revoke(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<GivenRecommendation> {
    return this.recs.revoke(auth.userId, id, requestIdOf(req));
  }

  // ─── The person recommended ────────────────────────────────────────────────

  @Get('me')
  @ApiOperation({ summary: 'Recommendations about you, pending and accepted.' })
  mine(@CurrentAuth() auth: AuthContext): Promise<ReceivedRecommendation[]> {
    return this.recs.received(auth.userId);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ShareNoteDto,
    @Req() req: AppRequest,
  ): Promise<ReceivedRecommendation[]> {
    return this.recs.accept(auth.userId, id, dto.shareNote, requestIdOf(req));
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Decline, or remove an accepted recommendation. The author is not told.',
  })
  decline(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<ReceivedRecommendation[]> {
    return this.recs.decline(auth.userId, id, requestIdOf(req));
  }

  @Patch(':id')
  share(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ShareNoteDto,
    @Req() req: AppRequest,
  ): Promise<ReceivedRecommendation[]> {
    return this.recs.setShareNote(auth.userId, id, dto.shareNote, requestIdOf(req));
  }
}
