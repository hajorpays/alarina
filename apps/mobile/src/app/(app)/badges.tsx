import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { IdentityBadgeKey, IdentityLevel, IdentityLevelKey, IdentityProgress, IdentityView } from '@alarina/shared';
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

  return (
    <>
      <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.xxl }}>
        {mm.show ? (
          <View style={{ gap: space.md }}>
            {/* Your level: the one you've reached, and what the next one takes. */}
            <Pressable
              disabled={!mm.level}
              onPress={() => mm.level && open({ icon: LEVEL_ICON[mm.level.key], title: mm.level.title, line: mm.level.line })}
              accessibilityRole={mm.level ? 'button' : undefined}
              accessibilityLabel={mm.level ? `${mm.level.title}. Share it` : undefined}
              style={({ pressed }) => ({ padding: space.xl, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, opacity: pressed ? 0.85 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
                <Icon name={mm.level ? LEVEL_ICON[mm.level.key] : 'vouched'} size={44} color={mm.level ? c.tint : c.tertiaryLabel} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="footnote" weight="700" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
                    Your matchmaker level
                  </Text>
                  <Text variant="title2" weight="800">
                    {mm.level?.title ?? 'Your first vouch is waiting'}
                  </Text>
                </View>
                {mm.level ? <Icon name="share" size={18} color={c.tint} /> : null}
              </View>
              {next ? <NextLevel level={next} /> : (
                <Text variant="subheadline" color="secondaryLabel">
                  Every level reached. Your friends are lucky to have you.
                </Text>
              )}
            </Pressable>
            <View style={{ borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, paddingHorizontal: space.lg }}>
              {mm.levels.map((l, i) => (
                <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: i ? 0.5 : 0, borderTopColor: c.separator }}>
                  <Icon name={LEVEL_ICON[l.key]} size={22} color={l.earned ? c.tint : c.tertiaryLabel} />
                  <View style={{ flex: 1 }}>
                    <Text variant="headline" weight="700" color={l.earned ? 'label' : 'secondaryLabel'}>
                      {l.title}
                    </Text>
                    <Text variant="footnote" color="secondaryLabel">
                      {l.line}
                    </Text>
                  </View>
                  {l.earned ? <Icon name="checkCircle" size={20} color={c.green} /> : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ gap: space.md }}>
          <Text variant="title3" weight="800">
            Badges
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {tiles.map((t) => (
              <Pressable
                key={t.key}
                disabled={!t.earned}
                onPress={() => open({ icon: t.icon, title: t.title, line: t.line })}
                accessibilityRole={t.earned ? 'button' : undefined}
                accessibilityLabel={t.earned ? `${t.title}. Share it` : `${t.title}. ${t.progress ? `${t.progress.have} of ${t.progress.need}` : ''}`}
                style={({ pressed }) => ({ width: '47.5%', padding: space.lg, gap: space.sm, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: t.earned ? 1.5 : 0, borderColor: c.tint, opacity: pressed ? 0.85 : 1 })}
              >
                <Icon name={t.icon} size={30} color={t.earned ? c.tint : c.tertiaryLabel} />
                <Text variant="headline" weight="700" color={t.earned ? 'label' : 'secondaryLabel'}>
                  {t.title}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {t.line}
                </Text>
                {t.earned ? (
                  <Text variant="footnote" weight="700" style={{ color: c.tint }}>
                    Share
                  </Text>
                ) : t.progress ? (
                  <Bar progress={t.progress} />
                ) : null}
              </Pressable>
            ))}
          </View>
          <Text variant="footnote" color="tertiaryLabel">
            Only you see these. They come from what you do, never from anyone else’s choices.
          </Text>
        </View>
      </RefreshScroll>
      <ShareBragSheet brag={brag} onClose={() => setBrag(null)} />
    </>
  );
}

function NextLevel({ level }: { level: IdentityLevel }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="subheadline" weight="700">
        {`Next: ${level.title}`}
      </Text>
      <Text variant="footnote" color="secondaryLabel">
        {level.line}
      </Text>
      {level.progress.map((p, i) => (
        <Bar key={i} progress={p} />
      ))}
    </View>
  );
}

function Bar({ progress }: { progress: IdentityProgress }) {
  const c = useColors();
  const pct = progress.need ? Math.round((progress.have / progress.need) * 100) : 0;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: c.tint }} />
      </View>
      <Text variant="caption1" color="secondaryLabel">
        {`${progress.have} of ${progress.need}`}
      </Text>
    </View>
  );
}
