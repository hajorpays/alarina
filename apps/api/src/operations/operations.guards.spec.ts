import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AppConfig } from '../config/env';
import { PauseGuard, RECENT_SIGN_IN, RecentSignInGuard } from './operations.guards';
import { PAUSABLE, type PausesService } from './pauses.service';

const contextWith = (auth?: { signedInAt: Date }): ExecutionContext =>
  ({
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => ({ auth }) }),
  }) as unknown as ExecutionContext;

const reflectorReturning = (key: string, value: unknown) =>
  ({
    getAllAndOverride: (k: string) => (k === key ? value : undefined),
  }) as unknown as Reflector;

describe('RecentSignInGuard', () => {
  const config = { safety: { reauthMinutes: 30 } } as AppConfig;
  const guard = (required: boolean) =>
    new RecentSignInGuard(reflectorReturning(RECENT_SIGN_IN, required || undefined), config);
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

  it('ignores routes without @RecentSignIn()', () => {
    expect(guard(false).canActivate(contextWith({ signedInAt: minutesAgo(600) }))).toBe(true);
  });

  it('allows a session created within the window', () => {
    expect(guard(true).canActivate(contextWith({ signedInAt: minutesAgo(29) }))).toBe(true);
  });

  it('refuses an older session with REAUTH_REQUIRED', () => {
    expect(() => guard(true).canActivate(contextWith({ signedInAt: minutesAgo(31) }))).toThrow(
      expect.objectContaining({ code: 'REAUTH_REQUIRED' }),
    );
  });

  it('refuses when there is no session at all', () => {
    expect(() => guard(true).canActivate(contextWith(undefined))).toThrow(
      expect.objectContaining({ code: 'REAUTH_REQUIRED' }),
    );
  });
});

describe('PauseGuard', () => {
  const pauses = (paused: boolean) =>
    ({
      assertOpen: jest.fn(() =>
        paused
          ? Promise.reject(Object.assign(new Error('paused'), { code: 'SERVICE_PAUSED' }))
          : Promise.resolve(),
      ),
    }) as unknown as PausesService;

  it('does not look up pauses for routes that are not pausable', async () => {
    const p = pauses(true);
    await expect(
      new PauseGuard(reflectorReturning(PAUSABLE, undefined), p).canActivate(contextWith()),
    ).resolves.toBe(true);
    expect(p.assertOpen).not.toHaveBeenCalled();
  });

  it('refuses a paused surface', async () => {
    await expect(
      new PauseGuard(reflectorReturning(PAUSABLE, 'MESSAGING'), pauses(true)).canActivate(
        contextWith(),
      ),
    ).rejects.toMatchObject({ code: 'SERVICE_PAUSED' });
  });

  it('lets an open surface through', async () => {
    await expect(
      new PauseGuard(reflectorReturning(PAUSABLE, 'MESSAGING'), pauses(false)).canActivate(
        contextWith(),
      ),
    ).resolves.toBe(true);
  });
});
