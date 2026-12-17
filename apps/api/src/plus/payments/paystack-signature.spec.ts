import { createHmac } from 'node:crypto';
import { paystackSignatureValid } from './paystack-payment.provider';

describe('paystackSignatureValid', () => {
  const secret = 'sk_test_fictional_secret';
  const raw = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'plus_0123456789abcdef01234567' } }));
  const sign = (body: Buffer, key = secret) => createHmac('sha512', key).update(body).digest('hex');

  it('accepts the HMAC-SHA512 of the exact body with our secret key', () => {
    expect(paystackSignatureValid(raw, sign(raw), secret)).toBe(true);
    expect(paystackSignatureValid(raw, sign(raw).toUpperCase(), secret)).toBe(true);
  });

  it('refuses another key, a changed body, a missing or malformed header', () => {
    expect(paystackSignatureValid(raw, sign(raw, 'sk_test_other'), secret)).toBe(false);
    expect(paystackSignatureValid(Buffer.from(raw.toString().replace('plus_0', 'plus_1')), sign(raw), secret)).toBe(false);
    expect(paystackSignatureValid(raw, undefined, secret)).toBe(false);
    expect(paystackSignatureValid(raw, '', secret)).toBe(false);
    expect(paystackSignatureValid(raw, sign(raw).slice(0, 64), secret)).toBe(false);
    expect(paystackSignatureValid(raw, createHmac('sha256', secret).update(raw).digest('hex'), secret)).toBe(false);
    expect(paystackSignatureValid(raw, 'z'.repeat(128), secret)).toBe(false);
  });
});
