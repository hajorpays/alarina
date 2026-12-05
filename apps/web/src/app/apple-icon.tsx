import { ImageResponse } from 'next/og';
import { MarkImage } from './brand-image';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** iOS home-screen icon. iOS applies its own corner mask, so the tile is full-bleed. */
export default function AppleIcon() {
  return new ImageResponse(<MarkImage size={180} radius={0} inset={0.1} />, size);
}
