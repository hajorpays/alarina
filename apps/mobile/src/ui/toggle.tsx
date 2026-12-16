import { Platform, Switch, type SwitchProps } from 'react-native';
import { useColors, useIsDark } from '@/theme/use-theme';

/**
 * The one on/off switch for the whole app. Off is a solid grey track (the system's own), so it never
 * looks white on a white card or vanishes in dark mode; on is the app's coral. A white knob always.
 */
export function Toggle(props: SwitchProps) {
  const c = useColors();
  const dark = useIsDark();
  const off = dark ? '#39393D' : '#E3E3E8';
  return (
    <Switch
      {...props}
      trackColor={{ false: off, true: c.tint }}
      ios_backgroundColor={off}
      thumbColor={Platform.OS === 'android' ? (props.value ? '#FFFFFF' : '#F4F4F6') : '#FFFFFF'}
      // react-native-web paints the "on" knob with its own teal unless told otherwise.
      {...(Platform.OS === 'web' ? ({ activeThumbColor: '#FFFFFF' } as object) : null)}
      style={[props.disabled ? { opacity: 0.5 } : null, props.style]}
    />
  );
}
