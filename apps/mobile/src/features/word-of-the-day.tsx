import * as Sharing from 'expo-sharing';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WORD_THEMES, wordDayNumber, wordDeck, wordForDay, type CompanionToday, type Gender, type WordTheme } from '@alarina/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { clipboard } from '@/lib/native';
import { shareMessage } from '@/lib/share';
import { myInviteLink } from '@/lib/invite';
import { markWordDay } from '@/lib/word-streak';
import { writeWidgetWords } from '@/lib/widget';
import { prefs } from '@/lib/storage';
import { rounded, serif, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { MenuLayer, showActionSheet } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { GlassButton } from '@/ui/kit';
import { Mascot, mascotName } from '@/ui/mascot';
import { haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

const LAST_SHOWN = 'word.lastShownAt';
/** Opening the app again within this long doesn't bring the word back. */
const AGAIN_AFTER_MS = 4 * 3_600_000;
/** Screens where the word would get in the way. */
const QUIET = ['/journey', '/onboarding', '/i/', '/r/'];

/**
 * The word for the day (ADR 0039): when the app opens (no more than every few hours), the
 * companion drops a word of encouragement, and nothing else: suggestions come as check-ins
 * (ADR 0044). The word can be shared as an image.
 */
/** Shared as text, the word carries your friend link (ADR 0071), so whoever likes it can join you. */
async function withLink(text: string): Promise<string> {
  const link = await myInviteLink().catch(() => null);
  return link ? `${text}\n${link}` : text;
}

/**
 * The Word for the day widget's words (ADR 0072), in a fixed shuffled order so neighbouring days
 * differ in theme. Obi is a woman's companion (ADR 0039): her words; otherwise the words for all.
 */
function shareWordsWithWidget(t: CompanionToday | null): void {
  if (!t) return writeWidgetWords([]);
  // With its theme, so the widget shows the same calm photo as the card in the app.
  writeWidgetWords(wordDeck(genderOf(t)).map((w) => ({ text: w.text, theme: w.theme })));
}

/** Obi is a woman's companion, Phebe a man's (ADR 0039). */
function genderOf(t: CompanionToday): Gender {
  return t.companion.name === 'Obi' ? 'WOMAN' : 'MAN';
}

/** Today on this phone's clock, as the widget counts it. */
function localDay(): number {
  return wordDayNumber(new Date(), -new Date().getTimezoneOffset());
}

/**
 * The word for a day, from the same shuffled order the widget uses, so the card in the app always
 * matches the widget. `day` comes from a widget tap (alarina://word?d=…), so after midnight it
 * still opens the word that was on the widget; anything far from today is ignored.
 */
function withWordFor(t: CompanionToday, day?: string): CompanionToday {
  const today = localDay();
  const asked = day !== undefined && /^\d{1,6}$/.test(day) ? Number(day) : NaN;
  const d = Number.isFinite(asked) && Math.abs(asked - today) <= 1 ? asked : today;
  return { ...t, word: wordForDay(genderOf(t), d) };
}

export function WordOfTheDay() {
  const { status } = useSession();
  const path = usePathname();
  const { share: shareParam, d: dayParam } = useGlobalSearchParams<{ share?: string; d?: string }>();
  const [today, setToday] = useState<CompanionToday>();
  const [open, setOpen] = useState(false);
  // The widget's Share button (alarina://word?share=1): the share sheet opens by itself.
  const [autoShare, setAutoShare] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (status !== 'signedIn') {
      checked.current = false;
      // Signed out: the widget goes back to a generic line.
      if (status === 'signedOut') shareWordsWithWidget(null);
      return;
    }
    // The widget's "Today's word" button (alarina://word): show it now, whenever it was last seen.
    if (path === '/word') {
      void api<CompanionToday>('/companion')
        .then((t) => {
          shareWordsWithWidget(t);
          setToday(withWordFor(t, dayParam));
          setAutoShare(shareParam === '1');
          setOpen(true);
          void markWordDay();
          router.replace('/discover');
        })
        .catch(() => router.replace('/discover'));
      return;
    }
    if (checked.current || QUIET.some((q) => path.startsWith(q))) return;
    checked.current = true;
    void (async () => {
      try {
        // Every time the app opens, the widget gets its words (even when the word isn't shown
        // again yet), so a freshly added widget fills in without waiting for the next word.
        const t = await api<CompanionToday>('/companion');
        shareWordsWithWidget(t);
        const last = Number((await prefs.get(LAST_SHOWN).catch(() => null)) ?? 0);
        if (Date.now() - last < AGAIN_AFTER_MS) return;
        setToday(withWordFor(t));
        setOpen(true);
        await prefs.set(LAST_SHOWN, String(Date.now())).catch(() => undefined);
        await markWordDay();
      } catch {
        // Not worth interrupting anyone over; it tries again next time the app opens.
      }
    })();
  }, [status, path, shareParam, dayParam]);

  if (!today) return null;
  return (
    <WordSheet
      today={today}
      visible={open}
      autoShare={autoShare}
      onClose={() => {
        setOpen(false);
        setAutoShare(false);
      }}
    />
  );
}

/**
 * The backdrops for each kind of word: our own calm photos (no AI images), several per theme so the
 * card changes from day to day. `dim` is the dark wash over each one: measured so white text over
 * the middle of the photo stays at 4.5:1 or better. `blur` softens a busy photo into atmosphere.
 */
interface Backdrop {
  src: number;
  dim: number;
  blur?: number;
}
const WARM_BLUR: Backdrop = { src: require('../../assets/images/words/warm-blur.jpg'), dim: 0.4 };
const STILL_SUNSET: Backdrop = { src: require('../../assets/images/words/still-sunset.jpg'), dim: 0.4 };
const LAGOS_SUNSET: Backdrop = { src: require('../../assets/images/covers/lagos-sunset.jpg'), dim: 0.5 };
const SEA_HORIZON: Backdrop = { src: require('../../assets/images/words/sea-horizon.jpg'), dim: 0.4 };
const HAZY_HILLS: Backdrop = { src: require('../../assets/images/words/hazy-hills.jpg'), dim: 0.28 };
const ABUJA: Backdrop = { src: require('../../assets/images/covers/abuja.jpg'), dim: 0.28 };
const SEA_DUSK: Backdrop = { src: require('../../assets/images/words/sea-dusk.jpg'), dim: 0.28 };
const MISTY_MOUNTAINS: Backdrop = { src: require('../../assets/images/words/misty-mountains.jpg'), dim: 0.28 };
const CITY_FOG: Backdrop = { src: require('../../assets/images/covers/city-fog.jpg'), dim: 0.28, blur: 10 };
const SEA_NIGHT: Backdrop = { src: require('../../assets/images/words/sea-night.jpg'), dim: 0.28 };

const BACKDROPS: Record<WordTheme, Backdrop[]> = {
  WORTHY: [WARM_BLUR, STILL_SUNSET, LAGOS_SUNSET],
  LOVED: [STILL_SUNSET, WARM_BLUR, LAGOS_SUNSET],
  HOPEFUL: [SEA_HORIZON, HAZY_HILLS, ABUJA],
  OPEN: [HAZY_HILLS, SEA_HORIZON, ABUJA],
  PATIENT: [SEA_DUSK, MISTY_MOUNTAINS, CITY_FOG],
  AT_PEACE: [MISTY_MOUNTAINS, SEA_DUSK, CITY_FOG],
  CONFIDENT: [SEA_NIGHT, HAZY_HILLS, LAGOS_SUNSET],
};

/** Today's backdrop for a theme: the same all day (card and full screen match), another tomorrow. */
export function wordBackdrop(theme: WordTheme): Backdrop {
  const list = BACKDROPS[theme] ?? BACKDROPS.LOVED;
  const now = new Date();
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  return list[day % list.length]!;
}

/**
 * The word for the day, full screen: a calm photo drifting slowly behind, the companion, the
 * reference, and the word in large serif type. Glass buttons on top (close, and a … menu to share
 * or copy); Share, Copy and Thank you along the bottom. Sharing makes a story-shaped image of the
 * word with the photo, never the buttons.
 */
export function WordSheet({
  today,
  visible,
  onClose,
  autoShare = false,
}: {
  today: CompanionToday;
  visible: boolean;
  onClose: () => void;
  /** Open the share sheet as soon as the card has drawn (the widget's Share button). */
  autoShare?: boolean;
}) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [sharing, setSharing] = useState(false);
  const [thanked, setThanked] = useState(false);
  const name = mascotName(today.companion.name);
  const { word } = today;
  const backdrop = wordBackdrop(word.theme);
  const text = `“${word.text}”\n\nMyAlárinà · love finds you through your people`;

  // The photo drifts in slowly while the word is open, as if the camera breathes.
  const drift = useSharedValue(1);
  useEffect(() => {
    if (!visible || reduce) return;
    drift.set(1);
    drift.set(withTiming(1.12, { duration: 24_000, easing: Easing.linear }));
  }, [visible, reduce, drift]);
  const driftStyle = useAnimatedStyle(() => ({ transform: [{ scale: drift.get() }] }));

  const share = useCallback(async () => {
    haptic.tap();
    setSharing(true);
    try {
      if (Platform.OS !== 'web' && card.current && (await Sharing.isAvailableAsync())) {
        const { captureRef } = await import('react-native-view-shot');
        const uri = await captureRef(card.current as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Word for the day', UTI: 'public.png' });
      } else {
        await shareMessage(await withLink(text));
      }
    } catch {
      await shareMessage(await withLink(text)).catch(() => undefined);
    } finally {
      setSharing(false);
    }
  }, [word, text]);

  // From the widget's Share button: once the photo and word have drawn, straight to the share sheet.
  const autoShared = useRef(false);
  useEffect(() => {
    if (!visible || !autoShare || autoShared.current) return;
    const t = setTimeout(() => {
      autoShared.current = true;
      void share();
    }, 700);
    return () => clearTimeout(t);
  }, [visible, autoShare, share]);

  const copy = useCallback(async () => {
    if (!clipboard) return;
    await clipboard.setStringAsync(text);
    haptic.success();
    toast.success('Copied');
  }, [text]);

  const thank = () => {
    haptic.success();
    setThanked(true);
    setTimeout(() => {
      onClose();
      // Ready for next time, once the screen has faded.
      setTimeout(() => setThanked(false), 400);
    }, reduce ? 150 : 650);
  };

  const more = () =>
    showActionSheet('Word for the day', undefined, [
      { label: 'Share', icon: 'share', system: true, onPress: () => void share() },
      ...(clipboard ? [{ label: 'Copy the words', icon: 'copy' as const, onPress: () => void copy() }] : []),
    ]);

  const enter = (i: number) => (reduce ? undefined : FadeInDown.delay(180 + i * 110).duration(520).easing(Easing.out(Easing.cubic)));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <MenuLayer>
      <View style={{ flex: 1, backgroundColor: '#0B0B0D' }}>
        {/* What gets shared: the photo, the companion and the word. */}
        <View ref={card} collapsable={false} style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, driftStyle]}>
            <Image source={backdrop.src} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={backdrop.blur ?? 0} transition={300} />
          </Animated.View>
          {/* Keeps white text crisp over any part of the photo. */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(10,10,14,${backdrop.dim})` }]} />
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.35)', 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 120 }} />
          <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '48%' }} />

          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 80, gap: space.lg }}>
            <Animated.View entering={enter(0)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Mascot name={name} size={46} mood="happy" onInk calm />
              <View style={{ flex: 1 }}>
                <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.78)' }}>
                  Word for the day · from {today.companion.name}
                </Text>
                <Text weight="800" style={{ fontFamily: rounded, fontSize: 19, color: '#FFFFFF', letterSpacing: -0.2 }}>
                  {WORD_THEMES[word.theme]}
                </Text>
              </View>
            </Animated.View>
            <Animated.View entering={enter(1)}>
              <Text
                style={{ fontFamily: serif, fontSize: 32, lineHeight: 44, color: '#FFFFFF', letterSpacing: -0.3, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 1 } }}
                accessibilityRole="header"
              >
                {word.text}
              </Text>
            </Animated.View>
            <Animated.View entering={enter(2)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View style={{ width: 18, height: 2, borderRadius: 1, backgroundColor: '#FFFFFF' }} />
              <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                {WORD_THEMES[word.theme]}
              </Text>
            </Animated.View>
          </View>
          <Text variant="caption1" weight="700" align="center" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 118, color: 'rgba(255,255,255,0.6)', letterSpacing: 0.6 }}>
            MyAlárinà
          </Text>
        </View>

        {/* Controls, on top and never in the shared image. */}
        <View style={{ position: 'absolute', top: insets.top + 8, left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' }}>
          <GlassButton icon="chevronDown" label="Close" onPhoto onPress={onClose} />
          <GlassButton icon="more" label="More" onPhoto onPress={more} />
        </View>
        <Animated.View
          entering={reduce ? undefined : FadeIn.delay(450).duration(400)}
          style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + space.lg, flexDirection: 'row', justifyContent: 'space-evenly' }}
        >
          <WordAction icon="share" label="Share" busy={sharing} onPress={() => void share()} />
          {clipboard ? <WordAction icon="copy" label="Copy" onPress={() => void copy()} /> : null}
          <WordAction icon={thanked ? 'heart' : 'heartOutline'} label="Thank you" tint={thanked} onPress={thank} />
        </Animated.View>
      </View>
      </MenuLayer>
    </Modal>
  );
}

/** A bare white icon with its word under it; the heart turns coral and pops when you say thanks. */
function WordAction({ icon, label, onPress, busy, tint }: { icon: IconName; label: string; onPress: () => void; busy?: boolean; tint?: boolean }) {
  const c = useColors();
  const pop = useSharedValue(1);
  useEffect(() => {
    if (tint) pop.set(withSequence(withTiming(1.28, { duration: 140 }), withTiming(1, { duration: 220 })));
  }, [tint, pop]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} hitSlop={10} style={({ pressed }) => ({ alignItems: 'center', gap: 8, minWidth: 80, opacity: pressed ? 0.6 : 1 })}>
      <Animated.View style={[{ height: 32, justifyContent: 'center' }, popStyle]}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name={icon} size={28} color={tint ? c.tint : '#FFFFFF'} />}
      </Animated.View>
      <Text variant="footnote" weight="600" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** For the You tab: today's word on its photo, with the companion; opens full screen. */
export function CompanionCard() {
  const [today, setToday] = useState<CompanionToday>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api<CompanionToday>('/companion').then(setToday).catch(() => undefined);
  }, []);
  if (!today) return null;
  const name = mascotName(today.companion.name);
  const backdrop = wordBackdrop(today.word.theme);
  return (
    <>
      <Pressable
        onPress={() => {
          haptic.tap();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Your word for today, from ${today.companion.name}: ${today.word.text}. Open to read and share.`}
        style={({ pressed }) => ({ borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: '#0B0B0D', transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <Image source={backdrop.src} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={backdrop.blur ?? 0} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(10,10,14,${Math.max(0.38, backdrop.dim)})` }]} />
        <View style={{ padding: space.lg, gap: space.md, minHeight: 190, justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Mascot name={name} size={34} onInk still />
            <Text variant="footnote" weight="600" style={{ flex: 1, color: 'rgba(255,255,255,0.8)' }}>
              Word for the day
            </Text>
            <Text variant="caption1" weight="800" style={{ color: '#FFFFFF', letterSpacing: 0.3 }}>
              {WORD_THEMES[today.word.theme]}
            </Text>
          </View>
          <Text numberOfLines={4} style={{ fontFamily: serif, fontSize: 22, lineHeight: 30, color: '#FFFFFF' }}>
            {today.word.text}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
            <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
              Read and share
            </Text>
            <Icon name="chevron" size={11} color="#FFFFFF" />
          </View>
        </View>
      </Pressable>
      <WordSheet today={today} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
