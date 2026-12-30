import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsISO8601, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { DATE_PLACE_MAX, type DatePlanView, type SafeDateHome, type WatchView } from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { DatePlansService } from './date-plans.service';

const UUID = new ParseUUIDPipe();

export class ProposeDatePlanDto {
  @ApiProperty({ example: '2027-01-09T18:00:00.000Z', description: 'When it starts (UTC).' })
  @IsISO8601({ strict: true })
  startsAt!: string;

  @ApiProperty({ example: 'Nok by Alara, VI', description: 'Typed by a person; never a location.' })
  @IsString()
  @MaxLength(DATE_PLACE_MAX * 2)
  place!: string;
}

export class ShareDatePlanDto {
  @ApiProperty({ description: 'One of your friends.' })
  @IsUUID()
  friendId!: string;
}

export class CheckInDto {
  @ApiProperty({ description: "true: I'm home safe. false: still out, ask again in an hour." })
  @IsBoolean()
  safe!: boolean;
}

export class LocationDto {
  @ApiProperty({ example: 6.4281 })
  @IsLatitude()
  lat!: number;

  @ApiProperty({ example: 3.4219 })
  @IsLongitude()
  lng!: number;

  @ApiProperty({ required: false, description: 'Metres, as the phone reported it.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000)
  accuracy?: number;
}

/** Safe First Date (ADR 0078). Every route acts as the signed-in person; nobody else's id is trusted. */
@ApiTags('date-plans')
@Controller()
export class DatePlansController {
  constructor(private readonly plans: DatePlansService) {}

  @Get('conversations/:id/date-plans')
  @ApiOperation({ summary: 'The plans in one of your match or circle chats.' })
  list(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<DatePlanView[]> {
    return this.plans.forConversation(auth.userId, id);
  }

  @Post('conversations/:id/date-plans')
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Send a plan card (a newer one replaces any not yet started).' })
  propose(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: ProposeDatePlanDto): Promise<DatePlanView> {
    return this.plans.propose(auth.userId, id, dto.startsAt, dto.place);
  }

  @Get('date-plans/home')
  @ApiOperation({ summary: 'Your check-ins still to do and the friends you are backing up.' })
  home(@CurrentAuth() auth: AuthContext): Promise<SafeDateHome> {
    return this.plans.home(auth.userId);
  }

  @Get('date-plans/watching/:id')
  @ApiOperation({ summary: 'A plan a friend shared with you: never their chat.' })
  watch(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<WatchView> {
    return this.plans.watch(auth.userId, id);
  }

  @Post('date-plans/:id/confirm')
  @ApiOperation({ summary: '"Sounds good" (the other person only).' })
  confirm(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<DatePlanView> {
    return this.plans.confirm(auth.userId, id);
  }

  @Post('date-plans/:id/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancel a plan. After it starts, check-ins keep running.' })
  cancel(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<void> {
    return this.plans.cancel(auth.userId, id);
  }

  @Post('date-plans/:id/share')
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Share an agreed plan with one friend.' })
  share(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: ShareDatePlanDto): Promise<DatePlanView> {
    return this.plans.share(auth.userId, id, dto.friendId);
  }

  @Delete('date-plans/:id/share')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop sharing it.' })
  unshare(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<void> {
    return this.plans.unshare(auth.userId, id);
  }

  @Post('date-plans/:id/check-in')
  @ApiOperation({ summary: '"I\'m home safe", or "Still out (+1 hour)".' })
  checkIn(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: CheckInDto): Promise<DatePlanView> {
    return this.plans.checkIn(auth.userId, id, dto.safe);
  }

  @Post('date-plans/:id/location')
  @Throttle({ default: { limit: 120, ttl: 3_600_000 } })
  @ApiOperation({ summary: 'Send your location to your safety friend only (ADR 0080).' })
  shareLocation(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: LocationDto): Promise<DatePlanView> {
    return this.plans.shareLocation(auth.userId, id, dto.lat, dto.lng, dto.accuracy ?? null);
  }

  @Delete('date-plans/:id/location')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop sharing your location; it is deleted at once.' })
  stopLocation(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<void> {
    return this.plans.stopLocation(auth.userId, id);
  }
}
