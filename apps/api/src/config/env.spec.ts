import { randomBytes } from 'node:crypto';
import { loadConfig } from './env';

const key = () => randomBytes(32).toString('base64');
const valid = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  LOOKUP_HMAC_SECRET: key(),
  OTP_HMAC_SECRET: key(),
  FIELD_ENCRYPTION_KEY: key(),
  TERMS_VERSION: 'v1',
  PRIVACY_POLICY_VERSION: 'v1',
};

describe('loadConfig', () => {
  it('accepts a valid development environment', () => {
    const c = loadConfig(valid);
    expect(c.sms.provider).toBe('none');
    expect(c.sms.enabled).toBe(false);
    expect(c.policy.combined).toBe('terms=v1;privacy=v1');
  });

  it('allows SMS to be switched off in production (ADR 0024)', () => {
    expect(() =>
      loadConfig({ ...valid, NODE_ENV: 'production', SMS_PROVIDER: 'none' }),
    ).not.toThrow(/SMS/);
  });

  it('refuses the mock SMS provider in production', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', SMS_PROVIDER: 'mock' })).toThrow(
      /mock SMS provider/,
    );
  });

  it('refuses the mock identity-verification provider in staging', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'staging' })).toThrow(
      /mock identity-verification provider/,
    );
  });

  it('needs encrypted database and Redis connections once deployed', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production' })).toThrow(/DATABASE_URL must be encrypted/);
    expect(() => loadConfig({ ...valid, NODE_ENV: 'staging' })).toThrow(/REDIS_URL must be encrypted/);
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', DATABASE_URL: `${valid.DATABASE_URL}?sslmode=prefer` })).toThrow(/DATABASE_URL must be encrypted/);
    let message = '';
    try {
      loadConfig({ ...valid, NODE_ENV: 'production', DATABASE_URL: `${valid.DATABASE_URL}?sslmode=verify-full`, REDIS_URL: 'rediss://redis.internal:6380' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toMatch(/must be encrypted/);
    // Railway's private network is WireGuard-encrypted: plain connections there are fine.
    message = '';
    try {
      loadConfig({ ...valid, NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@postgres.railway.internal:5432/railway', REDIS_URL: 'redis://default:p@redis.railway.internal:6379' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toMatch(/must be encrypted/);
    // A public address without TLS still isn't.
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@roundhouse.proxy.rlwy.net:5432/railway' })).toThrow(/DATABASE_URL must be encrypted/);
    // A developer's machine stays plain.
    expect(() => loadConfig(valid)).not.toThrow();
  });

  it('needs ID verification once deployed, and refuses turning it off in production', () => {
    expect(loadConfig(valid).verification.required).toBe(false);
    const prod = { ...valid, NODE_ENV: 'production', DATABASE_URL: `${valid.DATABASE_URL}?sslmode=require`, REDIS_URL: 'rediss://r:6380' };
    expect(() => loadConfig({ ...prod, REQUIRE_ID_VERIFICATION: 'false' })).toThrow(/REQUIRE_ID_VERIFICATION on/);
    let message = '';
    try {
      loadConfig(prod);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toMatch(/REQUIRE_ID_VERIFICATION/);
  });

  it('refuses weak secrets', () => {
    expect(() => loadConfig({ ...valid, OTP_HMAC_SECRET: 'short' })).toThrow(/OTP_HMAC_SECRET/);
  });

  it('refuses disabling IP throttling outside tests', () => {
    expect(() => loadConfig({ ...valid, DISABLE_IP_THROTTLE: 'true' })).toThrow(/throttling/);
    expect(() =>
      loadConfig({ ...valid, NODE_ENV: 'test', DISABLE_IP_THROTTLE: 'true' }),
    ).not.toThrow();
  });

  it('does not echo secret values in error messages', () => {
    const secret = 'c2hvcnQ=';
    try {
      loadConfig({ ...valid, OTP_HMAC_SECRET: secret });
      fail('expected throw');
    } catch (e) {
      expect((e as Error).message).not.toContain(secret);
    }
  });
});
