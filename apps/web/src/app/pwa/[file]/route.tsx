import { ImageResponse } from 'next/og';
import { MarkImage } from '../../brand-image';

/** PNG app icons for the web manifest (Android install, splash screens). */
const ICONS = {
  'icon-192.png': { size: 192, radius: 0.23, inset: 0.08 },
  'icon-512.png': { size: 512, radius: 0.23, inset: 0.08 },
  // Maskable: full-bleed tile, glyph inside the 80% safe zone.
  'maskable-512.png': { size: 512, radius: 0, inset: 0.2 },
} as const;

export const dynamic = 'force-static';

export function generateStaticParams() {
  return Object.keys(ICONS).map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const icon = ICONS[(await params).file as keyof typeof ICONS];
  if (!icon) return new Response('Not found', { status: 404 });
  return new ImageResponse(<MarkImage size={icon.size} radius={icon.radius} inset={icon.inset} />, {
    width: icon.size,
    height: icon.size,
  });
}
