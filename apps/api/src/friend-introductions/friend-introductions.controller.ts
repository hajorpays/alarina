import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsUUID } from 'class-validator';
import type { FriendIntroductionView, IntroduceCandidate } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { FriendIntroductionsService } from './friend-introductions.service';

const UUID = new ParseUUIDPipe();

export class IntroduceDto {
  @ApiProperty({ description: 'One of your friends, to introduce to the person in this chat.' })
  @IsUUID()
  friendId!: string;
}

export class IntroductionAnswerDto {
  @ApiProperty({ description: 'true: Sure. false: No thanks.' })
  @IsBoolean()
  sure!: boolean;
}

/** Introduce a Friend (ADR 0080). Every route acts as the signed-in person. */
@ApiTags('friend-introductions')
@Controller()
export class FriendIntroductionsController {
  constructor(private readonly intros: FriendIntroductionsService) {}

  @Get('conversations/:id/introductions')
  @ApiOperation({ summary: 'The introductions in one of your friend chats.' })
  list(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<FriendIntroductionView[]> {
    return this.intros.forConversation(auth.userId, id);
  }

  @Get('conversations/:id/introductions/candidates')
  @ApiOperation({ summary: 'Your friends you could introduce here.' })
  candidates(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<IntroduceCandidate[]> {
    return this.intros.candidates(auth.userId, id);
  }

  @Post('conversations/:id/introductions')
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Introduce one of your friends to the person in this chat.' })
  introduce(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest, @Param('id', UUID) id: string, @Body() dto: IntroduceDto): Promise<FriendIntroductionView> {
    return this.intros.introduce(auth.userId, id, dto.friendId, requestIdOf(req));
  }

  @Post('friend-introductions/:id/respond')
  @ApiOperation({ summary: 'Sure or No thanks (the person introduced to only).' })
  respond(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest, @Param('id', UUID) id: string, @Body() dto: IntroductionAnswerDto): Promise<FriendIntroductionView> {
    return this.intros.respond(auth.userId, id, dto.sure, requestIdOf(req));
  }
}
