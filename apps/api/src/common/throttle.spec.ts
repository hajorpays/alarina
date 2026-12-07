import type { ExecutionContext } from '@nestjs/common';
import { AppThrottlerGuard, SendsEmail, skipUnlessSendsEmail } from './throttle';

class Routes {
  @SendsEmail()
  sendCode(): void {}
  other(): void {}
}
const ctxFor = (handler: () => void) => ({ getHandler: () => handler }) as unknown as ExecutionContext;

describe('email throttler routing', () => {
  it('counts only routes marked @SendsEmail()', () => {
    expect(skipUnlessSendsEmail(ctxFor(Routes.prototype.sendCode))).toBe(false);
    expect(skipUnlessSendsEmail(ctxFor(Routes.prototype.other))).toBe(true);
  });
});

describe('AppThrottlerGuard tracker', () => {
  const guard = Object.create(AppThrottlerGuard.prototype) as { getTracker: (r: object) => Promise<string> };
  it('limits a signed-in member per account and anyone else per IP', async () => {
    expect(await guard.getTracker({ ip: '1.2.3.4', auth: { userId: 'u1' } })).toBe('user:u1');
    expect(await guard.getTracker({ ip: '1.2.3.4' })).toBe('ip:1.2.3.4');
  });
});
