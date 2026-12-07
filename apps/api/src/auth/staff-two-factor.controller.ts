import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Matches } from 'class-validator';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { RecentSignIn } from '../operations/operations.guards';
import { CurrentAuth, Roles } from './decorators';
import { StaffTwoFactorService, type StaffTwoFactorSetup, type StaffTwoFactorStatus } from './staff-two-factor.service';

export class StaffTwoFactorCodeDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\s*\d{6}\s*$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

/** The staff second factor: an authenticator-app code once per session (security-controls gap). */
@ApiTags('auth')
@Controller('auth/staff-2fa')
export class StaffTwoFactorController {
  constructor(private readonly twoFactor: StaffTwoFactorService) {}

  @Get()
  @ApiOperation({ summary: 'Staff: is the second factor needed, set up, and passed in this session?' })
  status(@CurrentAuth() auth: AuthContext): Promise<StaffTwoFactorStatus> {
    return this.twoFactor.status(auth);
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Staff: start setting up an authenticator app (returns its secret once).' })
  setup(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<StaffTwoFactorSetup> {
    return this.twoFactor.setup(auth, requestIdOf(req));
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  // Six digits: a guessing budget of 5 a minute per account is about 7,200 tries a day, against a
  // million codes that change every 30 seconds. Failures are audited for alerting.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Staff: enter a code from the authenticator app (confirms setup, or passes this session).' })
  verify(@CurrentAuth() auth: AuthContext, @Body() dto: StaffTwoFactorCodeDto, @Req() req: AppRequest): Promise<StaffTwoFactorStatus> {
    return this.twoFactor.verify(auth, dto.code, requestIdOf(req));
  }
}

/** A super admin resets a colleague's authenticator app, e.g. after a lost phone. */
@ApiTags('admin')
@Roles('SUPER_ADMIN')
@Controller('admin/staff')
export class StaffTwoFactorAdminController {
  constructor(private readonly twoFactor: StaffTwoFactorService) {}

  @Post(':userId/reset-2fa')
  @RecentSignIn()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Reset a staff member's authenticator app; their sessions end." })
  async reset(
    @CurrentAuth() auth: AuthContext,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.twoFactor.reset(auth, userId, requestIdOf(req));
  }
}
