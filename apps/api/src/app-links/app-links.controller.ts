import { Controller, Get, Header, Inject, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { androidAssetLinks, appleAssociation } from './app-links';

/**
 * The verified app-link files (ADR 0050). The web app's server passes
 * /.well-known/apple-app-site-association and /.well-known/assetlinks.json here, so iOS and
 * Android open invite, circle, pass and friend links in the app when it's installed. Each answers
 * 404 until its value is set (APPLE_TEAM_ID, ANDROID_CERT_SHA256).
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('app-links')
export class AppLinksController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get('apple')
  @Header('Cache-Control', 'public, max-age=3600')
  apple() {
    const body = appleAssociation(this.config.apple.teamId);
    if (!body) throw new NotFoundException();
    return body;
  }

  @Get('android')
  @Header('Cache-Control', 'public, max-age=3600')
  android() {
    const body = androidAssetLinks(process.env.ANDROID_CERT_SHA256);
    if (!body) throw new NotFoundException();
    return body;
  }
}
