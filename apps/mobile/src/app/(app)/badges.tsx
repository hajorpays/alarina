import { type ReactNode, useEffect, useMemo, useState } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { Pressable, View } from 'react-native';
import type { IdentityBadgeKey, IdentityLevelKey, IdentityProgress, IdentityView } from '@alarina/shared';
import { api } from '@/lib/api';
import { useLoad } from '@/lib/use-load';
import { wordStreak } from '@/lib/word-streak';
import { ShareBragSheet, type Brag } from '@/features/identity-card';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { ErrorState, haptic, Loading, Text } from '@/ui/primitives';

const LEVEL_ICON: Record<IdentityLevelKey, IconName> = { ALARINA: 'vouched', TRUSTED_ALARINA: 'shield', CIRCLE_BUILDER: 'people', MASTER_ALARINA: 'crown' };
const BADGE_ICON: Record<IdentityBadgeKey | 'WORD_STREAK', IconName> = { FOUNDING_MEMBER: 'star', VOUCHED_FOR: 'heartHand', BROUGHT_FRIENDS: 'invite', WORD_STREAK: 'sun' };
const STREAK_GOAL = 7;

interface Tile {
  key: string;
  icon: IconName;
  title: string;
  line: string;
  earned: boolean;
  progress: IdentityProgress | null;
}

/**
 * Your badges (ADR 0072): a matchmaker level and a few badges, each from your own actions only,
 * never a ranking and never about anyone else. Tap one you've earned to share it as a card.
 */
export default function Badges() {
  const c = useColors();
  const { data, error, reload, refreshing, refresh } = useLoad(() => api<IdentityView>('/identity'));
  const [streak, setStreak] = useState(0);
  const [brag, setBrag] = useState<Brag | null>(null);
  useEffect(() => {
    wordStreak().then(setStreak, () => undefined);
  }, []);

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />;
  const mm = data.matchmaker;
  const next = mm.levels.find((l) => !l.earned) ?? null;
  const open = (b: Omit<Brag, 'since'>) => {
    haptic.tap();
    setBrag({ ...b, since: data.since });
  };

  const tiles: Tile[] = [
    ...data.badges.map((b) => ({ key: b.key, icon: BADGE_ICON[b.key], title: b.title, line: b.line, earned: b.earned, progress: b.progress })),
    { key: 'WORD_STREAK', icon: BADGE_ICON.WORD_STREAK, title: `${STREAK_GOAL}-day kind word streak`, line: 'Opened your word for the day, every day', earned: streak >= STREAK_GOAL, progress: { have: Math.min(streak, STREAK_GOAL), need: STREAK_GOAL } },
  ];

  const steps = mm.levels.filter((l) => l.earned).length;

  return (
    <>
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.xxl }}>
        {mm.show ? (
          <View style={{ gap: space.lg }}>
            {/* Your level, on flat coral: where you are, four steps, and your own numbers. */}
            <Pressable
              disabled={!mm.level}
              onPress={() => mm.level && open({ icon: LEVEL_ICON[mm.level.key], title: mm.level.title, line: mm.level.line })}
              accessibilityRole={mm.level ? 'button' : undefined}
              accessibilityLabel={mm.level ? `${mm.level.title}. Share it` : undefined}
              style={({ pressed }) => ({ padding: space.xl, gap: space.xl, borderRadius: radius.hero, borderCurve: 'continuous', backgroundColor: c.tint, transform: [{ scale: pressed ? 0.985 : 1 }] })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: space.xs }}>
                  <Text variant="footnote" weight="700" style={{ color: c.onTint, opacity: 0.8, textTransform: 'uppercase', letterSpacing: 1 }}>
                    {`Level ${steps} of ${mm.levels.length}`}
                  </Text>
                  <Text variant="largeTitle" weight="800" style={{ color: c.onTint, letterSpacing: -0.8 }}>
                    {mm.level?.title ?? 'Your first vouch'}
                  </Text>
                </View>
                <Icon name={mm.level ? LEVEL_ICON[mm.level.key] : 'vouched'} size={44} color={c.onTint} />
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {mm.levels.map((l) => (
                  <View key={l.key} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.onTint, opacity: l.earned ? 1 : 0.28 }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row' }}>
                <Stat value={mm.vouched} label="Vouched for" />
                <Stat value={mm.introduced} label="Pairs introduced" />
                <Stat value={mm.largestCircle} label="In your circle" />
              </View>
              {mm.level ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                  <Icon name="share" size={15} color={c.onTint} />
                  <Text variant="footnote" weight="700" style={{ color: c.onTint }}>
                    Share your level
                  </Text>
                </View>
              ) : null}
            </Pressable>

            {/* The four levels as a path: a full ring when reached, an arc for the next, dashed after. */}
            <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, padding: space.lg, gap: space.lg }}>
              {mm.levels.map((l) => {
                const isNext = next?.key === l.key;
                const p = l.progress[0];
                const pct = l.earned ? 1 : isNext && p?.need ? p.have / p.need : 0;
                return (
                  <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
                    <Ring size={52} pct={pct} dashed={!l.earned && !isNext}>
                      <Icon name={LEVEL_ICON[l.key]} size={22} color={l.earned || isNext ? c.tint : c.tertiaryLabel} />
                    </Ring>
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text variant="headline" weight="700" color={l.earned || isNext ? 'label' : 'secondaryLabel'}>
                        {l.title}
                      </Text>
                      <Text variant="footnote" color="secondaryLabel">
                        {l.line}
                      </Text>
                    </View>
                    <Text variant="footnote" weight="700" style={{ color: l.earned ? c.tint : c.secondaryLabel }}>
                      {l.earned ? 'Reached' : isNext ? l.progress.map((q) => `${q.have}/${q.need}`).join(' · ') : ''}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={{ gap: space.md }}>
          <Text variant="title2" weight="800" style={{ letterSpacing: -0.4 }}>
            Badges
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md }}>
            {tiles.map((t) => {
              const pct = t.progress?.need ? t.progress.have / t.progress.need : 0;
              return (
                <Pressable
                  key={t.key}
                  disabled={!t.earned}
                  onPress={() => open({ icon: t.icon, title: t.title, line: t.line })}
                  accessibilityRole={t.earned ? 'button' : undefined}
                  accessibilityLabel={t.earned ? `${t.title}. Share it` : `${t.title}. ${t.progress ? `${t.progress.have} of ${t.progress.need}` : ''}`}
                  style={({ pressed }) => ({ width: '48.5%', alignItems: 'center', paddingVertical: space.xl, paddingHorizontal: space.md, gap: space.sm, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
                >
                  {t.earned ? (
                    <Seal size={84}>
                      <Icon name={t.icon} size={32} color={c.tint} />
                    </Seal>
                  ) : (
                    <Ring size={84} pct={pct} dashed={pct === 0}>
                      <Icon name={t.icon} size={30} color={c.tertiaryLabel} />
                    </Ring>
                  )}
                  <Text variant="headline" weight="700" align="center" color={t.earned ? 'label' : 'secondaryLabel'} style={{ marginTop: space.xs }}>
                    {t.title}
                  </Text>
                  <Text variant="caption1" color="secondaryLabel" align="center">
                    {t.line}
                  </Text>
                  {t.earned ? (
                    <View style={{ marginTop: space.xs, paddingHorizontal: space.md, paddingVertical: 5, borderRadius: radius.capsule, borderWidth: 1.5, borderColor: c.tint, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Icon name="share" size={13} color={c.tint} />
                      <Text variant="caption1" weight="700" style={{ color: c.tint }}>
                        Share
                      </Text>
                    </View>
                  ) : t.progress ? (
                    <Text variant="caption1" weight="700" color="secondaryLabel" style={{ marginTop: space.xs }}>
                      {`${t.progress.have} of ${t.progress.need}`}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          <Text variant="footnote" color="tertiaryLabel" align="center">
            Only you see these. They come from what you do, never from anyone else’s choices.
          </Text>
        </View>
      </RefreshScroll>
      <ShareBragSheet brag={brag} onClose={() => setBrag(null)} />
    </>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text variant="title1" weight="800" style={{ color: c.onTint, letterSpacing: -0.5 }}>
        {String(value)}
      </Text>
      <Text variant="caption1" weight="600" style={{ color: c.onTint, opacity: 0.85 }}>
        {label}
      </Text>
    </View>
  );
}

/** A thin ring: a track, and a coral arc for how far along (dashed when not started). Outline only. */
function Ring({ size, pct, dashed, children }: { size: number; pct: number; dashed?: boolean; children: ReactNode }) {
  const c = useColors();
  const w = size >= 70 ? 3.5 : 3;
  const r = (size - w) / 2;
  const circ = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.fillStrong} strokeWidth={w} fill="none" strokeDasharray={dashed ? '3 6' : undefined} strokeLinecap="round" />
        {p > 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.tint} strokeWidth={w} fill="none" strokeDasharray={`${circ} ${circ}`} strokeDashoffset={circ * (1 - p)} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/** An earned badge: a scalloped stamp drawn in a crisp coral line, with a fine inner ring. */
function Seal({ size, children }: { size: number; children: ReactNode }) {
  const c = useColors();
  const d = useMemo(() => sealPath(size / 2, size / 2 - 3, 12, size * 0.035), [size]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Path d={d} stroke={c.tint} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
        <Circle cx={size / 2} cy={size / 2} r={size * 0.33} stroke={c.tint} strokeWidth={1.25} fill="none" opacity={0.5} />
      </Svg>
      {children}
    </View>
  );
}

function sealPath(center: number, outer: number, bumps: number, depth: number): string {
  const n = 144;
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = outer - depth + depth * Math.cos(a * bumps);
    d += `${i ? 'L' : 'M'}${(center + r * Math.cos(a)).toFixed(2)} ${(center + r * Math.sin(a)).toFixed(2)}`;
  }
  return `${d}Z`;
}
