import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, TextInput, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, EASE_IN, exitMs } from '@/ui/motion';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/primitives';

/** Lowercase, accents removed: "Adébáyọ̀" matches "adebayo". */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** True when every word typed appears in the text. */
export const matches = (text: string, query: string) => {
  const q = fold(query);
  if (!q) return true;
  const t = fold(text);
  return q.split(/\s+/).every((w) => t.includes(w));
};

/** A rounded search bar, like the system one: magnifier, text, and a clear button. Local filtering only. */
export function SearchField({ value, onChange, placeholder = 'Search', style }: { value: string; onChange: (v: string) => void; placeholder?: string; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm, height: 42, paddingHorizontal: 12, borderRadius: 14, borderCurve: 'continuous', backgroundColor: c.fill }, style]}>
      <Icon name="search" size={15} color={c.secondaryLabel} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.placeholder}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
        accessibilityLabel={placeholder}
        style={{ flex: 1, height: 42, fontSize: 16, color: c.label }}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search" style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tertiaryLabel }}>
          <Icon name="close" size={8} color={c.background} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Search expand (docs/motion.md): a bare magnifier until it's needed. Tap it and the field grows
 * out from the icon and takes focus; clear it and leave, and it folds back into the icon.
 * Sits at the end of a row (a section header); it takes the row's free width when open.
 */
export function SearchExpand({ value, onChange, placeholder = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [max, setMax] = useState(0);
  const [open, setOpen] = useState(!!value);
  const w = useSharedValue(value ? 1 : 0);
  const show = (on: boolean) => {
    setOpen(on);
    w.set(withTiming(on ? 1 : 0, { duration: reduce ? 0 : on ? DUR.base : exitMs(DUR.base), easing: EASE_IN }));
    if (on) setTimeout(() => input.current?.focus(), reduce ? 0 : 60);
  };
  const box = useAnimatedStyle(() => ({ width: 44 + (Math.max(max, 44) - 44) * w.get(), backgroundColor: w.get() > 0.05 ? c.fill : 'transparent' }));
  const field = useAnimatedStyle(() => ({ opacity: w.get() }));
  return (
    <View onLayout={(e) => setMax(e.nativeEvent.layout.width)} style={{ flex: 1, alignItems: 'flex-end' }}>
      <Animated.View style={[{ height: 42, borderRadius: 21, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', overflow: 'hidden' }, box]}>
        <Pressable onPress={() => show(!open)} hitSlop={6} accessibilityRole="button" accessibilityLabel={open ? 'Close search' : placeholder} style={{ width: 44, height: 42, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="search" size={open ? 15 : 19} color={open ? c.secondaryLabel : c.label} />
        </Pressable>
        <Animated.View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 12 }, field]} pointerEvents={open ? 'auto' : 'none'}>
          <TextInput
            ref={input}
            value={value}
            onChangeText={onChange}
            onBlur={() => !value.trim() && show(false)}
            placeholder={placeholder}
            placeholderTextColor={c.placeholder}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel={placeholder}
            style={{ flex: 1, height: 42, fontSize: 16, color: c.label }}
          />
          {value ? (
            <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search" style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tertiaryLabel }}>
              <Icon name="close" size={8} color={c.background} />
            </Pressable>
          ) : null}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** "No one called “Tola”": shown when a search finds nothing. */
export function NoResults({ query }: { query: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingVertical: space.xl }}>
      <Icon name="search" size={26} color="#8E8E93" />
      <Text variant="headline" weight="700" align="center">
        Let’s try that again
      </Text>
      <Text variant="footnote" color="secondaryLabel" align="center">
        {`Check the spelling of “${query.trim()}”, or try a first name.`}
      </Text>
    </View>
  );
}
