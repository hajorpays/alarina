import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { MEDIA_LIMITS, type MessageView } from '@alarina/shared';
import { IS_WEB } from '@/lib/api';
import { fetchMedia } from '@/lib/chat-media';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { clock } from './chat-media';

/**
 * Voice notes (ADR 0052). Kept apart from the rest of chat media because it needs the audio
 * module, which an older app build may not have: the chat loads this file only when it does.
 */

const SPEEDS = [1, 1.5, 2] as const;

// ─── Voice notes ────────────────────────────────────────────────────────────

/** Bars that look like a waveform; shaped by the message id so each note looks its own. */
function bars(seed: string, n = 28) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const wave = Math.sin((i / n) * Math.PI);
    return 0.25 + 0.75 * (0.35 * wave + 0.65 * ((h >>> 16) / 65535));
  });
}

/** A voice note: play/pause, a waveform that fills as it plays, and 1×, 1.5× or 2× (as WhatsApp). */
export function VoiceNote({ conversationId, m }: { conversationId: string; m: MessageView }) {
  const c = useColors();
  const player = useAudioPlayer(null, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [failed, setFailed] = useState(false);
  const shape = useMemo(() => bars(m.id), [m.id]);
  const total = m.media?.durationMs ?? (status.duration ? status.duration * 1000 : 0);
  const at = status.currentTime * 1000;
  const progress = total ? Math.min(1, at / total) : 0;
  const ink = m.mine ? '#FFFFFF' : c.tint;
  const soft = m.mine ? 'rgba(255,255,255,0.4)' : c.tertiaryLabel;
  const gone = m.media?.state === 'GONE';

  useEffect(() => {
    if (status.didJustFinish) void player.seekTo(0).then(() => player.pause());
  }, [status.didJustFinish, player]);

  async function toggle() {
    haptic.tap();
    if (status.playing) return player.pause();
    if (!loaded) {
      setLoading(true);
      try {
        const uri = await fetchMedia(conversationId, m.id, m.media?.mime ?? 'audio/mp4');
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
        player.replace({ uri });
        setLoaded(true);
      } catch {
        setFailed(true);
        return;
      } finally {
        setLoading(false);
      }
    }
    player.setPlaybackRate(speed, 'high');
    player.play();
  }

  function nextSpeed() {
    haptic.tap();
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
    setSpeed(next);
    player.setPlaybackRate(next, 'high');
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 210, paddingVertical: 2 }}>
      <Pressable
        onPress={() => void toggle()}
        disabled={gone || failed}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
        hitSlop={6}
        style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: m.mine ? '#FFFFFF' : c.tint, opacity: gone || failed ? 0.4 : pressed ? 0.75 : 1 })}
      >
        {loading ? (
          <ActivityIndicator size="small" color={m.mine ? c.tint : '#FFFFFF'} />
        ) : (
          <Icon name={status.playing ? 'pause' : 'play'} size={36} color={m.mine ? c.tint : '#FFFFFF'} />
        )}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 24 }} accessibilityElementsHidden>
          {shape.map((v, i) => (
            <View key={i} style={{ flex: 1, height: Math.max(3, v * 22), borderRadius: 2, backgroundColor: i / shape.length <= progress ? ink : soft }} />
          ))}
        </View>
        <Text variant="caption2" weight="600" style={{ color: m.mine ? 'rgba(255,255,255,0.8)' : c.secondaryLabel }}>
          {failed || gone ? 'Not available' : clock(status.playing || at > 0 ? at : total)}
        </Text>
      </View>
      {loaded ? (
        <Pressable
          onPress={nextSpeed}
          accessibilityRole="button"
          accessibilityLabel={`Playback speed ${speed} times. Change`}
          hitSlop={6}
          style={({ pressed }) => ({ minWidth: 40, height: 24, paddingHorizontal: 6, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: m.mine ? 'rgba(255,255,255,0.2)' : c.fill, opacity: pressed ? 0.7 : 1 })}
        >
          <Text variant="caption1" weight="800" style={{ color: ink }}>
            {speed}×
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ─── Recording ──────────────────────────────────────────────────────────────

const MAX_VOICE_MS = MEDIA_LIMITS.VOICE.seconds * 1000;

/** Voice notes: the phone's recorder, AAC in an M4A file (what the server accepts). */
export function useVoiceRecorder(onFinished: (uri: string, durationMs: number) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string>();

  async function start() {
    if (IS_WEB) return;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError('Allow the microphone in Settings to record a voice note.');
      return;
    }
    setError(undefined);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    haptic.impact();
    setRecording(true);
    limit.current = setTimeout(() => void stopRef.current(true), MAX_VOICE_MS);
  }

  async function stop(send: boolean) {
    if (!recording) return;
    clearTimeout(limit.current);
    const duration = state.durationMillis;
    await recorder.stop();
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (send && recorder.uri && duration >= 700) onFinished(recorder.uri, duration);
    else if (send) haptic.warning();
  }

  // At the limit, the note is sent as it is.
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => () => clearTimeout(limit.current), []);

  return { recording, durationMs: state.durationMillis, start, stop, error, clearError: () => setError(undefined) };
}

/** Replaces the text field while recording: a pulsing dot and the time, bin or send. */
export function RecordingBar({ durationMs, onCancel, onSend }: { durationMs: number; onCancel: () => void; onSend: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!reduce) pulse.set(withRepeat(withTiming(0.25, { duration: 600 }), -1, true));
  }, [reduce, pulse]);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 42 }}>
      <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete recording" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <Icon name="trash" size={20} color={c.secondaryLabel} />
      </Pressable>
      <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.tint }, dot]} />
      <Text variant="body" weight="600" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>
        {clock(durationMs)}
      </Text>
      <Pressable
        onPress={onSend}
        accessibilityRole="button"
        accessibilityLabel="Send voice note"
        hitSlop={6}
        style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] })}
      >
        <Icon name="send" size={17} color="#FFFFFF" weight="bold" />
      </Pressable>
    </Animated.View>
  );
}

