import { router, usePathname, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CompanionCheckInResponse } from '@alarina/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { haptic, Text } from '@/ui/primitives';
import { setActiveCircle } from '@/features/active-circle';
import { DUR, exitMs } from '@/ui/motion';

/**
 * The companion checking in (ADR 0044). At most once a day, and only when there's something real to
 * say: someone new in your circle, people Interested in you, how a recent match went, a friend's
 * circle, setup to finish. No small talk. It never blocks the screen, goes away on its own, and can
 * be turned off (here, or in You).
 */
export const CHECK_INS_KEY = 'alarina.companion.checkins.v1';
const SEEN_KEY = 'alarina.companion.seen.v1';
const LAST_KEY = 'alarina.companion.last.v1';
/** Not more often than once a day. */
const GAP_MS = 22 * 3_600_000;
/** Wait a little after opening, so it never lands on top of the word for the day. */
const SETTLE_MS = 9_000;
/** Goes away on its own if left alone. */
const LINGER_MS = 14_000;
/** Screens where it would get in the way. */
const QUIET = ['/journey', '/onboarding', '/i/', '/r/', '/c/', '/chats/', '/person/', '/preview', '/photos', '/help'];
const TAB_BAR = Platform.OS === 'ios' ? 84 : 64;

export async function checkInsOn(): Promise<boolean> {
  return ((await prefs.get(CHECK_INS_KEY).catch(() => null)) ?? 'on') !== 'off';
}
export async function setCheckInsOn(on: boolean): Promise<void> {
  await prefs.set(CHECK_INS_KEY, on ? 'on' : 'off').catch(() => undefined);
}

/** A quick answer: a rating (no text), or a place to go. */
type Reply = { label: string; answer: string; rating: number | null; topic?: 'INTRODUCTIONS' | 'OVERALL'; href?: string };
type Card = { key: string; text: string; action?: { label: string; href: string } | null; replies?: Reply[] };

/**
 * "How did it go with your match?": one tap sends a rating on introductions (ADR 0020). It's
 * about how matching works for you, never about the person, and never says who.
 */
const FOLLOW_UP_REPLIES: Reply[] = [
  { label: 'Went well', rating: 5, answer: 'I love that. Go gently, and enjoy getting to know them.' },
  { label: 'It was okay', rating: 3, answer: 'Thanks for telling me. It helps me find you better people.' },
  { label: 'Not for me', rating: 1, answer: 'Thanks for being honest. Not every match is the one, and that’s fine.' },
];
/**
 * "How's it going?" twice a week (ADR 0053). "All good" is a rating on the app overall, nothing
 * more; "Something's up" opens a note to the team.
 */
const CARE_REPLIES: Reply[] = [
  { label: 'All good', rating: 5, topic: 'OVERALL', answer: 'Love to hear it. I’m around if anything changes.' },
  { label: 'Something’s up', rating: null, answer: '', href: '/help/new?via=COMPANION' },
];
const asCard = (k: NonNullable<CompanionCheckInResponse['checkIn']>, key = k.key): Card => ({
  key,
  text: k.text,
  action: k.kind === 'CARE' ? null : k.action,
  replies: k.kind === 'MATCH_FOLLOW_UP' ? FOLLOW_UP_REPLIES : k.kind === 'CARE' ? CARE_REPLIES : undefined,
});
/** For the development preview when the server has nothing to say. */
const SAMPLE_FOLLOW_UP: Card = { key: 'sample:follow-up', text: 'How did it go with your match? One tap helps me find you better people.', replies: FOLLOW_UP_REPLIES };
const SAMPLE_CARE: Card = { key: 'sample:care', text: 'Just checking in on you. How’s MyAlárinà treating you this week?', replies: CARE_REPLIES };

/** Development only: show a check-in now, ignoring pacing. Cycles through every kind. */
let previewListener: (() => void) | null = null;
let previewTurn = 0;
export function previewCheckIn() {
  if (__DEV__) previewListener?.();
}

async function readSeen(): Promise<string[]> {
  try {
    const v: unknown = JSON.parse((await prefs.get(SEEN_KEY)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function CompanionCheckIn() {
  const { status } = useSession();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [card, setCard] = useState<Card | null>(null);
  const [name, setName] = useState<'Obi' | 'Phebe'>('Phebe');
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  const consider = useCallback(async () => {
    if (status !== 'signedIn' || card) return;
    if (!(await checkInsOn())) return;
    const now = Date.now();
    const last = Number((await prefs.get(LAST_KEY).catch(() => null)) ?? 0);
    if (now - last < GAP_MS) return;
    let res: CompanionCheckInResponse;
    try {
      res = await api<CompanionCheckInResponse>('/companion/check-in');
    } catch {
      return;
    }
    if (QUIET.some((q) => pathRef.current.startsWith(q))) return;
    const seen = await readSeen();
    // Only something new and real; otherwise, nothing at all.
    if (!res.checkIn || seen.includes(res.checkIn.key)) return;
    const next = asCard(res.checkIn);
    await prefs.set(LAST_KEY, String(now)).catch(() => undefined);
    await prefs.set(SEEN_KEY, JSON.stringify([next.key, ...seen].slice(0, 40))).catch(() => undefined);
    setName(mascotName(res.companion.name));
    setCard(next);
  }, [status, card]);

  // Development: press and hold "Companion check-ins" in You to see one straight away.
  useEffect(() => {
    if (!__DEV__) return;
    previewListener = () => {
      void (async () => {
        let res: CompanionCheckInResponse | null = null;
        try {
          res = await api<CompanionCheckInResponse>('/companion/check-in');
        } catch {
          // Show the sample anyway.
        }
        const server: Card | null = res?.checkIn ? asCard(res.checkIn, `preview:${res.checkIn.key}`) : null;
        const options = [server, SAMPLE_FOLLOW_UP, SAMPLE_CARE].filter((x): x is Card => !!x);
        const next = options[previewTurn++ % options.length]!;
        if (res) setName(mascotName(res.companion.name));
        setCard(null);
        setTimeout(() => setCard({ ...next, key: `${next.key}:${Date.now()}` }), 250);
      })();
    };
    return () => {
      previewListener = null;
    };
  }, []);

  // A little after the app opens, and whenever it comes back to the front.
  useEffect(() => {
    if (status !== 'signedIn') return;
    let t = setTimeout(() => void consider(), SETTLE_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      clearTimeout(t);
      t = setTimeout(() => void consider(), SETTLE_MS);
    });
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [status, consider]);

  if (!card) return null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <Bubble key={card.key} card={card} name={name} bottom={insets.bottom + TAB_BAR + space.sm} onClose={() => setCard(null)} />
    </View>
  );
}

function Bubble({ card, name, bottom, onClose }: { card: Card; name: 'Obi' | 'Phebe'; bottom: number; onClose: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [answer, setAnswer] = useState<Reply | null>(null);
  const [menu, setMenu] = useState(false);
  // A small wave hello: two gentle tilts, then still.
  const tilt = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    const ease = { duration: 220, easing: Easing.inOut(Easing.sin) };
    tilt.set(withDelay(380, withSequence(withTiming(-7, ease), withTiming(6, ease), withTiming(-4, ease), withTiming(0, ease))));
  }, [reduce, tilt]);
  const wave = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.get()}deg` }] }));

  // Leaves on its own, unless you're mid-answer.
  useEffect(() => {
    const t = setTimeout(onClose, answer ? LINGER_MS / 2 : LINGER_MS);
    return () => clearTimeout(t);
  }, [answer, onClose]);

  const go = (href: string) => {
    haptic.tap();
    onClose();
    // A suggestion about one of your circles (Spotlight, a pass): open that circle's tools.
    const circle = /[?&]circle=([\w-]+)/.exec(href)?.[1];
    if (circle) setActiveCircle(circle);
    router.push(href as Href);
  };
  const text = answer ? answer.answer : card.text;
  const action = answer ? null : card.action;

  return (
    <Animated.View
      entering={reduce ? FadeIn.duration(150) : SlideInDown.duration(320).easing(Easing.out(Easing.cubic))}
      exiting={reduce ? FadeOut.duration(120) : SlideOutDown.duration(exitMs(DUR.base))}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, marginHorizontal: space.md, marginBottom: bottom }}
    >
      <Animated.View style={[{ transformOrigin: 'bottom' }, wave]}>
        <Mascot name={name} size={52} mood={answer ? 'cheer' : 'happy'} calm />
      </Animated.View>
      <Animated.View
        entering={FadeIn.delay(reduce ? 0 : 160).duration(200)}
        accessibilityLiveRegion="polite"
        style={{
          flex: 1,
          marginBottom: 10,
          padding: space.md,
          gap: space.sm,
          borderRadius: radius.card - 4,
          borderBottomLeftRadius: 6,
          borderCurve: 'continuous',
          backgroundColor: c.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.separator,
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 6,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption1" weight="800" style={{ color: c.tint, fontFamily: rounded }}>
              {name}
            </Text>
            <Animated.View key={text} entering={FadeIn.duration(180)}>
              <Text variant="subheadline" weight="500" style={{ lineHeight: 20 }}>
                {text}
              </Text>
            </Animated.View>
          </View>
          <Pressable onPress={() => setMenu((m) => !m)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Options" style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, paddingTop: 2 })}>
            <Icon name="more" size={14} color={c.tertiaryLabel} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, paddingTop: 2 })}>
            <Icon name="close" size={13} color={c.tertiaryLabel} />
          </Pressable>
        </View>

        {menu ? (
          <Animated.View entering={FadeIn.duration(150)}>
            <Pressable
              onPress={() => {
                haptic.tap();
                void setCheckInsOn(false);
                onClose();
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ height: 36, borderRadius: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
            >
              <Icon name="bell" size={12} color={c.secondaryLabel} />
              <Text variant="footnote" weight="600" color="secondaryLabel">
                {`Turn off check-ins from ${name}`}
              </Text>
            </Pressable>
          </Animated.View>
        ) : !answer && card.replies ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {card.replies.map((r) => (
              <Pressable
                key={r.label}
                onPress={() => {
                  if (r.href) return go(r.href);
                  haptic.tap();
                  setAnswer(r);
                  // A rating only (on introductions, or the app overall); nothing about who.
                  if (r.rating) void api('/feedback', { method: 'POST', body: { topic: r.topic ?? 'INTRODUCTIONS', rating: r.rating } }).catch(() => undefined);
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: c.tintedFill, opacity: pressed ? 0.7 : 1 })}
              >
                <Text variant="subheadline" weight="600" style={{ color: c.tint }}>
                  {r.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : action ? (
          <Pressable
            onPress={() => go(action.href)}
            accessibilityRole="button"
            style={({ pressed }) => ({ alignSelf: 'flex-start', height: 34, paddingHorizontal: 14, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.tint, opacity: pressed ? 0.8 : 1 })}
          >
            <Text variant="subheadline" weight="600" style={{ color: '#FFFFFF' }}>
              {action.label}
            </Text>
            <Icon name="arrowRight" size={11} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}
