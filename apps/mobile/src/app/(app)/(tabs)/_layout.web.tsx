import { TabList, TabSlot, Tabs, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { usePathname } from 'expo-router';
import { useEffect, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { Text } from '@/ui/primitives';

const TABS: { name: string; href: '/discover' | '/circles' | '/chats' | '/profile'; label: string; icon: IconName }[] = [
  { name: 'discover', href: '/discover', label: 'Discover', icon: 'heart' },
  { name: 'circles', href: '/circles', label: 'Circles', icon: 'introductions' },
  { name: 'chats', href: '/chats', label: 'Chats', icon: 'messages' },
  { name: 'profile', href: '/profile', label: 'You', icon: 'profile' },
];

/** Height the bar takes under the screens (screens already allow for it, as on Android). */
export const WEB_TAB_BAR = 80;

/**
 * The web build's tab bar: the same four tabs as the phone (ADR 0031), as a floating glass
 * capsule with a highlight that slides to the open tab. The phone uses the system tab bar
 * (_layout.tsx).
 */
export default function WebTabsLayout() {
  const c = useColors();
  const [barWidth, setBarWidth] = useState(0);
  const pathname = usePathname();
  const active = Math.max(0, TABS.findIndex((t) => pathname === t.href || pathname.startsWith(`${t.href}/`)));
  const x = useSharedValue(0);
  const slot = barWidth ? (barWidth - 12) / TABS.length : 0;

  useEffect(() => {
    x.set(withTiming(active * slot, { duration: 180, easing: Easing.out(Easing.cubic) }));
  }, [active, slot, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <Tabs style={{ flex: 1 }}>
      {/* The tabs themselves, declared where the router looks for them; the visible bar is below. */}
      <TabList style={{ display: 'none' }}>
        {TABS.map((t) => (
          <TabTrigger key={t.name} name={t.name} href={t.href} />
        ))}
      </TabList>
      <TabSlot />
      <View style={{ height: WEB_TAB_BAR, paddingHorizontal: space.lg, paddingTop: 6, paddingBottom: 12, backgroundColor: c.background }}>
        <Glass style={{ flex: 1, borderRadius: 31, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
          <View onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)} style={{ flex: 1, padding: 6 }}>
            {slot ? (
              <Animated.View
                pointerEvents="none"
                style={[{ position: 'absolute', top: 6, bottom: 6, left: 6, width: slot, borderRadius: 25, backgroundColor: c.barPill }, pill]}
              />
            ) : null}
            <View style={{ flex: 1, flexDirection: 'row' }}>
              {TABS.map((t, i) => (
                <TabTrigger key={t.name} name={t.name} asChild>
                  <TabButton icon={t.icon} label={t.label} focused={i === active} />
                </TabTrigger>
              ))}
            </View>
          </View>
        </Glass>
      </View>
    </Tabs>
  );
}

type TabButtonProps = TabTriggerSlotProps & { icon: IconName; label: string; focused: boolean };

function TabButton({ icon, label, focused, isFocused: _isFocused, ref, ...props }: TabButtonProps) {
  const c = useColors();
  const color = focused ? c.onBarPill : c.secondaryLabel;
  return (
    <Pressable
      // expo-router types this ref as the View class; at runtime it is the element, as Pressable expects.
      ref={ref as unknown as Ref<ComponentRef<typeof View>>}
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}
    >
      <Icon name={icon} size={20} color={color} />
      <Text variant="caption2" weight={focused ? '800' : '600'} style={{ color }}>
        {label}
      </Text>
    </Pressable>
  );
}
