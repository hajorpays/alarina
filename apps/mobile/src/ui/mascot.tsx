import { Image } from 'expo-image';
import { useEffect } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

export type MascotName = 'Obi' | 'Phebe';

export const mascotName = (name: string | undefined | null): MascotName => (name === 'Obi' ? 'Obi' : 'Phebe');

/**
 * The companion (ADR 0039): a soft coral speech bubble you could pick up, because MyAlárinà means
 * "go-between". Obi wears a fila, Phebe a gele. Modelled and rendered in 3D (the model and how to
 * render it again are in `docs/mascot/`); not AI images.
 *
 * `peek` holds the edge of a sheet: the picture's body ends at `LEDGE` and the paws hang over it.
 */
const ART = {
  Obi: {
    peek: { move: require('../../assets/images/mascot/obi-peek.webp'), still: require('../../assets/images/mascot/obi-peek-still.webp') },
    wave: { move: require('../../assets/images/mascot/obi-wave.webp'), still: require('../../assets/images/mascot/obi-wave-still.webp') },
    stand: require('../../assets/images/mascot/obi-stand.webp'),
    face: require('../../assets/images/mascot/obi-face.webp'),
  },
  Phebe: {
    peek: { move: require('../../assets/images/mascot/phebe-peek.webp'), still: require('../../assets/images/mascot/phebe-peek-still.webp') },
    wave: { move: require('../../assets/images/mascot/phebe-wave.webp'), still: require('../../assets/images/mascot/phebe-wave-still.webp') },
    stand: require('../../assets/images/mascot/phebe-stand.webp'),
    face: require('../../assets/images/mascot/phebe-face.webp'),
  },
} as const;

/** How far down the `peek` picture the sheet's edge sits. */
export const LEDGE = 0.75;

/** Obi or Phebe moving: waving in the open, or holding a sheet's edge. Still with reduced motion. */
export function Fuzzy({ name, pose, size }: { name: MascotName; pose: 'peek' | 'wave'; size: number }) {
  const reduce = useReducedMotion();
  const art = ART[name][pose];
  return <Image source={reduce ? art.still : art.move} placeholder={art.still} placeholderContentFit="contain" contentFit="contain" transition={0} style={{ width: size, height: size }} accessibilityLabel={name} />;
}

/** The companion anywhere in the app: `cheer` waves; small sizes use a tight crop. */
export function Mascot({ name, size = 96, mood = 'happy', still, calm, style }: { name: MascotName; size?: number; mood?: 'happy' | 'cheer' | 'calm'; still?: boolean; /** No pop-in: it arrives some other way. */ calm?: boolean; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const pops = !still && !calm && !reduce;
  const pop = useSharedValue(pops ? 0.6 : 1);
  useEffect(() => {
    if (pops) pop.set(withSpring(1, { damping: 9, stiffness: 180 }));
  }, [pops, pop]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <View style={[{ width: size, height: size }, style]} accessibilityRole="image" accessibilityLabel={name}>
      <Animated.View style={[{ width: size, height: size, transformOrigin: 'bottom' }, motion]}>
        {mood === 'cheer' && !still ? (
          <Fuzzy name={name} pose="wave" size={size} />
        ) : (
          <Image source={size < 60 ? ART[name].face : ART[name].stand} contentFit="contain" transition={0} style={{ width: size, height: size }} accessible={false} />
        )}
      </Animated.View>
    </View>
  );
}
