import { createHash } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { PendingGoogleSignInView, SignInResponse } from '@alarina/shared';
import { APP_CONFIG, type AppConfig } from '../config/env';
import { CryptoService } from '../crypto/crypto.service';
import { AppError } from '../common/app-error';
import { requestIdOf, type AppRequest } from '../common/request-context';
import { AuthService } from './auth.service';
import { Public } from './decorators';
import { CompleteGoogleSignInDto, CompleteNativeGoogleDto, GoogleHandoffDto } from './dto';
import { GOOGLE_PROVIDER, type GoogleProvider } from './google/google-provider';
import { deliverSession } from './session-transport';
import { SessionService } from './session.service';

/** Holds state, nonce and PKCE verifier between leaving for Google and coming back. */
export const GOOGLE_FLOW_COOKIE = 'alarina_google_flow';
/** Points at a waiting new-account sign-in until the person consents. */
export const GOOGLE_PENDING_COOKIE = 'alarina_google_pending';
const COOKIE_PATH = '/api/v1/auth/google';

interface Flow {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  device?: string;
  /** Native app only: where to return, and the app's PKCE-style challenge for the handoff. */
  app?: { returnUrl: string; challenge: string };
}

/** What the native app gets in its return URL: sealed, short-lived, useless without the verifier. */
interface Handoff {
  kind: 'session' | 'pending';
  token: string;
  challenge: string;
  expiresAt: number;
}

const HANDOFF_SESSION_MS = 2 * 60_000;
const HANDOFF_PENDING_MS = 15 * 60_000;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/**
 * The native app's return address: its own `alarina://` scheme, plus Expo Go's `exp://` while
 * developing. Never an http(s) URL, so this cannot become an open redirect.
 */
export function safeAppReturn(value: unknown, env: string): string | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  if (/^alarina:\/\/[\w\-./]*$/.test(value)) return value;
  if ((env === 'development' || env === 'test') && /^exp:\/\/[\w\-.:/]+$/.test(value)) {
    return value;
  }
  return null;
}

/**
 * The member app on the web (Expo web build, ADR 0025): a page on one of the API's own allowed
 * web origins (WEB_ORIGINS), path only, no query. Anything else is refused, so this cannot
 * become an open redirect either.
 */
export function safeWebReturn(value: unknown, webOrigins: readonly string[]): string | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!webOrigins.includes(url.origin) || url.search || url.hash || url.username || url.password) return null;
  return /^\/[\w\-./]*$/.test(url.pathname) ? `${url.origin}${url.pathname}` : null;
}

/** Only same-site paths, never `//host` or a full URL (no open redirects). */
export function safeNext(value: unknown): string {
  return typeof value === 'string' && value.length < 200 && /^\/(?![/\\])[\w\-./?=&%]*$/.test(value)
    ? value
    : '/home';
}

const expired = () =>
  new AppError(
    HttpStatus.GONE,
    'GOOGLE_SIGN_IN_EXPIRED',
    'This sign-in has expired. Please continue with Google again.',
  );

/**
 * "Continue with Google" (ADR 0029): OpenID Connect authorization code with PKCE, state and
 * nonce. Only `openid email` is requested.
 *
 * Web: the session arrives as the usual httpOnly cookie. Native app: the browser session returns
 * to `alarina://…` carrying only a sealed, short-lived handoff. The app proves it started the
 * flow by presenting the verifier behind its challenge, and only then receives a Bearer session
 * in a response body. A session token never appears in a URL.
 */
@ApiTags('auth')
@Public()
@Controller('auth/google')
export class GoogleAuthController {
  private readonly logger = new Logger(GoogleAuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly crypto: CryptoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(GOOGLE_PROVIDER) private readonly google: GoogleProvider | null,
  ) {}

  private get redirectUri() {
    return `${this.config.webBaseUrl}/api/v1/auth/google/callback`;
  }

  private cookieOptions(maxAgeMs: number) {
    return {
      httpOnly: true,
      secure: this.config.env !== 'development' && this.config.env !== 'test',
      sameSite: 'lax' as const,
      path: COOKIE_PATH,
      maxAge: maxAgeMs,
    };
  }

  private provider(): GoogleProvider {
    if (!this.google || this.config.google.mode === 'off') {
      throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Google sign-in is not available.');
    }
    return this.google;
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('start')
  @ApiOperation({ summary: 'Redirects to Google. Sets a short-lived, httpOnly flow cookie.' })
  start(
    @Query('next') next: unknown,
    @Query('device') device: unknown,
    @Query('client') client: unknown,
    @Query('return') appReturn: unknown,
    @Query('challenge') challenge: unknown,
    @Res() res: Response,
  ) {
    const provider = this.provider();
    let app: Flow['app'];
    if (client === 'native' || client === 'web') {
      const returnUrl =
        client === 'native'
          ? safeAppReturn(appReturn, this.config.env)
          : safeWebReturn(appReturn, this.config.webOrigins);
      if (!returnUrl || typeof challenge !== 'string' || !CHALLENGE.test(challenge)) {
        throw new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Invalid sign-in request.');
      }
      app = { returnUrl, challenge };
    }
    const flow: Flow = {
      state: this.crypto.randomToken(24),
      nonce: this.crypto.randomToken(24),
      verifier: this.crypto.randomToken(48),
      next: safeNext(next),
      device: typeof device === 'string' ? device.slice(0, 120) : undefined,
      app,
    };
    const codeChallenge = createHash('sha256').update(flow.verifier).digest('base64url');
    res.cookie(GOOGLE_FLOW_COOKIE, JSON.stringify(flow), this.cookieOptions(10 * 60_000));
    res.redirect(
      HttpStatus.FOUND,
      provider.authorizeUrl({
        state: flow.state,
        nonce: flow.nonce,
        codeChallenge,
        redirectUri: this.redirectUri,
      }),
    );
  }

  @Get('callback')
  @ApiOperation({ summary: 'Google returns here. Signs in, or sends a new member to consent.' })
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Req() req: AppRequest,
    @Res() res: Response,
  ): Promise<void> {
    const web = this.config.webBaseUrl;
    const flow = this.readFlow(req);
    const app = flow?.app;
    const toApp = (returnUrl: string, params: Record<string, string>) =>
      res.redirect(HttpStatus.FOUND, `${returnUrl}?${new URLSearchParams(params).toString()}`);
    const fail = (reason: string) =>
      app
        ? toApp(app.returnUrl, { google: reason })
        : res.redirect(HttpStatus.FOUND, `${web}/sign-in?google=${reason}`);
    res.clearCookie(GOOGLE_FLOW_COOKIE, { path: COOKIE_PATH });
    if (!flow || typeof code !== 'string' || typeof state !== 'string' || state !== flow.state) {
      return fail('failed');
    }

    try {
      const identity = await this.provider().exchange({
        code,
        codeVerifier: flow.verifier,
        redirectUri: this.redirectUri,
        nonce: flow.nonce,
      });
      const outcome = await this.auth.signInWithGoogle(identity, flow.device, requestIdOf(req));
      if (app && (outcome.kind === 'ok' || outcome.kind === 'pending')) {
        const ok = outcome.kind === 'ok';
        const handoff = this.seal({
          kind: ok ? 'session' : 'pending',
          token: ok ? outcome.token : outcome.pendingToken,
          challenge: app.challenge,
          expiresAt: Date.now() + (ok ? HANDOFF_SESSION_MS : HANDOFF_PENDING_MS),
        });
        return toApp(app.returnUrl, { google: ok ? 'ok' : 'pending', handoff });
      }
      switch (outcome.kind) {
        case 'ok':
          deliverSession(req, res, outcome.token, this.config, this.sessions.ttlMs);
          return res.redirect(HttpStatus.FOUND, `${web}${flow.next}`);
        case 'pending':
          res.cookie(GOOGLE_PENDING_COOKIE, outcome.pendingToken, this.cookieOptions(15 * 60_000));
          return res.redirect(
            HttpStatus.FOUND,
            `${web}/sign-in/google?next=${encodeURIComponent(flow.next)}`,
          );
        case 'unavailable':
          return fail('unavailable');
        case 'conflict':
          return fail('conflict');
        case 'no_email':
          return fail('failed');
      }
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Google sign-in failed');
      return fail('failed');
    }
  }

  @Get('pending')
  @ApiOperation({ summary: 'The masked email of a new Google sign-in waiting for consent.' })
  async pending(@Req() req: AppRequest): Promise<PendingGoogleSignInView> {
    const view = await this.auth.pendingGoogle(this.pendingToken(req));
    if (!view) throw expired();
    return view;
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Creates the account after the person confirms 18+ and the Terms.' })
  async complete(
    @Body() dto: CompleteGoogleSignInDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const result = await this.auth.completeGoogleSignIn(
      this.pendingToken(req),
      dto,
      requestIdOf(req),
    );
    res.clearCookie(GOOGLE_PENDING_COOKIE, { path: COOKIE_PATH });
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  // ─── Native app handoff ───────────────────────────────────────────────────

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('native/exchange')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Member app: swap a sealed handoff plus its verifier for a session (a token for the phone, the cookie on the web).',
  })
  exchange(
    @Body() dto: GoogleHandoffDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): { sessionToken?: string } {
    return deliverSession(req, res, this.open(dto, 'session'), this.config, this.sessions.ttlMs);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('native/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Member app: create the account after consent; returns a session.' })
  async completeNative(
    @Body() dto: CompleteNativeGoogleDto,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SignInResponse> {
    const pendingToken = this.open(dto, 'pending');
    const result = await this.auth.completeGoogleSignIn(pendingToken, dto, requestIdOf(req));
    const delivered = deliverSession(req, res, result.token, this.config, this.sessions.ttlMs);
    return { user: result.me, isNewAccount: result.isNewAccount, ...delivered };
  }

  private seal(h: Handoff): string {
    return this.crypto.encrypt(JSON.stringify(h));
  }

  private open(dto: GoogleHandoffDto, kind: Handoff['kind']): string {
    let h: Handoff;
    try {
      h = JSON.parse(this.crypto.decrypt(dto.handoff)) as Handoff;
    } catch {
      throw expired();
    }
    const proof = createHash('sha256').update(dto.verifier).digest('base64url');
    if (h.kind !== kind || h.expiresAt <= Date.now() || proof !== h.challenge) throw expired();
    return h.token;
  }

  private readFlow(req: AppRequest): Flow | null {
    const raw = (req.cookies as Record<string, string | undefined> | undefined)?.[
      GOOGLE_FLOW_COOKIE
    ];
    if (!raw || raw.length > 1000) return null;
    try {
      const f = JSON.parse(raw) as Partial<Flow>;
      if (!f.state || !f.nonce || !f.verifier) return null;
      return {
        state: f.state,
        nonce: f.nonce,
        verifier: f.verifier,
        next: safeNext(f.next),
        device: typeof f.device === 'string' ? f.device : undefined,
        app:
          f.app && typeof f.app.returnUrl === 'string' && typeof f.app.challenge === 'string'
            ? { returnUrl: f.app.returnUrl, challenge: f.app.challenge }
            : undefined,
      };
    } catch {
      return null;
    }
  }

  private pendingToken(req: AppRequest): string | undefined {
    return (req.cookies as Record<string, string | undefined> | undefined)?.[GOOGLE_PENDING_COOKIE];
  }
}
