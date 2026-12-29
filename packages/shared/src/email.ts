/** Email address handling (ADR 0022). Never log a full address; use `maskEmail`. */

// Deliberately simple: one @, a dot in the domain, no spaces. Delivery is the real test.
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

/** Providers that ignore everything after a "+" (so tolu+x@ is tolu@'s inbox). */
const PLUS_ALIASES = new Set([
  'gmail.com', 'googlemail.com',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.co.uk', 'hotmail.co.uk',
  'icloud.com', 'me.com', 'mac.com',
  'proton.me', 'protonmail.com', 'pm.me',
  'fastmail.com', 'zoho.com',
]);
/** Gmail also ignores dots, and googlemail.com is the same mailbox. */
const DOTLESS = new Set(['gmail.com', 'googlemail.com']);

/**
 * One address per inbox. Trims and lower-cases, then, for providers known to deliver aliases to
 * the same inbox, drops the "+tag" (and Gmail's dots), so tolu+2@gmail.com and t.olu@gmail.com
 * are tolu@gmail.com: one person can't open several accounts, beat a code limit or dodge an
 * opt-out with one inbox. Other domains are left as typed, since a "+" there may be a different
 * mailbox. Lower-casing the local part is safe for the providers people use in Nigeria.
 * Returns null if it doesn't look like an email.
 */
export function normalizeEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  if (v.length > 254 || !EMAIL.test(v)) return null;
  const at = v.lastIndexOf('@');
  let local = v.slice(0, at);
  let domain = v.slice(at + 1);
  if (PLUS_ALIASES.has(domain)) local = local.split('+')[0]!;
  if (DOTLESS.has(domain)) {
    local = local.replaceAll('.', '');
    domain = 'gmail.com';
  }
  if (!local) return null;
  return `${local}@${domain}`;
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
