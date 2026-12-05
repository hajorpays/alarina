import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from './icon';
import { haptic, Text } from './primitives';

/**
 * A flat capsule button in the iOS style: no gradient, no shadow, no bounce; it dims when pressed.
 * - `filled`: solid coral, white label. The one main action on a screen.
 * - `tinted`: a soft coral wash with a coral label. Repeated actions in lists.
 * - `gray`: a neutral fill. Secondary actions.
 */
export function PillButton({
  title,
  icon,
  onPress,
  tone = 'filled',
  size = 'small',
  disabled,
  accessibilityLabel,
  style,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  tone?: 'filled' | 'tinted' | 'gray';
  size?: 'small' | 'medium';
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const h = size === 'small' ? 34 : 44;
  const bg = disabled ? c.fill : tone === 'filled' ? c.tint : tone === 'tinted' ? c.tintedFill : c.fill;
  const fg = disabled ? c.tertiaryLabel : tone === 'filled' ? '#FFFFFF' : tone === 'tinted' ? c.tint : c.label;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel ?? title}
      hitSlop={size === 'small' ? 6 : 0}
      style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }, style]}
    >
      <View style={{ height: h, paddingHorizontal: size === 'small' ? 14 : 18, borderRadius: h / 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: bg }}>
        {icon ? <Icon name={icon} size={size === 'small' ? 12 : 14} color={fg} /> : null}
        <Text variant={size === 'small' ? 'subheadline' : 'headline'} weight="600" style={{ color: fg }}>
          {title}
        </Text>
      </View>
    </Pressable>
  );
}
