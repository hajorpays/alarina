import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { JOIN_RELATION_LABELS, type CircleCoverKey, type JoinRequestView, type PersonCard, REQUIREMENT_LABELS } from '@alarina/shared';
import { router } from 'expo-router';
import { rememberPeople } from '@/lib/people';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Glass, PersonPhoto } from '@/ui/kit';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, EASE_IN, useFamiliar } from '@/ui/motion';
import { haptic, Text } from '@/ui/primitives';

/** Mark colours, from the app's own palette (coral and neutrals). Picked from the id. */
const PALETTES = [
  ['#F2454B', '#F2454B'],
  ['#1C1C1E', '#1C1C1E'],
  ['#D93A40', '#D93A40'],
  ['#3A3A3C', '#3A3A3C'],
  ['#FF6B6F', '#FF6B6F'],
  ['#2C2C2E', '#2C2C2E'],
] as const;

/** Bundled circle cover photos (places and things, never people). Credits: docs/brand.md. */
export const COVER_IMAGES: Record<CircleCoverKey, number> = {
  'lagos-skyline': require('../../assets/images/covers/lagos-skyline.jpg'),
  'lagos-bridge': require('../../assets/images/covers/lagos-bridge.jpg'),
  'lagos-sunset': require('../../assets/images/covers/lagos-sunset.jpg'),
  abuja: require('../../assets/images/covers/abuja.jpg'),
  'city-fog': require('../../assets/images/covers/city-fog.jpg'),
  books: require('../../assets/images/covers/books.jpg'),
  workspace: require('../../assets/images/covers/workspace.jpg'),
  music: require('../../assets/images/covers/music.jpg'),
  campus: require('../../assets/images/covers/campus.jpg'),
};

export function paletteFor(id: string): readonly [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTES[h % PALETTES.length];
}

/** A circle's mark: its colour with two white rings meeting (the brand motif). No photos. */
export function CircleMark({ id, size = 44 }: { id: string; size?: number }) {
  const [a] = paletteFor(id);
  const ring = size * 0.36;
  const stroke = Math.max(2, size * 0.065);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', inset: 0, backgroundColor: a }} />
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: ring, height: ring, borderRadius: ring / 2, borderWidth: stroke, borderColor: '#FFFFFF' }} />
        <View style={{ width: ring, height: ring, borderRadius: ring / 2, borderWidth: stroke, borderColor: 'rgba(255,255,255,0.65)', marginLeft: -ring * 0.38 }} />
      </View>
    </View>
  );
}

/**
 * A circle's cover: its colour with soft overlapping rings (the brand motif). When the viewer may
 * already see some members (a pass, or their own circle), their faces sit on it as one stack.
 */
export function CircleCover({
  id,
  cover,
  faces = [],
  style,
  ringScale = 1,
  faceSize = 58,
  children,
}: {
  id: string;
  /** The circle's cover photo, if it has one. */
  cover?: CircleCoverKey | null;
  faces?: string[];
  style?: StyleProp<ViewStyle>;
  ringScale?: number;
  faceSize?: number;
  children?: ReactNode;
}) {
  const [a] = paletteFor(id);
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: a }, style]}>
      {cover && COVER_IMAGES[cover] ? (
        <>
          <Image source={COVER_IMAGES[cover]} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
          <LinearGradient colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.5)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
        </>
      ) : (
        <>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: a }]} />
          <Rings scale={ringScale} />
        </>
      )}
      {faces.length ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingBottom: faceSize * 0.9 }]} pointerEvents="none">
          <FaceStack faces={faces} size={faceSize} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Rings({ scale }: { scale: number }) {
  const s = 150 * scale;
  const ring = (x: number, y: number, size: number, o: number) => (
    <View style={{ position: 'absolute', left: x, top: y, width: size, height: size, borderRadius: size / 2, borderWidth: size * 0.12, borderColor: `rgba(255,255,255,${o})` }} />
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {ring(-s * 0.25, -s * 0.3, s, 0.16)}
      {ring(s * 0.35, -s * 0.05, s * 0.9, 0.22)}
      {ring(s * 0.95, s * 0.35, s * 1.15, 0.12)}
    </View>
  );
}

/** Overlapping faces with white rims, plus a "+N" when there are more. */
export function FaceStack({ faces, size = 40, max = 4, total }: { faces: string[]; size?: number; max?: number; total?: number }) {
  const shown = faces.slice(0, max);
  const extra = (total ?? faces.length) - shown.length;
  const rim = Math.max(2, size * 0.06);
  return (
    <View style={{ flexDirection: 'row' }}>
      {shown.map((u, i) => (
        <View key={u} style={{ marginLeft: i ? -size * 0.3 : 0, width: size, height: size, borderRadius: size / 2, borderWidth: rim, borderColor: '#FFFFFF', overflow: 'hidden', backgroundColor: '#FFFFFF', zIndex: max - i }}>
          <PersonPhoto userId={u} style={{ width: '100%', height: '100%' }} />
        </View>
      ))}
      {extra > 0 ? (
        <View style={{ marginLeft: -size * 0.3, width: size, height: size, borderRadius: size / 2, borderWidth: rim, borderColor: '#FFFFFF', backgroundColor: 'rgba(17,17,20,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
            +{extra}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** Small chip for use on covers. */
export function CoverChip({ icon, label, tone }: { icon?: IconName; label: string; tone?: 'tint' | 'light' }) {
  const tint = tone === 'tint';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: tint ? '#F2454B' : 'rgba(255,255,255,0.92)' }}>
      {icon ? <Icon name={icon} size={11} color={tint ? '#FFFFFF' : '#111114'} /> : null}
      <Text variant="caption1" weight="700" style={{ color: tint ? '#FFFFFF' : '#111114' }}>
        {label}
      </Text>
    </View>
  );
}

/** A section title with a small accent icon. */
export function SectionTitle({ title, icon, trailing }: { title: string; icon: IconName; trailing?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md }}>
      <Icon name={icon} size={16} color={c.tint} />
      <Text variant="title3" weight="800" style={{ flex: 1 }}>
        {title}
      </Text>
      {trailing}
    </View>
  );
}

/** A segmented control on glass with a sliding pill (HIG segmented control). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { key: T; label: string; badge?: number }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  const reduce = useReducedMotion();
  const { scale, used } = useFamiliar('segmented');
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const seg = width ? width / options.length : 0;
  // Front edge first, back edge catches up (docs/motion.md › Tab pill glide). No spring.
  const lead = useSharedValue(0);
  const tail = useSharedValue(0);
  const last = useRef(-1);
  useEffect(() => {
    if (!seg) return;
    const a = index * seg;
    const b = a + seg;
    if (last.current < 0 || reduce) {
      lead.set(a);
      tail.set(b);
    } else {
      const right = index > last.current;
      const front = { duration: DUR.fast * scale, easing: EASE_IN };
      const back = { duration: DUR.base * 1.15 * scale, easing: EASE_IN };
      lead.set(withTiming(a, right ? back : front));
      tail.set(withTiming(b, right ? front : back));
    }
    last.current = index;
  }, [index, seg, reduce, scale, lead, tail]);
  const pill = useAnimatedStyle(() => ({ left: lead.get(), width: Math.max(0, tail.get() - lead.get()) }));
  return (
    <Glass style={{ marginHorizontal: space.lg, borderRadius: radius.capsule, padding: 3 }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row' }}>
        {seg ? (
          <Animated.View
            style={[{ position: 'absolute', top: 0, bottom: 0, borderRadius: radius.capsule, backgroundColor: c.tabPill, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 5, shadowOffset: { width: 0, height: 1 }, elevation: 2 }, pill]}
          />
        ) : null}
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => {
                if (!on) {
                  haptic.tap();
                  used();
                }
                onChange(o.key);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{ flex: 1, height: 38, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
            >
              <Text variant="subheadline" weight={on ? '700' : '600'} color="secondaryLabel" style={on ? { color: '#111114' } : undefined}>
                {o.label}
              </Text>
              {o.badge ? (
                <View style={{ minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: c.tint, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${o.badge} new`}>
                  <Text variant="caption2" weight="800" style={{ color: '#FFFFFF' }}>
                    {o.badge}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Glass>
  );
}

/** A quiet section label. */
export function GroupLabel({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl + 4, marginTop: space.xl, marginBottom: space.sm }}>
      <Text variant="footnote" weight="600" color="secondaryLabel" style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 0.4 }}>
        {children}
      </Text>
      {trailing}
    </View>
  );
}

/** An inset grouped list. */
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const items = (Array.isArray(children) ? children : [children]).flat().filter(Boolean);
  return (
    <View style={[{ marginHorizontal: space.lg, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }, style]}>
      {items.map((child, i) => (
        <View key={i}>
          {i ? <View style={{ height: 0.5, backgroundColor: c.separator, marginLeft: 72 }} /> : null}
          {child}
        </View>
      ))}
    </View>
  );
}

/** One row: leading visual, title, subtitle, and a trailing accessory. */
export function ListRow({
  leading,
  icon,
  iconColor,
  title,
  subtitle,
  detail,
  trailing,
  onPress,
  chevron = !!onPress,
  disabled,
  destructive,
}: {
  leading?: ReactNode;
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string | null;
  /** A second, accent-coloured line (e.g. "Pass · 5 days left"). */
  detail?: string | null;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={
        onPress
          ? () => {
              haptic.tap();
              onPress();
            }
          : undefined
      }
      disabled={!onPress || disabled}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[title, subtitle, detail].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 64, backgroundColor: pressed ? c.surfacePressed : 'transparent', opacity: disabled ? 0.45 : 1 })}
    >
      {leading ??
        (icon ? (
          <Icon name={icon} size={23} color={iconColor ?? c.tint} />
        ) : null)}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" weight="600" color={destructive ? 'red' : 'label'} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
        {detail ? (
          <Text variant="footnote" weight="600" color="tint" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron" size={13} color={c.tertiaryLabel} /> : null}
    </Pressable>
  );
}

/** A small capsule accessory for list rows. */
export function RowPill({ label, tone = 'tint', onPress }: { label: string; tone?: 'tint' | 'gray' | 'green' | 'orange'; onPress?: () => void }) {
  const c = useColors();
  const fg = tone === 'tint' ? c.tint : tone === 'green' ? c.green : tone === 'orange' ? c.orange : c.secondaryLabel;
  const bg = tone === 'tint' ? c.tintedFill : c.fill;
  const body = (
    <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="footnote" weight="700" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {body}
    </Pressable>
  );
}

/**
 * Someone asking to join (or visit), as the coordinator sees it: a tall photo you can tap for
 * their full profile, how they're connected, the checks, their hello, and two clear answers.
 */
export function RequestCard({
  r,
  busy,
  onAccept,
  onDecline,
  onOpen,
  acceptLabel = 'Let in',
}: {
  r: JoinRequestView;
  acceptLabel?: string;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onOpen?: () => void;
}) {
  const c = useColors();
  const p = r.person;
  const open = onOpen ?? (p ? () => openPerson(p) : undefined);
  const how = r.broughtBy
    ? `Brought in by ${r.broughtBy}`
    : r.relation === 'MUTUAL_FRIEND' && r.mutualFriend
      ? `Through ${r.mutualFriend}`
      : r.relation
        ? `Asked to join · ${JOIN_RELATION_LABELS[r.relation]}`
        : null;
  return (
    <View style={{ marginHorizontal: space.lg, padding: space.sm, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 2 }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            open?.();
          }}
          disabled={!open}
          accessibilityRole="button"
          accessibilityLabel={`See ${r.name}'s profile`}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}
        >
          <PersonPhoto userId={r.userId} style={{ width: 92, height: 120, borderRadius: radius.lg + 2 }} />
          {open ? (
            <View style={{ position: 'absolute', right: 6, bottom: 6, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,18,22,0.55)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.4)' }}>
              <Icon name="expand" size={11} color="#FFFFFF" />
            </View>
          ) : null}
        </Pressable>
        <View style={{ flex: 1, paddingTop: space.sm, paddingRight: space.sm, gap: 6 }}>
          <Text variant="title3" weight="800" numberOfLines={1}>
            {r.name}
            {p?.age ? <Text variant="title3" weight="400" color="secondaryLabel">{`  ${p.age}`}</Text> : null}
          </Text>
          {p?.location || p?.intention ? (
            <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
              {[p?.location, p?.intention].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {/* Facts, not buttons: plain lines with a small icon, so the card stays calm. */}
          {how ? <FactLine icon="link" text={how} /> : null}
          {r.checks?.length ? <ChecksLine checks={r.checks} /> : null}
        </View>
      </View>
      {r.note ? (
        <View style={{ marginHorizontal: space.sm, flexDirection: 'row', gap: space.sm }}>
          <Icon name="quote" size={14} color={c.tint} />
          <Text variant="subheadline" style={{ flex: 1, lineHeight: 21 }}>
            {r.note}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: 4, paddingBottom: 4 }}>
        <QuietButton label="Not Now" onPress={onDecline} disabled={busy} a11y={`Not now, ${r.name}`} />
        <QuietButton label={busy ? '…' : acceptLabel} icon="check" accent onPress={onAccept} disabled={busy} a11y={`${acceptLabel}, ${r.name}`} />
      </View>
    </View>
  );
}

function FactLine({ icon, text, color }: { icon: IconName; text: string; color?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name={icon} size={11} color={color ?? c.tertiaryLabel} />
      <Text variant="footnote" weight="600" numberOfLines={1} style={{ flex: 1, color: color ?? c.secondaryLabel }}>
        {text}
      </Text>
    </View>
  );
}

/** The entry requirements in one line: all met, or only what's missing. */
function ChecksLine({ checks }: { checks: NonNullable<JoinRequestView['checks']> }) {
  const c = useColors();
  const missing = checks.filter((x) => !x.ok).map((x) => REQUIREMENT_LABELS[x.key]);
  return missing.length ? (
    <FactLine icon="close" text={`Missing: ${missing.join(', ')}`} />
  ) : (
    <FactLine icon="check" text="Meets your requirements" color={c.green} />
  );
}

/** Open someone's full profile from a card we already hold. */
export function openPerson(p: PersonCard) {
  rememberPeople([p]);
  router.push({ pathname: '/person/[id]', params: { id: p.userId } });
}

export function daysLeft(iso: string): string {
  const d = Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
  return d === 1 ? '1 day left' : `${d} days left`;
}

/** A calm, low-key action button for review queues: soft fill, never a loud block of colour. */
export function QuietButton({ label, icon, accent, disabled, onPress, a11y }: { label: string; icon?: IconName; accent?: boolean; disabled?: boolean; onPress: () => void; a11y?: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      style={({ pressed }) => ({ flex: 1, height: 40, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: accent ? (pressed ? `${c.tint}33` : c.tintedFill) : pressed ? c.fillStrong : c.fill, opacity: disabled ? 0.5 : 1 })}
    >
      {icon ? <Icon name={icon} size={12} color={accent ? c.tint : c.secondaryLabel} /> : null}
      <Text variant="subheadline" weight="700" style={{ color: accent ? c.tint : c.secondaryLabel }}>
        {label}
      </Text>
    </Pressable>
  );
}
