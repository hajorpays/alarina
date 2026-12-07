const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_LIKE = /^[A-Za-z0-9_-]{16,}$/;

/**
 * The path of a request, safe to log: no query string, and any segment that looks like a secret
 * (a link token such as a guest's private status link) replaced with ":token". Route words are
 * lowercase with hyphens, so a long segment with a digit, capital or underscore is treated as secret. Record ids (UUIDs)
 * stay, so logs remain useful. Tokens in logs would let anyone with log access act as the holder.
 */
export function loggablePath(url: string | undefined): string | undefined {
  if (!url) return url;
  const path = url.split('?')[0]!.split('#')[0]!;
  return path
    .split('/')
    .map((seg) => {
      let s = seg;
      try {
        s = decodeURIComponent(seg);
      } catch {
        return ':token';
      }
      return !UUID.test(s) && SECRET_LIKE.test(s) && (/[0-9A-Z_]/.test(s) || s.length > 40) ? ':token' : seg;
    })
    .join('/');
}
