import { Injectable } from '@nestjs/common';
import type { MockVerificationOutcome } from '@alarina/shared';
import type {
  IdentityVerificationProvider,
  NormalisedVerificationResult,
} from './identity-provider';

/** Shifts a YYYY-MM-DD date by whole years (UTC). */
function shiftYears(iso: string, years: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

/**
 * DEVELOPMENT/TEST MOCK — performs no check. It never produces a result by itself: a result is
 * only applied when a developer explicitly simulates one through the dev-only endpoint (registered
 * only in development/test with this provider active). Startup validation forbids this provider
 * in staging/production (ADR 0008).
 */
@Injectable()
export class MockIdentityProvider implements IdentityVerificationProvider {
  readonly name = 'MOCK' as const;
  private failNext = false;

  startSession(): Promise<{ redirectUrl: string | null }> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('mock provider unavailable'));
    }
    return Promise.resolve({ redirectUrl: null });
  }

  /** Builds the result a real provider might return, for the chosen simulated outcome. */
  simulate(
    providerRef: string,
    declaredDob: string,
    outcome: MockVerificationOutcome,
    documentNumber: string,
  ): NormalisedVerificationResult {
    const base = { providerRef, documentNumber, resultCode: `MOCK_${outcome}` };
    switch (outcome) {
      case 'MATCH':
        return { ...base, outcome: 'MATCH', documentDateOfBirth: declaredDob, selfieMatched: true };
      case 'DOB_MISMATCH':
        return {
          ...base,
          outcome: 'MATCH',
          documentDateOfBirth: shiftYears(declaredDob, -1),
          selfieMatched: true,
        };
      case 'UNDER_18': {
        const now = new Date();
        const dob = new Date(Date.UTC(now.getUTCFullYear() - 17, now.getUTCMonth(), 1));
        return {
          ...base,
          outcome: 'MATCH',
          documentDateOfBirth: dob.toISOString().slice(0, 10),
          selfieMatched: true,
        };
      }
      case 'NO_MATCH':
        return { ...base, outcome: 'NO_MATCH', documentDateOfBirth: null, selfieMatched: false };
      case 'INCONCLUSIVE':
        return {
          ...base,
          outcome: 'INCONCLUSIVE',
          documentDateOfBirth: null,
          selfieMatched: false,
        };
    }
  }

  /** Test hook: make the next session start fail, to verify we never pretend it worked. */
  simulateFailureOnce(): void {
    this.failNext = true;
  }
}
