import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsInt, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import {
  FEEDBACK_TOPIC_KEYS,
  MAX_APPEAL_DETAILS,
  MIN_APPEAL_DETAILS,
  PAUSABLE_SURFACE_KEYS,
  SIGN_OUT_REASONS,
  type AppealQueueItem,
  type FeedbackTopic,
  type PausableSurface,
  type PauseView,
  type SignOutReason,
} from '@alarina/shared';
import { CurrentAuth, Public, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { AppealsService } from './appeals.service';
import { FeedbackService } from './feedback.service';
import { RecentSignIn } from './operations.guards';
import { PausesService } from './pauses.service';
import { SupportService } from './support.service';

// ─── DTOs ───────────────────────────────────────────────────────────────────

export class SetPauseDto {
  @ApiProperty() @IsBoolean() paused!: boolean;
}

export class SupportSignOutDto {
  @ApiProperty({ example: '0803 000 0000', description: 'Phone number or email address' })
  @IsString()
  @MaxLength(254)
  phone!: string;
  @ApiProperty({ enum: Object.keys(SIGN_OUT_REASONS) })
  @IsIn(Object.keys(SIGN_OUT_REASONS))
  reason!: SignOutReason;
}

export class SubmitAppealDto {
  @ApiProperty() @IsString() @MaxLength(2048) token!: string;
  @ApiProperty({ minLength: MIN_APPEAL_DETAILS, maxLength: MAX_APPEAL_DETAILS })
  @IsString()
  @Length(MIN_APPEAL_DETAILS, MAX_APPEAL_DETAILS)
  details!: string;
}

export class DecideAppealDto {
  @ApiProperty({ enum: ['KEEP', 'REVERSE'] }) @IsIn(['KEEP', 'REVERSE']) decision!:
    'KEEP' | 'REVERSE';
}

export class FeedbackDto {
  @ApiProperty({ enum: FEEDBACK_TOPIC_KEYS }) @IsIn(FEEDBACK_TOPIC_KEYS) topic!: FeedbackTopic;
  @ApiPropertyOptional({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) rating!: number;
}

// ─── Controllers ────────────────────────────────────────────────────────────

/** Incident pause switches (ADR 0020). */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin/pauses')
export class PausesController {
  constructor(private readonly pauses: PausesService) {}

  @Get()
  list(): Promise<PauseView[]> {
    return this.pauses.list();
  }

  @Put(':surface')
  @RecentSignIn()
  @ApiOperation({ summary: 'Pause or resume a surface. Takes effect within 10 seconds.' })
  set(
    @CurrentAuth() auth: AuthContext,
    @Param(
      'surface',
      new ParseEnumPipe(Object.fromEntries(PAUSABLE_SURFACE_KEYS.map((k) => [k, k]))),
    )
    surface: PausableSurface,
    @Body() dto: SetPauseDto,
    @Req() req: AppRequest,
  ): Promise<PauseView[]> {
    return this.pauses.set(auth.userId, surface, dto.paused, requestIdOf(req));
  }
}

/** Support sign-out by phone number (ADR 0020). */
@ApiTags('admin')
@Roles('SUPPORT_AGENT', 'SUPER_ADMIN')
@Controller('admin/support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Post('sign-out-everywhere')
  @RecentSignIn()
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async signOut(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SupportSignOutDto,
    @Req() req: AppRequest,
  ): Promise<{ message: string }> {
    await this.support.signOutEverywhere(auth.userId, dto.phone, dto.reason, requestIdOf(req));
    return {
      message: 'If an account uses this number, it has been signed out on every device.',
    };
  }
}

/** A suspended person's appeal, made with the token their sign-in returned. */
@ApiTags('safety')
@Controller('appeals')
export class AppealsController {
  constructor(private readonly appeals: AppealsService) {}

  @Post()
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async submit(
    @Body() dto: SubmitAppealDto,
    @Req() req: AppRequest,
  ): Promise<{ status: 'RECEIVED' }> {
    await this.appeals.submit(dto.token, dto.details, requestIdOf(req));
    return { status: 'RECEIVED' };
  }
}

@ApiTags('admin')
@Roles('SAFETY_REVIEWER', 'SUPER_ADMIN')
@Controller('admin/appeals')
export class AppealsAdminController {
  constructor(private readonly appeals: AppealsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<AppealQueueItem[]> {
    return this.appeals.queue(auth.userId, requestIdOf(req));
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DecideAppealDto,
    @Req() req: AppRequest,
  ): Promise<AppealQueueItem> {
    return this.appeals.decide(auth.userId, id, dto.decision, requestIdOf(req));
  }
}

/** "How is it going?" — a topic and a rating only. */
@ApiTags('feedback')
@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  submit(@CurrentAuth() auth: AuthContext, @Body() dto: FeedbackDto): Promise<void> {
    return this.feedback.submit(auth.userId, dto.topic, dto.rating);
  }
}
