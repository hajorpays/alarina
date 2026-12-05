import { Platform } from 'react-native';
import type { Palette } from '@/theme/tokens';

/** Large-title navigation that collapses on scroll, like the iOS system apps. */
export function largeTitleStack(c: Palette) {
  return {
    headerLargeTitleEnabled: true,
    headerTransparent: Platform.OS === 'ios',
    headerBlurEffect: 'systemChromeMaterial' as const,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerLargeStyle: { backgroundColor: c.background },
    headerStyle: Platform.OS === 'ios' ? undefined : { backgroundColor: c.background },
    headerTintColor: c.tint,
    headerTitleStyle: { color: c.label },
    headerLargeTitleStyle: { color: c.label, fontWeight: '800' as const },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: c.background },
  };
}
