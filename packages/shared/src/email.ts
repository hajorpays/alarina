/** Email address handling (ADR 0022). Never log a full address; use `maskEmail`. */

// Deliberately simple: one @, a dot in the domain, no spaces. Delivery is the real test.
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

/**
 * Trims and lower-cases an address. Returns null if it doesn't look like an email.
 * Lower-casing the local part is safe for the providers people use in Nigeria
 * (Gmail, Yahoo, Outlook, iCloud) and keeps limits and opt-outs from being dodged by case.
 */
export function normalizeEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  if (v.length > 254 || !EMAIL.test(v)) return null;
  return v;
}

/** e.g. "to•••@gmail.com". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}

export function isEmailContact(contact: string): boolean {
  return contact.includes('@');
}
