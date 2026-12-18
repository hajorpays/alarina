import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { MEDIA_LIMITS, type MessageView } from '@alarina/shared';
import { IS_WEB } from '@/lib/api';
import { fetchMedia } from '@/lib/chat-media';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Glass, GlassButton } from '@/ui/kit';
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
const CANCEL_AT = 110;
/** Slide this far up while holding and it keeps recording hands-free. */
const LOCK_AT = 80;
/** Shortest note worth sending; a tap is a hint, not a note. */
const MIN_NOTE_MS = 700;
const LEVELS_KEPT = 160;

/**
 * Where a voice note is:
 * - holding: the mic is held; let go to send, slide left to cancel, slide up to lock.
 * - locked: recording hands-free, with bin, pause and send.
 * - paused: locked and paused; carry on, bin or send.
 * - cancelling: the short "into the bin" moment after a cancel.
 */
export type VoicePhase = 'idle' | 'holding' | 'locked' | 'paused' | 'cancelling';

/** The microphone's level (dB, about -160 to 0) as 0 to 1 for the waveform. */
const level = (db: number | undefined) => (db == null ? 0 : Math.min(1, Math.max(0, (db + 50) / 45)));

/**
 * Voice notes as WhatsApp does them. Press and hold the mic: it records at once. Let go to send,
 * slide left to cancel, slide up to lock and record hands-free; then pause and carry on, bin it
 * or send it. The phone's recorder, AAC in an M4A file (what the server accepts).
 */
export function useVoiceRecorder(onFinished: (uri: string, durationMs: number) => void) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [durationMs, setDurationMs] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [error, setError] = useState<string>();
  /** The finger's drag while holding: left to cancel, up to lock. */
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  // Refs, so a release that lands while the recorder is still starting is never lost.
  const active = useRef(false);
  const starting = useRef<Promise<void> | null>(null);
  const held = useRef(false);
  const stopRef = useRef<(send: boolean) => Promise<void>>(async () => {});

  // While recording: the time, the live waveform, and the length limit (sent as it is).
  useEffect(() => {
    if (phase !== 'holding' && phase !== 'locked') return;
    const t = setInterval(() => {
      const s = recorder.getStatus();
      setDurationMs(s.durationMillis);
      setLevels((l) => [...l.slice(-(LEVELS_KEPT - 1)), level(s.metering)]);
      if (s.durationMillis >= MAX_VOICE_MS) void stopRef.current(true);
    }, 100);
    return () => clearInterval(t);
  }, [phase, recorder]);

  async function begin() {
    if (IS_WEB) return;
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError('Allow the microphone in Settings to record a voice note.');
      return;
    }
    // Let go while the phone was asking: nothing to record.
    if (!held.current) return;
    setError(undefined);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    if (!held.current) return;
    recorder.record();
    active.current = true;
    haptic.impact();
    setPhase('holding');
  }

  /** The finger went down on the mic. */
  function start() {
    held.current = true;
    dx.set(0);
    dy.set(0);
    setDurationMs(0);
    setLevels([]);
    starting.current = begin().finally(() => {
      starting.current = null;
    });
    return starting.current;
  }

  async function stop(send: boolean) {
    held.current = false;
    if (starting.current) await starting.current;
    if (!active.current) {
      setPhase('idle');
      // A quick tap never started recording: say how it works (unless the microphone was refused).
      if (send) setError((e) => e ?? 'Hold to record, release to send.');
      return;
    }
    active.current = false;
    const duration = recorder.getStatus().durationMillis;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!send) {
      // Into the bin, then the message bar comes back.
      haptic.warning();
      setPhase('cancelling');
      setTimeout(() => setPhase((p) => (p === 'cancelling' ? 'idle' : p)), 950);
      return;
    }
    setPhase('idle');
    if (recorder.uri && duration >= MIN_NOTE_MS) onFinished(recorder.uri, duration);
    else {
      haptic.warning();
      setError('Hold to record, release to send.');
    }
  }
  useEffect(() => {
    stopRef.current = stop;
  });

  function lock() {
    held.current = false;
    haptic.impact();
    setPhase('locked');
  }

  function pause() {
    if (!active.current) return;
    recorder.pause();
    setDurationMs(recorder.getStatus().durationMillis);
    haptic.tap();
    setPhase('paused');
  }

  function resume() {
    if (!active.current) return;
    recorder.record();
    haptic.tap();
    setPhase('locked');
  }

  return {
    phase,
    /** The bar is the recorder's (holding, locked, paused or the bin moment). */
    recording: phase !== 'idle',
    locked: phase === 'locked' || phase === 'paused',
    durationMs,
    levels,
    dx,
    dy,
    start,
    stop,
    lock,
    pause,
    resume,
    error,
    clearError: () => setError(undefined),
  };
}

export type VoiceRecorder = ReturnType<typeof useVoiceRecorder>;

/**
 * The round coral mic. The finger touching it starts recording; while it's held the button stays
 * put, a little lighter, with the lock floating above it (as WhatsApp). Let go to send, slide left
 * to cancel, slide up to lock.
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
      holding.set(withTiming(1, { duration: 160 }));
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
        holding.set(withTiming(0, { duration: 160 }));
        scheduleOnRN(cancel);
      } else if (-up >= LOCK_AT) {
        done.set(true);
        holding.set(withTiming(0, { duration: 160 }));
        scheduleOnRN(lock);
      }
    },
    onFinalize: () => {
      'worklet';
      holding.set(withTiming(0, { duration: 160 }));
      dx.set(withTiming(0, { duration: 200 }));
      dy.set(withTiming(0, { duration: 200 }));
      if (!done.get()) scheduleOnRN(send);
      done.set(false);
    },
  });
  const button = useAnimatedStyle(() => ({ opacity: 1 - holding.get() * 0.45, transform: [{ scale: 1 + holding.get() * 0.08 }] }));
  // The lock pill rises above the mic; sliding up draws it down towards the finger.
  const pill = useAnimatedStyle(() => ({
    opacity: holding.get(),
    transform: [{ translateY: (1 - holding.get()) * 30 + Math.max(-LOCK_AT, dy.get()) * 0.35 }],
  }));
  const chevron = useAnimatedStyle(() => ({ opacity: 1 + Math.max(-1, dy.get() / (LOCK_AT * 0.6)) }));
  return (
    <View style={{ width: 44, height: 44 }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, bottom: 58, width: 44, height: 96, borderRadius: 22, overflow: 'hidden' }, pill]}>
        <Glass style={{ flex: 1, borderRadius: 22, alignItems: 'center', paddingTop: 16, gap: 10 }}>
          <Icon name="lockLine" size={19} color={c.label} weight="regular" />
          <Animated.View style={chevron}>
            <Icon name="chevronUp" size={14} color={c.secondaryLabel} weight="medium" />
          </Animated.View>
        </Glass>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Record a voice note"
          accessibilityHint="Press and hold to record, let go to send"
          style={[{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }, button]}
        >
          <Icon name="mic" size={20} color="#FFFFFF" />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/**
 * In place of the +, the text box and the camera while the mic is held (as WhatsApp): a blinking
 * red mic and the time on the left, "Slide to cancel ‹" moving with the finger. On a cancel the mic
 * jumps up and drops into a bin that rises to catch it, then the message bar comes back.
 */
export function HoldBar({ rec }: { rec: VoiceRecorder }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const cancelling = rec.phase === 'cancelling';
  const blink = useSharedValue(1);
  const micY = useSharedValue(0);
  const micTurn = useSharedValue(0);
  const micGone = useSharedValue(1);
  const binY = useSharedValue(40);
  useEffect(() => {
    if (!reduce && !cancelling) blink.set(withRepeat(withTiming(0.25, { duration: 520 }), -1, true));
  }, [reduce, cancelling, blink]);
  useEffect(() => {
    if (!cancelling) return;
    blink.set(1);
    if (reduce) {
      micGone.set(withTiming(0, { duration: 200 }));
      return;
    }
    micY.set(withSequence(withTiming(-58, { duration: 300, easing: Easing.out(Easing.quad) }), withTiming(6, { duration: 280, easing: Easing.in(Easing.quad) })));
    micTurn.set(withTiming(1, { duration: 580 }));
    micGone.set(withDelay(520, withTiming(0, { duration: 80 })));
    binY.set(withSequence(withDelay(220, withTiming(0, { duration: 220 })), withDelay(260, withTiming(44, { duration: 220 }))));
  }, [cancelling, reduce, blink, micY, micTurn, micGone, binY]);

  const micStyle = useAnimatedStyle(() => ({ opacity: blink.get() * micGone.get(), transform: [{ translateY: micY.get() }, { rotate: `${micTurn.get() * -200}deg` }] }));
  const binStyle = useAnimatedStyle(() => ({ transform: [{ translateY: binY.get() }] }));
  const slide = useAnimatedStyle(() => ({
    opacity: 1 + Math.max(-1, rec.dx.get() / CANCEL_AT),
    transform: [{ translateX: rec.dx.get() }],
  }));
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', height: 44, paddingLeft: space.sm }}>
      <View style={{ width: 24, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ position: 'absolute', bottom: 2 }, binStyle]}>
          <Icon name="trashLine" size={22} color={c.secondaryLabel} weight="regular" />
        </Animated.View>
        <Animated.View style={micStyle}>
          <Icon name="mic" size={21} color={c.red} />
        </Animated.View>
      </View>
      {cancelling ? null : (
        <>
          <Text variant="body" style={{ marginLeft: space.sm, width: 52, fontVariant: ['tabular-nums'] }}>
            {clock(rec.durationMs)}
          </Text>
          <Animated.View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingRight: space.lg }, slide]}>
            <Text variant="body" color="secondaryLabel">
              Slide to cancel
            </Text>
            <Icon name="back" size={15} color={c.secondaryLabel} weight="medium" />
          </Animated.View>
        </>
      )}
    </View>
  );
}

/** The live waveform: newest on the right, quiet moments as dots (as WhatsApp). */
function LiveWave({ levels, color }: { levels: number[]; color: string }) {
  const [width, setWidth] = useState(0);
  const fit = Math.max(1, Math.floor(width / 4));
  const shown = levels.slice(-fit);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flex: 1, height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, overflow: 'hidden' }}>
      {shown.map((v, i) => (
        <View key={i} style={{ width: 2, height: Math.max(2, Math.round(v * 26)), borderRadius: 1, backgroundColor: color }} />
      ))}
    </View>
  );
}

/**
 * Locked: recording hands-free, in two rows (as WhatsApp). On top, the time and the live waveform;
 * below, the bin, pause (a mic to carry on once paused) and send.
 */
export function LockedPanel({ rec }: { rec: VoiceRecorder }) {
  const c = useColors();
  const paused = rec.phase === 'paused';
  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ flex: 1, gap: 10 }}>
      <Glass style={{ height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg }}>
        <Text variant="body" weight="600" style={{ fontVariant: ['tabular-nums'], minWidth: 44 }}>
          {clock(rec.durationMs)}
        </Text>
        <LiveWave levels={rec.levels} color={paused ? c.secondaryLabel : c.label} />
      </Glass>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
        <GlassButton icon="trashLine" label="Delete recording" size={44} weight="regular" iconScale={0.5} color={c.red} onPress={() => void rec.stop(false)} />
        {paused ? (
          <GlassButton icon="micLine" label="Carry on recording" size={44} weight="regular" iconScale={0.5} onPress={rec.resume} />
        ) : (
          <GlassButton icon="pauseBare" label="Pause recording" size={44} weight="regular" iconScale={0.42} onPress={rec.pause} />
        )}
        <Pressable
          onPress={() => void rec.stop(true)}
          accessibilityRole="button"
          accessibilityLabel="Send voice note"
          hitSlop={6}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
          <Icon name="paperplane" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </Animated.View>
  );
}
