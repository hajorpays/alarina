/**
 * Nigerian mobile number normalisation for the Lagos pilot.
 *
 * Accepts local (0803 123 4567), international (+234 803 123 4567) and
 * 234-prefixed forms. Returns E.164 (+2348031234567) or null when invalid.
 * Nigerian mobile subscriber numbers are 10 digits starting with 7, 8 or 9.
 */
const NG_MOBILE_NSN = /^[789][01]\d{8}$/;

export function normalizeNigerianPhone(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > 25) return null;
  if (!/^\+?[\d\s\-().]+$/.test(trimmed)) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  let nsn: string;
  if (digits.startsWith('234') && (hasPlus || digits.length === 13)) {
    nsn = digits.slice(3);
  } else if (!hasPlus && digits.startsWith('0') && digits.length === 11) {
    nsn = digits.slice(1);
  } else if (!hasPlus && digits.length === 10) {
    nsn = digits;
  } else {
    return null;
  }

  return NG_MOBILE_NSN.test(nsn) ? `+234${nsn}` : null;
}

/** Masks a phone number for display/logging, e.g. +234803•••4567. Never log the full number. */
export function maskPhone(e164: string): string {
  if (e164.length < 8) return '•••';
  return `${e164.slice(0, 7)}•••${e164.slice(-4)}`;
}
