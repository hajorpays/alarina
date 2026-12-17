import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { PROFILE_PROMPTS, type ProfilePromptKey, type WeekNumbers } from '@alarina/shared';
import { PlusSheet } from '@/features/plus-sheet';
import { api } from '@/lib/api';
import { usePlus } from '@/lib/plus';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/** "photo:0" → "Your main photo"; "prompt:KEY" → the prompt's question. */
function likedLabel(target: string): string {
  const [kind, rest] = target.split(':');
  if (kind === 'photo') return rest === '0' ? 'Your main photo' : `Your photo ${Number(rest) + 1}`;
  if (kind === 'prompt' && rest && rest in PROFILE_PROMPTS) return PROFILE_PROMPTS[rest as ProfilePromptKey];
  return 'Your profile';
}

/**
 * Your week in numbers (ADR 0065 §2.8), on the You tab: counts only, never names; anything under
 * 5 reads "1–4". Free members see a quiet locked card that opens the Plus sheet, and only while
 * the paywall is on.
 */
export function WeekNumbersCard() {
  const c = useColors();
  const plus = usePlus();
  const [week, setWeek] = useState<WeekNumbers | null>(null);
  const [offer, setOffer] = useState(false);
  const hasPlus = !!plus?.plus;

  useFocusEffect(
    useCallback(() => {
      if (!hasPlus) return;
      void api<WeekNumbers>('/plus/week')
        .then(setWeek)
        .catch(() => setWeek(null));
    }, [hasPlus]),
  );

  if (!plus || (!hasPlus && !plus.paywall) || (hasPlus && !week)) return null;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Text variant="footnote" weight="800" style={{ color: 'rgba(255,255,255,0.6)', letterSpacing: 1.2, textTransform: 'uppercase', flex: 1 }}>
        Your week
      </Text>
      <View style={{ paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center', backgroundColor: c.tint }}>
        <Text variant="caption2" weight="900" style={{ color: '#FFFFFF', letterSpacing: 1.3 }}>
          PLUS
        </Text>
      </View>
    </View>
  );
  const shell = { marginHorizontal: space.lg, marginTop: space.xxl, padding: space.xl, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous' as const, backgroundColor: INK_CARD };
  const stat = (value: string, label: string, dim?: boolean) => (
    <View style={{ flex: 1, gap: 2 }}>
      <Text weight="800" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 46, lineHeight: 52, fontFamily: rounded, letterSpacing: -1.2, color: dim ? 'rgba(255,255,255,0.22)' : '#FFFFFF' }}>
        {value}
      </Text>
      <Text variant="footnote" weight="600" style={{ color: 'rgba(255,255,255,0.6)' }}>
        {label}
      </Text>
    </View>
  );

  if (!hasPlus) {
    return (
      <>
        <Pressable
          onPress={() => {
            haptic.tap();
            setOffer(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Your week in numbers. See how your card is doing with Plus."
          style={({ pressed }) => ({ ...shell, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          {header}
          <View style={{ flexDirection: 'row', gap: space.lg }}>
            {stat('?', 'Times shown', true)}
            {stat('?', 'Interested', true)}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="subheadline" weight="700" style={{ color: '#FFFFFF', flex: 1 }}>
              See how your card is doing
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: c.tint }}>
              <Icon name="lock" size={12} color="#FFFFFF" />
              <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
                Unlock
              </Text>
            </View>
          </View>
        </Pressable>
        <PlusSheet feature="WEEK_NUMBERS" visible={offer} onClose={() => setOffer(false)} />
      </>
    );
  }

  const w = week!;
  const n = (v: number | null) => (v === null ? '1–4' : v.toLocaleString());
  return (
    <View style={shell}>
      {header}
      <View style={{ flexDirection: 'row', gap: space.lg }}>
        {stat(n(w.views), 'Times shown')}
        {stat(n(w.interested), 'Interested')}
      </View>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.14)' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name={w.topLiked ? 'heartLine' : 'sparklesLine'} size={18} color={c.tint} />
        <Text variant="subheadline" weight="600" numberOfLines={2} style={{ flex: 1, color: '#FFFFFF' }}>
          {w.topLiked ? `Most liked: ${likedLabel(w.topLiked)}` : 'A great photo or prompt draws more likes.'}
        </Text>
      </View>
      <Text variant="caption1" style={{ color: 'rgba(255,255,255,0.45)' }}>
        The last 7 days. Only you see this.
      </Text>
    </View>
  );
}

/** Always dark, in light or dark mode: the Plus look. */
const INK_CARD = '#121216';
