import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  CreateGuestNominationResponse,
  NominationSummary,
  OtpRequestResponse,
} from '@alarina/shared';
import { Public } from '../auth/decorators';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { CreateGuestNominationDto, GuestCodeDto, GuestManageTokenDto } from './guest.dto';
import { GuestNominationsService } from './guest-nominations.service';
import { SendsEmail } from '../common/throttle';

/** Nominate a friend without an account (ADR 0030). Every route is public and rate-limited. */
@ApiTags('guest')
@Public()
@Controller('guest/nominations')
export class GuestNominationsController {
  constructor(private readonly guests: GuestNominationsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('code')
  @SendsEmail()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: "Email a code that confirms the guest's own address." })
  async code(@Body() dto: GuestCodeDto): Promise<OtpRequestResponse> {
    const { resendAfterSeconds } = await this.guests.requestCode(dto.email);
    return {
      message: 'If this address can receive email, a code is on its way.',
      resendAfterSeconds,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  @ApiOperation({
    summary: 'Confirm the code and send the invitation. Returns a private status link.',
  })
  create(
    @Body() dto: CreateGuestNominationDto,
    @Req() req: AppRequest,
  ): Promise<CreateGuestNominationResponse> {
    return this.guests.create(dto, requestIdOf(req));
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':token')
  @ApiOperation({ summary: 'Status of a guest nomination, through its private link.' })
  view(@Param() p: GuestManageTokenDto): Promise<NominationSummary> {
    return this.guests.view(p.token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':token/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a guest nomination that is still open.' })
  withdraw(@Param() p: GuestManageTokenDto, @Req() req: AppRequest): Promise<NominationSummary> {
    return this.guests.withdraw(p.token, requestIdOf(req));
  }
}
