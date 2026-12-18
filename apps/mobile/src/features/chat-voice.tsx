import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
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
import { Glass } from '@/ui/kit';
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
/** Slide this far left while holding and the recording is thrown away (as WhatsApp). */
const CANCEL_AT = 120;
/** Slide this far up while holding and it keeps recording hands-free. */
const LOCK_AT = 90;

/**
 * Voice notes as WhatsApp does them: press and hold the mic to record, let go to send. Slide left
 * to cancel, slide up to lock and record hands-free (then send or bin from the bar). The phone's
 * recorder, AAC in an M4A file (what the server accepts).
 */
export function useVoiceRecorder(onFinished: (uri: string, durationMs: number) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string>();
  /** The finger's drag while holding: left to cancel, up to lock. */
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  // Refs, so a release that lands while the recorder is still starting is never lost.
  const active = useRef(false);
  const starting = useRef<Promise<void> | null>(null);
  const held = useRef(false);

  async function begin() {
    if (IS_WEB) return;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError('Allow the microphone in Settings to record a voice note.');
      return;
    }
    if (!held.current) return;
    setError(undefined);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    active.current = true;
    haptic.impact();
    setRecording(true);
    limit.current = setTimeout(() => void stopRef.current(true), MAX_VOICE_MS);
  }

  /** The finger went down on the mic. */
  function start() {
    held.current = true;
    dx.set(0);
    dy.set(0);
    starting.current = begin().finally(() => {
      starting.current = null;
    });
    return starting.current;
  }

  async function stop(send: boolean) {
    held.current = false;
    if (starting.current) await starting.current;
    setLocked(false);
    if (!active.current) return;
    active.current = false;
    clearTimeout(limit.current);
    const duration = recorder.currentTime * 1000 || state.durationMillis;
    await recorder.stop();
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (send && recorder.uri && duration >= 700) onFinished(recorder.uri, duration);
    else if (send) {
      haptic.warning();
      setError('Hold to record, release to send.');
    } else haptic.tap();
  }

  function lock() {
    held.current = false;
    setLocked(true);
    haptic.impact();
  }

  // At the limit, the note is sent as it is.
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });
  useEffect(() => () => clearTimeout(limit.current), []);

  return { recording, locked, durationMs: state.durationMillis, dx, dy, start, stop, lock, error, clearError: () => setError(undefined) };
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>;

/**
 * The round coral mic. Press and hold to record; while held it grows and follows the finger, with
 * the lock floating above it. Let go to send, slide left to cancel, slide up to lock.
 */
export function HoldMic({ rec }: { rec: VoiceRecorder }) {
  const c = useColors();
  const { dx, dy } = rec;
  const holding = useSharedValue(0);
  const done = useSharedValue(false);
  // Plain functions on the app's side: the gesture runs on the UI thread and can only hand these
  // over by reference (a function made inside the gesture can't run here).
  const begin = () => void rec.start();
  const send = () => void rec.stop(true);
  const cancel = () => void rec.stop(false);
  const lock = () => rec.lock();
  const pan = usePanGesture({
    minDistance: 2,
    shouldCancelWhenOutside: false,
    // The finger touching the mic starts the recording; no movement needed.
    onBegin: () => {
      'worklet';
      done.set(false);
      holding.set(withSpring(1, { damping: 16, stiffness: 240 }));
      scheduleOnRN(begin);
    },
    onUpdate: (e) => {
      'worklet';
      if (done.get()) return;
      // One direction at a time, as WhatsApp: whichever way the finger went further.
      const left = Math.min(0, e.translationX);
      const up = Math.min(0, e.translationY);
      if (-left > -up) {
        dx.set(left);
        dy.set(0);
      } else {
        dy.set(up);
        dx.set(0);
      }
      if (-left >= CANCEL_AT) {
        done.set(true);
        scheduleOnRN(cancel);
      } else if (-up >= LOCK_AT) {
        done.set(true);
        scheduleOnRN(lock);
      }
    },
    onFinalize: () => {
      'worklet';
      holding.set(withSpring(0, { damping: 16, stiffness: 240 }));
      dx.set(withSpring(0));
      dy.set(withSpring(0));
      if (!done.get()) scheduleOnRN(send);
      done.set(false);
    },
  });
  const ball = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.get() * 0.9 }, { translateY: dy.get() * 0.9 }, { scale: 1 + holding.get() * 0.75 }],
  }));
  const lockPill = useAnimatedStyle(() => ({
    opacity: holding.get(),
    transform: [{ translateY: -66 - holding.get() * 14 + Math.max(-LOCK_AT, dy.get()) * 0.5 }, { scale: 0.6 + holding.get() * 0.4 }],
  }));
  return (
    <View style={{ width: 44, height: 44 }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 2, top: 0, width: 40, paddingVertical: 10, borderRadius: 20, alignItems: 'center', gap: 6 }, lockPill]}>
        <Glass style={{ position: 'absolute', inset: 0, borderRadius: 20 }} />
        <Icon name="lockLine" size={18} color={c.label} />
        <Icon name="chevronUp" size={14} color={c.secondaryLabel} />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Record a voice note"
          accessibilityHint="Press and hold to record, let go to send"
          style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }, ball]}
        >
          <Icon name="mic" size={20} color="#FFFFFF" />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/**
 * Takes the place of the +, the text box and the camera while the mic is held: a blinking red mic
 * and the time on the left, "Slide to cancel" in the middle, moving with the finger (as WhatsApp).
 */
export function HoldBar({ rec }: { rec: VoiceRecorder }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!reduce) pulse.set(withRepeat(withTiming(0.2, { duration: 550 }), -1, true));
  }, [reduce, pulse]);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  const slide = useAnimatedStyle(() => ({
    opacity: 1 + Math.max(-1, rec.dx.get() / CANCEL_AT),
    transform: [{ translateX: rec.dx.get() * 0.6 }],
  }));
  return (
    <Animated.View entering={FadeIn.duration(120)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingLeft: space.sm }}>
      <Animated.View style={dot}>
        <Icon name="mic" size={20} color={c.red} />
      </Animated.View>
      <Text variant="body" style={{ marginLeft: space.sm, width: 54, fontVariant: ['tabular-nums'] }}>
        {clock(rec.durationMs)}
      </Text>
      <Animated.View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }, slide]}>
        <Text variant="subheadline" color="secondaryLabel">
          Slide to cancel
        </Text>
        <Icon name="back" size={14} color={c.secondaryLabel} />
      </Animated.View>
    </Animated.View>
  );
}

/** Locked: recording hands-free. A bin, the blinking dot and the time, and send (as WhatsApp). */
export function RecordingBar({ durationMs, onCancel, onSend }: { durationMs: number; onCancel: () => void; onSend: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!reduce) pulse.set(withRepeat(withTiming(0.25, { duration: 600 }), -1, true));
  }, [reduce, pulse]);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}>
      <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete recording" style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Icon name="trashLine" size={22} color={c.label} />
      </Pressable>
      <Glass style={{ flex: 1, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg }}>
        <Animated.View style={[{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: c.red }, dot]} />
        <Text variant="body" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>
          {clock(durationMs)}
        </Text>
        <Icon name="lock" size={14} color={c.secondaryLabel} />
      </Glass>
      <Pressable
        onPress={onSend}
        accessibilityRole="button"
        accessibilityLabel="Send voice note"
        hitSlop={6}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] })}
      >
        <Icon name="paperplane" size={18} color="#FFFFFF" />
      </Pressable>
    </Animated.View>
  );
}
