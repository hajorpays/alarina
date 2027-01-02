import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import type { DailyBestFitView, InterestResult, PersonCard } from '@alarina/shared';
import { ImmersiveProfile } from '@/features/immersive-profile';
import { MatchSheet } from '@/features/match-sheet';
import { PlusSheet } from '@/features/plus-sheet';
import { api, errorMessage } from '@/lib/api';
import { reasonIcon } from '@/lib/best-pick';
import { usePlus } from '@/lib/plus';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';

const FALLBACK_REASON = 'You each fit what the other is looking for.';

/**
 * Today's Best Fit (ADR 0065 §2.2), at the top of Discover: once a day, the person who fits you
 * best, with plain reasons (never a score). Plus members see who it is and answer right here with
 * the usual Interested / Not now. Free members see the reasons and a blurred photo that opens the
 * Plus sheet. Shows nothing when nobody fits today, or while there's no paywall and no Plus.
 */
export function DailyBestFit({ onAnswered }: { onAnswered?: () => void }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const plus = usePlus();
  const [fit, setFit] = useState<DailyBestFitView | null>(null);
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState(false);
  const [match, setMatch] = useState<{ person: PersonCard; conversationId: string | null } | null>(null);
  const hasPlus = !!plus?.plus;
  const shown = !!plus && (hasPlus || plus.paywall);

  const load = useCallback(() => {
    void api<DailyBestFitView>('/plus/best-fit')
      .then(setFit)
      .catch(() => setFit(null));
  }, []);
  // Again when Plus starts or ends (an upgrade reveals today's person).
  useEffect(() => {
    if (shown) load();
  }, [shown, hasPlus, load]);

  if (!shown || !fit?.available) return null;
  const card = fit.unlocked ? fit.card : null;
  const reasons = fit.reasons.length ? fit.reasons : [FALLBACK_REASON];

  async function decide(person: PersonCard, liked: boolean) {
    setOpen(false);
    setFit((f) => f && { ...f, available: false, card: null });
    try {
      const res = await api<InterestResult>(`/discover/${person.userId}`, {
        method: 'POST',
        body: { circleId: person.circleId, action: liked ? 'INTERESTED' : 'NOT_NOW' },
      });
      if (liked) haptic.success();
      if (res.matched) setMatch({ person, conversationId: res.conversationId });
      onAnswered?.();
    } catch (e) {
      toast.error(errorMessage(e));
      load();
    }
  }

  return (
    <>
      <Animated.View entering={reduce ? undefined : FadeIn.duration(260)} style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            if (card) setOpen(true);
            else setOffer(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={card ? `Today's Best Fit: ${card.firstName}. ${reasons[0]}` : `Today's Best Fit. ${reasons[0]} Plus shows you who, every day.`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            padding: 8,
            paddingRight: space.lg,
            borderRadius: radius.card,
            borderCurve: 'continuous',
            backgroundColor: '#121216',
            transform: [{ scale: pressed ? 0.98 : 1 }],
          })}
        >
          <View style={{ width: 64, height: 78, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden' }}>
            {card ? (
              <PersonPhoto userId={card.userId} position={card.photos[0] ?? 0} style={StyleSheet.absoluteFill} />
            ) : (
              <>
                <PersonPhoto path="/plus/best-fit/teaser" version={fit.day} blur={18} style={StyleSheet.absoluteFill} />
                <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Icon name="lock" size={18} color="#FFFFFF" />
                </View>
              </>
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption1" weight="800" style={{ color: c.tint, letterSpacing: 1.1, textTransform: 'uppercase' }}>
              Today’s Best Fit
            </Text>
            <Text weight="800" numberOfLines={1} style={{ fontSize: 20, lineHeight: 25, fontFamily: rounded, letterSpacing: -0.3, color: '#FFFFFF' }}>
              {card ? `${card.firstName}${card.age ? `, ${card.age}` : ''}` : 'Someone who fits'}
            </Text>
            <Text variant="footnote" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.62)' }}>
              {card ? reasons[0] : 'Unlock who, with Plus'}
            </Text>
          </View>
          {card ? (
            <Icon name="chevron" size={13} color="rgba(255,255,255,0.5)" />
          ) : (
            <View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: c.tint }}>
              <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
                See
              </Text>
            </View>
          )}
        </Pressable>
      </Animated.View>

      {card && open ? <Reveal card={card} reasons={reasons} onClose={() => setOpen(false)} onDecide={(liked) => void decide(card, liked)} /> : null}
      <PlusSheet feature="BEST_FIT" visible={offer} onClose={() => setOffer(false)} />
      <MatchSheet match={match} myPhotoVersion={null} onClose={() => setMatch(null)} />
    </>
  );
}

/** Today's person, full screen: photos, why you two, and the usual two answers. */
function Reveal({ card, reasons, onClose, onDecide }: { card: PersonCard; reasons: string[]; onClose: () => void; onDecide: (liked: boolean) => void }) {
  const c = useColors();
  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <ImmersiveProfile
          userId={card.userId}
          photos={card.photos.length ? card.photos : [0]}
          name={card.firstName}
          age={card.age}
          work={card.work}
          location={card.location}
          badge={card.vouch}
          chips={
            <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.tint }}>
              <Icon name="sparkles" size={12} color="#FFFFFF" />
              <Text variant="footnote" weight="800" style={{ color: '#FFFFFF' }}>
                Today’s Best Fit
              </Text>
            </View>
          }
          moreLabel="Why you two"
          actions={
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxl }}>
              <RoundAnswer icon="close" label="Not Now" size={64} onPress={() => onDecide(false)} />
              <RoundAnswer icon="heart" label="Interested" size={76} solid onPress={() => onDecide(true)} />
            </View>
          }
          onClose={onClose}
        >
          <View style={{ gap: space.sm }}>
            <Text variant="footnote" weight="800" color="secondaryLabel" style={{ textTransform: 'uppercase', letterSpacing: 0.9 }}>
              Why you two
            </Text>
            <View style={{ borderRadius: 20, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
              {reasons.map((r, i) => (
                <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
                  <Icon name={reasonIcon(r)} size={20} color={c.tint} />
                  <Text variant="subheadline" weight="600" numberOfLines={2} style={{ flex: 1 }}>
                    {r}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          {card.bio ? (
            <Text variant="body" numberOfLines={5} style={{ fontSize: 17, lineHeight: 25 }}>
              {card.bio}
            </Text>
          ) : null}
          {card.interests.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {card.interests.map((t) => (
                <View key={t} style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: c.surface }}>
                  <Text variant="subheadline" weight="600">
                    {t}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </ImmersiveProfile>
      </View>
    </Modal>
  );
}

function RoundAnswer({ icon, label, size, solid, onPress }: { icon: IconName; label: string; size: number; solid?: boolean; onPress: () => void }) {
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
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? c.tint : 'rgba(18,18,22,0.6)',
        borderWidth: solid ? 0 : StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.4)',
        boxShadow: solid ? `0 6px 14px ${c.tint}66` : '0 6px 14px rgba(0,0,0,0.4)',
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon name={icon} size={size * 0.4} color="#FFFFFF" />
    </Pressable>
  );
}
