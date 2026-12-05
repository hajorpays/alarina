import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { InterestResult, PersonCard } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { personById } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { Banner, Button, haptic, Text } from '@/ui/primitives';
import { Chips, Detail, ImmersiveProfile } from '@/features/immersive-profile';
import { MatchSheet } from '@/features/match-sheet';

/**
 * A person's profile, opened from Discover (Not now / Interested) or Likes (Match / Decline).
 * Opens full screen; photos are the ones they chose for Discover, served through the protected
 * route (ADR 0031).
 */
export default function Person() {
  const c = useColors();
  const { id, from, interestId } = useLocalSearchParams<{ id: string; from?: 'discover' | 'likes'; interestId?: string }>();
  const person = personById(id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [match, setMatch] = useState<{ person: PersonCard; conversationId: string | null } | null>(null);

  if (!person) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: 120 }}>
        <Banner message="This profile isn't available any more." />
        <Button kind="plain" title="Back" onPress={() => router.back()} />
      </View>
    );
  }
  const p = person;

  async function run(fn: () => Promise<InterestResult>) {
    setBusy(true);
    setError(undefined);
    try {
      const res = await fn();
      if (res.matched) {
        haptic.success();
        setMatch({ person: p, conversationId: res.conversationId });
      } else router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const discover = (action: 'INTERESTED' | 'NOT_NOW') => run(() => api<InterestResult>(`/discover/${p.userId}`, { method: 'POST', body: { circleId: p.circleId, action } }));
  const respond = (accept: boolean) => run(() => api<InterestResult>(`/interests/${interestId}/respond`, { method: 'POST', body: { accept } }));

  const actions =
    from === 'discover' ? (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
        <Round icon="close" label="Not now" size={64} disabled={busy} onPress={() => void discover('NOT_NOW')} />
        <Round icon="heart" label="Interested" size={76} solid disabled={busy} onPress={() => void discover('INTERESTED')} />
      </View>
    ) : from === 'likes' && interestId ? (
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
        <Round icon="close" label="Decline" size={64} disabled={busy} onPress={() => confirm('Decline quietly?', `${p.firstName} won't be told.`, 'Decline', () => void respond(false))} />
        <Round icon="heart" label="Match" size={76} solid disabled={busy} onPress={() => void respond(true)} />
      </View>
    ) : undefined;

  return (
    <>
      <ImmersiveProfile
        userId={p.userId}
        photos={p.photos?.length ? p.photos : [0]}
        name={p.firstName}
        age={p.age}
        location={p.location}
        badge={p.vouch}
        chips={p.intention ? <Pill label={p.intention} /> : null}
        actions={
          actions ? (
            <View style={{ gap: space.md }}>
              {error ? <View style={{ paddingHorizontal: space.lg }}><Banner message={error} /></View> : null}
              {actions}
            </View>
          ) : undefined
        }
        onClose={() => router.back()}
      >
        {error && !actions ? <Banner message={error} /> : null}
        {p.bio ? (
          <Detail title="About">
            <Text variant="body" style={{ fontSize: 18, lineHeight: 26 }}>
              {p.bio}
            </Text>
          </Detail>
        ) : null}
        {p.intention ? (
          <Detail title="Looking for">
            <Chips items={[p.intention]} tint />
          </Detail>
        ) : null}
        {p.interests.length ? (
          <Detail title="Interests">
            <Chips items={p.interests} />
          </Detail>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.tintedFill }}>
          <Icon name="shield" size={16} color={c.tint} />
          <Text variant="subheadline" weight="600" style={{ flex: 1 }}>
            {p.vouch}
          </Text>
        </View>
        <Text variant="footnote" color="tertiaryLabel">
          Photos are private to this circle. Please don&apos;t screenshot or share them.
        </Text>
      </ImmersiveProfile>

      <MatchSheet
        match={match}
        myPhotoVersion={null}
        onClose={() => {
          setMatch(null);
          router.back();
        }}
      />
    </>
  );
}

function Pill({ label }: { label: string }) {
  return (
    <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', backgroundColor: 'rgba(18,18,22,0.5)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' }}>
      <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </View>
  );
}

/** Readable on any photo: dark frosted for Not now, solid coral for Interested. */
function Round({ icon, label, size, solid, disabled, onPress }: { icon: IconName; label: string; size: number; solid?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? c.tint : 'rgba(18,18,22,0.6)',
        borderWidth: solid ? 0 : StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.4)',
        shadowColor: solid ? c.tint : '#000',
        shadowOpacity: 0.4,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 6,
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon name={icon} size={size * 0.4} color="#FFFFFF" />
    </Pressable>
  );
}
