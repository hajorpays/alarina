import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { rounded } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Text } from '@/ui/primitives';

/**
 * Hides the app while it's in the background, so the phone's app switcher never shows a snapshot
 * of a chat, a photo or a name. It covers the screen the moment the app stops being active and
 * goes away as soon as it's back.
 */
export function PrivacyCover() {
  const c = useColors();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => setHidden(s !== 'active'));
    return () => sub.remove();
  }, []);
  if (!hidden) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 9999, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: c.background }]}>
      <Icon name="lock" size={28} color={c.tint} />
      <Text weight="800" style={{ fontFamily: rounded, fontSize: 24, letterSpacing: -0.4 }}>
        MyAlárinà
      </Text>
    </View>
  );
}
