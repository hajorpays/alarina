import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { HelpAdminSummary, HelpAdminThread, HelpRequestSummary, HelpThread } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { CreateHelpRequestDto, HelpReplyDto } from './dto';
import { HelpService } from './help.service';

const UUID = new ParseUUIDPipe();

/** Help (ADR 0053): ask the MyAlárinà team for help, or complain. */
@ApiTags('help')
@Controller('help/requests')
export class HelpController {
  constructor(private readonly help: HelpService) {}

  @Get()
  mine(@CurrentAuth() auth: AuthContext): Promise<HelpRequestSummary[]> {
    return this.help.mine(auth.userId);
  }

  @Get('unread')
  unread(@CurrentAuth() auth: AuthContext): Promise<{ unread: number }> {
    return this.help.unread(auth.userId);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60 * 60_000 } })
  @ApiOperation({ summary: 'Write to the MyAlárinà team.' })
  create(@CurrentAuth() auth: AuthContext, @Body() dto: CreateHelpRequestDto, @Req() req: AppRequest): Promise<HelpThread> {
    return this.help.create(auth.userId, dto, requestIdOf(req));
  }

  @Get(':id')
  thread(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string): Promise<HelpThread> {
    return this.help.thread(auth.userId, id);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  reply(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: HelpReplyDto, @Req() req: AppRequest): Promise<HelpThread> {
    return this.help.reply(auth.userId, id, dto.message, requestIdOf(req));
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  close(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<HelpThread> {
    return this.help.close(auth.userId, id, requestIdOf(req));
  }
}

/** The support queue: SUPPORT_AGENT, OPERATIONS_ADMIN and SUPER_ADMIN. Every read is audited. */
@ApiTags('admin')
@Roles('SUPPORT_AGENT', 'OPERATIONS_ADMIN', 'SUPER_ADMIN')
@Controller('admin/help')
export class HelpAdminController {
  constructor(private readonly help: HelpService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest, @Query('status') status?: string): Promise<HelpAdminSummary[]> {
    const s = status === 'ANSWERED' || status === 'CLOSED' ? status : 'OPEN';
    return this.help.adminList(auth.userId, s, requestIdOf(req));
  }

  @Get(':id')
  thread(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<HelpAdminThread> {
    return this.help.adminThread(auth.userId, id, requestIdOf(req));
  }

  @Post(':id/reply')
  @HttpCode(HttpStatus.OK)
  reply(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Body() dto: HelpReplyDto, @Req() req: AppRequest): Promise<HelpAdminThread> {
    return this.help.adminReply(auth.userId, id, dto.message, requestIdOf(req));
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  close(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<HelpAdminThread> {
    return this.help.adminSetStatus(auth.userId, id, 'CLOSED', requestIdOf(req));
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  reopen(@CurrentAuth() auth: AuthContext, @Param('id', UUID) id: string, @Req() req: AppRequest): Promise<HelpAdminThread> {
    return this.help.adminSetStatus(auth.userId, id, 'OPEN', requestIdOf(req));
  }
}
