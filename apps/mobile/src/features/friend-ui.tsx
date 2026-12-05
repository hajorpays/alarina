import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FriendView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { CircleCover, paletteFor } from './circle-ui';

/** How you know each other, e.g. "Runs your circle · Friends since Nov 2026". */
export const howLabel = (f: FriendView) => {
  const how = f.how.includes('YOUR_RECOMMENDER')
    ? 'Runs a circle you’re in'
    : f.how.includes('IN_YOUR_CIRCLE')
      ? 'In your circle'
      : f.how.includes('SAME_CIRCLE')
        ? 'In a circle with you'
        : 'Friend';
  const since = new Date(f.since).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' });
  return `${how} · Friends since ${since}`;
};

/** A friend's face when you may see it, else their initial on their colour. */
export function FriendAvatar({ f, size = 56, ring }: { f: FriendView; size?: number; ring?: string }) {
  const [a, b] = paletteFor(f.userId);
  const inner = ring ? size - 6 : size;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2.5 : 0, borderColor: ring }}>
      {f.photo ? (
        <PersonPhoto userId={f.userId} style={{ width: inner, height: inner, borderRadius: inner / 2 }} />
      ) : (
        <View style={{ width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
          <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Text weight="800" style={{ color: '#FFFFFF', fontSize: inner * 0.42, lineHeight: inner * 0.5 }}>
            {f.name.trim().charAt(0).toUpperCase() || '·'}
          </Text>
        </View>
      )}
    </View>
  );
}

/** One friend in the list: who they are, and their circle when they have one. */
export function FriendRow({ f, onPress }: { f: FriendView; onPress: () => void }) {
  const c = useColors();
  const circle = f.circle;
  const status = !circle
    ? null
    : circle.pass
      ? { label: circle.left ? `${circle.left} new` : 'Pass', color: c.green }
      : circle.yours === 'MEMBER'
        ? { label: 'Joined', color: c.secondaryLabel }
        : circle.yours === 'REQUESTED'
          ? { label: 'Waiting', color: c.orange }
          : circle.yours === 'INVITED'
            ? { label: 'Invited', color: c.tint }
          : null;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${f.name}, ${howLabel(f)}`}
      style={({ pressed }) => ({
        borderRadius: radius.card,
        borderCurve: 'continuous',
        backgroundColor: c.surface,
        padding: space.md,
        gap: space.md,
        transform: [{ scale: pressed ? 0.98 : 1 }],
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 5 },
        elevation: 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <FriendAvatar f={f} size={58} ring={circle?.pass ? c.tint : undefined} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="800" numberOfLines={1}>
            {f.name}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {howLabel(f)}
          </Text>
        </View>
        {status ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: status.color }} />
            <Text variant="footnote" weight="700" color="secondaryLabel">
              {status.label}
            </Text>
          </View>
        ) : null}
        <Icon name="chevron" size={13} color={c.tertiaryLabel} />
      </View>
      {circle ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: 6, paddingRight: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.fill }}>
          <CircleCover id={circle.id} cover={circle.cover} ringScale={0.25} style={{ width: 40, height: 40, borderRadius: radius.md, borderCurve: 'continuous' }} />
          <View style={{ flex: 1 }}>
            <Text variant="subheadline" weight="700" numberOfLines={1}>
              {circle.name}
            </Text>
            <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
              {circle.membersBand ? `${circle.membersBand} friends` : 'Their circle'}
            </Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}
