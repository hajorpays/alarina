import { describe, expect, it } from 'vitest';
import { maskPhone, normalizeNigerianPhone } from './phone';

describe('normalizeNigerianPhone', () => {
  it.each([
    ['08031234567', '+2348031234567'],
    ['0803 123 4567', '+2348031234567'],
    ['+234 803 123 4567', '+2348031234567'],
    ['+2349051234567', '+2349051234567'],
    ['2347011234567', '+2347011234567'],
    ['(0809) 123-4567', '+2348091234567'],
    ['8031234567', '+2348031234567'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeNigerianPhone(input)).toBe(expected);
  });

  it.each([
    '',
    'not-a-number',
    '0803123456', // too short
    '080312345678', // too long
    '+44 7700 900123', // non-Nigerian
    '01234567890', // landline prefix
    '+2340803123456',
    '0803<script>',
  ])('rejects %s', (input) => {
    expect(normalizeNigerianPhone(input)).toBeNull();
  });
});

describe('maskPhone', () => {
  it('hides the middle digits', () => {
    expect(maskPhone('+2348031234567')).toBe('+234803•••4567');
  });
});
