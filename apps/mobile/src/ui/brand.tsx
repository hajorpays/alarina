import { Image } from 'expo-image';
import { Platform, View } from 'react-native';
import { useColors } from '@/theme/use-theme';
import { Text } from './primitives';

const MARK = require('../../assets/images/brand-mark.png');

/**
 * The app-icon tile (ADR 0031): a coral squircle with two rounded strokes leaning in to make a
 * heart. One solid, one translucent: two people meeting through a friend.
 */
export function BrandTile({ size = 72 }: { size?: number }) {
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="MyAlárinà"
      style={{
        width: size,
        height: size,
        // Match the squircle's corners (they curve over about 22% of the width). Without it the
        // shadow is drawn around a square box, and on the web its corners show past the tile's
        // rounded edges as a pale outline.
        borderRadius: size * 0.225,
        borderCurve: 'continuous',
        shadowColor: '#E83048',
        shadowOpacity: 0.3,
        shadowRadius: size * 0.18,
        shadowOffset: { width: 0, height: size * 0.08 },
        elevation: 6,
      }}
    >
      <Image source={MARK} style={{ width: size, height: size }} contentFit="contain" accessible={false} />
    </View>
  );
}

/**
 * The name in SF Pro Display Heavy with tight tracking (Roboto Black on Android): crisp, modern,
 * no serif.
 */
export function Wordmark({ size = 34, color }: { size?: number; color?: string }) {
  const c = useColors();
  return (
    <Text
      allowFontScaling={false}
      accessibilityRole="header"
      style={{
        fontSize: size,
        lineHeight: size * 1.12,
        fontWeight: '800',
        letterSpacing: Platform.OS === 'ios' ? -size * 0.035 : -size * 0.02,
        color: color ?? c.label,
      }}
    >
      MyAlárinà
    </Text>
  );
}

/** Tile + name side by side. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.32 }}>
      <BrandTile size={size} />
      <Wordmark size={size * 0.78} />
    </View>
  );
}
