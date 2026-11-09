// Deterministic, non-secret test configuration. Never reuse these values elsewhere.
const fixed = (seed: string) => Buffer.alloc(32, seed).toString('base64');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://alarina:alarina_local_only@localhost:5433/alarina_test?schema=public';
process.env.LOG_LEVEL = 'silent';
process.env.WEB_ORIGINS = 'http://localhost:3000';
process.env.DISABLE_IP_THROTTLE = 'true';
process.env.LOOKUP_HMAC_SECRET = fixed('l');
process.env.OTP_HMAC_SECRET = fixed('o');
process.env.FIELD_ENCRYPTION_KEY = fixed('f');
// Maximum allowed length (20) so column-width regressions are caught.
process.env.TERMS_VERSION = 'terms-ver-2026-11-01';
process.env.PRIVACY_POLICY_VERSION = 'privacy-v-2026-11-01';
process.env.SMS_PROVIDER = 'mock';
process.env.OTP_RESEND_SECONDS = '0';
process.env.OTP_MAX_PER_HOUR = '5';
process.env.OTP_MAX_ATTEMPTS = '5';
