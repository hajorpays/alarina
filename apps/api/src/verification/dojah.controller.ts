import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  type RawBodyRequest,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { ExternalCallback, Public } from '../auth/decorators';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { PrismaService } from '../prisma/prisma.service';
import { DojahIdentityProvider, dojahSignatureValid } from './dojah-identity.provider';
import { VerificationService } from './verification.service';

/** JSON for an inline <script>, safe against `</script>` and line separators. */
const LINE_SEPARATORS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g');
const BACKSLASH = String.fromCharCode(92);
const inline = (v: unknown) =>
  JSON.stringify(v)
    .replace(/</g, `${BACKSLASH}u003c`)
    .replace(LINE_SEPARATORS, (ch) => `${BACKSLASH}u${ch.charCodeAt(0).toString(16)}`);

const page = (nonce: string, body: string, script = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<title>ID check · MyAlárinà</title>
<style nonce="${nonce}">
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:16px/1.45 -apple-system,system-ui,sans-serif;background:#F6F5F8;color:#111114}
@media (prefers-color-scheme:dark){body{background:#111114;color:#F6F5F8}}
main{max-width:340px;padding:32px 24px;text-align:center}
h1{font-size:22px;margin:0 0 8px}
p{margin:0;opacity:.7}
.dot{width:10px;height:10px;border-radius:5px;background:#F2454B;margin:0 auto 20px}
</style></head>
<body><main><div class="dot"></div>${body}</main>${script}</body></html>`;

const DONE = '<h1>All done</h1><p>Go back to MyAlárinà to see your result.</p>';

/**
 * Dojah's hosted ID check (ADR 0047). The launch page holds only public values (app id, public
 * key, flow id) and our random reference; the NIN and selfie go straight to Dojah. The webhook is
 * authenticated by HMAC and only tells us which reference to look up with our secret key.
 */
@ApiExcludeController()
@Controller('verification/dojah')
export class DojahController {
  constructor(
    private readonly dojah: DojahIdentityProvider,
    private readonly verification: VerificationService,
    private readonly prisma: PrismaService,
  ) {}

  private mustBeOn(): void {
    if (!this.dojah.enabled) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found.');
  }

  @Public()
  @Get('launch/:reference')
  async launch(
    @Param('reference', new ParseUUIDPipe()) reference: string,
    @Res() res: Response,
  ): Promise<void> {
    this.mustBeOn();
    const nonce = randomBytes(16).toString('base64');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self' https://*.dojah.io",
        `script-src 'nonce-${nonce}' https://*.dojah.io`,
        "style-src 'unsafe-inline' https:",
        'frame-src https://*.dojah.io',
        'connect-src https://*.dojah.io',
        'img-src https: data: blob:',
        'media-src https: blob:',
        'font-src https: data:',
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    res.setHeader('Permissions-Policy', 'camera=(self "https://identity.dojah.io" "https://widget.dojah.io")');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.type('html');

    const open = await this.prisma.verificationRecord.findFirst({
      where: { providerRef: reference, provider: 'DOJAH', status: 'PENDING', expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!open) {
      res.status(404).send(page(nonce, '<h1>This link has ended</h1><p>Start the ID check again in MyAlárinà.</p>'));
      return;
    }
    const d = this.dojah.settings;
    const options = {
      app_id: d.appId,
      p_key: d.publicKey,
      type: 'custom',
      config: { widget_id: d.widgetId },
      reference_id: reference,
      metadata: {},
    };
    res.send(
      page(
        nonce,
        '<h1 id="t">Opening your ID check…</h1><p id="s">Your NIN and selfie go straight to our partner, Dojah.</p>',
        `<script nonce="${nonce}" src="https://widget.dojah.io/widget.js"></script>
<script nonce="${nonce}">
(function(){
  var done=${inline(DONE)};
  function show(h){document.querySelector('main').innerHTML='<div class="dot"></div>'+h;}
  if(typeof Connect!=='function'){show('<h1>Couldn’t open the ID check</h1><p>Check your connection and try again from MyAlárinà.</p>');return;}
  var o=${inline(options)};
  o.onSuccess=function(){show(done);};
  o.onClose=function(){show(done);};
  o.onError=function(){show('<h1>Something went wrong</h1><p>Go back to MyAlárinà and try again.</p>');};
  var c=new Connect(o);c.setup();c.open();
})();
</script>`,
      ),
    );
  }

  /** Dojah → us. Always answers 200 for a valid signature, whatever the reference, so nothing is revealed. */
  @Public()
  @ExternalCallback()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Req() req: RawBodyRequest<Request> & AppRequest,
    @Headers('x-dojah-signature') signature: string | undefined,
  ): Promise<{ ok: true }> {
    this.mustBeOn();
    const secret = this.dojah.settings.webhookSecret;
    if (!secret || !req.rawBody || !dojahSignatureValid(req.rawBody, signature, secret)) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Invalid signature.');
    }
    const body: unknown = req.body;
    const ref =
      typeof body === 'object' && body !== null ? (body as { reference_id?: unknown }).reference_id : undefined;
    if (typeof ref === 'string' && /^[0-9a-f-]{36}$/i.test(ref)) {
      await this.verification.collect(ref, true, requestIdOf(req));
    }
    return { ok: true };
  }
}
