import { Controller, Get, HttpStatus, Inject, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../auth/decorators';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { MockGoogleProvider } from '../auth/google/mock-google.provider';

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * DEVELOPMENT ONLY. Registered solely when NODE_ENV is development/test AND GOOGLE_SIGN_IN=mock
 * (see AppModule). Stands in for Google's account chooser: type a fictional address and it
 * returns to the real callback, which then runs exactly as it would after Google.
 */
@ApiTags('dev')
@Public()
@Controller('dev/google')
export class DevGoogleController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get()
  chooser(@Query('state') state: string, @Query('nonce') nonce: string, @Res() res: Response) {
    // Browsers apply form-action to the redirects after the form too: back to the web apps and the
    // phone app's own scheme. The API's default ('self', upgrade to https) would stop the mock.
    res.setHeader(
      'Content-Security-Policy',
      ["default-src 'none'", "style-src 'unsafe-inline'", "base-uri 'none'", "frame-ancestors 'none'",
        `form-action 'self' ${this.config.webOrigins.join(' ')} ${this.config.webBaseUrl} alarina: exp:`].join('; '),
    );
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Mock Google sign-in</title></head>
<body style="font-family:system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;color:#14213d">
<p style="background:#fff4d6;padding:12px;border-radius:8px">Development mock. This is not Google and nothing is sent anywhere.</p>
<h1 style="font-size:22px">Choose an account</h1>
<form method="get" action="/api/v1/dev/google/authorize">
<input type="hidden" name="state" value="${esc(String(state ?? ''))}">
<input type="hidden" name="nonce" value="${esc(String(nonce ?? ''))}">
<label for="email">Fictional Google email</label><br>
<input id="email" name="email" type="email" required placeholder="kemi@example.com" style="width:100%;padding:10px;margin:8px 0 16px">
<button type="submit" style="padding:10px 18px">Continue</button>
</form></body></html>`);
  }

  @Get('authorize')
  authorize(
    @Query('email') email: string,
    @Query('state') state: string,
    @Query('nonce') nonce: string,
    @Res() res: Response,
  ) {
    const q = new URLSearchParams({
      code: MockGoogleProvider.code(String(email ?? ''), String(nonce ?? '')),
      state: String(state ?? ''),
    });
    res.redirect(HttpStatus.FOUND, `/api/v1/auth/google/callback?${q.toString()}`);
  }
}
