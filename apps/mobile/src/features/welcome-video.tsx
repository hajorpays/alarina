import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { INK } from '@/features/auth-ui';
import { useScreen } from '@/lib/screen';

/**
 * The welcome screen's background (owner, 2026-12-20): a couple laughing in a park, silent and
 * looping across the top of the screen, fading into the ink where the words and buttons sit.
 * Stock footage (Pexels 7741779, "A Couple Date In The Park", Polina Tankilevitch), cropped
 * around the two of them: models, never members, so nothing here says they met on MyAlárinà.
 * With reduced motion it is the still frame.
 */
const CLIP = require('../../assets/video/welcome-bg.mp4');
const STILL = require('../../assets/video/welcome-bg-poster.jpg');
/** Web only: the player there ignores absolute fill and draws the clip at its own size (showing
 * just its top-left corner), so it gets a plain width and height. The phone app is unchanged. */
const WEB_FILL = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;

export function WelcomeVideo() {
  const reduce = useReducedMotion();
  const { height } = useScreen();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: INK }]} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.round(height * 0.68), overflow: 'hidden' }}>
        <Image source={STILL} style={StyleSheet.absoluteFill} contentFit="cover" />
        {reduce ? null : <Clip />}
        {/* Soft at the top for the logo, then into the ink the words sit on. */}
        <LinearGradient
          colors={['rgba(10,10,13,0.4)', 'rgba(10,10,13,0)', 'rgba(10,10,13,0.35)', INK]}
          locations={[0, 0.22, 0.7, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>
    </View>
  );
}

function Clip() {
  const player = useVideoPlayer(CLIP, (p) => {
    p.muted = true;
    p.loop = true;
    // Never stops someone's music or podcast.
    p.audioMixingMode = 'mixWithOthers';
    p.play();
  });
  // On the web the player has no video element until the view mounts, so start it again then.
  useEffect(() => {
    player.play();
  }, [player]);
  return <VideoView player={player} style={Platform.OS === 'web' ? WEB_FILL : StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} playsInline />;
}

/**
 * The same couple, carried on behind the questions before sign-up (ADR 0082): full screen, deeply
 * blurred and darkened, so Get Started feels like walking further into the welcome, not a new page.
 */
export function WelcomeBlur() {
  const reduce = useReducedMotion();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: INK }]} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Image source={STILL} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={Platform.OS === 'web' ? 0 : 40} />
      {reduce ? null : <Clip />}
      <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(10,10,13,0.35)', 'rgba(10,10,13,0.55)', 'rgba(10,10,13,0.88)']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}
