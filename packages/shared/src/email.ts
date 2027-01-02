/** Email address handling (ADR 0022). Never log a full address; use `maskEmail`. */

// The characters real providers hand out: letters, numbers, dot, dash, underscore (and "+", see
// `emailProblem`). No symbols, quotes, accents or look-alike letters, no dot at either end or two
// in a row, and a proper domain. Delivery is the real test.
const EMAIL = /^(?=[^@]{1,64}@)[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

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

/**
 * What's wrong with an address someone typed, in words to show them, or null when it's fine.
 * A "+" is refused wherever it's typed: it is an alias of another address, not one's own (ADR 0079).
 * Addresses Google or Apple vouch for, and ones already stored, only go through `normalizeEmail`.
 */
export function emailProblem(input: string): string | null {
  if (!normalizeEmail(input)) return 'Enter a valid email address, like tolu@example.com.';
  if (input.includes('+')) return 'Use the email without the “+” part.';
  return null;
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
