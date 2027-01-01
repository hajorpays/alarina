/**
 * Takes anything private out of text before it leaves the phone in a crash report (ADR 0075):
 * link tokens, codes, bearer tokens and email addresses. Shared by the app and its tests.
 */
export function scrub(text: string): string {
  return text
    .replace(/\/(i|c|p|r|f)\/[A-Za-z0-9_-]{6,}/g, '/$1/[token]')
    .replace(/([?&](?:token|code|t|state|id_token|access_token)=)[^&#\s]+/gi, '$1[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]');
}

/**
 * A route as its pattern, never its ids: expo-router's segments ("(app)", "chat", "[id]") become
 * "/chat/[id]". Groups in brackets are dropped.
 */
export function screenName(segments: readonly string[]): string {
  const parts = segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')));
  return '/' + parts.join('/');
}

/** Something that went wrong without crashing, by name only: what Sentry groups it under. */
export type Problem =
  /** Our own security rules stopped something the app does (web). */
  | 'blocked_by_rules'
  /** A picked photo, video or voice note couldn't be read back to upload it. */
  | 'upload_unreadable';

/**
 * What a browser block was about, as a kind and never the address: "blob", "data", "inline", "our
 * own" or "another site". Null for a browser extension's doing, which isn't ours to fix.
 */
export function blockedKind(blocked: string, source: string, origin: string): string | null {
  if (/^[a-z-]*extension:?/i.test(blocked) || /^[a-z-]*extension:/i.test(source)) return null;
  const scheme = /^(blob|data|filesystem|inline|eval|wasm-eval)\b/i.exec(blocked)?.[1];
  if (scheme) return scheme.toLowerCase();
  return blocked === 'self' || blocked.startsWith(origin) ? 'our own' : 'another site';
}
