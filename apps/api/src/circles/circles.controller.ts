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
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  ActivitySettings,
  LikesSummary,
  IncomingPassOffer,
  SisterOption,
  PassLinkClaim,
  PassLinkView,
  CompanionCheckInResponse,
  CompanionToday,
  BringInCandidate,
  CircleEmailInvite,
  CircleLinkClaim,
  CircleLinkView,
  CircleInviteClaim,
  VisitView,
  DirectoryEntry,
  BestFit,
  DiscoverView,
  FriendView,
  IncomingInterest,
  InterestResult,
  MembershipView,
  PersonCard,
  MyCircleView,
  OwnedCircleSummary,
  CirclePeopleView,
  ProfileDraftView,
} from '@alarina/shared';
import { CurrentAuth } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { Pausable } from '../operations/pauses.service';
import { PhotosService } from '../participants/photos.service';
import { SisterCirclesService } from './sister-circles.service';
import { CircleEmailInvitesService } from './circle-email-invites.service';
import { CircleLinksService } from './circle-links.service';
import { CirclesService } from './circles.service';
import { CompanionService } from './companion.service';
import { ProfileDraftsService } from './profile-drafts.service';
import { SendsEmail } from '../common/throttle';
import {
  ActivitySettingsDto,
  DecideRequestDto,
  DirectoryQueryDto,
  DiscoverActionDto,
  AcceptInviteDto,
  AddMemberDto,
  DecideVisitDto,
  BringInDto,
  MemberRefDto,
  OfferPassDto,
  CreatePassLinkDto,
  RespondPassOfferDto,
  ProposeSisterDto,
  RespondInterestDto,
  UpdateMembershipDto,
  UpsertCircleDto,
  RequestJoinDto,
  CircleQueryDto,
  ClaimCircleInviteDto,
  RemoveMemberDto,
  SendProfileDraftDto,
} from './dto';

const UUID = new ParseUUIDPipe();

/** Circles (ADR 0031). Every route acts as the signed-in person; ids are checked against them. */
@ApiTags('circles')
@Controller('circles')
export class CirclesController {
  constructor(
    private readonly circles: CirclesService,
    private readonly emailInvites: CircleEmailInvitesService,
    private readonly links: CircleLinksService,
    private readonly drafts: ProfileDraftsService,
    private readonly sisters: SisterCirclesService,
  ) {}

  // ─── Sister circles (ADR 0061) ─────────────────────────────────────────────

  @Get('mine/sister-options')
  @ApiOperation({ summary: 'Friends’ open circles you could ask to be this circle’s sister circle (`?circle=`).' })
  sisterOptions(@CurrentAuth() auth: AuthContext, @Query() q: CircleQueryDto): Promise<SisterOption[]> {
    return this.sisters.options(auth.userId, q.circle);
  }

  @Post('mine/sister')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Ask a friend’s circle to be your sister circle for a week. It starts when they say yes.' })
  proposeSister(@CurrentAuth() auth: AuthContext, @Body() dto: ProposeSisterDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.sisters.propose(auth.userId, dto.circleId, dto.sisterCircleId, requestIdOf(req));
  }

  @Post('mine/sister/:id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes to a sister circle (it runs for a week) or "Not now" (never shown).' })
  respondSister(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: RespondPassOfferDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.sisters.respond(auth.userId, id, dto.accept, requestIdOf(req));
  }

  @Delete('mine/sister/:id')
  @ApiOperation({ summary: 'Withdraw your ask, or end a running sister circle.' })
  endSister(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.sisters.end(auth.userId, id, requestIdOf(req));
  }

  // ─── Set up a friend's profile (ADR 0055) ──────────────────────────────────

  @Get('mine/set-ups')
  @ApiOperation({ summary: 'Profiles you set up for friends: Waiting, Shown or Joined (never a "no").' })
  setUps(@CurrentAuth() auth: AuthContext, @Query() q: CircleQueryDto): Promise<ProfileDraftView[]> {
    return this.drafts.list(auth.userId, q.circle);
  }

  @Put('mine/set-ups/photo')
  @Pausable('NOMINATIONS')
  @Throttle({ default: { limit: 20, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Step 1: a JPEG of your friend’s face. Seen by nobody until you send it and they say yes.' })
  setUpPhoto(@CurrentAuth() auth: AuthContext, @Query() q: CircleQueryDto, @Req() req: AppRequest): Promise<{ id: string }> {
    return this.drafts.addPhoto(auth.userId, req.body, q.circle, requestIdOf(req));
  }

  @Post('mine/set-ups/:id/send')
  @HttpCode(HttpStatus.OK)
  @SendsEmail()
  @Pausable('NOMINATIONS')
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Step 2: their name and email. They get an email and decide; nothing is shown before that.' })
  setUpSend(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: SendProfileDraftDto, @Req() req: AppRequest): Promise<ProfileDraftView[]> {
    return this.drafts.send(auth.userId, id, dto, requestIdOf(req));
  }

  @Get('mine/set-ups/:id/photo')
  @Header('Cache-Control', 'private, no-store')
  async setUpPhotoView(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<StreamableFile> {
    return new StreamableFile(await this.drafts.coordinatorPhoto(auth.userId, id), { type: 'image/jpeg' });
  }

  @Delete('mine/set-ups/:id')
  @ApiOperation({ summary: 'Take it back. A profile shown but not yet claimed is deleted.' })
  setUpWithdraw(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<ProfileDraftView[]> {
    return this.drafts.withdraw(auth.userId, id, requestIdOf(req));
  }

  // ─── Your own circle (as its recommender) ──────────────────────────────────

  @Get('owned')
  @ApiOperation({ summary: 'Every circle you coordinate (ADR 0033), with what is waiting in each.' })
  owned(@CurrentAuth() auth: AuthContext): Promise<OwnedCircleSummary[]> {
    return this.circles.owned(auth.userId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Start another circle, with its own settings and members.' })
  create(@CurrentAuth() auth: AuthContext, @Body() dto: UpsertCircleDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.upsertMine(auth.userId, dto, requestIdOf(req), undefined, true);
  }

  @Get('mine')
  @ApiOperation({ summary: 'One of your circles (`?circle=`, else your first), or null if you have none.' })
  async mine(@CurrentAuth() auth: AuthContext, @Query() q: CircleQueryDto): Promise<{ circle: MyCircleView | null }> {
    return { circle: await this.circles.mine(auth.userId, q.circle) };
  }

  @Put('mine')
  @ApiOperation({ summary: 'Start your first circle, or edit one (`?circle=`).' })
  upsert(@CurrentAuth() auth: AuthContext, @Body() dto: UpsertCircleDto, @Query() q: CircleQueryDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.upsertMine(auth.userId, dto, requestIdOf(req), q.circle);
  }

  @Post('mine/requests/:memberId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Let someone into your circle, or not.' })
  decide(
    @CurrentAuth() auth: AuthContext,
    @Param('memberId', UUID) memberId: string,
    @Body() dto: DecideRequestDto,
    @Req() req: AppRequest,
  ): Promise<MyCircleView> {
    return this.circles.decide(auth.userId, memberId, dto.decision, dto.vouch, requestIdOf(req));
  }

  @Post('mine/visit-requests/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer a visit request. "Not now" is never shown to them.' })
  decideVisit(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: DecideVisitDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.decideVisit(auth.userId, id, dto.approve, requestIdOf(req));
  }

  @Post('mine/members')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Add a friend to your circle. They become a member once they say yes.' })
  addMember(@CurrentAuth() auth: AuthContext, @Body() dto: AddMemberDto, @Query() q: CircleQueryDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.addMember(auth.userId, dto.userId, dto.vouch, requestIdOf(req), q.circle);
  }

  @Get('mine/email-invites')
  @ApiOperation({ summary: 'Friends you invited by email: "Invited" until they join (ADR 0037).' })
  emailInviteList(@CurrentAuth() auth: AuthContext, @Query() q: CircleQueryDto): Promise<CircleEmailInvite[]> {
    return this.emailInvites.list(auth.userId, q.circle);
  }

  // Inviting by email was replaced by shareable links (ADR 0041). Invites already sent still work.

  @Post(':circleId/link')
  @HttpCode(HttpStatus.OK)
  @Pausable('NOMINATIONS')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Your shareable link for this circle. A new one replaces the old.' })
  createLink(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<CircleLinkView> {
    return this.links.create(auth.userId, circleId, requestIdOf(req));
  }

  @Delete(':circleId/link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop your circle link working. People already in stay in.' })
  revokeLink(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<void> {
    return this.links.revoke(auth.userId, circleId, requestIdOf(req));
  }

  @Post('links/claim')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Open a circle link: join, or be put forward to the coordinator. Opening it is your yes.' })
  claimLink(@CurrentAuth() auth: AuthContext, @Body() dto: ClaimCircleInviteDto, @Req() req: AppRequest): Promise<CircleLinkClaim> {
    return this.links.claim(auth.userId, dto.token, requestIdOf(req));
  }

  @Post('mine/pass-links')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'A one-use pass link for a friend not on MyAlárinà yet (ADR 0049).' })
  createPassLink(@CurrentAuth() auth: AuthContext, @Body() dto: CreatePassLinkDto, @Req() req: AppRequest): Promise<PassLinkView> {
    return this.links.createPassLink(auth.userId, dto.circleId, dto.days, requestIdOf(req));
  }

  @Delete('mine/pass-links/:linkId')
  @ApiOperation({ summary: 'Stop a pass link nobody has opened yet.' })
  revokePassLink(@CurrentAuth() auth: AuthContext, @Param('linkId', UUID) linkId: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.links.revokePassLink(auth.userId, linkId, requestIdOf(req));
  }

  @Post('pass-links/claim')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Open a pass link. Opening it is your yes; it starts once you are set up.' })
  claimPassLink(@CurrentAuth() auth: AuthContext, @Body() dto: ClaimCircleInviteDto, @Req() req: AppRequest): Promise<PassLinkClaim> {
    return this.links.claimPassLink(auth.userId, dto.token, requestIdOf(req));
  }

  @Post('mine/email-invites/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  emailInviteWithdraw(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<CircleEmailInvite[]> {
    return this.emailInvites.withdraw(auth.userId, id, requestIdOf(req));
  }

  @Post('email-invites/claim')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'An email invite link opened in the app: it becomes your circle invite.' })
  claimEmailInvite(@CurrentAuth() auth: AuthContext, @Body() dto: ClaimCircleInviteDto, @Req() req: AppRequest): Promise<CircleInviteClaim> {
    return this.emailInvites.claim(auth.userId, dto.token, requestIdOf(req));
  }

  @Delete('mine/members/:memberId')
  @ApiOperation({ summary: 'Remove someone from your circle. A reason is required and kept on the record; they are never told it.' })
  remove(@CurrentAuth() auth: AuthContext, @Param('memberId', UUID) memberId: string, @Body() dto: RemoveMemberDto, @Req() req: AppRequest): Promise<MyCircleView | null> {
    return this.circles.removeMember(auth.userId, memberId, dto.reason, requestIdOf(req), dto.note);
  }

  @Post('mine/passes')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Let a single friend in your circle look through it for a while.' })
  grantPass(@CurrentAuth() auth: AuthContext, @Body() dto: MemberRefDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.grantPass(auth.userId, dto.memberId, requestIdOf(req));
  }

  @Post('mine/pass-offers')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Offer a friend outside your circle a pass for 1, 3 or 7 days. It starts when they say yes.' })
  offerPass(@CurrentAuth() auth: AuthContext, @Body() dto: OfferPassDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.offerPass(auth.userId, dto.circleId, dto.friendId, dto.days, requestIdOf(req));
  }

  @Delete('mine/pass-offers/:offerId')
  @ApiOperation({ summary: 'Take a pass offer back. If they said yes, the pass ends.' })
  withdrawPassOffer(@CurrentAuth() auth: AuthContext, @Param('offerId', UUID) offerId: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.withdrawPassOffer(auth.userId, offerId, requestIdOf(req));
  }

  @Get('pass-offers')
  @ApiOperation({ summary: 'Passes friends offered you, waiting for your yes.' })
  passOffers(@CurrentAuth() auth: AuthContext): Promise<IncomingPassOffer[]> {
    return this.circles.passOffers(auth.userId);
  }

  @Post('pass-offers/:offerId/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes to a pass offer (it starts now) or "Not now" (never shown).' })
  respondPassOffer(@CurrentAuth() auth: AuthContext, @Param('offerId', UUID) offerId: string, @Body() dto: RespondPassOfferDto, @Req() req: AppRequest): Promise<IncomingPassOffer[]> {
    return this.circles.respondPassOffer(auth.userId, offerId, dto.accept, requestIdOf(req));
  }

  @Post('mine/pass-asks/:memberId/dismiss')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say "Not now" to a pass ask. The member is not told.' })
  dismissPassAsk(@CurrentAuth() auth: AuthContext, @Param('memberId', UUID) memberId: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.dismissPassAsk(auth.userId, memberId, requestIdOf(req));
  }

  @Post(':circleId/pass-ask')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Ask the recommender of a circle you are in for a pass.' })
  askForPass(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<{ passAskedAt: string }> {
    return this.circles.askForPass(auth.userId, circleId, requestIdOf(req));
  }

  @Delete('mine/passes/:passId')
  @ApiOperation({ summary: 'End a pass now.' })
  revokePass(@CurrentAuth() auth: AuthContext, @Param('passId', UUID) passId: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.revokePass(auth.userId, passId, requestIdOf(req));
  }

  @Post('mine/spotlights')
  @HttpCode(HttpStatus.OK)
  @Pausable('INTRODUCTION_PROPOSALS')
  @ApiOperation({ summary: 'Offer a friend a Spotlight. Nothing is sent until they agree.' })
  offerSpotlight(@CurrentAuth() auth: AuthContext, @Body() dto: MemberRefDto, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.offerSpotlight(auth.userId, dto.memberId, requestIdOf(req));
  }

  @Delete('mine/spotlights/:spotlightId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a Spotlight: unanswered "Interested" cards it sent are taken back.' })
  withdrawSpotlight(@CurrentAuth() auth: AuthContext, @Param('spotlightId', UUID) spotlightId: string, @Req() req: AppRequest): Promise<MyCircleView> {
    return this.circles.withdrawSpotlight(auth.userId, spotlightId, requestIdOf(req));
  }

  // ─── Circles you are in ────────────────────────────────────────────────────

  @Get('memberships')
  async memberships(@CurrentAuth() auth: AuthContext): Promise<MembershipView[]> {
    // Invites sent to your email by a coordinator show up here once you're on the app (ADR 0037).
    await this.emailInvites.claimByEmail(auth.userId);
    return this.circles.memberships(auth.userId);
  }

  @Get('friends')
  @ApiOperation({ summary: 'Your people: recommenders whose circle you are in, and friends in your circle.' })
  friends(@CurrentAuth() auth: AuthContext): Promise<FriendView[]> {
    return this.circles.friends(auth.userId);
  }

  @Get('friends/:userId')
  @ApiOperation({ summary: 'One of your people.' })
  friend(@CurrentAuth() auth: AuthContext, @Param('userId', ParseUUIDPipe) userId: string): Promise<FriendView> {
    return this.circles.friend(auth.userId, userId);
  }

  @Get('network')
  @ApiOperation({ summary: "Friends' circles: listed circles run by, or showing, people you know. Never says who." })
  network(@CurrentAuth() auth: AuthContext): Promise<DirectoryEntry[]> {
    return this.circles.network(auth.userId);
  }

  @Get('directory')
  @ApiOperation({ summary: 'Recommenders who chose to be listed. No members are ever shown.' })
  directory(@CurrentAuth() auth: AuthContext, @Query() q: DirectoryQueryDto): Promise<DirectoryEntry[]> {
    return this.circles.directory(auth.userId, q.state);
  }

  @Get(':circleId/summary')
  @ApiOperation({ summary: 'One circle you can see: yours, one you are part of, a listed one, or a friend’s that is not private. Anything else is 404.' })
  summary(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string): Promise<DirectoryEntry> {
    return this.circles.summary(auth.userId, circleId);
  }

  @Post(':circleId/join')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Ask to join a circle you can see (ADR 0033). The coordinator decides; a "Not now" is never shown.' })
  join(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Body() dto: RequestJoinDto, @Req() req: AppRequest): Promise<MembershipView[]> {
    return this.circles.requestToJoin(auth.userId, circleId, dto, requestIdOf(req));
  }

  @Get(':circleId/bring-in')
  @ApiOperation({ summary: 'Your friends you could bring into a circle you are in.' })
  bringInCandidates(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string): Promise<BringInCandidate[]> {
    return this.circles.bringInCandidates(auth.userId, circleId);
  }

  @Post(':circleId/bring-in')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Ask a friend into a circle you are in. They say yes first; then the coordinator decides.' })
  async bringIn(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Body() dto: BringInDto, @Req() req: AppRequest): Promise<void> {
    await this.circles.bringIn(auth.userId, circleId, dto.userId, requestIdOf(req));
  }

  @Get(':circleId/people')
  @ApiOperation({ summary: 'Members shown in a circle you are in, people you have not answered first (ADR 0053).' })
  people(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string): Promise<CirclePeopleView> {
    return this.circles.people(auth.userId, circleId);
  }

  @Post(':circleId/people/:userId/message')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Open your chat with a fellow member (both shown in the circle).' })
  messageMember(
    @CurrentAuth() auth: AuthContext,
    @Param('circleId', UUID) circleId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: AppRequest,
  ): Promise<{ conversationId: string }> {
    return this.circles.messageMember(auth.userId, circleId, userId, requestIdOf(req));
  }

  @Get(':circleId/visit')
  @ApiOperation({ summary: 'Visiting a circle you are not in: requirements, your pass or ask.' })
  visit(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string): Promise<VisitView> {
    return this.circles.visit(auth.userId, circleId);
  }

  @Post(':circleId/visit')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Get a visitor pass (automatic; 24 hours, 3 days with Plus) or ask the coordinator. PLUS_REQUIRED (PASSES) when only Plus could visit again this soon.' })
  requestVisit(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<VisitView> {
    return this.circles.requestVisit(auth.userId, circleId, requestIdOf(req));
  }

  @Post(':circleId/invite/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say yes to a circle invite.' })
  acceptInvite(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Body() dto: AcceptInviteDto, @Req() req: AppRequest): Promise<MembershipView[]> {
    return this.circles.acceptInvite(auth.userId, circleId, dto, requestIdOf(req));
  }

  @Post(':circleId/invite/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Say no to a circle invite. Nobody is told.' })
  declineInvite(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<MembershipView[]> {
    return this.circles.declineInvite(auth.userId, circleId, requestIdOf(req));
  }

  @Patch(':circleId/membership')
  @ApiOperation({ summary: 'Your own choices in a circle.' })
  update(
    @CurrentAuth() auth: AuthContext,
    @Param('circleId', UUID) circleId: string,
    @Body() dto: UpdateMembershipDto,
    @Req() req: AppRequest,
  ): Promise<MembershipView[]> {
    return this.circles.updateMembership(auth.userId, circleId, dto, requestIdOf(req));
  }

  @Post(':circleId/leave')
  @HttpCode(HttpStatus.OK)
  leave(@CurrentAuth() auth: AuthContext, @Param('circleId', UUID) circleId: string, @Req() req: AppRequest): Promise<MembershipView[]> {
    return this.circles.leave(auth.userId, circleId, requestIdOf(req));
  }

  @Post('spotlights/:id/accept')
  @HttpCode(HttpStatus.OK)
  @Pausable('INTRODUCTION_PROPOSALS')
  @ApiOperation({ summary: 'Agree to a Spotlight your recommender offered.' })
  acceptSpotlight(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<{ sent: number }> {
    return this.circles.acceptSpotlight(auth.userId, id, requestIdOf(req));
  }

  @Post('spotlights/:id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  async declineSpotlight(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<void> {
    await this.circles.declineSpotlight(auth.userId, id, requestIdOf(req));
  }
}

/** Looking through circles with a pass, and people interested in you. */
@ApiTags('circles')
@Controller()
export class DiscoverController {
  constructor(
    private readonly circles: CirclesService,
    private readonly photos: PhotosService,
    private readonly companion: CompanionService,
  ) {}

  @Get('companion')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Your companion: a word for the day, one gentle nudge (counts only, never a person), and how you are doing (ADR 0039).' })
  today(@CurrentAuth() auth: AuthContext): Promise<CompanionToday> {
    return this.companion.today(auth.userId);
  }

  @Get('companion/check-in')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Something worth a check-in from your companion, or null (ADR 0044). The app decides how often.' })
  checkIn(@CurrentAuth() auth: AuthContext): Promise<CompanionCheckInResponse> {
    return this.companion.checkIn(auth.userId);
  }

  @Get('discover/activity')
  @ApiOperation({ summary: 'Your "Active recently" setting (ADR 0081).' })
  activity(@CurrentAuth() auth: AuthContext): Promise<ActivitySettings> {
    return this.circles.activitySettings(auth.userId);
  }

  @Put('discover/activity')
  @ApiOperation({ summary: 'Show or hide "Active recently": hiding yours also hides everyone else\'s from you.' })
  setActivity(@CurrentAuth() auth: AuthContext, @Body() dto: ActivitySettingsDto): Promise<ActivitySettings> {
    return this.circles.setActivitySettings(auth.userId, dto.show);
  }

  @Get('discover')
  @ApiOperation({ summary: 'People in circles you hold a pass for, then open singles who fit (ADR 0034).' })
  @ApiQuery({ name: 'circle', required: false, description: 'Only people in this circle (one you hold a pass for).' })
  discover(
    @CurrentAuth() auth: AuthContext,
    @Query('circle', new ParseUUIDPipe({ optional: true })) circle?: string,
  ): Promise<DiscoverView> {
    return this.circles.discover(auth.userId, circle);
  }

  @Get('discover/best')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'The one person who fits you best in a circle you can browse, with plain reasons.' })
  bestFit(@CurrentAuth() auth: AuthContext, @Query('circle', new ParseUUIDPipe()) circle: string): Promise<BestFit | null> {
    return this.circles.bestFit(auth.userId, circle);
  }

  @Get('discover/not-now')
  @ApiOperation({ summary: 'Plus: second thoughts, people you said "Not now" to in the last day.' })
  notNows(@CurrentAuth() auth: AuthContext): Promise<PersonCard[]> {
    return this.circles.notNows(auth.userId);
  }

  @Post('discover/:userId/undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Plus: take back a recent "Not now". Nobody is told.' })
  async undoNotNow(@CurrentAuth() auth: AuthContext, @Param('userId', UUID) userId: string, @Req() req: AppRequest): Promise<void> {
    await this.circles.undoNotNow(auth.userId, userId, requestIdOf(req));
  }

  @Post('discover/:userId')
  @HttpCode(HttpStatus.OK)
  @Pausable('INTRODUCTION_PROPOSALS')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: '"Interested" or "Not now". A "Not now" is never shown to anyone.' })
  act(
    @CurrentAuth() auth: AuthContext,
    @Param('userId', UUID) userId: string,
    @Body() dto: DiscoverActionDto,
    @Req() req: AppRequest,
  ): Promise<InterestResult> {
    return this.circles.act(auth.userId, userId, dto.circleId ?? null, dto.action, requestIdOf(req), { target: dto.liked, comment: dto.comment });
  }

  @Get('interests/summary')
  @ApiOperation({ summary: 'How many people said "Interested" in you and are waiting, and whether you can see the list (Plus).' })
  likesSummary(@CurrentAuth() auth: AuthContext): Promise<LikesSummary> {
    return this.circles.likesSummary(auth.userId);
  }

  @Get('interests/teaser')
  @Header('Cache-Control', 'private, no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'For the home-screen widget: a strongly blurred, tiny picture of the newest person waiting on you (nobody can be recognised).' })
  async likeTeaser(@CurrentAuth() auth: AuthContext): Promise<StreamableFile> {
    return new StreamableFile(await this.circles.likeTeaser(auth.userId), { type: 'image/jpeg' });
  }

  @Get('interests')
  @ApiOperation({ summary: 'Plus: people who said "Interested" in you and are waiting. Free members meet them in Discover.' })
  incoming(@CurrentAuth() auth: AuthContext): Promise<IncomingInterest[]> {
    return this.circles.likes(auth.userId);
  }

  @Post('interests/:id/respond')
  @HttpCode(HttpStatus.OK)
  @Pausable('INTRODUCTION_PROPOSALS')
  respond(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: RespondInterestDto,
    @Req() req: AppRequest,
  ): Promise<InterestResult> {
    return this.circles.respond(auth.userId, id, dto.accept, requestIdOf(req));
  }

  @Get('people/:userId/photos/:position')
  @Header('Cache-Control', 'private, no-store')
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  @ApiOperation({ summary: "Someone's photo, only where ADR 0031 allows you to see it." })
  async photo(
    @CurrentAuth() auth: AuthContext,
    @Param('userId', UUID) userId: string,
    @Param('position', ParseIntPipe) position: number,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.photos.forPerson(auth.userId, userId, position), { type: 'image/jpeg' });
  }
}
