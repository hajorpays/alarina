import { Injectable, SetMetadata, type ExecutionContext, type OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import Redis from 'ioredis';
import type { AppRequest } from './request-context';

/**
 * Counts hits in one fixed window per key and starts a block once the limit is passed.
 * Atomic, so two API instances share one count. Returns [hits, msToExpire, blocked, msToBlockExpire].
 */
const INCREMENT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then return {hits, ttl, 1, blockTtl} end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}
`;

/**
 * Rate-limit counts kept in Redis rather than in each process, so the limits hold when more than
 * one API instance runs behind the load balancer (security-controls gap "shared rate-limit storage").
 */
export class RedisThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, { maxRetriesPerRequest: 2, enableOfflineQueue: true, family: 0 });
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `alarina:throttle:${throttlerName}:${key}`;
    const [hits, msToExpire, blocked, msToBlock] = (await this.redis.eval(
      INCREMENT,
      2,
      base,
      `${base}:blocked`,
      String(ttl),
      String(limit),
      String(blockDuration > 0 ? blockDuration : ttl),
    )) as [number, number, number, number];
    return {
      totalHits: hits,
      timeToExpire: Math.max(0, Math.ceil(msToExpire / 1000)),
      isBlocked: blocked === 1,
      timeToBlockExpire: Math.max(0, Math.ceil(msToBlock / 1000)),
    };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}

/**
 * Runs after the session guard. A signed-in member is limited per account, so many people behind
 * one mobile-carrier IP (common in Nigeria) don't use up each other's allowance. Anyone not signed
 * in is limited per IP. Only a session the server has resolved counts, so sending a made-up token
 * never earns a fresh allowance.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const auth = (req as unknown as AppRequest).auth;
    if (auth?.userId) return Promise.resolve(`user:${auth.userId}`);
    const ip = typeof req.ip === 'string' ? req.ip : 'unknown';
    return Promise.resolve(`ip:${ip}`);
  }
}

const SENDS_EMAIL = 'alarina:sends-email';

/**
 * Marks a route that emails a code to an address the caller typed. On top of the route's own
 * per-minute limit, such routes share an hourly allowance per IP (or per account), so nobody can
 * use Alarina to flood other people's inboxes or run up the email bill ("email pumping").
 */
export const SendsEmail = (): MethodDecorator & ClassDecorator => SetMetadata(SENDS_EMAIL, true);

/** The `emailHour` throttler counts only routes marked @SendsEmail(). */
export function skipUnlessSendsEmail(context: ExecutionContext): boolean {
  return Reflect.getMetadata(SENDS_EMAIL, context.getHandler()) !== true;
}

/** Email-sending requests allowed per IP (or account) per hour, across every @SendsEmail() route. */
export const EMAIL_SENDS_PER_HOUR = 20;
