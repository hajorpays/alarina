import { z } from 'zod';
import {
  DEFAULT_MATCH_WEIGHTS,
  MATCH_DIMENSIONS,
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
      ),
    TRUST_PROXY: bool,
    DISABLE_IP_THROTTLE: bool,

    LOOKUP_HMAC_SECRET: base64Key('LOOKUP_HMAC_SECRET'),
    OTP_HMAC_SECRET: base64Key('OTP_HMAC_SECRET'),
    FIELD_ENCRYPTION_KEY: base64Key('FIELD_ENCRYPTION_KEY').refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      { message: 'FIELD_ENCRYPTION_KEY must be exactly 32 bytes (AES-256)' },
    ),

    TERMS_VERSION: z.string().min(1).max(20),
    PRIVACY_POLICY_VERSION: z.string().min(1).max(20),

    /**
     * `none` = SMS switched off (ADR 0024): phone sign-in, phone invitations and SMS nudges are
     * refused and hidden in the app. `mock` = development outbox only.
     */
    SMS_PROVIDER: z.enum(['none', 'mock']).default('none'),

    /** Invitation email (ADR 0022). `brevo` needs the key and a verified sender address. */
    EMAIL_PROVIDER: z.enum(['mock', 'brevo']).default('mock'),
    BREVO_API_KEY: z.string().min(20).optional(),
    EMAIL_FROM_ADDRESS: z.string().email().optional(),
    EMAIL_FROM_NAME: z.string().min(1).max(60).default('Alárinà'),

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
    /** Wrong passwords in a row before password sign-in pauses for that account (ADR 0029). */
    PASSWORD_MAX_FAILURES: z.coerce.number().int().min(3).max(50).default(10),
    PASSWORD_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    // Off: an email code only proves the address while setting a password (create account,
    // reset); nobody signs in with a code alone. Tests turn it on for their sign-in helpers.
    EMAIL_CODE_SIGN_IN: z.enum(['true', 'false']).default('false'),

    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    // Staff accounts (any admin role) get much shorter sessions: privileged access shouldn't linger.
    STAFF_SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(72).default(12),
    STAFF_SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(480).default(60),
    // Email "New sign-in to your account" when an existing account signs in again.
    SIGN_IN_ALERTS: z.enum(['true', 'false']).default('true'),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    OTP_MAX_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),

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
    VERIFICATION_PROVIDER: z.enum(['mock']).default('mock'),
    VERIFICATION_VALID_DAYS: z.coerce.number().int().min(30).max(1825).default(730),
    VERIFICATION_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    VERIFICATION_ATTEMPT_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    VERIFICATION_PENDING_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    /** ADR 0031: ID verification is optional for now. `true` restores ADR 0007's requirement. */
    REQUIRE_ID_VERIFICATION: z.enum(['true', 'false']).default('false'),
    // ADR 0034: a photo is needed to finish setup.
    REQUIRE_PHOTO: z.enum(['true', 'false']).default('true'),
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
    CLOSED_CONVERSATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(730).default(90),
    REPORT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),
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
    const deployed = env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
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
    if (env.EMAIL_PROVIDER === 'brevo' && (!env.BREVO_API_KEY || !env.EMAIL_FROM_ADDRESS)) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'EMAIL_PROVIDER=brevo needs BREVO_API_KEY and EMAIL_FROM_ADDRESS.',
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
  secrets: { lookupHmac: Buffer; otpHmac: Buffer; fieldEncryption: Buffer };
  policy: { termsVersion: string; privacyVersion: string; combined: string };
  sms: { provider: Env['SMS_PROVIDER']; enabled: boolean };
  push: { provider: Env['PUSH_PROVIDER']; enabled: boolean; expoAccessToken: string | null };
  email: {
    provider: Env['EMAIL_PROVIDER'];
    brevoApiKey: string | null;
    fromAddress: string | null;
    fromName: string;
  };
  session: { ttlDays: number; idleDays: number; staffTtlHours: number; staffIdleMinutes: number };
  signInAlerts: boolean;
  google: { mode: 'off' | 'mock' | 'google'; clientId: string | null; clientSecret: string | null };
  apple: { mode: 'off' | 'mock' | 'apple'; audiences: string[] };
  password: { maxFailures: number; lockMinutes: number; codeSignIn: boolean };
  otp: { ttlSeconds: number; maxAttempts: number; resendSeconds: number; maxPerHour: number };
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
  };
  verification: {
    provider: Env['VERIFICATION_PROVIDER'];
    validDays: number;
    maxAttempts: number;
    attemptWindowDays: number;
    pendingHours: number;
    /** ADR 0031: false = members can be introduced without ID verification. */
    required: boolean;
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
    closedConversationRetentionDays: number;
    reportRetentionDays: number;
    reportsPerDay: number;
    accountTombstoneDays: number;
    privacyDetailsRetentionDays: number;
    reauthMinutes: number;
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
      brevoApiKey: e.BREVO_API_KEY ?? null,
      fromAddress: e.EMAIL_FROM_ADDRESS ?? null,
      fromName: e.EMAIL_FROM_NAME,
    },
    session: { ttlDays: e.SESSION_TTL_DAYS, idleDays: e.SESSION_IDLE_DAYS, staffTtlHours: e.STAFF_SESSION_TTL_HOURS, staffIdleMinutes: e.STAFF_SESSION_IDLE_MINUTES },
    signInAlerts: e.SIGN_IN_ALERTS === 'true',
    google: {
      mode: e.GOOGLE_SIGN_IN,
      clientId: e.GOOGLE_CLIENT_ID ?? null,
      clientSecret: e.GOOGLE_CLIENT_SECRET ?? null,
    },
    apple: {
      mode: e.APPLE_SIGN_IN,
      audiences: e.APPLE_AUDIENCES.split(',').map((a) => a.trim()).filter(Boolean),
    },
    password: {
      maxFailures: e.PASSWORD_MAX_FAILURES,
      lockMinutes: e.PASSWORD_LOCK_MINUTES,
      codeSignIn: e.EMAIL_CODE_SIGN_IN === 'true',
    },
    otp: {
      ttlSeconds: e.OTP_TTL_SECONDS,
      maxAttempts: e.OTP_MAX_ATTEMPTS,
      resendSeconds: e.OTP_RESEND_SECONDS,
      maxPerHour: e.OTP_MAX_PER_HOUR,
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
    },
    verification: {
      provider: e.VERIFICATION_PROVIDER,
      validDays: e.VERIFICATION_VALID_DAYS,
      maxAttempts: e.VERIFICATION_MAX_ATTEMPTS,
      attemptWindowDays: e.VERIFICATION_ATTEMPT_WINDOW_DAYS,
      pendingHours: e.VERIFICATION_PENDING_HOURS,
      required: e.REQUIRE_ID_VERIFICATION === 'true',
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
      closedConversationRetentionDays: e.CLOSED_CONVERSATION_RETENTION_DAYS,
      reportRetentionDays: e.REPORT_RETENTION_DAYS,
      reportsPerDay: e.REPORTS_PER_DAY,
      accountTombstoneDays: e.ACCOUNT_TOMBSTONE_DAYS,
      privacyDetailsRetentionDays: e.PRIVACY_DETAILS_RETENTION_DAYS,
      reauthMinutes: e.REAUTH_MINUTES,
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
