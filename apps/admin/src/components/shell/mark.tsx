/**
 * The MyAlárinà mark: two rounded strokes leaning in to make a heart, white on the coral squircle
 * (docs/brand.md › Logo). Kept as its own small SVG so the admin app has no dependency on apps/web.
 */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="MyAlárinà">
      <defs>
        <linearGradient id="mark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF5C5C" />
          <stop offset="1" stopColor="#E83048" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#mark-bg)" />
      <path d="M32 46 L19 31 a7.5 7.5 0 0 1 13 -7" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M32 46 L45 31 a7.5 7.5 0 0 0 -13 -7" fill="none" stroke="#fff" strokeOpacity="0.63" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
