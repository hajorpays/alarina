/** Where the browser may open the realtime socket (the API, when it isn't same-origin). */
export function realtimeSources(origin: string | undefined): string[] {
  if (!origin) return [];
  try {
    const u = new URL(origin);
    return [u.origin, `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}`];
  } catch {
    return [];
  }
}

/**
 * Content Security Policy for every page (ADR 0050). Scripts run only with this request's nonce
 * (Next.js adds it to its own scripts) and whatever those load ('strict-dynamic'), so an injected
 * <script> or inline handler never runs. No plugins, no <base> hijack, forms only to us, never
 * framed; connections only to us and the realtime socket. Inline style attributes stay allowed
 * (React `style` props); dev also needs eval for fast refresh and a socket for hot reload.
 */
export function buildCsp(nonce: string, opts: { isDev: boolean; realtimeOrigin?: string }): string {
  const { isDev } = opts;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${realtimeSources(opts.realtimeOrigin).join(' ')}${isDev ? ' ws: wss:' : ''}`.replace(/\s+/g, ' ').trim(),
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
