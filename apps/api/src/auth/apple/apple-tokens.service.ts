import { Inject, Injectable, Logger } from '@nestjs/common';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../config/env';
import { CryptoService } from '../../crypto/crypto.service';
import { PrismaService } from '../../prisma/prisma.service';

const APPLE = 'https://appleid.apple.com';
const TIMEOUT_MS = 8000;

/**
 * Sign in with Apple tokens, kept only so they can be revoked (App Store guideline 5.1.1(v)):
 * deleting an account also revokes the person's Sign in with Apple authorisation for MyAlárinà.
 * At sign-in the app's one-time authorisation code is exchanged for a refresh token, stored
 * encrypted against the hashed Apple account id; it's never used for anything else. Without
 * APPLE_TEAM_ID / APPLE_KEY_ID / APPLE_PRIVATE_KEY this does nothing. A failure never blocks
 * signing in or deleting; it's logged without any token.
 */
@Injectable()
export class AppleTokensService {
  private readonly log = new Logger('AppleTokens');
  private key: KeyObject | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  get enabled(): boolean {
    const a = this.config.apple;
    return a.mode === 'apple' && !!a.teamId && !!a.keyId && !!a.privateKey;
  }

  private get clientId(): string {
    return this.config.apple.audiences.find((x) => x !== 'host.exp.Exponent') ?? 'ng.alarina.app';
  }

  /** The short-lived client secret Apple asks for: an ES256 JWT signed with our key. */
  private clientSecret(): string {
    const a = this.config.apple;
    this.key ??= createPrivateKey(a.privateKey!.replace(/\n/g, '\n'));
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const data = `${b64({ alg: 'ES256', kid: a.keyId })}.${b64({ iss: a.teamId, iat: now, exp: now + 300, aud: APPLE, sub: this.clientId })}`;
    const sig = sign('sha256', Buffer.from(data), { key: this.key, dsaEncoding: 'ieee-p1363' });
    return `${data}.${sig.toString('base64url')}`;
  }

  private async post(path: string, form: Record<string, string>): Promise<Response> {
    return fetch(`${APPLE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.clientId, client_secret: this.clientSecret(), ...form }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  /** After a successful Apple sign-in: keep a refresh token for this Apple account. */
  async store(subHash: string, authorizationCode: string): Promise<void> {
    if (!this.enabled) return;
    try {
      const res = await this.post('/auth/token', { code: authorizationCode, grant_type: 'authorization_code' });
      if (!res.ok) return this.log.warn(`Apple token exchange failed (${res.status})`);
      const body = (await res.json()) as { refresh_token?: string };
      if (!body.refresh_token) return;
      const refreshEncrypted = this.crypto.encrypt(body.refresh_token);
      await this.prisma.appleToken.upsert({ where: { subHash }, create: { subHash, refreshEncrypted }, update: { refreshEncrypted } });
    } catch (e) {
      this.log.warn(`Apple token exchange failed: ${(e as Error).name}`);
    }
  }

  /** On account deletion: revoke the authorisation and forget the token. */
  async revoke(subHash: string | null): Promise<void> {
    if (!subHash) return;
    const row = await this.prisma.appleToken.findUnique({ where: { subHash } });
    if (!row) return;
    if (this.enabled) {
      try {
        const res = await this.post('/auth/revoke', { token: this.crypto.decrypt(row.refreshEncrypted), token_type_hint: 'refresh_token' });
        if (!res.ok) this.log.warn(`Apple token revoke failed (${res.status})`);
      } catch (e) {
        this.log.warn(`Apple token revoke failed: ${(e as Error).name}`);
      }
    }
    await this.prisma.appleToken.deleteMany({ where: { subHash } });
  }
}
