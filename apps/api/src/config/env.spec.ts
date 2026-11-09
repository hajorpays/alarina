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
    expect(c.sms.provider).toBe('mock');
    expect(c.policy.combined).toBe('terms=v1;privacy=v1');
  });

  it('refuses the mock SMS provider in production', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production', SMS_PROVIDER: 'mock' })).toThrow(
      /mock SMS provider/,
    );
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
