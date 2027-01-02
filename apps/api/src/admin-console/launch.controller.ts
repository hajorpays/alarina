import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import type { AdminLaunchView } from '@alarina/shared';
import { CurrentAuth, Roles } from '../auth/decorators';
import { requestIdOf, type AppRequest, type AuthContext } from '../common/request-context';
import { LaunchService } from '../operations/launch.service';
import { RecentSignIn } from '../operations/operations.guards';
import { AdminLaunchService } from './launch.service';

export class SetFoundingDto {
  @ApiProperty() @IsBoolean() founding!: boolean;
}

/** The launch page and its one switch (ADR 0083). */
@ApiTags('admin')
@Roles('SUPER_ADMIN', 'OPERATIONS_ADMIN')
@Controller('admin/launch')
export class AdminLaunchController {
  constructor(
    private readonly page: AdminLaunchService,
    private readonly launch: LaunchService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Is there enough here to open? Counts only, small groups hidden.' })
  view(@CurrentAuth() auth: AuthContext, @Req() req: AppRequest): Promise<AdminLaunchView> {
    return this.page.view(auth.userId, requestIdOf(req));
  }

  @Put()
  @RecentSignIn()
  @ApiOperation({ summary: 'Start Founding Circles, or open to everyone. Takes effect within 10 seconds.' })
  async set(@CurrentAuth() auth: AuthContext, @Body() dto: SetFoundingDto, @Req() req: AppRequest): Promise<AdminLaunchView> {
    await this.launch.set(auth.userId, dto.founding, requestIdOf(req));
    return this.page.view(auth.userId, requestIdOf(req));
  }
}
