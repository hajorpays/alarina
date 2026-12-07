import { createHmac } from 'node:crypto';
import { dojahSignatureValid, normaliseDojah, toIsoDate } from './dojah-identity.provider';

const REF = '0b5f7a1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b';
/** Fictional sandbox-shaped payload (Dojah's sandbox NIN), no real person. */
const flow = (over: Record<string, unknown> = {}, steps: Record<string, unknown> = {}) => ({
  reference_id: REF,
  verification_status: 'Completed',
  status: true,
  id_type: 'NIN',
  value: '70123456789',
  data: {
    government_data: { status: true, data: { nin: { entity: { nin: '70123456789', date_of_birth: '1994-03-12' } } } },
    selfie: { status: true },
    ...steps,
  },
  ...over,
});

describe('Dojah result mapping (ADR 0047)', () => {
  it('passes only a completed flow whose ID and selfie both passed', () => {
    expect(normaliseDojah(flow(), REF)).toEqual({
      providerRef: REF,
      outcome: 'MATCH',
      selfieMatched: true,
      documentNumber: '70123456789',
      documentDateOfBirth: '1994-03-12',
      resultCode: 'DOJAH_PASSED',
    });
  });

  it('reads the API envelope too', () => {
    expect(normaliseDojah({ entity: flow() }, REF)?.outcome).toBe('MATCH');
  });

  it('is not final while running or abandoned', () => {
    for (const s of ['Ongoing', 'Pending', 'Abandoned']) {
      expect(normaliseDojah(flow({ verification_status: s }), REF)).toBeNull();
    }
    expect(normaliseDojah(null, REF)).toBeNull();
  });

  it('a failed ID or selfie step is no match', () => {
    const r = normaliseDojah(flow({ verification_status: 'Failed', status: false }, { selfie: { status: false } }), REF);
    expect(r).toMatchObject({ outcome: 'NO_MATCH', selfieMatched: false });
  });

  it('anything unclear goes to review, never straight to failure', () => {
    expect(normaliseDojah(flow({ status: false }), REF)?.outcome).toBe('INCONCLUSIVE');
    expect(normaliseDojah(flow({ verification_status: 'Failed', status: false }), REF)?.outcome).toBe('INCONCLUSIVE');
  });

  it('a pass without a selfie result does not count as a selfie match', () => {
    const r = normaliseDojah(flow({}, { selfie: undefined }), REF);
    expect(r).toMatchObject({ outcome: 'MATCH', selfieMatched: false });
  });

  it('normalises date formats', () => {
    expect(toIsoDate('12-03-1994')).toBe('1994-03-12');
    expect(toIsoDate('12/03/1994')).toBe('1994-03-12');
    expect(toIsoDate('1994-03-12T00:00:00Z')).toBe('1994-03-12');
    expect(toIsoDate('March 1994')).toBeNull();
  });
});

describe('Dojah webhook signature', () => {
  const secret = 'test-webhook-secret';
  const raw = Buffer.from(JSON.stringify({ reference_id: REF }));
  const good = createHmac('sha256', secret).update(raw).digest('hex');

  it('accepts the HMAC of the exact bytes', () => {
    expect(dojahSignatureValid(raw, good, secret)).toBe(true);
  });

  it('rejects a missing, malformed, wrong-key or changed-body signature', () => {
    expect(dojahSignatureValid(raw, undefined, secret)).toBe(false);
    expect(dojahSignatureValid(raw, 'abc', secret)).toBe(false);
    expect(dojahSignatureValid(raw, createHmac('sha256', 'other').update(raw).digest('hex'), secret)).toBe(false);
    expect(dojahSignatureValid(Buffer.from(`${raw.toString()} `), good, secret)).toBe(false);
  });
});
