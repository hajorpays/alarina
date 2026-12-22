import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LOVE_QUESTION_ORDER, LOVE_QUESTIONS, loveTip, loveType, type CompanionToday, type LoveAnswers, type LoveQuestion } from '@alarina/shared';
import { api } from '@/lib/api';
import { ShareBragSheet, type Brag } from '@/features/identity-card';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { Button, haptic, Text } from '@/ui/primitives';

/**
 * Your Love profile (ADR 0072): five quick, optional questions, one per screen, then your love type.
 * Each answer is saved as you go. Yours only; share the card if you like.
 */
export default function LoveProfile() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [answers, setAnswers] = useState<LoveAnswers>({});
  const [step, setStep] = useState(-1); // -1 intro, 0..4 questions, 5 reveal
  const [brag, setBrag] = useState<Brag | null>(null);
  const [companion, setCompanion] = useState<string>('Obi');
  const buddy = mascotName(companion);

  useEffect(() => {
    api<LoveAnswers>('/identity/love-profile').then((a) => setAnswers(a), () => undefined);
    // Your companion (Obi or Phebe, ADR 0039) asks the questions.
    api<CompanionToday>('/companion').then((t) => setCompanion(t.companion.name), () => undefined);
  }, []);

  const done = step >= LOVE_QUESTION_ORDER.length;
  const key = LOVE_QUESTION_ORDER[step] as LoveQuestion | undefined;

  function answer(k: LoveQuestion, v: string) {
    haptic.tap();
    const next = { ...answers, [k]: v } as LoveAnswers;
    setAnswers(next);
    void api('/identity/love-profile', { method: 'PUT', body: next }).catch(() => undefined);
    setStep((s) => s + 1);
  }

  const type = loveType(answers);
  const tip = loveTip(answers);

  return (
    <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md }}>
      {/* Top bar: progress dots and a way out. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.md, minHeight: 44 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
          {step >= 0 && !done ? LOVE_QUESTION_ORDER.map((q, i) => <View key={q} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= step ? c.tint : c.fill }} />) : null}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="close" size={20} color={c.secondaryLabel} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.xl, gap: space.xl, justifyContent: 'center' }}>
        {step < 0 ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(300)} style={{ alignItems: 'center', gap: space.lg }}>
            <Mascot name={buddy} size={110} mood="cheer" />
            <Text variant="largeTitle" weight="800" align="center" style={{ fontFamily: rounded, letterSpacing: -0.5 }}>
              What’s your love type?
            </Text>
            <Text variant="body" color="secondaryLabel" align="center">
              Five quick questions. I’ll use them to make MyAlárinà feel more like you. Only you see your answers.
            </Text>
          </Animated.View>
        ) : null}

        {key ? (
          <Animated.View key={key} entering={reduce ? undefined : FadeInDown.duration(260)} style={{ gap: space.xl }}>
            <Text variant="title1" weight="800" style={{ fontFamily: rounded, letterSpacing: -0.4 }}>
              {LOVE_QUESTIONS[key].q}
            </Text>
            <View style={{ gap: space.md }}>
              {Object.entries(LOVE_QUESTIONS[key].options).map(([v, label]) => {
                const chosen = (answers as Record<string, string | undefined>)[key] === v;
                return (
                  <Pressable
                    key={v}
                    onPress={() => answer(key, v)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: chosen }}
                    style={({ pressed }) => ({ paddingVertical: space.lg, paddingHorizontal: space.xl, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: 1.5, borderColor: chosen ? c.tint : 'transparent', opacity: pressed ? 0.8 : 1 })}
                  >
                    <Text variant="headline" weight="700" style={chosen ? { color: c.tint } : undefined}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        ) : null}

        {done ? (
          <Animated.View entering={reduce ? undefined : FadeIn.duration(400)} style={{ alignItems: 'center', gap: space.lg }}>
            <Icon name="heartFill" size={56} color={c.tint} />
            <Text variant="footnote" weight="800" style={{ color: c.tint, letterSpacing: 1, textTransform: 'uppercase' }}>
              Your love type
            </Text>
            <Text variant="largeTitle" weight="800" align="center" style={{ fontFamily: rounded, letterSpacing: -0.6 }}>
              {type?.title ?? 'Still a mystery'}
            </Text>
            {type?.flavour ? (
              <Text variant="title3" weight="600" color="secondaryLabel" align="center">
                {type.flavour}
              </Text>
            ) : null}
            {type?.traits.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
                {type.traits.map((t) => (
                  <View key={t} style={{ paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.capsule, backgroundColor: c.surface }}>
                    <Text variant="footnote" weight="700">
                      {t}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {tip ? (
              <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.lg, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, alignSelf: 'stretch' }}>
                <Mascot name={buddy} size={44} still />
                <Text variant="subheadline" style={{ flex: 1 }}>
                  {tip}
                </Text>
              </View>
            ) : null}
          </Animated.View>
        ) : null}
      </ScrollView>

      <View style={{ paddingHorizontal: space.xl, gap: space.sm }}>
        {step < 0 ? <Button title="Let’s Go" onPress={() => setStep(0)} /> : null}
        {key ? <Button kind="plain" title="Skip This One" onPress={() => setStep((s) => s + 1)} /> : null}
        {done && type ? <Button title="Share My Love Type" icon="share" onPress={() => setBrag({ icon: 'heartFill', title: type.title, line: [type.flavour, ...type.traits].filter(Boolean).join(' · '), since: '' })} /> : null}
        {done ? <Button kind={type ? 'plain' : 'filled'} title="Done" onPress={() => router.back()} /> : null}
      </View>
      <ShareBragSheet brag={brag} onClose={() => setBrag(null)} />
    </View>
  );
}
