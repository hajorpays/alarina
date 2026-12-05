/**
 * Accepts only same-site relative paths for post-sign-in redirects, preventing open redirects
 * (`//evil.example`, `https://…`, `/\evil`). Anything else falls back to /home.
 */
export function safeNext(value: unknown): string {
  if (typeof value !== 'string' || value.length > 200) return '/home';
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '/home';
  if (/[\u0000-\u001f]/.test(value)) return '/home';
  return value;
}
