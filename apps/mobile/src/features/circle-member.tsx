import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { VOUCH_LABELS, type DiscoverView, type MembershipView, type PersonCard } from '@alarina/shared';
import { api } from '@/lib/api';
import { rememberPeople } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { Toggle } from '@/ui/toggle';

type Field = 'showInCircle' | 'showToVisitors' | 'spotlightOptIn';

/**
 * A member's view of their circle: what to do next, who is new for them, and how they appear here.
 * Flat and quick to read. Nothing here reveals a "Not now" or who liked whom.
 */
export function MemberHome({
  circleId,
  owner,
  m,
  onBrowse,
  onToggle,
  onMessageOwner,
}: {
  circleId: string;
  owner: string;
  m: MembershipView;
  onBrowse: () => void;
  onToggle: (field: Field, value: boolean) => void;
  /** Present when you and the coordinator are friends, so you can message them. */
  onMessageOwner?: () => void;
}) {
  const bring = () => router.push({ pathname: '/circle/bring', params: { circleId } });
  const first = owner.split(' ')[0];

  if (!m.open) return <Waiting owner={first} onBring={bring} />;

  return (
    <View style={{ gap: space.xl }}>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {m.browse || m.pass ? <Action icon="heart" label="Browse" primary onPress={onBrowse} /> : null}
        <Action icon="personAdd" label="Bring a friend" onPress={bring} />
        {onMessageOwner ? <Action icon="messages" label={`Message ${first}`} onPress={onMessageOwner} /> : null}
      </View>

      {m.browse || m.pass ? <NewForYou circleId={circleId} onBrowse={onBrowse} /> : null}

      <Privacy m={m} owner={first} onToggle={onToggle} />
    </View>
  );
}

/** Fewer than two singles: there's nobody to meet yet, so say so and offer the one useful step. */
function Waiting({ owner, onBring }: { owner: string; onBring: () => void }) {
  const c = useColors();
  return (
    <View style={{ padding: space.xl, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', borderWidth: 3, borderColor: c.surface, backgroundColor: c.fill }}>
          <PersonPhoto own style={{ flex: 1 }} />
        </View>
        <View style={{ marginLeft: -14, width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderStyle: 'dashed', borderColor: c.tertiaryLabel, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background }}>
          <Icon name="plus" size={20} color={c.secondaryLabel} />
        </View>
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Text variant="title3" weight="800" align="center">
          Just you so far
        </Text>
        <Text variant="subheadline" color="secondaryLabel" align="center">
          It opens when one more single joins. Until then, nobody else can see it.
        </Text>
      </View>
      <Pressable
        onPress={() => {
          haptic.tap();
          onBring();
        }}
        accessibilityRole="button"
        accessibilityLabel={`Bring a friend into ${owner}'s circle`}
        style={({ pressed }) => ({ alignSelf: 'stretch', height: 50, borderRadius: 25, backgroundColor: c.label, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.85 : 1 })}
      >
        <Icon name="personAdd" size={15} color={c.background} />
        <Text variant="headline" weight="800" style={{ color: c.background }}>
          Bring a friend
        </Text>
      </Pressable>
    </View>
  );
}

/** A square action tile. The main one is solid; the rest are quiet. */
function Action({ icon, label, primary, onPress }: { icon: IconName; label: string; primary?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        height: 84,
        borderRadius: 22,
        borderCurve: 'continuous',
        padding: space.md,
        justifyContent: 'space-between',
        backgroundColor: primary ? c.tint : c.surface,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Icon name={icon} size={20} color={primary ? '#FFFFFF' : c.label} weight="bold" />
      <Text variant="subheadline" weight="800" numberOfLines={2} style={{ color: primary ? '#FFFFFF' : c.label }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The people here you haven't seen yet, the same ones Discover would show you. */
function NewForYou({ circleId, onBrowse }: { circleId: string; onBrowse: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const [cards, setCards] = useState<PersonCard[] | null>(null);
  useEffect(() => {
    let live = true;
    api<DiscoverView>(`/discover?circle=${circleId}`)
      .then((v) => {
        if (!live) return;
        const list = v.cards.filter((p) => p.circleId === circleId);
        rememberPeople(list);
        setCards(list);
      })
      .catch(() => live && setCards([]));
    return () => {
      live = false;
    };
  }, [circleId]);
  if (!cards) return null;

  return (
    <View style={{ gap: space.md }}>
      <Head title={cards.length ? `${cards.length} new for you` : 'All caught up'} action={cards.length ? { label: 'See all', onPress: onBrowse } : undefined} />
      {cards.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }} style={{ marginHorizontal: -space.lg }} contentInset={{ left: space.lg }} contentOffset={{ x: -space.lg, y: 0 }}>
          <View style={{ width: space.lg }} />
          {cards.slice(0, 10).map((p, i) => (
            <Animated.View key={p.userId} entering={reduce ? undefined : FadeInDown.delay(i * 50).duration(360)}>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  router.push({ pathname: '/person/[id]', params: { id: p.userId, from: 'discover' } });
                }}
                accessibilityRole="button"
                accessibilityLabel={`${p.firstName}${p.age ? `, ${p.age}` : ''}. See profile`}
                style={({ pressed }) => ({ width: 132, height: 176, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.96 : 1 }] })}
              >
                <PersonPhoto userId={p.userId} position={p.photos[0] ?? 0} style={StyleSheet.absoluteFill} />
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, backgroundColor: 'rgba(0,0,0,0.42)' }}>
                  <Text variant="subheadline" weight="800" numberOfLines={1} style={{ color: '#FFFFFF' }}>
                    {p.firstName}
                    {p.age ? `, ${p.age}` : ''}
                  </Text>
                </View>
                {p.newcomer ? (
                  <View style={{ position: 'absolute', top: 8, left: 8, paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
                    <Text variant="caption2" weight="800" style={{ color: '#0A0A0D' }}>
                      NEW
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </Animated.View>
          ))}
        </ScrollView>
      ) : (
        <Text variant="subheadline" color="secondaryLabel" style={{ marginTop: -space.xs }}>
          You&apos;ve seen everyone here. New people show up as friends bring them in.
        </Text>
      )}
    </View>
  );
}

/** How you appear in this circle: one clear state up top, then the finer switches. */
function Privacy({ m, owner, onToggle }: { m: MembershipView; owner: string; onToggle: (field: Field, value: boolean) => void }) {
  const c = useColors();
  const shown = m.showInCircle;
  return (
    <View style={{ gap: space.md }}>
      <Head title="Your privacy here" />
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
          <Icon name={shown ? 'eye' : 'eyeSlash'} size={26} color={shown ? c.label : c.secondaryLabel} weight="bold" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" weight="800">
              {shown ? 'You’re shown' : 'You’re hidden'}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {shown ? (m.browse ? 'Members and pass holders here see your card.' : 'People with a pass see your card.') : 'Nobody here sees your card. You can still look.'}
            </Text>
          </View>
          <Toggle value={shown} onValueChange={(v) => onToggle('showInCircle', v)} trackColor={{ true: c.label }} thumbColor="#FFFFFF" {...({ activeThumbColor: "#FFFFFF" } as object)} accessibilityLabel="Show me in this circle" />
        </View>
        <Line />
        <Row icon="ticket" title="Show me to visitors" body="Outsiders on a 24-hour pass." value={m.showToVisitors} disabled={!shown} onChange={(v) => onToggle('showToVisitors', v)} />
        <Line />
        <Row icon="sparkles" title="Open to Spotlights" body={`${owner} can suggest you. You decide first.`} value={m.spotlightOptIn} onChange={(v) => onToggle('spotlightOptIn', v)} />
      </View>
      {m.vouch ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.xs }}>
          <Icon name="shield" size={14} color={c.green} />
          <Text variant="footnote" weight="600" color="secondaryLabel" style={{ flex: 1 }}>
            Your card here says “{VOUCH_LABELS[m.vouch].replace('I know them', `${owner} knows you`)}”.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Row({ icon, title, body, value, disabled, onChange }: { icon: IconName; title: string; body: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, opacity: disabled ? 0.45 : 1 }}>
      <Icon name={icon} size={17} color={c.secondaryLabel} />
      <View style={{ flex: 1 }}>
        <Text variant="subheadline" weight="700">
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {body}
        </Text>
      </View>
      <Toggle value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: c.label }} thumbColor="#FFFFFF" {...({ activeThumbColor: "#FFFFFF" } as object)} accessibilityLabel={title} />
    </View>
  );
}

function Line() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: space.lg }} />;
}

function Head({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="title3" weight="800">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.label} hitSlop={8}>
          <Text variant="subheadline" weight="700" color="secondaryLabel">
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
