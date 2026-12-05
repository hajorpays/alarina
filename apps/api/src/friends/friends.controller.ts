import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsString, MaxLength } from 'class-validator';
import type { FriendCodeView, FriendRequestView, FriendSettings } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { FriendsService } from './friends.service';

const UUID = new ParseUUIDPipe();

export class FriendRequestDto {
  @ApiProperty({ description: "Your friend's code, e.g. AB3K-9XQ2." })
  @IsString()
  @MaxLength(24)
  code!: string;
}

export class FriendSettingsDto {
  @ApiProperty({ description: 'Friends can see my photos and basics (never what I am looking for).' })
  @IsBoolean()
  shareWithFriends!: boolean;
}

export class RespondFriendDto {
  @ApiProperty()
  @IsBoolean()
  accept!: boolean;
}

/** Friends (ADR 0032). The list itself is GET /circles/friends. */
@ApiTags('friends')
@Controller('friends')
export class FriendsController {
  constructor(private readonly friends: FriendsService) {}

  @Get('settings')
  @ApiOperation({ summary: 'What your friends can see.' })
  settings(@CurrentAuth() auth: AuthContext): Promise<FriendSettings> {
    return this.friends.settings(auth.userId);
  }

  @Put('settings')
  @ApiOperation({ summary: 'Friends can see my photos and basics.' })
  updateSettings(@CurrentAuth() auth: AuthContext, @Body() dto: FriendSettingsDto, @Req() req: AppRequest): Promise<FriendSettings> {
    return this.friends.updateSettings(auth.userId, dto.shareWithFriends, requestIdOf(req));
  }

  @Get('code')
  @ApiOperation({ summary: 'Your private friend code, to share with people you know.' })
  code(@CurrentAuth() auth: AuthContext): Promise<FriendCodeView> {
    return this.friends.code(auth.userId);
  }

  @Post('code/reset')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'A new friend code; the old one stops working.' })
  resetCode(@CurrentAuth() auth: AuthContext): Promise<FriendCodeView> {
    return this.friends.resetCode(auth.userId);
  }

  @Post('requests')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: "Ask to be friends using someone's code." })
  request(@CurrentAuth() auth: AuthContext, @Body() dto: FriendRequestDto, @Req() req: AppRequest): Promise<{ status: 'SENT' | 'FRIENDS' }> {
    return this.friends.request(auth.userId, dto.code, requestIdOf(req));
  }

  @Get('requests')
  @ApiOperation({ summary: 'Friend requests waiting for you.' })
  incoming(@CurrentAuth() auth: AuthContext): Promise<FriendRequestView[]> {
    return this.friends.incoming(auth.userId);
  }

  @Post('requests/:id/respond')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Accept or decline a friend request. Declining is silent.' })
  async respond(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: RespondFriendDto, @Req() req: AppRequest): Promise<void> {
    await this.friends.respond(auth.userId, id, dto.accept, requestIdOf(req));
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop being friends. Nobody is told.' })
  async remove(@CurrentAuth() auth: AuthContext, @Param('userId', UUID) userId: string, @Req() req: AppRequest): Promise<void> {
    await this.friends.remove(auth.userId, userId, requestIdOf(req));
  }
}
