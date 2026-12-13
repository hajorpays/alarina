import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import type { IntroductionDetail } from '@alarina/shared';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { Loading, Text, ErrorState } from '@/ui/primitives';
import { Chips, Detail, ImmersiveProfile } from '@/features/immersive-profile';

/**
 * Someone you're chatting with: their photo full screen, then only what they agreed to share
 * with you (ADR 0005, 0027). Opened from the chat header.
 */
export default function Match() {
  const c = useColors();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { data, error, reload } = useLoad(() => api<IntroductionDetail>(`/introductions/${id}`));
  if (!data && !error) return <Loading kind="profile" />;
  if (!data && error) return <ErrorState message={error} onRetry={reload} />;
  const them = data?.them ?? [];
  const pick = (label: RegExp) => them.find((t) => label.test(t.label))?.value ?? null;
  const shown = data?.theirPhoto ?? !!name;
  const interests = pick(/interest/i);
  const rest = them.filter((t) => !/^(name|first name|age|area|location|lives|interests?|about)/i.test(t.label));

  return (
    <ImmersiveProfile
      path={shown ? `/introductions/${id}/photo` : null}
      photos={[0]}
      name={pick(/name/i) ?? name ?? 'Your match'}
      age={Number(pick(/^age/i)) || null}
      location={pick(/area|location|lives/i)}
      badge="You both said yes"
      onClose={() => router.back()}
    >
      {pick(/about/i) ? (
        <Detail title="About">
          <Text variant="body" style={{ fontSize: 18, lineHeight: 26 }}>
            {pick(/about/i)}
          </Text>
        </Detail>
      ) : null}
      {interests ? (
        <Detail title="Interests">
          <Chips items={interests.split(/,\s*/)} />
        </Detail>
      ) : null}
      {rest.length ? (
        <Detail title="What they shared">
          <View style={{ borderRadius: radius.lg, backgroundColor: c.surface, overflow: 'hidden' }}>
            {rest.map((t, i) => (
              <View key={t.label} style={{ flexDirection: 'row', gap: space.md, padding: space.md, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator }}>
                <Text variant="subheadline" color="secondaryLabel" style={{ width: 120 }}>
                  {t.label}
                </Text>
                <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
                  {t.value}
                </Text>
              </View>
            ))}
          </View>
        </Detail>
      ) : null}
      {data?.reasons.length ? (
        <Detail title="Why you might get on">
          <Chips items={data.reasons} tint />
        </Detail>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.tintedFill }}>
        <Icon name="lock" size={14} color={c.tint} />
        <Text variant="footnote" weight="600" style={{ flex: 1 }}>
          You only see what {pick(/name/i) ?? name ?? 'they'} chose to share.
        </Text>
      </View>
    </ImmersiveProfile>
  );
}
