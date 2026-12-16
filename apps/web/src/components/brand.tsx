/**
 * MyAlárinà brand mark (ADR 0031): two rounded strokes, one solid and one translucent, leaning in
 * to make a heart. Two people meeting through a friend; it also reads as a quiet "yes".
 *
 * The same geometry feeds the favicon (app/icon.svg), the PNG app icons (app/pwa/…), the Open
 * Graph image and the mobile app icons, so keep MARK in sync with public/brand/*.svg.
 */
export const BRAND = {
  red: '#f2454b',
  redTop: '#ff5c5c',
  redBottom: '#e83048',
  indigo: '#262a62',
  coral: '#c2412d',
  peach: '#f8dccd',
  marigold: '#e8a33d',
  ivory: '#fbf8f4',
  ink: '#16121c',
} as const;

/** Two round-capped strokes on a 64×64 grid; the right one sits behind at 63% opacity. */
export const MARK = {
  left: 'M20.7 25.06 L32.03 36.38',
  right: 'M43.3 25.06 L31.97 36.38',
  width: 16,
  backOpacity: 0.63,
} as const;

export function LogoMark({
  size = 32,
  tile = false,
  className = '',
  title,
}: {
  size?: number;
  /** Draw on the coral app-icon tile (white strokes); otherwise coral strokes. */
  tile?: boolean;
  className?: string;
  title?: string;
}) {
  const stroke = tile ? '#ffffff' : BRAND.red;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {tile && (
        <>
          <defs>
            <linearGradient id="alarina-tile" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={BRAND.redTop} />
              <stop offset="1" stopColor={BRAND.redBottom} />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="14.3" fill="url(#alarina-tile)" />
        </>
      )}
      <path d={MARK.right} stroke={stroke} strokeOpacity={MARK.backOpacity} strokeWidth={MARK.width} strokeLinecap="round" fill="none" />
      <path d={MARK.left} stroke={stroke} strokeWidth={MARK.width} strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Mark + wordmark. `tone="light"` for dark backgrounds. */
export function Logo({
  size = 30,
  tone = 'dark',
  className = '',
}: {
  size?: number;
  tone?: 'dark' | 'light';
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={size} tile={tone === 'light'} />
      <span
        className={`font-title font-extrabold leading-none ${tone === 'light' ? 'text-snow' : 'text-ink'}`}
        style={{ fontSize: size * 0.82, letterSpacing: '-0.035em' }}
      >
        MyAlárinà
      </span>
    </span>
  );
}
