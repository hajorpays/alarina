/**
 * Password rules (ADR 0029). Length beats composition rules (NIST SP 800-63B): at least 10
 * characters, no forced symbols, and a refusal list of the passwords attackers try first.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** The most-tried passwords and obvious local variants. Compared case-insensitively. */
const COMMON = new Set([
  '1234567890',
  '0123456789',
  '12345678910',
  '1111111111',
  '0000000000',
  '1234512345',
  '9876543210',
  'qwertyuiop',
  'asdfghjkl1',
  'password12',
  'password123',
  'password1234',
  'passw0rd123',
  'iloveyou12',
  'iloveyou123',
  'letmein123',
  'welcome123',
  'abcdefghij',
  'abc1234567',
  'qwerty1234',
  'qwerty12345',
  'football123',
  'princess123',
  'sunshine123',
  'jesus12345',
  'godisgood1',
  'godisgood123',
  'blessing123',
  'nigeria123',
  'lagos12345',
  'alarina123',
  'alarina1234',
]);

/** Why a password can't be used, written for the person typing it, or null if it's fine. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH)
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (password.length > PASSWORD_MAX_LENGTH)
    return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || new Set(lower).size < 4) return 'That password is too easy to guess.';
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local))
    return "Don't include your email address in your password.";
  return null;
}
