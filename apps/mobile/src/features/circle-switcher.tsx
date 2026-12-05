import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { OwnedCircleSummary } from '@alarina/shared';
import { CircleCover } from '@/features/circle-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

const W = 148;
const H = 96;

/**
 * The circles you run, side by side (ADR 0033), with a "New circle" card at the end. The chosen
 * one gets a coral ring; a coral count shows who's waiting in the others.
 */
export function CircleSwitcher({ circles, active, onPick }: { circles: OwnedCircleSummary[]; active: string | null; onPick: (id: string) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm + 2, paddingHorizontal: space.lg, paddingVertical: 4 }}>
      {circles.map((k) => {
        const on = k.id === active;
        return (
          <Pressable
            key={k.id}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onPick(k.id);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${k.name}, ${k.members} ${k.members === 1 ? 'member' : 'members'}${k.waiting ? `, ${k.waiting} waiting` : ''}`}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            <View style={{ width: W + 6, height: H + 6, borderRadius: radius.lg + 5, borderCurve: 'continuous', padding: 3, borderWidth: 2.5, borderColor: on ? c.tint : 'transparent' }}>
              <CircleCover id={k.id} cover={k.cover} ringScale={0.45} style={{ flex: 1, borderRadius: radius.lg, borderCurve: 'continuous' }}>
                <LinearGradient colors={['transparent', 'rgba(0,0,0,0.62)']} locations={[0.25, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
                <View style={{ position: 'absolute', left: 10, right: 10, bottom: 8 }}>
                  <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 15, fontFamily: rounded }}>
                    {k.custom ? k.name : 'My circle'}
                  </Text>
                  <Text variant="caption2" weight="700" style={{ color: 'rgba(255,255,255,0.85)' }}>
                    {`${k.members} ${k.members === 1 ? 'member' : 'members'}`}
                  </Text>
                </View>
                {k.waiting ? (
                  <View style={{ position: 'absolute', top: 7, right: 7, minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 2, borderColor: '#FFFFFF' }}>
                    <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
                      {k.waiting}
                    </Text>
                  </View>
                ) : on ? (
                  <View style={{ position: 'absolute', top: 7, right: 7, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
                    <Icon name="check" size={10} color="#FFFFFF" />
                  </View>
                ) : null}
              </CircleCover>
            </View>
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => {
          haptic.tap();
          router.push({ pathname: '/circle/mine', params: { new: '1' } });
        }}
        accessibilityRole="button"
        accessibilityLabel="Start another circle"
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
      >
        <View style={{ width: 104, height: H + 6, borderRadius: radius.lg + 5, borderCurve: 'continuous', borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.separator, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.surface }}>
          <Icon name="plus" size={21} color={c.label} />
          <Text variant="caption1" weight="800">
            New circle
          </Text>
        </View>
      </Pressable>
    </ScrollView>
  );
}
