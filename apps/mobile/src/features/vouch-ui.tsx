import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScreen } from '@/lib/screen';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { Display, PHOTOS, type PhotoName } from '@/ui/vibe';

/**
 * The shared look of the vouching screens (ADR 0064): a full-bleed photo that fades into the page
 * with the headline over the fade, big writing surfaces and pill picks. Full screen, no header.
 */

/** Full-bleed photo page: glass back button on the photo, headline on the fade, then children. */
export function PhotoPage({ photo, kicker, title, line, children }: { photo: PhotoName; kicker: string; title: ReactNode; line?: string; children?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { height } = useScreen();
  const hero = Math.min(460, height * 0.5);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: insets.bottom + space.huge }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={{ height: hero }}>
        <Image source={PHOTOS[photo]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} transition={250} />
        <LinearGradient colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0)', `${c.background}00`, c.background]} locations={[0, 0.3, 0.55, 1]} style={StyleSheet.absoluteFill} />
        {router.canGoBack() ? (
          <View style={{ position: 'absolute', top: insets.top + space.sm, left: space.lg }}>
            <Pressable
              onPress={() => {
                haptic.tap();
                router.back();
              }}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={6}
            >
              <Glass onPhoto style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="back" size={17} color="#FFFFFF" weight="bold" />
              </Glass>
            </Pressable>
          </View>
        ) : null}
      </View>
      <Animated.View entering={reduce ? undefined : FadeInDown.duration(400)} style={{ marginTop: -space.huge * 1.4, paddingHorizontal: space.xl, gap: space.sm, marginBottom: space.xl }}>
        <Text variant="caption1" weight="800" color="tint" style={{ textTransform: 'uppercase', letterSpacing: 1.4 }}>
          {kicker}
        </Text>
        <Display variant="hero">{title}</Display>
        {line ? (
          <Text variant="body" color="secondaryLabel">
            {line}
          </Text>
        ) : null}
      </Animated.View>
      <Animated.View entering={reduce ? undefined : FadeInDown.delay(120).duration(400)}>{children}</Animated.View>
    </ScrollView>
  );
}

/** A large writing surface; coral edge while you type. */
export function BigInput({ value, onChange, max, placeholder, multiline, label }: { value: string; onChange: (v: string) => void; max: number; placeholder: string; multiline?: boolean; label: string }) {
  const c = useColors();
  const [focus, setFocus] = useState(false);
  return (
    <View
      style={{
        marginHorizontal: space.xl,
        padding: space.lg,
        borderRadius: 24,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        borderWidth: 1.5,
        borderColor: focus ? c.tint : 'transparent',
        minHeight: multiline ? 170 : undefined,
      }}
    >
      <TextInput
        value={value}
        onChangeText={onChange}
        maxLength={max}
        placeholder={placeholder}
        placeholderTextColor={c.placeholder}
        selectionColor={c.tint}
        cursorColor={c.tint}
        multiline={multiline}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        accessibilityLabel={label}
        style={[{ color: c.label, fontSize: 20, lineHeight: 28, fontWeight: '500', minHeight: multiline ? 130 : 32, textAlignVertical: 'top' }, { outlineStyle: 'none' } as object]}
      />
    </View>
  );
}

/** A pill you pick: coral and bold when chosen. */
export function Pick({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => ({
        height: 44,
        paddingHorizontal: space.lg,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: on ? c.tint : c.fill,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Text variant="subheadline" weight={on ? '800' : '600'} style={{ color: on ? '#FFFFFF' : c.label, fontFamily: rounded }}>
        {label}
      </Text>
      {on ? <Icon name="check" size={13} color="#FFFFFF" weight="bold" /> : null}
    </Pressable>
  );
}

/** Pills that wrap, under a small heading. */
export function PickGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginHorizontal: space.xl, marginBottom: space.xxl, gap: space.md }}>
      <Text variant="headline" weight="700" style={{ fontFamily: rounded }}>
        {title}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>
    </View>
  );
}

/** One quiet privacy line with a padlock. */
export function LockLine({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space.xl, marginTop: space.md }}>
      <Icon name="lockLine" size={13} color={c.secondaryLabel} />
      <Text variant="footnote" color="secondaryLabel">
        {children}
      </Text>
    </View>
  );
}
