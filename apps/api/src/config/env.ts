import { z } from 'zod';
import {
  DEFAULT_MATCH_WEIGHTS,
  MATCH_DIMENSIONS,
  normalizeEmail,
  parseAllowedPairings,
  type GenderPairing,
  type MatchWeights,
} from '@alarina/shared';

const base64Key = (name: string) =>
  z
    .string({ error: (iss) => (iss.input === undefined ? `${name} is required` : undefined) })
    .refine((v) => Buffer.from(v, 'base64').length >= 32, {
      message: `${name} must be at least 32 random bytes, base64-encoded`,
    });

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

/**
 * Railway's private network (service.railway.internal) is a WireGuard mesh: traffic between
 * services is encrypted by the network itself, so plain connections there are still encrypted in
 * transit. Railway's Redis has no TLS, and its Postgres certificate names localhost (so a full
 * hostname check fails on the private address), which is why this counts as encrypted.
 */
const onEncryptedPrivateNetwork = (host: string) => /\.railway\.internal$/i.test(host);

/** Postgres modes that encrypt the connection (`prefer` and `allow` can silently fall back). */
const TLS_SSLMODES = new Set(['require', 'verify-ca', 'verify-full']);

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.string().url(),
    WEB_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
      // Exact http(s) origins only: never "*" or "null" (sandboxed frames and file pages send
      // Origin: null, so allowing it would let any of them through CORS and the CSRF check).
      .refine((list) => list.every((o) => /^https?:\/\/[^/\s*]+$/.test(o)), {
        message: 'WEB_ORIGINS must be exact origins like https://alarina.ng (no "*", "null" or paths)',
      }),
    TRUST_PROXY: bool,
    DISABLE_IP_THROTTLE: bool,

    LOOKUP_HMAC_SECRET: base64Key('LOOKUP_HMAC_SECRET'),
    OTP_HMAC_SECRET: base64Key('OTP_HMAC_SECRET'),
    FIELD_ENCRYPTION_KEY: base64Key('FIELD_ENCRYPTION_KEY').refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      { message: 'FIELD_ENCRYPTION_KEY must be exactly 32 bytes (AES-256)' },
    ),
    // Key rotation (ADR 0050): extra named keys "id:base64key,id2:base64key" and the one new data is
    // written with. Unset = FIELD_ENCRYPTION_KEY only, as before. Old keys stay listed until
    // `rotate-field-keys` has re-encrypted everything.
    FIELD_ENCRYPTION_KEYS: z
      .string()
      .optional()
      .transform((v, ctx) => {
        const ring = new Map<string, string>();
        for (const part of (v ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
          const [id, key] = part.split(':');
          if (!id || !key || !/^[a-z0-9]{1,16}$/.test(id) || id === 'v1' || Buffer.from(key, 'base64').length !== 32) {
            ctx.addIssue({ code: 'custom', message: 'FIELD_ENCRYPTION_KEYS entries must be "id:<32 bytes base64>" with a lowercase id other than v1' });
            return z.NEVER;
          }
          ring.set(id, key);
        }
        return ring;
      }),
    FIELD_ENCRYPTION_KEY_ID: z.string().regex(/^[a-z0-9]{1,16}$/).optional(),

    TERMS_VERSION: z.string().min(1).max(20),
    PRIVACY_POLICY_VERSION: z.string().min(1).max(20),

    /**
     * `none` = SMS switched off (ADR 0024): phone sign-in, phone invitations and SMS nudges are
     * refused and hidden in the app. `mock` = development outbox only.
     */
    SMS_PROVIDER: z.enum(['none', 'mock']).default('none'),

    /**
     * All email (ADR 0022). `brevo` sends through Brevo's SMTP relay and needs the SMTP login
     * (Brevo › SMTP & API › SMTP) and a sender address verified in Brevo.
     */
    EMAIL_PROVIDER: z.enum(['mock', 'brevo', 'brevo-api']).default('mock'),
    /**
     * `brevo-api`: the same Brevo account over its web API (HTTPS), for hosts that block outgoing
     * SMTP (Railway's Hobby plan). Needs BREVO_API_KEY (Brevo › SMTP & API › API Keys). The API
     * can't embed the logo, so it is left out unless EMAIL_LOGO_URL names a public https image.
     */
    BREVO_API_KEY: z.string().min(20).optional(),
    EMAIL_LOGO_URL: z.string().url().startsWith('https://').optional(),
    SMTP_HOST: z.string().min(1).default('smtp-relay.brevo.com'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(8).optional(),
    EMAIL_FROM_ADDRESS: z.string().email().optional(),
    EMAIL_FROM_NAME: z.string().min(1).max(60).default('MyAlárinà'),

    /**
     * Push nudges to the native app (ADR 0026). `none` = off (default), `mock` = development
     * outbox, `expo` = Expo's push service. EXPO_ACCESS_TOKEN is needed once "enhanced push
     * security" is on for the Expo project.
     */
    PUSH_PROVIDER: z.enum(['none', 'mock', 'expo']).default('none'),
    EXPO_ACCESS_TOKEN: z.string().min(20).optional(),

    /**
     * "Continue with Google" (ADR 0029). `off` (default) hides it, `mock` is a development
     * stand-in that never contacts Google, `google` needs GOOGLE_CLIENT_ID/SECRET.
     */
    GOOGLE_SIGN_IN: z.enum(['off', 'mock', 'google']).default('off'),
    GOOGLE_CLIENT_ID: z.string().min(10).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(10).optional(),
    /**
     * Sign in with Apple (ADR 0035). `off` (default) hides it, `mock` is a test stand-in that never
     * contacts Apple, `apple` checks real identity tokens. APPLE_AUDIENCES lists the app's bundle
     * id(s); add `host.exp.Exponent` only in development to try it in Expo Go.
     */
    APPLE_SIGN_IN: z.enum(['off', 'mock', 'apple']).default('off'),
    APPLE_AUDIENCES: z.string().default('ng.alarina.app'),
    /**
     * App Store guideline 5.1.1(v): to revoke Sign in with Apple when an account is deleted. From
     * Apple Developer → Keys (a key with Sign in with Apple): its Key ID and .p8 contents.
     */
    APPLE_TEAM_ID: z.string().regex(/^[A-Z0-9]{10}$/).optional(),
    APPLE_KEY_ID: z.string().regex(/^[A-Z0-9]{10}$/).optional(),
    APPLE_PRIVATE_KEY: z.string().min(100).optional(),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    // The phone app stays signed in while it's used (ADR 0051): signed out only after this long unused.
    APP_SESSION_IDLE_DAYS: z.coerce.number().int().min(7).max(730).default(180),
    // Staff accounts (any admin role) get much shorter sessions: privileged access shouldn't linger.
    STAFF_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    STAFF_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(480).default(60),
    // Email "New sign-in to your account" when an existing account signs in again.
    SIGN_IN_ALERTS: z.enum(['true', 'false']).default('true'),
    // The team's inbox for "New recommender application" (ADR 0064). Unset: no alert.
    TEAM_ALERT_EMAIL: z.preprocess((v) => (v === '' ? undefined : v), z.string().email().optional()),
    // The admin dashboard's address, for links in team alerts.
    ADMIN_WEB_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
    // Staff second factor (authenticator app). Unset = required everywhere except development and tests.
    STAFF_2FA_REQUIRED: z.enum(['true', 'false']).optional(),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    OTP_MAX_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
    // Codes one address can be sent in 24 hours, whatever they're for (sign-in, guest, invitation).
    OTP_MAX_PER_DAY: z.coerce.number().int().min(1).max(100).default(15),
    /**
     * App Store review only: this one address gets APP_REVIEW_CODE instead of an emailed code, so
     * Apple's reviewers can sign in. Expiry and wrong-code attempts still apply; the send limits don't, so reviewers are never locked out.
     * Set both, or neither; clear them once the app is approved.
     */
    APP_REVIEW_EMAIL: z.string().email().optional(),
    APP_REVIEW_CODE: z.string().regex(/^\d{6}$/, 'Six digits').optional(),

    /** Public web origin used to build invitation links. */
    WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
    REDIS_URL: z.string().url().default('redis://localhost:6379'),
    /** Run BullMQ workers in this process (ADR 0012). */
    RUN_WORKERS: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),

    // Nomination & invitation limits (ADR 0009 defaults)
    INVITATION_TTL_DAYS: z.coerce.number().int().min(1).max(60).default(14),
    INVITATION_RESEND_AFTER_DAYS: z.coerce.number().min(0).max(30).default(3),
    INVITATION_MAX_SENDS: z.coerce.number().int().min(1).max(5).default(2),
    NOMINATIONS_PER_DAY: z.coerce.number().int().min(1).max(100).default(5),
    NOMINATIONS_PER_MONTH: z.coerce.number().int().min(1).max(500).default(20),
    CONTACT_INVITES_PER_90_DAYS: z.coerce.number().int().min(1).max(20).default(3),
    DECLINE_COOLDOWN_DAYS: z.coerce.number().int().min(0).max(730).default(180),
    NOMINEE_REDACT_AFTER_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    NOMINATION_DELETE_AFTER_DAYS: z.coerce.number().int().min(30).max(730).default(180),

    /**
     * Permitted (gender:seekingGender) pairings, e.g. `WOMAN:MAN,MAN:WOMAN` (ADR 0002). Empty until
     * the product owner decides after Nigerian legal advice: the step is then not offered at all.
     */
    MATCHING_ALLOWED_PAIRINGS: z
      .string()
      .default('')
      .transform((v, ctx) => {
        const parsed = parseAllowedPairings(v);
        if (parsed === null) {
          ctx.addIssue({
            code: 'custom',
            message: 'must be a comma-separated list of GENDER:GENDER pairs (WOMAN, MAN)',
          });
          return z.NEVER;
        }
        return parsed;
      }),
    TRUST_INVITE_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    POOL_MAX_PAUSE_DAYS: z.coerce.number().int().min(1).max(365).default(90),

    // Identity verification (ADRs 0007, 0008, 0014)
    VERIFICATION_PROVIDER: z.enum(['mock', 'dojah']).default('mock'),
    /** ADR 0047: Dojah keys (Dashboard → Developers). `sandbox` never charges; `live` draws on the wallet. */
    DOJAH_ENV: z.enum(['sandbox', 'live']).default('sandbox'),
    DOJAH_APP_ID: z.string().min(1).optional(),
    DOJAH_PUBLIC_KEY: z.string().min(1).optional(),
    DOJAH_SECRET_KEY: z.string().min(1).optional(),
    DOJAH_WIDGET_ID: z.string().min(1).optional(),
    DOJAH_WEBHOOK_SECRET: z.string().min(1).optional(),
    VERIFICATION_VALID_DAYS: z.coerce.number().int().min(30).max(1825).default(730),
    VERIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    VERIFICATION_ATTEMPT_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    VERIFICATION_PENDING_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    /** ADR 0031: ID verification is optional for now. `true` restores ADR 0007's requirement. */
    /**
     * A verified ID before anyone is seen or matched. Unset: on in staging and production, off on a
     * developer's machine. Production refuses false (one person, one account: a ban sticks).
     */
    REQUIRE_ID_VERIFICATION: z.enum(['true', 'false']).optional(),
    /** ADR 0046: a verified ID before sending in a dating chat (friend and check-in chats are exempt). */
    REQUIRE_ID_FOR_MESSAGING: z.enum(['true', 'false']).default('true'),
    // ADR 0034: a photo is needed to finish setup.
    REQUIRE_PHOTO: z.enum(['true', 'false']).default('true'),
    /** "Be open" needs a circle or a friend's recommendation first (strangers don't meet strangers). */
    OPEN_NEEDS_VOUCH: z.enum(['true', 'false']).default('true'),
    /**
     * ADR 0064: launch before ID checks. A vouch from an approved recommender (a place in their
     * circle, or their accepted recommendation) is what lets someone be seen, browse, be open and
     * chat; the ID checks are off. Turns on RECOMMENDER_APPROVAL and OPEN_NEEDS_VOUCH. Production
     * may run this way on purpose; it may never run with neither a vouch nor an ID check.
     */
    VOUCHED_LAUNCH: z.enum(['true', 'false']).default('false'),
    /** ADR 0064: the team approves who may run circles and recommend friends. */
    RECOMMENDER_APPROVAL: z.enum(['true', 'false']).default('true'),
    /** ADR 0064: days before someone who wasn't approved may apply again. */
    RECOMMENDER_REAPPLY_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    /**
     * ADR 0065: MyAlárinà Plus. Off = nobody is asked to pay and there is no trial; everyone has
     * the free tier (PLUS_FOR_EVERYONE gives everyone Plus, for testing and the pilot).
     */
    PAYWALL_ENABLED: z.enum(['true', 'false']).default('false'),
    PLUS_FOR_EVERYONE: z.enum(['true', 'false']).default('false'),
    /** Days of the one-time trial, from the first Discover visit after being vouched. */
    PLUS_TRIAL_DAYS: z.coerce.number().int().min(0).max(60).default(7),
    /** Days of free Plus for pilot members when the paywall is first switched on. */
    FOUNDING_PLUS_DAYS: z.coerce.number().int().min(0).max(365).default(90),
    /** ADR 0072: everyone who joined before this date (UTC) has the Founding member badge. */
    FOUNDING_MEMBER_UNTIL: z.coerce.date().default(new Date('2027-07-01T00:00:00Z')),
    /** ADR 0066: bring a friend, both get REFERRAL_REWARD_DAYS of Plus. Off by default. */
    REFERRALS_ENABLED: z.enum(['true', 'false']).default('false'),
    REFERRAL_REWARD_DAYS: z.coerce.number().int().min(1).max(30).default(2),
    REFERRAL_REWARDS_PER_YEAR: z.coerce.number().int().min(0).max(52).default(8),
    /** ADR 0071: extra Interested each side gets when a friend joins with your link (0 turns it off). */
    INVITE_BONUS_INTERESTS: z.coerce.number().int().min(0).max(50).default(5),
    /** ADR 0071: friends a week who earn the person who brought them a bonus. */
    INVITE_BONUS_FRIENDS_PER_WEEK: z.coerce.number().int().min(0).max(20).default(4),
    /** Plus's fair-use ceiling on Interested a day (free stays at INTERESTS_PER_DAY). */
    PLUS_INTERESTS_PER_DAY: z.coerce.number().int().min(1).max(1000).default(100),
    /** Plus: days before visiting the same circle again (free waits 30, ADR 0065 §2.7). */
    PLUS_VISIT_AGAIN_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    /** Plus: days a visitor pass lasts when granted to a Plus member (free: 24 hours). */
    PLUS_VISITOR_PASS_DAYS: z.coerce.number().int().min(1).max(7).default(3),
    /** Prices in kobo, "weekly:150000,monthly:450000,quarterly:1000000". Shown on the web; stores set their own. */
    PLUS_PRICES: z
      .string()
      .regex(/^(weekly|monthly|quarterly):\d+(,(weekly|monthly|quarterly):\d+)*$/)
      .default('weekly:150000,monthly:450000,quarterly:1000000'),
    /** Web purchases: mock (dev and tests only) or paystack. */
    PAYMENT_PROVIDER: z.enum(['mock', 'paystack']).default('mock'),
    PAYSTACK_SECRET_KEY: z.string().min(10).optional(),
    /** Shared secret RevenueCat sends in the Authorization header of its webhooks. */
    REVENUECAT_WEBHOOK_SECRET: z.string().min(16).optional(),
    // ADR 0034: the engine no longer sends anonymous "someone may be right for you" proposals; it
    // orders open singles in Discover instead. Kept behind a switch for its tests.
    PLATFORM_PROPOSALS: z.enum(['true', 'false']).default('false'),

    // Circles (ADR 0031)
    CIRCLE_PASS_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    INTERESTS_PER_DAY: z.coerce.number().int().min(1).max(100).default(10),
    INTEREST_TTL_DAYS: z.coerce.number().int().min(1).max(60).default(14),
    SPOTLIGHT_MAX: z.coerce.number().int().min(1).max(50).default(10),

    // Matching & introductions (CLAUDE.md §6.8–6.10, ADRs 0005, 0015)
    MATCH_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.55),
    /** e.g. `intentions=0.25,values=0.25,lifestyle=0.2,age=0.15,geography=0.1,interests=0.05` */
    MATCH_WEIGHTS: z
      .string()
      .default('')
      .transform((v, ctx) => {
        if (!v.trim()) return DEFAULT_MATCH_WEIGHTS;
        const w: Partial<MatchWeights> = {};
        for (const part of v.split(',')) {
          const [k, n] = part.split('=').map((x) => x.trim());
          const num = Number(n);
          if (!(MATCH_DIMENSIONS as readonly string[]).includes(k ?? '') || !(num >= 0)) {
            ctx.addIssue({ code: 'custom', message: `invalid weight "${part}"` });
            return z.NEVER;
          }
          w[k as keyof MatchWeights] = num;
        }
        return { ...DEFAULT_MATCH_WEIGHTS, ...w };
      }),
    MATCHING_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(1440).default(360),
    INTRODUCTION_RESPONSE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    INTRODUCTION_QUEUE_DAYS: z.coerce.number().int().min(1).max(120).default(30),
    MAX_OPEN_INTRODUCTIONS: z.coerce.number().int().min(1).max(10).default(3),
    SUGGESTIONS_PER_DAY: z.coerce.number().int().min(1).max(50).default(5),
    REFERRAL_TTL_DAYS: z.coerce.number().int().min(1).max(60).default(14),

    // Communication, safety & privacy (CLAUDE.md §6.11, §11; ADRs 0010, 0016)
    MESSAGES_PER_CONVERSATION_PER_DAY: z.coerce.number().int().min(10).max(5000).default(300),
    /** ADR 0058: our own on-server photo check (chat photos blurred, profile photos refused). */
    PHOTO_SCREENING: z.enum(['on', 'off']).default('on'),
    /** ADR 0074: our own on-server face check (the main photo shows one clear face). */
    FACE_CHECK: z.enum(['on', 'off']).default('on'),
    /** ADR 0076: the API checks its own database, Redis, workers and email every minute and records downtime. */
    SYSTEM_MONITOR: z.enum(['on', 'off']).default('on'),
    /** ADR 0076: read-only Sentry token (scopes event:read, project:read, org:read) for the admin System page. */
    SENTRY_API_TOKEN: z.string().min(20).optional(),
    SENTRY_ORG: z.string().regex(/^[a-z0-9-]+$/).optional(),
    SENTRY_PROJECTS: z.string().default('myalarina-api,myalarina-mobile'),
    SENTRY_API_URL: z.string().url().default('https://de.sentry.io'),
    /** ADR 0076: PostHog personal API key (read-only, project query) and project id, to show that usage data arrives. */
    POSTHOG_PERSONAL_API_KEY: z.string().min(20).optional(),
    POSTHOG_PROJECT_ID: z.string().regex(/^\d+$/).optional(),
    POSTHOG_API_HOST: z.string().url().default('https://eu.posthog.com'),
    CLOSED_CONVERSATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(730).default(90),
    REPORT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),
    /** ADR 0053: closed help requests are deleted this many days after closing. */
    HELP_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(180),
    /** Safe First Date (ADR 0078): "Home safe?" this many hours after the start. */
    SAFE_DATE_CHECKIN_HOURS: z.coerce.number().min(1).max(12).default(3),
    /** Asked again this long after the first ask with no answer. */
    SAFE_DATE_GRACE_MINUTES: z.coerce.number().int().min(5).max(180).default(45),
    /** The safety friend is nudged this long after the second ask. */
    SAFE_DATE_FRIEND_AFTER_MINUTES: z.coerce.number().int().min(5).max(180).default(15),
    REPORTS_PER_DAY: z.coerce.number().int().min(1).max(50).default(5),
    ACCOUNT_TOMBSTONE_DAYS: z.coerce.number().int().min(30).max(3650).default(365),
    PRIVACY_DETAILS_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(90),
    REAUTH_MINUTES: z.coerce.number().int().min(5).max(240).default(30),

    // Real-time conversation signals (ADR 0017)
    /** Share signals across API instances through Redis. Defaults to on in staging/production. */
    REALTIME_REDIS_ADAPTER: z.enum(['true', 'false']).optional(),
    REALTIME_TICKET_SECONDS: z.coerce.number().int().min(5).max(120).default(30),
    REALTIME_RECHECK_SECONDS: z.coerce.number().int().min(5).max(600).default(60),

    // Monitoring (ADR 0018)
    /** Bearer token for GET /api/v1/health/metrics. Unset = the endpoint returns 404. */
    METRICS_TOKEN: z.string().min(32).optional(),

    // Out-of-app nudges (ADR 0019)
    /** Wait before nudging about a new message, so a reply read in the app needs no text. */
    NOTIFY_MESSAGE_DELAY_MINUTES: z.coerce.number().int().min(1).max(240).default(10),
    /** Wait before other nudges, so events close together become one text. */
    NOTIFY_DELAY_MINUTES: z.coerce.number().int().min(0).max(240).default(5),
    /** At most one text per person in this many minutes. */
    NOTIFY_MIN_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(1440).default(120),
    /** At most this many texts per person per Lagos day. */
    NOTIFY_DAILY_MAX: z.coerce.number().int().min(1).max(10).default(3),
    NOTIFY_QUIET_START_HOUR: z.coerce.number().int().min(0).max(23).default(22),
    NOTIFY_QUIET_END_HOUR: z.coerce.number().int().min(0).max(23).default(7),
    NOTIFY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    NOTIFY_RETENTION_DAYS: z.coerce.number().int().min(7).max(365).default(90),
  })
  .superRefine((env, ctx) => {
    if (env.FIELD_ENCRYPTION_KEY_ID && env.FIELD_ENCRYPTION_KEY_ID !== 'v1' && !env.FIELD_ENCRYPTION_KEYS.has(env.FIELD_ENCRYPTION_KEY_ID)) {
      ctx.addIssue({ code: 'custom', path: ['FIELD_ENCRYPTION_KEY_ID'], message: 'FIELD_ENCRYPTION_KEY_ID must name a key in FIELD_ENCRYPTION_KEYS' });
    }
    const deployed = env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
    if (env.NODE_ENV === 'production' && env.REQUIRE_ID_VERIFICATION === 'false' && env.VOUCHED_LAUNCH !== 'true') {
      ctx.addIssue({ code: 'custom', path: ['REQUIRE_ID_VERIFICATION'], message: 'Production needs REQUIRE_ID_VERIFICATION on (or VOUCHED_LAUNCH=true, ADR 0064): everyone is verified or vouched for before they can be seen.' });
    }
    if (env.PAYMENT_PROVIDER === 'mock' && env.PAYWALL_ENABLED === 'true' && (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging')) {
      ctx.addIssue({ code: 'custom', path: ['PAYMENT_PROVIDER'], message: 'The mock payment provider would hand out Plus for free: set PAYMENT_PROVIDER=paystack before PAYWALL_ENABLED.' });
    }
    if (env.PAYMENT_PROVIDER === 'paystack' && !env.PAYSTACK_SECRET_KEY) {
      ctx.addIssue({ code: 'custom', path: ['PAYSTACK_SECRET_KEY'], message: 'PAYMENT_PROVIDER=paystack needs PAYSTACK_SECRET_KEY.' });
    }
    if (env.VOUCHED_LAUNCH === 'true' && env.REQUIRE_ID_VERIFICATION === 'true') {
      ctx.addIssue({ code: 'custom', path: ['VOUCHED_LAUNCH'], message: 'VOUCHED_LAUNCH replaces the ID check: leave REQUIRE_ID_VERIFICATION unset, or turn VOUCHED_LAUNCH off.' });
    }
    // Encryption in transit inside our own network too: the database and Redis carry personal
    // data (and Redis the realtime signals), so a deployed API never talks to them in plain text.
    // Either TLS, or Railway's private network (*.railway.internal), which runs over WireGuard.
    const db = new URL(env.DATABASE_URL);
    if (deployed && !TLS_SSLMODES.has(db.searchParams.get('sslmode') ?? '') && !onEncryptedPrivateNetwork(db.hostname)) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL must be encrypted in staging/production: add ?sslmode=require (or verify-ca), or use the private *.railway.internal address.',
      });
    }
    const redis = new URL(env.REDIS_URL);
    if (deployed && redis.protocol !== 'rediss:' && !onEncryptedPrivateNetwork(redis.hostname)) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'REDIS_URL must be encrypted in staging/production: rediss://…, or the private *.railway.internal address.',
      });
    }
    if (deployed && env.SMS_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'The mock SMS provider cannot be used in staging/production (ADR 0008).',
      });
    }
    if (deployed && env.PUSH_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['PUSH_PROVIDER'],
        message: 'The mock push provider cannot be used in staging/production (ADR 0026).',
      });
    }
    if (deployed && env.GOOGLE_SIGN_IN === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_SIGN_IN'],
        message: 'The mock Google sign-in cannot be used in staging/production (ADR 0029).',
      });
    }
    if (!!env.APP_REVIEW_EMAIL !== !!env.APP_REVIEW_CODE) {
      ctx.addIssue({ code: 'custom', path: ['APP_REVIEW_CODE'], message: 'Set APP_REVIEW_EMAIL and APP_REVIEW_CODE together, or neither.' });
    }
    if (env.APPLE_KEY_ID && (!env.APPLE_TEAM_ID || !env.APPLE_PRIVATE_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['APPLE_KEY_ID'], message: 'APPLE_KEY_ID needs APPLE_TEAM_ID and APPLE_PRIVATE_KEY.' });
    }
    if (deployed && env.APPLE_SIGN_IN === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['APPLE_SIGN_IN'],
        message: 'The mock Apple sign-in cannot be used in staging/production (ADR 0035).',
      });
    }
    if (deployed && env.APPLE_AUDIENCES.split(',').some((a) => a.trim() === 'host.exp.Exponent')) {
      ctx.addIssue({
        code: 'custom',
        path: ['APPLE_AUDIENCES'],
        message: 'Expo Go (host.exp.Exponent) cannot be an Apple audience in staging/production.',
      });
    }
    if (env.GOOGLE_SIGN_IN === 'google' && (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_SIGN_IN'],
        message: 'GOOGLE_SIGN_IN=google needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
    }
    if (deployed && env.EMAIL_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'The mock email provider cannot be used in staging/production (ADR 0022).',
      });
    }
    if (env.NODE_ENV === 'test' && env.EMAIL_PROVIDER !== 'mock') {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_PROVIDER'], message: 'Tests must use the mock email provider.' });
    }
    if (env.EMAIL_PROVIDER === 'brevo-api' && (!env.BREVO_API_KEY || !env.EMAIL_FROM_ADDRESS)) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'EMAIL_PROVIDER=brevo-api needs BREVO_API_KEY and EMAIL_FROM_ADDRESS.',
      });
    }
    if (env.EMAIL_PROVIDER === 'brevo' && (!env.SMTP_USER || !env.SMTP_PASS || !env.EMAIL_FROM_ADDRESS)) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'EMAIL_PROVIDER=brevo needs SMTP_USER, SMTP_PASS and EMAIL_FROM_ADDRESS.',
      });
    }
    if (
      env.VERIFICATION_PROVIDER === 'dojah' &&
      !(env.DOJAH_APP_ID && env.DOJAH_PUBLIC_KEY && env.DOJAH_SECRET_KEY && env.DOJAH_WIDGET_ID)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['VERIFICATION_PROVIDER'],
        message:
          'VERIFICATION_PROVIDER=dojah needs DOJAH_APP_ID, DOJAH_PUBLIC_KEY, DOJAH_SECRET_KEY and DOJAH_WIDGET_ID.',
      });
    }
    if (deployed && env.VERIFICATION_PROVIDER === 'dojah' && !env.DOJAH_WEBHOOK_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['DOJAH_WEBHOOK_SECRET'],
        message: 'Deployed environments need DOJAH_WEBHOOK_SECRET to authenticate Dojah webhooks.',
      });
    }
    if (env.NODE_ENV === 'production' && env.VERIFICATION_PROVIDER === 'dojah' && env.DOJAH_ENV !== 'live') {
      ctx.addIssue({
        code: 'custom',
        path: ['DOJAH_ENV'],
        message: 'Production must use DOJAH_ENV=live: sandbox results are not real checks (ADR 0047).',
      });
    }
    if (deployed && env.VERIFICATION_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['VERIFICATION_PROVIDER'],
        message:
          'The mock identity-verification provider cannot be used in staging/production (ADR 0008).',
      });
    }
    if (env.DISABLE_IP_THROTTLE && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['DISABLE_IP_THROTTLE'],
        message: 'IP throttling may only be disabled in the test environment.',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export interface AppConfig {
  env: Env['NODE_ENV'];
  isProduction: boolean;
  port: number;
  logLevel: Env['LOG_LEVEL'];
  webOrigins: string[];
  trustProxy: boolean;
  disableIpThrottle: boolean;
  secrets: {
    lookupHmac: Buffer;
    otpHmac: Buffer;
    /** The original field key: decrypts `v1.` values, and encrypts while no other key is current. */
    fieldEncryption: Buffer;
    /** Named keys for rotation, and the id new values use ('v1' = the original key). */
    fieldKeys: Map<string, Buffer>;
    fieldKeyId: string;
  };
  policy: { termsVersion: string; privacyVersion: string; combined: string };
  sms: { provider: Env['SMS_PROVIDER']; enabled: boolean };
  push: { provider: Env['PUSH_PROVIDER']; enabled: boolean; expoAccessToken: string | null };
  email: {
    provider: Env['EMAIL_PROVIDER'];
    smtp: { host: string; port: number; user: string | null; pass: string | null };
    fromAddress: string | null;
    fromName: string;
    apiKey: string | null;
    logoUrl: string | null;
  };
  session: { ttlDays: number; idleDays: number; appIdleDays: number; staffTtlHours: number; staffIdleMinutes: number };
  /** Staff must pass an authenticator code before any staff (admin) route. */
  staffTwoFactorRequired: boolean;
  signInAlerts: boolean;
  teamAlerts: { email: string | null; adminUrl: string | null };
  google: { mode: 'off' | 'mock' | 'google'; clientId: string | null; clientSecret: string | null };
  apple: { mode: 'off' | 'mock' | 'apple'; audiences: string[]; teamId: string | null; keyId: string | null; privateKey: string | null };
  otp: { ttlSeconds: number; maxAttempts: number; resendSeconds: number; maxPerHour: number; maxPerDay: number; review: { email: string; code: string } | null };
  webBaseUrl: string;
  redisUrl: string;
  runWorkers: boolean;
  invitations: {
    ttlDays: number;
    resendAfterDays: number;
    maxSends: number;
    perNominatorPerDay: number;
    perNominatorPerMonth: number;
    perContactPer90Days: number;
    declineCooldownDays: number;
    redactAfterDays: number;
    deleteAfterDays: number;
  };
  participation: {
    allowedPairings: GenderPairing[];
    trustInviteTtlDays: number;
    maxPauseDays: number;
    requirePhoto: boolean;
    openNeedsVouch: boolean;
  };
  /** ADR 0064. */
  /** ADR 0065: MyAlárinà Plus. */
  plus: {
    paywall: boolean;
    forEveryone: boolean;
    trialDays: number;
    foundingDays: number;
    /** ADR 0066: bring a friend, both get `referralDays` of Plus, at most `referralsPerYear` a year. */
    referrals: boolean;
    referralDays: number;
    referralsPerYear: number;
    /** ADR 0071: extra Interested for each side when a friend joins (0 = off), and the weekly cap. */
    inviteBonus: number;
    /** ADR 0072: joined before this, a Founding member. */
    foundingMemberUntil: Date;
    inviteBonusPerWeek: number;
    interestsPerDay: number;
    /** Plus: days before visiting the same circle again. */
    visitAgainDays: number;
    /** Plus: days a granted visitor pass lasts. */
    visitorPassDays: number;
    /** Price in kobo per plan. */
    prices: Partial<Record<'weekly' | 'monthly' | 'quarterly', number>>;
    provider: 'mock' | 'paystack';
    paystackSecret?: string;
    revenueCatSecret?: string;
  };
  recommenders: {
    /** Only team-approved recommenders run circles, let people in and recommend friends. */
    approval: boolean;
    reapplyDays: number;
    /** A vouch stands in for the ID check (and only approved recommenders' vouches count). */
    vouchedLaunch: boolean;
  };
  verification: {
    provider: Env['VERIFICATION_PROVIDER'];
    /** ADR 0047. Present when the provider is Dojah. */
    dojah: {
      env: 'sandbox' | 'live';
      baseUrl: string;
      appId: string;
      publicKey: string;
      secretKey: string;
      widgetId: string;
      webhookSecret: string | null;
    } | null;
    validDays: number;
    maxAttempts: number;
    attemptWindowDays: number;
    pendingHours: number;
    /** ADR 0031: false = members can be introduced without ID verification. */
    required: boolean;
    /** ADR 0046: a verified ID before sending in a dating chat. */
    forMessaging: boolean;
  };
  circles: {
    passDays: number;
    interestsPerDay: number;
    interestTtlDays: number;
    spotlightMax: number;
  };
  matching: {
    minScore: number;
    weights: MatchWeights;
    intervalMinutes: number;
    responseDays: number;
    queueDays: number;
    maxOpen: number;
    suggestionsPerDay: number;
    referralTtlDays: number;
    platformProposals: boolean;
  };
  safety: {
    messagesPerConversationPerDay: number;
    photoScreening: boolean;
    faceCheck: boolean;
    closedConversationRetentionDays: number;
    reportRetentionDays: number;
    helpRetentionDays: number;
    safeDate: { checkInHours: number; graceMinutes: number; friendAfterMinutes: number };
    reportsPerDay: number;
    accountTombstoneDays: number;
    privacyDetailsRetentionDays: number;
    reauthMinutes: number;
  };
  /** ADR 0076: the admin System page. */
  monitoring: {
    enabled: boolean;
    sentry: { token: string; org: string; projects: string[]; apiUrl: string } | null;
    posthog: { key: string; projectId: string; host: string } | null;
  };
  realtime: {
    redisAdapter: boolean;
    ticketSeconds: number;
    recheckSeconds: number;
  };
  metricsToken?: string;
  notify: {
    messageDelayMinutes: number;
    delayMinutes: number;
    minIntervalMinutes: number;
    dailyMax: number;
    quietStartHour: number;
    quietEndHour: number;
    maxAttempts: number;
    retentionDays: number;
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');

/** Parses and validates the environment once. Throws with a readable (secret-free) message. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  const e = parsed.data;
  return {
    env: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    webOrigins: e.WEB_ORIGINS,
    trustProxy: e.TRUST_PROXY,
    disableIpThrottle: e.DISABLE_IP_THROTTLE,
    secrets: {
      lookupHmac: Buffer.from(e.LOOKUP_HMAC_SECRET, 'base64'),
      otpHmac: Buffer.from(e.OTP_HMAC_SECRET, 'base64'),
      fieldEncryption: Buffer.from(e.FIELD_ENCRYPTION_KEY, 'base64'),
      fieldKeys: new Map([...e.FIELD_ENCRYPTION_KEYS].map(([id, key]) => [id, Buffer.from(key, 'base64')])),
      fieldKeyId: e.FIELD_ENCRYPTION_KEY_ID ?? 'v1',
    },
    policy: {
      termsVersion: e.TERMS_VERSION,
      privacyVersion: e.PRIVACY_POLICY_VERSION,
      combined: `terms=${e.TERMS_VERSION};privacy=${e.PRIVACY_POLICY_VERSION}`,
    },
    sms: { provider: e.SMS_PROVIDER, enabled: e.SMS_PROVIDER !== 'none' },
    push: {
      provider: e.PUSH_PROVIDER,
      enabled: e.PUSH_PROVIDER !== 'none',
      expoAccessToken: e.EXPO_ACCESS_TOKEN ?? null,
    },
    email: {
      provider: e.EMAIL_PROVIDER,
      smtp: { host: e.SMTP_HOST, port: e.SMTP_PORT, user: e.SMTP_USER ?? null, pass: e.SMTP_PASS ?? null },
      fromAddress: e.EMAIL_FROM_ADDRESS ?? null,
      fromName: e.EMAIL_FROM_NAME,
      apiKey: e.BREVO_API_KEY ?? null,
      logoUrl: e.EMAIL_LOGO_URL ?? null,
    },
    staffTwoFactorRequired:
      e.STAFF_2FA_REQUIRED === undefined
        ? e.NODE_ENV !== 'development' && e.NODE_ENV !== 'test'
        : e.STAFF_2FA_REQUIRED === 'true',
    session: { ttlDays: e.SESSION_TTL_DAYS, idleDays: e.SESSION_IDLE_DAYS, appIdleDays: e.APP_SESSION_IDLE_DAYS, staffTtlHours: e.STAFF_SESSION_TTL_HOURS, staffIdleMinutes: e.STAFF_SESSION_IDLE_MINUTES },
    signInAlerts: e.SIGN_IN_ALERTS === 'true',
    teamAlerts: { email: e.TEAM_ALERT_EMAIL ?? null, adminUrl: e.ADMIN_WEB_URL ?? null },
    google: {
      mode: e.GOOGLE_SIGN_IN,
      clientId: e.GOOGLE_CLIENT_ID ?? null,
      clientSecret: e.GOOGLE_CLIENT_SECRET ?? null,
    },
    apple: {
      mode: e.APPLE_SIGN_IN,
      audiences: e.APPLE_AUDIENCES.split(',').map((a) => a.trim()).filter(Boolean),
      teamId: e.APPLE_TEAM_ID ?? null,
      keyId: e.APPLE_KEY_ID ?? null,
      privateKey: e.APPLE_PRIVATE_KEY ?? null,
    },
    otp: {
      ttlSeconds: e.OTP_TTL_SECONDS,
      maxAttempts: e.OTP_MAX_ATTEMPTS,
      resendSeconds: e.OTP_RESEND_SECONDS,
      maxPerHour: e.OTP_MAX_PER_HOUR,
      maxPerDay: e.OTP_MAX_PER_DAY,
      review: e.APP_REVIEW_EMAIL && e.APP_REVIEW_CODE ? { email: normalizeEmail(e.APP_REVIEW_EMAIL) ?? e.APP_REVIEW_EMAIL.trim().toLowerCase(), code: e.APP_REVIEW_CODE } : null,
    },
    webBaseUrl: e.WEB_BASE_URL.replace(/\/+$/, ''),
    redisUrl: e.REDIS_URL,
    runWorkers: e.RUN_WORKERS,
    invitations: {
      ttlDays: e.INVITATION_TTL_DAYS,
      resendAfterDays: e.INVITATION_RESEND_AFTER_DAYS,
      maxSends: e.INVITATION_MAX_SENDS,
      perNominatorPerDay: e.NOMINATIONS_PER_DAY,
      perNominatorPerMonth: e.NOMINATIONS_PER_MONTH,
      perContactPer90Days: e.CONTACT_INVITES_PER_90_DAYS,
      declineCooldownDays: e.DECLINE_COOLDOWN_DAYS,
      redactAfterDays: e.NOMINEE_REDACT_AFTER_DAYS,
      deleteAfterDays: e.NOMINATION_DELETE_AFTER_DAYS,
    },
    participation: {
      allowedPairings: e.MATCHING_ALLOWED_PAIRINGS,
      trustInviteTtlDays: e.TRUST_INVITE_TTL_DAYS,
      maxPauseDays: e.POOL_MAX_PAUSE_DAYS,
      requirePhoto: e.REQUIRE_PHOTO === 'true',
      openNeedsVouch: e.OPEN_NEEDS_VOUCH === 'true' || e.VOUCHED_LAUNCH === 'true',
    },
    plus: {
      paywall: e.PAYWALL_ENABLED === 'true',
      forEveryone: e.PLUS_FOR_EVERYONE === 'true',
      trialDays: e.PLUS_TRIAL_DAYS,
      foundingDays: e.FOUNDING_PLUS_DAYS,
      referrals: e.REFERRALS_ENABLED === 'true',
      referralDays: e.REFERRAL_REWARD_DAYS,
      referralsPerYear: e.REFERRAL_REWARDS_PER_YEAR,
      inviteBonus: e.INVITE_BONUS_INTERESTS,
      foundingMemberUntil: e.FOUNDING_MEMBER_UNTIL,
      inviteBonusPerWeek: e.INVITE_BONUS_FRIENDS_PER_WEEK,
      interestsPerDay: e.PLUS_INTERESTS_PER_DAY,
      visitAgainDays: e.PLUS_VISIT_AGAIN_DAYS,
      visitorPassDays: e.PLUS_VISITOR_PASS_DAYS,
      prices: Object.fromEntries(e.PLUS_PRICES.split(',').map((p) => { const [k, v] = p.split(':'); return [k, Number(v)] as const; })) as AppConfig['plus']['prices'],
      provider: e.PAYMENT_PROVIDER,
      paystackSecret: e.PAYSTACK_SECRET_KEY,
      revenueCatSecret: e.REVENUECAT_WEBHOOK_SECRET,
    },
    recommenders: {
      approval: e.RECOMMENDER_APPROVAL === 'true' || e.VOUCHED_LAUNCH === 'true',
      reapplyDays: e.RECOMMENDER_REAPPLY_DAYS,
      vouchedLaunch: e.VOUCHED_LAUNCH === 'true',
    },
    verification: {
      provider: e.VERIFICATION_PROVIDER,
      dojah:
        e.VERIFICATION_PROVIDER === 'dojah'
          ? {
              env: e.DOJAH_ENV,
              baseUrl: e.DOJAH_ENV === 'live' ? 'https://api.dojah.io' : 'https://sandbox.dojah.io',
              appId: e.DOJAH_APP_ID!,
              publicKey: e.DOJAH_PUBLIC_KEY!,
              secretKey: e.DOJAH_SECRET_KEY!,
              widgetId: e.DOJAH_WIDGET_ID!,
              webhookSecret: e.DOJAH_WEBHOOK_SECRET ?? null,
            }
          : null,
      validDays: e.VERIFICATION_VALID_DAYS,
      maxAttempts: e.VERIFICATION_MAX_ATTEMPTS,
      attemptWindowDays: e.VERIFICATION_ATTEMPT_WINDOW_DAYS,
      pendingHours: e.VERIFICATION_PENDING_HOURS,
      // ADR 0064: in a vouched launch the vouch replaces both ID checks.
      required: e.VOUCHED_LAUNCH !== 'true' && (e.REQUIRE_ID_VERIFICATION ?? (e.NODE_ENV === 'production' || e.NODE_ENV === 'staging' ? 'true' : 'false')) === 'true',
      forMessaging: e.VOUCHED_LAUNCH !== 'true' && e.REQUIRE_ID_FOR_MESSAGING === 'true',
    },
    circles: {
      passDays: e.CIRCLE_PASS_DAYS,
      interestsPerDay: e.INTERESTS_PER_DAY,
      interestTtlDays: e.INTEREST_TTL_DAYS,
      spotlightMax: e.SPOTLIGHT_MAX,
    },
    matching: {
      minScore: e.MATCH_MIN_SCORE,
      weights: e.MATCH_WEIGHTS,
      intervalMinutes: e.MATCHING_INTERVAL_MINUTES,
      responseDays: e.INTRODUCTION_RESPONSE_DAYS,
      queueDays: e.INTRODUCTION_QUEUE_DAYS,
      maxOpen: e.MAX_OPEN_INTRODUCTIONS,
      suggestionsPerDay: e.SUGGESTIONS_PER_DAY,
      referralTtlDays: e.REFERRAL_TTL_DAYS,
      platformProposals: e.PLATFORM_PROPOSALS === 'true',
    },
    safety: {
      messagesPerConversationPerDay: e.MESSAGES_PER_CONVERSATION_PER_DAY,
      photoScreening: e.PHOTO_SCREENING === 'on',
      faceCheck: e.FACE_CHECK === 'on',
      closedConversationRetentionDays: e.CLOSED_CONVERSATION_RETENTION_DAYS,
      reportRetentionDays: e.REPORT_RETENTION_DAYS,
      helpRetentionDays: e.HELP_RETENTION_DAYS,
      safeDate: { checkInHours: e.SAFE_DATE_CHECKIN_HOURS, graceMinutes: e.SAFE_DATE_GRACE_MINUTES, friendAfterMinutes: e.SAFE_DATE_FRIEND_AFTER_MINUTES },
      reportsPerDay: e.REPORTS_PER_DAY,
      accountTombstoneDays: e.ACCOUNT_TOMBSTONE_DAYS,
      privacyDetailsRetentionDays: e.PRIVACY_DETAILS_RETENTION_DAYS,
      reauthMinutes: e.REAUTH_MINUTES,
    },
    monitoring: {
      enabled: e.SYSTEM_MONITOR === 'on',
      sentry:
        e.SENTRY_API_TOKEN && e.SENTRY_ORG
          ? {
              token: e.SENTRY_API_TOKEN,
              org: e.SENTRY_ORG,
              projects: e.SENTRY_PROJECTS.split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9-]+$/.test(x)),
              apiUrl: e.SENTRY_API_URL.replace(/\/+$/, ''),
            }
          : null,
      posthog:
        e.POSTHOG_PERSONAL_API_KEY && e.POSTHOG_PROJECT_ID
          ? { key: e.POSTHOG_PERSONAL_API_KEY, projectId: e.POSTHOG_PROJECT_ID, host: e.POSTHOG_API_HOST.replace(/\/+$/, '') }
          : null,
    },
    realtime: {
      redisAdapter: e.REALTIME_REDIS_ADAPTER
        ? e.REALTIME_REDIS_ADAPTER === 'true'
        : e.NODE_ENV === 'production' || e.NODE_ENV === 'staging',
      ticketSeconds: e.REALTIME_TICKET_SECONDS,
      recheckSeconds: e.REALTIME_RECHECK_SECONDS,
    },
    metricsToken: e.METRICS_TOKEN,
    notify: {
      messageDelayMinutes: e.NOTIFY_MESSAGE_DELAY_MINUTES,
      delayMinutes: e.NOTIFY_DELAY_MINUTES,
      minIntervalMinutes: e.NOTIFY_MIN_INTERVAL_MINUTES,
      dailyMax: e.NOTIFY_DAILY_MAX,
      quietStartHour: e.NOTIFY_QUIET_START_HOUR,
      quietEndHour: e.NOTIFY_QUIET_END_HOUR,
      maxAttempts: e.NOTIFY_MAX_ATTEMPTS,
      retentionDays: e.NOTIFY_RETENTION_DAYS,
    },
  };
}
