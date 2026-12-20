import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { INK } from '@/features/auth-ui';

/**
 * The welcome screen's background (owner, 2026-12-20): a quiet street at night, silent, looping,
 * darkened so the words and buttons sit on it. Stock footage (Pexels, "A man and woman walking
 * down the street", Alexander Mass): models, never members, so nothing here says they met on
 * MyAlárinà. With reduced motion it is the still frame.
 */
const CLIP = require('../../assets/video/welcome-bg.mp4');
const STILL = require('../../assets/video/welcome-bg-poster.jpg');

export function WelcomeVideo() {
  const reduce = useReducedMotion();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: INK }]} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      <Image source={STILL} style={StyleSheet.absoluteFill} contentFit="cover" />
      {reduce ? null : <Clip />}
      {/* The ink the words sit on: light at the top, deep where the buttons are. */}
      <LinearGradient
        colors={['rgba(10,10,13,0.45)', 'rgba(10,10,13,0.15)', 'rgba(10,10,13,0.7)', INK]}
        locations={[0, 0.3, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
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
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} playsInline />;
}
