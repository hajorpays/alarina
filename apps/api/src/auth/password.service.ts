import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

/**
 * Password hashing (ADR 0029). @node-rs/argon2 defaults to argon2id with 19 MiB memory, 2
 * passes and 1 lane: the OWASP-recommended minimum. Each hash embeds its own random salt.
 */
@Injectable()
export class PasswordService {
  /**
   * Verified against when there is no account or no password, so a wrong email takes as long as
   * a wrong password and response times don't reveal which addresses have accounts.
   */
  private readonly dummy = hash(randomBytes(24).toString('base64url'));

  hash(password: string): Promise<string> {
    return hash(password);
  }

  /** True only for a real stored hash that matches. Never throws. */
  async verify(stored: string | null | undefined, password: string): Promise<boolean> {
    try {
      const ok = await verify(stored ?? (await this.dummy), password);
      return Boolean(stored) && ok;
    } catch {
      return false;
    }
  }
}
