import { Body, Controller, Header, HttpCode, HttpStatus, Post, Req, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { SetUpView, ShowMyProfileResult } from '@alarina/shared';
import { Public } from '../auth/decorators';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { HideSetUpDto, SetUpTokenDto, ShowMyProfileDto } from './dto';
import { ProfileDraftsService } from './profile-drafts.service';

/**
 * The page a friend opens from "<coordinator> set up a profile for you" (ADR 0055). No account:
 * the one-use link from the email is the key. Nothing is shown until they say yes here.
 */
@ApiTags('set-ups')
@Public()
@Controller('set-ups')
export class SetUpsController {
  constructor(private readonly drafts: ProfileDraftsService) {}

  @Post('view')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'What the coordinator set up, and whether it is waiting, shown or over.' })
  view(@Body() dto: SetUpTokenDto): Promise<SetUpView> {
    return this.drafts.view(dto.token);
  }

  @Post('photo')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'private, no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async photo(@Body() dto: SetUpTokenDto): Promise<StreamableFile> {
    return new StreamableFile(await this.drafts.friendPhoto(dto.token), { type: 'image/jpeg' });
  }

  @Post('show')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Their own answers and yes: shown in that one circle for 30 days, until they sign up.' })
  show(@Body() dto: ShowMyProfileDto, @Req() req: AppRequest): Promise<ShowMyProfileResult> {
    return this.drafts.show(dto, requestIdOf(req));
  }

  @Post('hide')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: '"No thanks" or "Hide my profile": closes it and deletes a shown profile at once.' })
  hide(@Body() dto: HideSetUpDto, @Req() req: AppRequest): Promise<{ status: 'CLOSED' }> {
    return this.drafts.hide(dto.token, dto.doNotContactAgain === true, requestIdOf(req));
  }
}
