import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../config/env';
import type {
  IdentityVerificationProvider,
  NormalisedVerificationResult,
} from './identity-provider';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** First text or number under any of `keys`, depth-first (Dojah nests ID data differently per ID type). */
function findKey(v: unknown, keys: string[], depth = 0): unknown {
  if (!isObj(v) || depth > 6) return undefined;
  for (const k of keys) {
    const x = v[k];
    if ((typeof x === 'string' && x.trim()) || typeof x === 'number') return x;
  }
  for (const child of Object.values(v)) {
    const hit = findKey(child, keys, depth + 1);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** Dojah dates arrive as YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY or an ISO timestamp. */
export function toIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

const stepPassed = (data: unknown, step: string): boolean | null => {
  const s = isObj(data) ? data[step] : undefined;
  return isObj(s) && typeof s.status === 'boolean' ? s.status : null;
};

/**
 * Turns a Dojah verification (EasyOnboard flow) into our normalised result, or null while it isn't
 * finished. "Completed" only means the flow ended: the overall `status` and the selfie step decide
 * whether it passed. Anything unclear goes to a reviewer, never straight to a failure (§6.5 A).
 */
export function normaliseDojah(body: unknown, reference: string): NormalisedVerificationResult | null {
  const v = isObj(body) && isObj(body.entity) ? body.entity : body;
  if (!isObj(v)) return null;
  const state = typeof v.verification_status === 'string' ? v.verification_status.toUpperCase() : '';
  if (state !== 'COMPLETED' && state !== 'FAILED') return null; // Ongoing, Pending, Abandoned.

  const gov = isObj(v.data) ? v.data.government_data : undefined;
  const govPassed = stepPassed(v.data, 'government_data');
  const selfiePassed = stepPassed(v.data, 'selfie');
  const overall = typeof v.status === 'boolean' ? v.status : null;
  const doc = findKey(gov, ['nin', 'id_number']) ?? v.verification_value ?? v.value;
  const base = {
    providerRef: reference,
    documentNumber: typeof doc === 'string' || typeof doc === 'number' ? String(doc) : null,
    documentDateOfBirth: toIsoDate(findKey(gov, ['date_of_birth', 'dateOfBirth', 'dob', 'birthdate'])),
  };

  if (state === 'COMPLETED' && overall === true && selfiePassed !== false && govPassed !== false) {
    return { ...base, outcome: 'MATCH', selfieMatched: selfiePassed === true, resultCode: 'DOJAH_PASSED' };
  }
  if (govPassed === false || selfiePassed === false) {
    return { ...base, outcome: 'NO_MATCH', selfieMatched: false, resultCode: `DOJAH_${state}_NO_MATCH` };
  }
  return { ...base, outcome: 'INCONCLUSIVE', selfieMatched: false, resultCode: `DOJAH_${state}_UNCLEAR` };
}

/** HMAC-SHA256 (hex) of the raw body with the webhook secret, compared in constant time. */
export function dojahSignatureValid(raw: Buffer, header: string | undefined, secret: string): boolean {
  if (!header || !/^[0-9a-f]{64}$/i.test(header)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header, 'hex'));
}

const POLL_GAP_MS = 10_000;

/**
 * Dojah (ADR 0047): the member enters their NIN and takes a selfie in Dojah's EasyOnboard flow,
 * which our launch page opens. MyAlárinà never sees the NIN, the selfie or any image link. Results
 * come from Dojah's API, fetched with our secret key, either when Dojah's signed webhook names a
 * reference or when the member's status is checked. A webhook body is never trusted on its own.
 */
@Injectable()
export class DojahIdentityProvider implements IdentityVerificationProvider {
  readonly name = 'DOJAH' as const;
  private readonly logger = new Logger(DojahIdentityProvider.name);
  private readonly lastPoll = new Map<string, number>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** False unless VERIFICATION_PROVIDER=dojah: the Dojah routes then answer 404. */
  get enabled(): boolean {
    return this.config.verification.dojah !== null;
  }

  get settings() {
    const d = this.config.verification.dojah;
    if (!d) throw new Error('Dojah is not configured');
    return d;
  }

  /** Our own launch page (relative; the controller makes it absolute for the caller). */
  startSession({ reference }: { reference: string }): Promise<{ redirectUrl: string | null }> {
    return Promise.resolve({ redirectUrl: `/api/v1/verification/dojah/launch/${reference}` });
  }

  /** The finished result for our reference, or null while it's still running or unknown. */
  async fetchResult(reference: string, force = false): Promise<NormalisedVerificationResult | null> {
    const now = Date.now();
    if (!force && now - (this.lastPoll.get(reference) ?? 0) < POLL_GAP_MS) return null;
    this.lastPoll.set(reference, now);
    if (this.lastPoll.size > 5_000) this.lastPoll.clear();

    const { baseUrl, appId, secretKey } = this.settings;
    const url = `${baseUrl}/api/v1/kyc/verification?reference_id=${encodeURIComponent(reference)}`;
    const res = await fetch(url, {
      headers: { AppId: appId, Authorization: secretKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      // Status only: the body can hold personal data.
      this.logger.warn(`Dojah verification lookup failed with HTTP ${res.status}`);
      return null;
    }
    return normaliseDojah(await res.json(), reference);
  }
}
