import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { INK } from '@/features/auth-ui';
import { useScreen } from '@/lib/screen';

/**
 * The welcome screen's background (owner, 2026-12-20): a couple laughing in a park, silent and
 * looping across the top of the screen, fading into the ink where the words and buttons sit.
 * Stock footage (Pexels 7741779, "A Couple Date In The Park", Polina Tankilevitch), cropped to
 * x 551–1469 of the 1920 frame, where both faces stay for the whole loop: models, never members, so nothing here says they met on MyAlárinà.
 * With reduced motion it is the still frame.
 */
const CLIP = require('../../assets/video/welcome-bg.mp4');
const STILL = require('../../assets/video/welcome-bg-poster.jpg');
const CLIP_RATIO = 824 / 700;

export function WelcomeVideo() {
  const reduce = useReducedMotion();
  const { width, height } = useScreen();
  // The clip's own shape (700×824), so no screen trims its sides: both of them stay in view.
  const boxH = Math.round(Math.min(height * 0.68, width * CLIP_RATIO));
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: INK }]} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: boxH, overflow: 'hidden' }}>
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
  // A plain width/height: on the web the player ignores absolute fill and draws the clip at its own
  // size, showing only its top-left corner.
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} playsInline />
    </View>
  );
}
