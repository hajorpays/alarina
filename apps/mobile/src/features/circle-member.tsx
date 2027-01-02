import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { VOUCH_LABELS, type MembershipView } from '@alarina/shared';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { Toggle } from '@/ui/toggle';
import { untilDate } from './circle-cards';
import { ConfirmedLines } from './vouch-confirms';
import { CirclePeople } from './circle-people';

type Field = 'showInCircle' | 'showToVisitors' | 'spotlightOptIn' | 'inSisterCircles';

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
  onError,
}: {
  circleId: string;
  owner: string;
  m: MembershipView;
  onBrowse: () => void;
  onToggle: (field: Field, value: boolean) => void;
  /** Present when you and the coordinator are friends, so you can message them. */
  onMessageOwner?: () => void;
  onError: (message: string) => void;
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

      {m.browse || m.pass ? <CirclePeople circleId={circleId} onBrowse={onBrowse} onError={onError} /> : null}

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


/** How you appear in this circle: one clear state up top, then the finer switches. */
function Privacy({ m, owner, onToggle }: { m: MembershipView; owner: string; onToggle: (field: Field, value: boolean) => void }) {
  const c = useColors();
  const shown = m.showInCircle;
  return (
    <View style={{ gap: space.md }}>
      <Head title="Your privacy here" />
      <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg }}>
          {/* One icon style for every row: outline, same size, same column. */}
          <View style={{ width: 28, alignItems: 'center' }}>
            <Icon name={shown ? 'eyeLine' : 'eyeSlashLine'} size={22} color={c.label} weight="regular" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="headline" weight="800">
              {shown ? 'You’re shown' : 'You’re hidden'}
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              {shown ? (m.browse ? 'Members and pass holders here see your card.' : 'People with a pass see your card.') : 'Your card is hidden here. You can still look around.'}
            </Text>
          </View>
          <Toggle value={shown} onValueChange={(v) => onToggle('showInCircle', v)} trackColor={{ true: c.label }} thumbColor="#FFFFFF" {...({ activeThumbColor: "#FFFFFF" } as object)} accessibilityLabel="Show me in this circle" />
        </View>
        <Line />
        <Row icon="ticketOutline" title="Show me to pass holders" body="People browsing here on a pass." value={m.showToVisitors} disabled={!shown} onChange={(v) => onToggle('showToVisitors', v)} />
        <Line />
        <Row
          icon="peopleLine"
          title="Sister circles"
          body={m.sister ? `Linked with ${m.sister.circleName} until ${untilDate(m.sister.endsAt)}. You meet singles there, and they meet you.` : `When ${owner} links with a friend’s circle for a week, you meet singles there too.`}
          value={m.inSisterCircles}
          onChange={(v) => onToggle('inSisterCircles', v)}
        />
        <Line />
        <Row icon="sparklesLine" title="Open to a Spotlight" body={`Once a week at most, ${owner} can send your card to up to 10 people who fit you. You say yes first.`} value={m.spotlightOptIn} onChange={(v) => onToggle('spotlightOptIn', v)} />
      </View>
      {m.vouch ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.xs }}>
          <Icon name="shieldLine" size={14} color={c.green} />
          <Text variant="footnote" weight="600" color="secondaryLabel" style={{ flex: 1 }}>
            Your card here says “{VOUCH_LABELS[m.vouch].replace('I know them', `${owner} knows you`)}”.
          </Text>
        </View>
      ) : null}
      {m.confirms.length ? (
        <View style={{ paddingHorizontal: space.xs }}>
          <ConfirmedLines items={m.confirms} as="you" />
        </View>
      ) : null}
    </View>
  );
}

function Row({ icon, title, body, value, disabled, onChange }: { icon: IconName; title: string; body: string; value: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ width: 28, alignItems: 'center' }}>
        <Icon name={icon} size={22} color={c.label} weight="regular" />
      </View>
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
