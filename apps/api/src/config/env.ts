import { z } from 'zod';

const base64Key = (name: string) =>
  z
    .string({ required_error: `${name} is required` })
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

    SMS_PROVIDER: z.enum(['mock']).default('mock'),

    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    OTP_MAX_PER_HOUR: z.coerce.number().int().min(1).max(20).default(5),
  })
  .superRefine((env, ctx) => {
    const deployed = env.NODE_ENV === 'production' || env.NODE_ENV === 'staging';
    if (deployed && env.SMS_PROVIDER === 'mock') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMS_PROVIDER'],
        message: 'The mock SMS provider cannot be used in staging/production (ADR 0008).',
      });
    }
    if (env.DISABLE_IP_THROTTLE && env.NODE_ENV !== 'test') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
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
  sms: { provider: Env['SMS_PROVIDER'] };
  session: { ttlDays: number; idleDays: number };
  otp: { ttlSeconds: number; maxAttempts: number; resendSeconds: number; maxPerHour: number };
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
    sms: { provider: e.SMS_PROVIDER },
    session: { ttlDays: e.SESSION_TTL_DAYS, idleDays: e.SESSION_IDLE_DAYS },
    otp: {
      ttlSeconds: e.OTP_TTL_SECONDS,
      maxAttempts: e.OTP_MAX_ATTEMPTS,
      resendSeconds: e.OTP_RESEND_SECONDS,
      maxPerHour: e.OTP_MAX_PER_HOUR,
    },
  };
}
