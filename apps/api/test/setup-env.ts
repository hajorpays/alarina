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
// Tests never send real email, whatever the developer's .env says.
process.env.EMAIL_PROVIDER = 'mock';
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']) delete process.env[k];
process.env.PUSH_PROVIDER = 'mock';
process.env.GOOGLE_SIGN_IN = 'mock';
process.env.APPLE_SIGN_IN = 'mock';
process.env.OTP_RESEND_SECONDS = '0';
process.env.OTP_MAX_PER_HOUR = '5';
process.env.OTP_MAX_ATTEMPTS = '5';
process.env.RUN_WORKERS = 'false'; // tests call job processors directly
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379';
process.env.WEB_BASE_URL = 'https://app.alarina.test';
process.env.REQUIRE_PHOTO = 'false'; // most suites onboard without photos; open-pool tests turn it on
process.env.PLATFORM_PROPOSALS = 'true'; // the old platform-proposal tests still cover the engine
process.env.REQUIRE_ID_VERIFICATION = 'true'; // ADR 0007 behaviour; circles tests turn it off (ADR 0031)
process.env.REQUIRE_ID_FOR_MESSAGING = 'false'; // ADR 0046; its own test turns it on
process.env.OPEN_NEEDS_VOUCH = 'false'; // most open-pool suites opt in directly; its own test turns it on
process.env.VOUCHED_LAUNCH = 'false'; // ADR 0064; its own suite turns it on
process.env.RECOMMENDER_APPROVAL = 'false'; // ADR 0064: most suites start circles freely; its own suite turns it on
process.env.PHOTO_SCREENING = 'off'; // ADR 0058: no model in tests; its own test sets a classifier
process.env.FACE_CHECK = 'off'; // ADR 0074: no model in tests; its own test sets a detector
process.env.MATCHING_ALLOWED_PAIRINGS = ''; // ADR 0002: none until legal sign-off; specs opt in. Never read from a local .env.
process.env.SIGN_IN_ALERTS = 'false'; // email counts in specs stay exact; the alert has its own check
process.env.SYSTEM_MONITOR = 'off'; // ADR 0076: no background probes in specs; its own spec drives checks directly
