import { ImageResponse } from 'next/og';
import { BRAND } from '@/components/brand';
import { MarkImage } from './brand-image';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'MyAlárinà — Love finds you through your people';

/** Link preview card (WhatsApp, iMessage). Deliberately generic: no names, no faces. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background: BRAND.ink,
        color: BRAND.ivory,
        fontFamily: 'serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <MarkImage size={88} />
        <span style={{ fontSize: 52 }}>MyAlárinà</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span style={{ fontSize: 76, lineHeight: 1.05, maxWidth: 900 }}>
          Love finds you through your people.
        </span>
        <span style={{ fontSize: 30, color: BRAND.ivory, fontFamily: 'sans-serif' }}>
          Private by default · Trusted by design · Your choice, always
        </span>
      </div>
      <div
        style={{
          position: 'absolute',
          right: -120,
          top: -120,
          width: 520,
          height: 520,
          borderRadius: 520,
          border: `40px solid ${BRAND.red}`,
          opacity: 0.35,
          display: 'flex',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: 150,
          top: 170,
          width: 90,
          height: 90,
          borderRadius: 90,
          background: BRAND.red,
          display: 'flex',
        }}
      />
    </div>,
    size,
  );
}
