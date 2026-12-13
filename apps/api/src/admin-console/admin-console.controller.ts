import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseIntPipe, ParseUUIDPipe, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  AdminCircleDetail,
  AdminCircleRow,
  AdminFriendSetupRow,
  AdminInvitationList,
  AdminMemberDetail,
  AdminMemberListRow,
  AdminMemberRow,
  AdminPage,
  AdminPassRow,
  AdminSuspensionResult,
} from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { RecentSignIn } from '../operations/operations.guards';
import { AdminCirclesService } from './circles.service';
import { CircleListQueryDto, MemberListQueryDto, MemberSearchQueryDto, PageQueryDto, PassListQueryDto, RestoreDto, SuspendDto } from './dto';
import { AdminListsService } from './lists.service';
import { AdminMembersService } from './members.service';

const UUID = new ParseUUIDPipe();

/**
 * Member lookup, suspension and restore for the admin dashboard (ADR 0062). Exact search only;
 * minimal rows; every search, view and action audited. Staff 2FA applies (path starts `admin`).
 */
@ApiTags('admin')
@Controller('admin/users')
export class AdminMembersController {
  constructor(private readonly members: AdminMembersService) {}

  @Get()
  @Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SUPPORT_AGENT', 'SAFETY_REVIEWER')
  @ApiOperation({ summary: 'Find an account by its whole email address or the start of its id. Never by name.' })
  search(
    @CurrentAuth() auth: AuthContext,
    @Query() q: MemberSearchQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminPage<AdminMemberRow>> {
    return this.members.search(auth, q, requestIdOf(req));
  }

  /** Declared before `:id` so "list" isn't read as an id. */
  @Get('list')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admins only: every member, newest first, first name, id, status and joined date. Audited per page.' })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() q: MemberListQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminPage<AdminMemberListRow>> {
    return this.members.list(auth, q, requestIdOf(req));
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SUPPORT_AGENT', 'SAFETY_REVIEWER')
  @ApiOperation({ summary: 'Account summary: status, counts and consents. Never messages, photos or answers.' })
  detail(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<AdminMemberDetail> {
    return this.members.detail(auth, id, requestIdOf(req));
  }

  @Get(':id/photos/:position')
  @Roles('SUPER_ADMIN')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'Super admins only: one of a member’s profile photos. Each view is audited.' })
  async photo(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Param('position', ParseIntPipe) position: number,
    @Req() req: AppRequest,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.members.photo(auth, id, position, requestIdOf(req)), { type: 'image/jpeg' });
  }

  @Post(':id/suspend')
  @Roles('SUPER_ADMIN', 'SAFETY_REVIEWER', 'OPERATIONS_ADMIN')
  @RecentSignIn()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend an account: signed out everywhere at once. Step-up required.' })
  suspend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: SuspendDto,
    @Req() req: AppRequest,
  ): Promise<AdminSuspensionResult> {
    return this.members.suspend(auth, id, dto, requestIdOf(req));
  }

  @Post(':id/restore')
  @Roles('SUPER_ADMIN', 'SAFETY_REVIEWER', 'OPERATIONS_ADMIN')
  @RecentSignIn()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lift a suspension. A removal from matching stays. Step-up required.' })
  restore(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Body() dto: RestoreDto,
    @Req() req: AppRequest,
  ): Promise<AdminSuspensionResult> {
    return this.members.restore(auth, id, dto, requestIdOf(req));
  }
}

/** Circles overview (ADR 0062): counts and ids in the list; detail views audited. */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN', 'SAFETY_REVIEWER')
@Controller('admin/circles')
export class AdminCirclesController {
  constructor(private readonly circles: AdminCirclesService) {}

  @Get()
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() q: CircleListQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminPage<AdminCircleRow>> {
    return this.circles.list(auth, q, requestIdOf(req));
  }

  @Get(':id')
  detail(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID) id: string,
    @Req() req: AppRequest,
  ): Promise<AdminCircleDetail> {
    return this.circles.detail(auth, id, requestIdOf(req));
  }
}

/** Operations lists (ADR 0062): ids, states and dates only. */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin')
export class AdminListsController {
  constructor(private readonly lists: AdminListsService) {}

  @Get('invitations')
  @ApiOperation({ summary: 'Invitation counts by status and the latest invitations. No contact details.' })
  invitations(
    @CurrentAuth() auth: AuthContext,
    @Query() q: PageQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminInvitationList> {
    return this.lists.invitations(auth, q, requestIdOf(req));
  }

  @Get('friend-setups')
  @ApiOperation({ summary: 'Friend set-ups (ADR 0055) by state. No names, emails or photos.' })
  friendSetups(
    @CurrentAuth() auth: AuthContext,
    @Query() q: PageQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminPage<AdminFriendSetupRow>> {
    return this.lists.friendSetups(auth, q, requestIdOf(req));
  }

  @Get('passes')
  @ApiOperation({ summary: 'Circle passes by state. Never who holds one.' })
  passes(
    @CurrentAuth() auth: AuthContext,
    @Query() q: PassListQueryDto,
    @Req() req: AppRequest,
  ): Promise<AdminPage<AdminPassRow>> {
    return this.lists.passes(auth, q, requestIdOf(req));
  }
}
