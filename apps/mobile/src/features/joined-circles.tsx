import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { NIGERIAN_STATES, type MembershipView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { CircleCover } from './circle-ui';
import { untilDate } from './circle-cards';
import { stagger } from '@/ui/motion';

const PASS_DAYS = 7;

/** A section title with a count bubble. */
export function Heading({ title, count, tone }: { title: string; count?: number; tone?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.xl, marginTop: space.lg, marginBottom: space.xs }}>
      <Text variant="title3" weight="800">
        {title}
      </Text>
      {count ? (
        <View style={{ minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tone ?? c.fillStrong }}>
          <Text variant="caption1" weight="800" style={{ color: tone ? '#FFFFFF' : c.label }}>
            {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * One circle you're in: the cover with its name on it, and one clear next step underneath
 * (browse, your pass, or ask for one). Tap the card for the circle's page.
 */
export function JoinedCard({ m, index, onChanged }: { m: MembershipView; index: number; onChanged: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const first = m.ownerName.split(' ')[0];
  const meta = [`by ${first}`, m.state ? NIGERIAN_STATES[m.state] : null, m.membersBand ? `${m.membersBand} singles` : null].filter(Boolean).join('  ·  ');
  const browse = () => router.navigate({ pathname: '/discover', params: { circle: m.circleId } });

  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.delay(stagger(index)).duration(420)} style={{ marginHorizontal: space.lg }}>
      {/* A plain card: the cover is the button to the circle's page; the other buttons sit beside it, never inside it (web forbids a button in a button). */}
      <View
        style={{
          borderRadius: radius.card + 2,
          borderCurve: 'continuous',
          backgroundColor: c.surface,
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 3,
        }}
      >
        <Pressable
          onPress={() => {
            haptic.tap();
            router.push({ pathname: '/circle/[id]', params: { id: m.circleId } });
          }}
          accessibilityRole="button"
          accessibilityLabel={`${m.circleName}, ${meta}`}
          style={({ pressed }) => ({ opacity: pressed ? 0.92 : 1 })}
        >
        <View style={{ height: 190, borderTopLeftRadius: radius.card + 2, borderTopRightRadius: radius.card + 2, overflow: 'hidden' }}>
          <CircleCover id={m.circleId} cover={m.cover} ringScale={1.1} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(0,0,0,0.25)', 'transparent', 'rgba(0,0,0,0.72)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />

          <View style={{ position: 'absolute', top: space.md, left: space.md, right: space.md, flexDirection: 'row', justifyContent: 'space-between' }}>
            <GlassChip icon={m.showInCircle ? 'eye' : 'eyeSlash'} label={m.showInCircle ? 'You’re shown' : 'You’re hidden'} />
          </View>

          <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, gap: 2 }}>
            <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 26, lineHeight: 31, letterSpacing: -0.5 }}>
              {m.circleName}
            </Text>
            <Text variant="subheadline" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.85)' }}>
              {meta}
            </Text>
          </View>
        </View>

        </Pressable>
        {m.browse ? (
          <Pressable
            onPress={() => {
              haptic.tap();
              router.push({ pathname: '/circle/bring', params: { circleId: m.circleId } });
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Bring a friend into ${m.circleName}`}
            style={({ pressed }) => [styles.glass, { position: 'absolute', top: space.md, right: space.md, paddingHorizontal: 10, opacity: pressed ? 0.7 : 1 }]}
          >
            <Icon name="personAdd" size={12} color="#FFFFFF" />
            <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
              Bring a friend
            </Text>
          </Pressable>
        ) : null}

        <View style={{ padding: space.md, paddingLeft: space.lg }}>
          {!m.open ? (
            <ActionBar
              left={<Lead icon="people" tint={c.secondaryLabel} title="Just you so far" sub="Opens when one more single joins" />}
              action={<Pill label="Bring" icon="personAdd" onPress={() => router.push({ pathname: '/circle/bring', params: { circleId: m.circleId } })} />}
            />
          ) : m.browse ? (
            <ActionBar
              left={<Lead icon="heart" tint={c.tint} title="Browse everyone" sub="Members see each other freely" />}
              action={<Pill label="Browse" icon="arrowRight" onPress={browse} />}
            />
          ) : m.pass ? (
            <ActionBar left={<PassLead expiresAt={m.pass.expiresAt} owner={first} />} action={<Pill label="Browse" icon="arrowRight" onPress={browse} />} />
          ) : (
            <AskBar circleId={m.circleId} owner={first} askedAt={m.passAskedAt} onAsked={onChanged} />
          )}
        </View>
      </View>
    </Animated.View>
  );
}

/** A circle you asked to join, while the coordinator decides. */
export function WaitingRow({ m }: { m: MembershipView }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/circle/[id]', params: { id: m.circleId } })}
      accessibilityRole="button"
      accessibilityLabel={`${m.circleName}, waiting for ${m.ownerName}`}
      style={({ pressed }) => ({ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, paddingRight: space.md, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <CircleCover id={m.circleId} cover={m.cover} ringScale={0.3} style={{ width: 52, height: 52, borderRadius: 16, borderCurve: 'continuous' }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="800" numberOfLines={1}>
          {m.circleName}
        </Text>
        <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
          {m.ownerName.split(' ')[0]} is deciding
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: `${c.orange}1F` }}>
        <Icon name="clock" size={11} color={c.orange} />
        <Text variant="caption1" weight="800" style={{ color: c.orange }}>
          Sent
        </Text>
      </View>
    </Pressable>
  );
}

function ActionBar({ left, action }: { left: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 }}>
      <View style={{ flex: 1 }}>{left}</View>
      {action}
    </View>
  );
}

function Lead({ icon, tint, title, sub }: { icon: IconName; tint: string; title: string; sub: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Icon name={icon} size={21} color={tint} />
      <View style={{ flex: 1 }}>
        <Text variant="subheadline" weight="800" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </View>
  );
}

/** Your pass, with a ring that empties as the days run out. */
function PassLead({ expiresAt, owner }: { expiresAt: string; owner: string }) {
  const c = useColors();
  const [now] = useState(() => Date.now());
  const ms = new Date(expiresAt).getTime() - now;
  const left = Math.max(0, Math.min(1, ms / (PASS_DAYS * 86_400_000)));
  const days = Math.max(0, Math.ceil(ms / 86_400_000));
  const size = 40;
  const r = 17;
  const len = 2 * Math.PI * r;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.tintedFill} strokeWidth={3.5} fill="none" />
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.tint} strokeWidth={3.5} strokeLinecap="round" fill="none" strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - left)} />
        </Svg>
        <Text variant="caption1" weight="800" style={{ color: c.tint }}>
          {days}d
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="subheadline" weight="800" numberOfLines={1}>
          Pass from {owner}
        </Text>
        <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>
          Until {untilDate(expiresAt)}
        </Text>
      </View>
    </View>
  );
}

/** No pass: ask the recommender. Once asked, it just says so (a "Not now" is never shown). */
function AskBar({ circleId, owner, askedAt, onAsked }: { circleId: string; owner: string; askedAt: string | null; onAsked: () => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const ask = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/circles/${circleId}/pass-ask`, { method: 'POST' });
      haptic.success();
      onAsked();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      <ActionBar
        left={askedAt ? <Lead icon="clock" tint={c.orange} title={`Asked ${owner} for a pass`} sub={`Sent ${untilDate(askedAt)}`} /> : <Lead icon="ticket" tint={c.indigo} title="Get a pass" sub={`A 7-day pass to meet ${owner}'s friends`} />}
        action={askedAt ? undefined : <Pill label={busy ? 'Asking…' : `Ask ${owner}`} icon="ticket" disabled={busy} onPress={() => void ask()} />}
      />
      {error ? (
        <Text variant="footnote" style={{ color: c.red }}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Pill({ label, icon, disabled, onPress }: { label: string; icon: IconName; disabled?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ borderRadius: 22, shadowColor: c.tint, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, opacity: disabled ? 0.6 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] })}
    >
      <View style={{ height: 42, paddingHorizontal: 16, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tint }}>
        <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
          {label}
        </Text>
        <Icon name={icon} size={12} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

function GlassChip({ icon, label }: { icon: IconName; label: string }) {
  return (
    <View style={styles.glass}>
      <Icon name={icon} size={12} color="#FFFFFF" />
      <Text variant="footnote" weight="700" style={{ color: '#FFFFFF' }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  glass: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: 'rgba(18,18,22,0.42)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
});

/** The Circles inbox: friend requests, invites, passes and Spotlight offers waiting for your yes, with a count. */
export function InboxButton({ count }: { count: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        router.push('/circle/inbox');
      }}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={count ? `Inbox, ${count} waiting` : 'Inbox'}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: count ? c.tintedFill : c.fill, transform: [{ scale: pressed ? 0.92 : 1 }] })}
    >
      <Icon name="bell" size={17} color={count ? c.tint : c.label} />
      {count ? (
        <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint, borderWidth: 2, borderColor: c.background }}>
          <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
