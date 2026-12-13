import { Module } from '@nestjs/common';
import { GuestIdentityService } from './guest-identity.service';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AppleAuthController } from './apple.controller';
import { APPLE_PROVIDER } from './apple/apple-provider';
import { AppleIdTokenProvider } from './apple/apple-id-token.provider';
import { AppleTokensService } from './apple/apple-tokens.service';
import { MockAppleProvider } from './apple/mock-apple.provider';
import { GoogleAuthController } from './google.controller';
import { GOOGLE_PROVIDER } from './google/google-provider';
import { GoogleOAuthProvider } from './google/google-oauth.provider';
import { MockGoogleProvider } from './google/mock-google.provider';
import { OtpService } from './otp.service';
import { SessionService } from './session.service';
import { StaffTwoFactorAdminController, StaffTwoFactorController } from './staff-two-factor.controller';
import { StaffTwoFactorService } from './staff-two-factor.service';

@Module({
  controllers: [AuthController, GoogleAuthController, AppleAuthController, StaffTwoFactorController, StaffTwoFactorAdminController],
  providers: [
    AuthService,
    AppleTokensService,
    GuestIdentityService,
    OtpService,
    SessionService,
    StaffTwoFactorService,
    {
      // Null when GOOGLE_SIGN_IN=off: the Google routes then answer 404.
      provide: GOOGLE_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        const g = config.google;
        if (g.mode === 'google' && g.clientId && g.clientSecret)
          return new GoogleOAuthProvider(g.clientId, g.clientSecret);
        if (g.mode === 'mock') return new MockGoogleProvider(config.webBaseUrl);
        return null;
      },
    },
    {
      // Null when APPLE_SIGN_IN=off: the Apple routes then answer 404.
      provide: APPLE_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        if (config.apple.mode === 'apple') return new AppleIdTokenProvider(config.apple.audiences);
        if (config.apple.mode === 'mock') return new MockAppleProvider();
        return null;
      },
    },
  ],
  exports: [SessionService, AuthService, OtpService, GuestIdentityService],
})
export class AuthModule {}
