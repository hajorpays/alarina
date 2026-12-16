import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Text } from '@/ui/primitives';

/** One way to add a friend who isn't on MyAlárinà yet (ADR 0056): a card with a bare icon. */
export function InviteOption({
  icon,
  title,
  body,
  tag,
  strong,
  busy,
  onPress,
  onMore,
}: {
  icon: IconName;
  title: string;
  body: string;
  tag?: string;
  strong?: boolean;
  busy?: boolean;
  onPress: () => void;
  onMore?: () => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const fg = strong ? c.onTint : c.label;
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(320)}>
      <Pressable
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${body}`}
        style={({ pressed }) => ({
          gap: space.md,
          padding: space.lg,
          borderRadius: radius.card,
          borderCurve: 'continuous',
          backgroundColor: strong ? c.tint : c.surface,
          borderWidth: strong ? 0 : StyleSheet.hairlineWidth,
          borderColor: c.separator,
          opacity: busy ? 0.6 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ width: 34, alignItems: 'center' }}>
            <Icon name={icon} size={28} color={strong ? c.onTint : c.tint} weight="regular" />
          </View>
          <View style={{ flex: 1 }}>
            {tag ? (
              <Text
                variant="caption1"
                weight="800"
                style={{ color: fg, opacity: 0.85, letterSpacing: 0.4 }}
              >
                {tag.toUpperCase()}
              </Text>
            ) : null}
            <Text variant="headline" weight="800" style={{ color: fg, fontFamily: rounded }}>
              {busy ? 'Getting your link…' : title}
            </Text>
          </View>
          {onMore ? (
            <Pressable
              onPress={onMore}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Link options"
              style={({ pressed }) => ({ width: 34, height: 34, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
            >
              <Icon name="more" size={20} color={c.secondaryLabel} />
            </Pressable>
          ) : (
            <Icon name="chevron" size={13} color={fg} />
          )}
        </View>
        <Text variant="subheadline" style={{ color: fg, opacity: strong ? 0.9 : 0.6 }}>
          {body}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

