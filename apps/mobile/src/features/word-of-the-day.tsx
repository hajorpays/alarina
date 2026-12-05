import * as Sharing from 'expo-sharing';
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WORD_CHAPTERS, wordRef, type CompanionToday } from '@alarina/shared';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { shareMessage } from '@/lib/share';
import { prefs } from '@/lib/storage';
import { rounded, serif, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { haptic, Text } from '@/ui/primitives';

/** The shareable card is ink in both themes, so the saved image always looks the same. */
const INK_CARD = '#111114';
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
export function WordOfTheDay() {
  const { status } = useSession();
  const path = usePathname();
  const [today, setToday] = useState<CompanionToday>();
  const [open, setOpen] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (status !== 'signedIn') {
      checked.current = false;
      return;
    }
    if (checked.current || QUIET.some((q) => path.startsWith(q))) return;
    checked.current = true;
    void (async () => {
      const last = Number((await prefs.get(LAST_SHOWN).catch(() => null)) ?? 0);
      if (Date.now() - last < AGAIN_AFTER_MS) return;
      try {
        const t = await api<CompanionToday>('/companion');
        setToday(t);
        setOpen(true);
        await prefs.set(LAST_SHOWN, String(Date.now())).catch(() => undefined);
      } catch {
        // Not worth interrupting anyone over; it tries again next time the app opens.
      }
    })();
  }, [status, path]);

  if (!today) return null;
  return <WordSheet today={today} visible={open} onClose={() => setOpen(false)} />;
}

export function WordSheet({ today, visible, onClose }: { today: CompanionToday; visible: boolean; onClose: () => void }) {
  const c = useColors();
  const card = useRef<ComponentRef<typeof View>>(null);
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [sharing, setSharing] = useState(false);
  const name = mascotName(today.companion.name);
  const { word } = today;

  const share = useCallback(async () => {
    haptic.tap();
    setSharing(true);
    const text = `“${word.text}”\n— ${wordRef(word)}\n\nAlárinà · love finds you through your people`;
    try {
      if (Platform.OS !== 'web' && card.current && (await Sharing.isAvailableAsync())) {
        const { captureRef } = await import('react-native-view-shot');
        const uri = await captureRef(card.current as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: wordRef(word), UTI: 'public.png' });
      } else {
        await shareMessage(text);
      }
    } catch {
      await shareMessage(text).catch(() => undefined);
    } finally {
      setSharing(false);
    }
  }, [word]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View entering={reduce ? undefined : FadeIn.duration(200)} style={StyleSheet.absoluteFill}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View entering={reduce ? undefined : SlideInDown.duration(300).easing(Easing.out(Easing.cubic))} style={{ alignSelf: 'center', width: '100%', maxWidth: 520, borderTopLeftRadius: 34, borderTopRightRadius: 34, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.background }}>
          {/* The part that can be shared: the word only. */}
          <View ref={card} collapsable={false} style={{ backgroundColor: INK_CARD, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.xxl, gap: space.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Mascot name={name} size={52} mood="happy" onInk still />
              <View style={{ flex: 1 }}>
                <Text variant="caption1" weight="700" style={{ color: 'rgba(255,255,255,0.6)', letterSpacing: 1.2, textTransform: 'uppercase' }}>
                  Word for the day
                </Text>
                <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF' }}>
                  from {today.companion.name}
                </Text>
              </View>
            </View>
            <Text style={{ fontFamily: serif, fontSize: 25, lineHeight: 34, color: '#FFFFFF' }}>“{word.text}”</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text weight="800" style={{ fontFamily: rounded, fontSize: 17, color: c.tint }}>
                {wordRef(word)}
              </Text>
              <Text variant="caption1" weight="600" style={{ color: 'rgba(255,255,255,0.75)' }}>
                {WORD_CHAPTERS[word.chapter]} · Alárinà
              </Text>
            </View>
          </View>

          <View style={{ padding: space.xl, paddingBottom: Math.max(insets.bottom, space.md) + space.md, gap: space.md }}>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Pressable
                onPress={() => void share()}
                disabled={sharing}
                accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 23, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.8 : 1 })}
              >
                {sharing ? <ActivityIndicator color={c.label} /> : <Icon name="share" size={16} color={c.label} />}
                <Text variant="subheadline" weight="700">Share</Text>
              </Pressable>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: pressed ? 0.8 : 1 })}
              >
                <Text variant="subheadline" weight="700" style={{ color: c.background }}>
                  Thank you
                </Text>
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** For the You tab: the companion, how you're doing, and today's word again. */
export function CompanionCard() {
  const c = useColors();
  const [today, setToday] = useState<CompanionToday>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    api<CompanionToday>('/companion').then(setToday).catch(() => undefined);
  }, []);
  if (!today) return null;
  const name = mascotName(today.companion.name);
  return (
    <>
      <Pressable
        onPress={() => {
          haptic.tap();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Your word for today, from ${today.companion.name}: ${today.word.text}. Open to read and share.`}
        style={({ pressed }) => ({ padding: space.lg, gap: space.md, borderRadius: 28, borderCurve: 'continuous', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.98 : 1 }] })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Mascot name={name} size={34} still />
          <Text variant="footnote" weight="700" color="secondaryLabel" style={{ flex: 1 }}>
            From {today.companion.name}
          </Text>
          <Text variant="caption1" weight="800" style={{ color: c.tint, letterSpacing: 0.4 }}>
            {wordRef(today.word)}
          </Text>
        </View>
        <Text numberOfLines={4} style={{ fontFamily: serif, fontSize: 20, lineHeight: 27, color: c.label }}>
          “{today.word.text}”
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="footnote" weight="700" style={{ color: c.tint }}>Read and share</Text>
            <Icon name="chevron" size={11} color={c.tint} />
          </View>
        </View>
      </Pressable>
      <WordSheet today={today} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
