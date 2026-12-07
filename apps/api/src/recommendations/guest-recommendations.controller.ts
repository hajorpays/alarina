import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  CreateGuestRecommendationResponse,
  GuestRecommendationView,
  OtpRequestResponse,
  TrustInviteView,
} from '@alarina/shared';
import { Public } from '../auth/decorators';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { GuestCodeDto } from '../nominations/guest.dto';
import { CreateGuestRecommendationDto, GuestLinkDto } from './dto';
import { GuestRecommendationsService } from './guest-recommendations.service';
import { SendsEmail } from '../common/throttle';

/**
 * Recommend a friend without an account (ADR 0030). Tokens travel in the body, not the URL, so
 * they stay out of access logs. Every route is public and rate-limited.
 */
@ApiTags('guest')
@Public()
@Controller('guest/recommendations')
export class GuestRecommendationsController {
  constructor(private readonly guests: GuestRecommendationsService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('invite')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Who sent a recommender link, for someone who isn't signed in." })
  invite(@Body() dto: GuestLinkDto): Promise<TrustInviteView> {
    return this.guests.viewInvite(dto.token);
  }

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
  @ApiOperation({ summary: 'Confirm the code and submit the recommendation.' })
  create(
    @Body() dto: CreateGuestRecommendationDto,
    @Req() req: AppRequest,
  ): Promise<CreateGuestRecommendationResponse> {
    return this.guests.create(dto, requestIdOf(req));
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Status of a guest recommendation, through its private link.' })
  view(@Body() dto: GuestLinkDto): Promise<GuestRecommendationView> {
    return this.guests.view(dto.token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a guest recommendation. Its note is deleted.' })
  withdraw(@Body() dto: GuestLinkDto, @Req() req: AppRequest): Promise<GuestRecommendationView> {
    return this.guests.revoke(dto.token, requestIdOf(req));
  }
}
