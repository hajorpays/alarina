import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { toQR } from 'toqr';

/** Error correction H: a photo can sit over the middle and it still scans. */
const EC_HIGH = 2;

/**
 * A QR code drawn the modern way: soft dots, rounded corner squares, and room in the middle for
 * your photo. Any phone camera reads it; it opens your friend link.
 */
export function FriendQr({ value, size, color = '#111114', children }: { value: string; size: number; color?: string; children?: React.ReactNode }) {
  const { n, dots } = useMemo(() => {
    const bits = toQR(value, EC_HIGH);
    const n = Math.round(Math.sqrt(bits.length));
    // The three corner squares are drawn on their own; the middle is left clear for the photo.
    const finder = (x: number, y: number) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
    const hole = Math.ceil(n * 0.24);
    const lo = Math.floor((n - hole) / 2);
    const middle = (x: number, y: number) => x >= lo && x < lo + hole && y >= lo && y < lo + hole;
    let d = '';
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (!bits[y * n + x] || finder(x, y) || middle(x, y)) continue;
        // A dot of radius 0.42 at the module's centre.
        d += `M${x + 0.08} ${y + 0.5}a0.42 0.42 0 1 0 0.84 0a0.42 0.42 0 1 0 -0.84 0`;
      }
    return { n, dots: d };
  }, [value]);

  const corner = (x: number, y: number) => (
    <>
      <Rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={2} fill="none" stroke={color} strokeWidth={1} />
      <Rect x={x + 2} y={y + 2} width={3} height={3} rx={1} fill={color} />
    </>
  );

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`-1 -1 ${n + 2} ${n + 2}`}>
        <Path d={dots} fill={color} />
        {corner(0, 0)}
        {corner(n - 7, 0)}
        {corner(0, n - 7)}
      </Svg>
      {children ? <View style={{ position: 'absolute' }}>{children}</View> : null}
    </View>
  );
}
