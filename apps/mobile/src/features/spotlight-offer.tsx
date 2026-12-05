import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { MembershipView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { CircleCover } from './circle-ui';
import { untilDate } from './circle-cards';

/** A friend's Spotlight offer: its own violet card, so it never reads as one of your circles. */
export function SpotlightOffer({ m, onDone }: { m: MembershipView; onDone: () => void }) {
  const id = m.spotlightOffer!.id;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
      haptic.success();
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <View style={{ marginHorizontal: space.lg, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', shadowColor: '#5B4BDB', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
      <LinearGradient colors={['#A58BFF', '#6A55E8', '#4A3BC4']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', inset: 0 }} />
      <LinearGradient colors={['rgba(255,255,255,0.28)', 'rgba(255,255,255,0)']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={{ position: 'absolute', top: -40, right: 40, width: 120, height: 260, transform: [{ rotate: '24deg' }] }} />
      <View style={{ position: 'absolute', right: -46, top: -46, width: 160, height: 160, borderRadius: 80, borderWidth: 18, borderColor: 'rgba(255,255,255,0.14)' }} />
      <View style={{ padding: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.2)' }}>
            <Icon name="sparkles" size={11} color="#FFFFFF" />
            <Text variant="caption1" weight="800" style={{ color: '#FFFFFF', letterSpacing: 0.6 }}>
              SPOTLIGHT
            </Text>
          </View>
          <Text variant="caption1" weight="600" style={{ color: 'rgba(255,255,255,0.8)' }}>
            Ends {untilDate(m.spotlightOffer!.expiresAt)}
          </Text>
        </View>
        <View style={{ gap: 4 }}>
          <Text variant="title2" weight="800" style={{ color: '#FFFFFF' }}>
            {m.ownerName} wants to Spotlight you
          </Text>
          <Text variant="subheadline" style={{ color: 'rgba(255,255,255,0.85)' }}>
            Up to 10 people who fit what you want will see your profile.
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start', padding: 4, paddingRight: 12, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.16)' }}>
          <CircleCover id={m.circleId} cover={m.cover} ringScale={0.2} style={{ width: 30, height: 30, borderRadius: 15 }} />
          <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }} numberOfLines={1}>
            {m.circleName}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <OnColor label="Not now" disabled={!!busy} onPress={() => void run(`off:${id}`, () => api(`/circles/spotlights/${id}/decline`, { method: 'POST' }))} />
          <OnColor label={busy === `on:${id}` ? 'Sending…' : 'Spotlight me'} solid icon="sparkles" iconColor="#6A55E8" disabled={!!busy} onPress={() => void run(`on:${id}`, () => api(`/circles/spotlights/${id}/accept`, { method: 'POST' }))} />
        </View>
        {error ? (
          <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function OnColor({ label, solid, icon, iconColor, disabled, onPress }: { label: string; solid?: boolean; icon?: IconName; iconColor?: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: solid ? 1.3 : 1, height: 46, borderRadius: 23, backgroundColor: solid ? '#FFFFFF' : 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, opacity: pressed ? 0.85 : 1 })}
    >
      {icon ? <Icon name={icon} size={15} color={iconColor ?? '#111114'} /> : null}
      <Text variant="headline" weight="800" style={{ color: solid ? '#111114' : '#FFFFFF' }}>
        {label}
      </Text>
    </Pressable>
  );
}
