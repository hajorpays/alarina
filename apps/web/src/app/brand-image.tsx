import { BRAND, MARK } from '@/components/brand';

/** The mark as plain JSX for next/og (Satori) image rendering. */
export function MarkImage({
  size,
  tile = true,
  radius = 0.23,
  inset = 0,
}: {
  size: number;
  tile?: boolean;
  /** Corner radius as a fraction of size (0 for full-bleed maskable icons). */
  radius?: number;
  /** Shrinks the glyph toward the centre, for maskable icons' safe zone. */
  inset?: number;
}) {
  const glyph = size * (1 - inset * 2);
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: tile ? `linear-gradient(180deg, ${BRAND.redTop}, ${BRAND.redBottom})` : 'transparent',
        borderRadius: size * radius,
      }}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 64 64">
        <path d={MARK.right} stroke={tile ? '#ffffff' : BRAND.red} strokeOpacity={MARK.backOpacity} strokeWidth={MARK.width} strokeLinecap="round" fill="none" />
        <path d={MARK.left} stroke={tile ? '#ffffff' : BRAND.red} strokeWidth={MARK.width} strokeLinecap="round" fill="none" />
      </svg>
    </div>
  );
}
