import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, Matches } from 'class-validator';
import { EXPO_PUSH_TOKEN, type NotificationPreferencesView, type PushPlatform } from '@alarina/shared';
import { PushDevicesService } from '../push/push-devices.service';
import { CurrentAuth } from '../auth/decorators';
import type { AuthContext } from '../common/request-context';
import { NotificationsService } from './notifications.service';

export class NotificationPreferencesDto implements NotificationPreferencesView {
  @ApiProperty() @IsBoolean() introductions!: boolean;
  @ApiProperty() @IsBoolean() messages!: boolean;
  @ApiProperty() @IsBoolean() account!: boolean;
  @ApiProperty() @IsBoolean() quietHours!: boolean;
}

export class RegisterPushDeviceDto {
  @ApiProperty({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @Matches(EXPO_PUSH_TOKEN, { message: 'Invalid push token' })
  token!: string;

  @ApiProperty({ enum: ['IOS', 'ANDROID'] })
  @IsIn(['IOS', 'ANDROID'])
  platform!: PushPlatform;
}

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly pushDevices: PushDevicesService,
  ) {}

  @Post('push-devices')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Register this phone for discreet push nudges (ADR 0026)' })
  async registerPush(@CurrentAuth() auth: AuthContext, @Body() dto: RegisterPushDeviceDto): Promise<void> {
    await this.pushDevices.register(auth.userId, auth.sessionId, dto.token, dto.platform);
  }

  @Delete('push-devices/current')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop push nudges to this phone' })
  async unregisterPush(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.pushDevices.unregister(auth.sessionId);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'My out-of-app nudge choices (push, email or text)' })
  get(@CurrentAuth() auth: AuthContext): Promise<NotificationPreferencesView> {
    return this.notifications.preferences(auth.userId);
  }

  @Put('preferences')
  @ApiOperation({ summary: 'Change my text-message nudge choices' })
  set(
    @CurrentAuth() auth: AuthContext,
    @Body() dto: NotificationPreferencesDto,
  ): Promise<NotificationPreferencesView> {
    return this.notifications.setPreferences(auth.userId, {
      introductions: dto.introductions,
      messages: dto.messages,
      account: dto.account,
      quietHours: dto.quietHours,
    });
  }
}
