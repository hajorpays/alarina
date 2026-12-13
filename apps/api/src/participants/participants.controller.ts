import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  ProfilePromptAnswer,
  DisclosurePreview,
  DisclosureSettings,
  ParticipantView,
  PoolView,
  TrustedByEntry,
  TrustedCircleView,
  TrustInviteCreated,
  TrustInviteView,
} from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { ConsentService, type ConsentSummary } from '../consent/consent.service';
import {
  AddInviterDto,
  DiscoverPhotoDto,
  PoolActionDto,
  SetFaithDto,
  SetGenotypeDto,
  SetPromptsDto,
  SetIntentionDto,
  RelationshipStatusDto,
  StartParticipationDto,
  TrustPermissionDto,
  TrustTokenDto,
  UpdateBasicsDto,
  UpdateDisclosureDto,
  UpdatePreferencesDto,
} from './dto';
import { ParticipantsService } from './participants.service';
import { PhotosService } from './photos.service';
import { TrustedCircleService } from './trusted-circle.service';

/**
 * The caller's own participation. There are deliberately no routes that take another person's
 * id: identity comes only from the session (CLAUDE.md §9).
 */
@ApiTags('participants')
@Controller('participants/me')
export class ParticipantsController {
  constructor(
    private readonly participants: ParticipantsService,
    private readonly photos: PhotosService,
  ) {}

  @Put('photo')
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({
    summary: 'Upload or replace your photo (raw image/jpeg body). Metadata such as location is removed.',
  })
  async putPhoto(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    await this.photos.upload(auth.userId, req.body, requestIdOf(req));
    return this.participants.view(auth.userId);
  }

  @Get('photo')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Your own photo.' })
  async getPhoto(@CurrentAuth() auth: AuthContext): Promise<StreamableFile> {
    return new StreamableFile(await this.photos.own(auth.userId), { type: 'image/jpeg' });
  }

  @Delete('photo')
  @ApiOperation({ summary: 'Delete your photo and stop sharing it.' })
  async deletePhoto(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    await this.photos.remove(auth.userId, requestIdOf(req));
    return this.participants.view(auth.userId);
  }

  // ─── Several photos (ADR 0031): position 0 is the main one ───────────────────

  @Put('photos/:position')
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Add or replace the photo at a position (0–5; past the end = add).' })
  async putPhotoAt(
    @CurrentAuth() auth: AuthContext,
    @Param('position', ParseIntPipe) position: number,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    await this.photos.upload(auth.userId, req.body, requestIdOf(req), position);
    return this.participants.view(auth.userId);
  }

  @Get('photos/:position')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'One of your own photos.' })
  async getPhotoAt(
    @CurrentAuth() auth: AuthContext,
    @Param('position', ParseIntPipe) position: number,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.photos.own(auth.userId, position), { type: 'image/jpeg' });
  }

  @Delete('photos/:position')
  @ApiOperation({ summary: 'Delete one photo; the rest move up.' })
  async deletePhotoAt(
    @CurrentAuth() auth: AuthContext,
    @Param('position', ParseIntPipe) position: number,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    await this.photos.remove(auth.userId, requestIdOf(req), position);
    return this.participants.view(auth.userId);
  }

  @Put('photos/:position/discover')
  @ApiOperation({ summary: 'Show or hide this photo in Discover (main photo always shows; up to 3).' })
  async setDiscoverPhoto(
    @CurrentAuth() auth: AuthContext,
    @Param('position', ParseIntPipe) position: number,
    @Body() dto: DiscoverPhotoDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    await this.photos.setDiscover(auth.userId, position, dto.on, requestIdOf(req));
    return this.participants.view(auth.userId);
  }

  @Post('photos/:position/main')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Make this photo your main one.' })
  async makeMainPhoto(
    @CurrentAuth() auth: AuthContext,
    @Param('position', ParseIntPipe) position: number,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    await this.photos.makeMain(auth.userId, position, requestIdOf(req));
    return this.participants.view(auth.userId);
  }

  @Get()
  @ApiOperation({ summary: 'Your own matchmaking record (only ever returned to you).' })
  get(@CurrentAuth() auth: AuthContext): Promise<ParticipantView> {
    return this.participants.view(auth.userId);
  }

  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Join matchmaking with two separate consents. Creates an ONBOARDING profile.',
  })
  start(
    @CurrentAuth() auth: AuthContext,
    // Validated by the DTO (both consents must be literally true).
    @Body() dto: StartParticipationDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.start(auth.userId, requestIdOf(req), dto.relationshipStatus);
  }

  @Post('standards')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Agree to the community standards (once; recorded with the time).' })
  agreeStandards(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.agreeStandards(auth.userId, requestIdOf(req));
  }

  @Put('relationship-status')
  @ApiOperation({
    summary: 'Your relationship status (ADR 0048). Anything but SINGLE leaves matchmaking: you help friends as a recommender.',
  })
  relationshipStatus(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: RelationshipStatusDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.setRelationshipStatus(auth.userId, dto.status, requestIdOf(req));
  }

  @Patch('basics')
  basics(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateBasicsDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.updateBasics(auth.userId, dto, requestIdOf(req));
  }

  @Put('intention')
  intention(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SetIntentionDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.setIntention(auth.userId, dto, requestIdOf(req));
  }

  @Patch('preferences')
  preferences(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdatePreferencesDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.updatePreferences(auth.userId, dto, requestIdOf(req));
  }

  @Put('faith')
  @ApiOperation({ summary: 'Optional faith answer with its own consent (ADR 0004).' })
  setFaith(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: SetFaithDto,
    @Req() req: AppRequest,
  ): Promise<ParticipantView> {
    return this.participants.setFaith(auth.userId, dto, requestIdOf(req));
  }

  @Delete('faith')
  @ApiOperation({ summary: 'Withdraw faith consent and delete the answer.' })
  removeFaith(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.removeFaith(auth.userId, requestIdOf(req));
  }

  @Get('prompts')
  @ApiOperation({ summary: 'Your prompt answers (ADR 0046).' })
  prompts(@CurrentAuth() auth: AuthContext): Promise<ProfilePromptAnswer[]> {
    return this.participants.prompts(auth.userId);
  }

  @Put('prompts')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Replace your prompt answers (up to three), shown on your card.' })
  setPrompts(@CurrentAuth() auth: AuthContext, @Body() dto: SetPromptsDto, @Req() req: AppRequest): Promise<ProfilePromptAnswer[]> {
    return this.participants.setPrompts(auth.userId, dto.prompts, requestIdOf(req));
  }

  @Put('genotype')
  @ApiOperation({ summary: 'Genotype with its own consent (ADR 0038). Only ever used to decide who can see whom.' })
  setGenotype(@CurrentAuth() auth: AuthContext, @Body() dto: SetGenotypeDto, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.setGenotype(auth.userId, dto, requestIdOf(req));
  }

  @Delete('genotype')
  @ApiOperation({ summary: 'Withdraw genotype consent and delete the answer (you then meet AA only).' })
  removeGenotype(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.removeGenotype(auth.userId, requestIdOf(req));
  }

  @Post('activate')
  @HttpCode(HttpStatus.OK)
  activate(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.activate(auth.userId, requestIdOf(req));
  }

  @Post('withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Leave matchmaking and delete your matching answers.' })
  withdraw(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<ParticipantView> {
    return this.participants.withdraw(auth.userId, requestIdOf(req));
  }
}

@ApiTags('matching')
@Controller('matching/preferences')
export class MatchingPreferencesController {
  constructor(private readonly participants: ParticipantsService) {}

  @Get()
  async get(@CurrentAuth() auth: AuthContext): Promise<PoolView> {
    return (await this.participants.view(auth.userId)).pool;
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Opt in to, pause, resume or opt out of platform introductions.' })
  set(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: PoolActionDto,
    @Req() req: AppRequest,
  ): Promise<PoolView> {
    return this.participants.poolAction(auth.userId, dto.action, dto.pauseDays, requestIdOf(req));
  }
}

@ApiTags('privacy')
@Controller('privacy')
export class PrivacyController {
  constructor(
    private readonly participants: ParticipantsService,
    private readonly consent: ConsentService,
  ) {}

  @Get('consents')
  consents(@CurrentAuth() auth: AuthContext): Promise<ConsentSummary[]> {
    return this.consent.list(auth.userId);
  }

  @Get('disclosure-permissions')
  async disclosure(@CurrentAuth() auth: AuthContext): Promise<DisclosureSettings> {
    return (await this.participants.view(auth.userId)).disclosure;
  }

  @Patch('disclosure-permissions')
  updateDisclosure(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: UpdateDisclosureDto,
    @Req() req: AppRequest,
  ): Promise<DisclosureSettings> {
    return this.participants.updateDisclosure(auth.userId, dto, requestIdOf(req));
  }

  @Get('disclosure-preview')
  @ApiOperation({ summary: 'Exactly what a proposed match would see, at each stage.' })
  preview(@CurrentAuth() auth: AuthContext): Promise<DisclosurePreview> {
    return this.participants.disclosurePreview(auth.userId);
  }
}

@ApiTags('trusted-circle')
@Controller('trusted-circle')
export class TrustedCircleController {
  constructor(private readonly circle: TrustedCircleService) {}

  @Get()
  view(@CurrentAuth() auth: AuthContext): Promise<TrustedCircleView> {
    return this.circle.view(auth.userId);
  }

  @Post('invites')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create a one-time link to send to a matchmaker you trust.' })
  createInvite(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: TrustPermissionDto,
    @Req() req: AppRequest,
  ): Promise<TrustInviteCreated> {
    return this.circle.createInvite(auth.userId, dto.permission, requestIdOf(req));
  }

  @Delete('invites/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeInvite(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.circle.revokeInvite(auth.userId, id, requestIdOf(req));
  }

  @Post('from-invitation')
  @ApiOperation({ summary: 'Add the person whose invitation you accepted.' })
  addInviter(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: AddInviterDto,
    @Req() req: AppRequest,
  ): Promise<TrustedCircleView> {
    return this.circle.addInviter(auth.userId, dto.invitationId, dto.permission, requestIdOf(req));
  }

  @Patch(':id')
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: TrustPermissionDto,
    @Req() req: AppRequest,
  ): Promise<TrustedCircleView> {
    return this.circle.updateMember(auth.userId, id, dto.permission, requestIdOf(req));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.circle.removeMember(auth.userId, id, requestIdOf(req));
  }
}

/** The matchmaker's side of the Trusted Circle. */
@ApiTags('trusted-circle')
@Roles('MATCHMAKER')
@Controller('trusted-by')
export class TrustedByController {
  constructor(private readonly circle: TrustedCircleService) {}

  @Get()
  @ApiOperation({ summary: 'People who trust you — name and permission only.' })
  list(@CurrentAuth() auth: AuthContext): Promise<TrustedByEntry[]> {
    return this.circle.trustedBy(auth.userId);
  }

  @Post('invites/view')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  viewInvite(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: TrustTokenDto,
  ): Promise<TrustInviteView> {
    return this.circle.viewInvite(auth.userId, dto.token);
  }

  @Post('invites/accept')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  acceptInvite(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: TrustTokenDto,
    @Req() req: AppRequest,
  ): Promise<TrustedByEntry> {
    return this.circle.acceptInvite(auth.userId, dto.token, requestIdOf(req));
  }
}
