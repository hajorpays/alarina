import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VOUCH_LABELS, type OwnerMemberView } from '@alarina/shared';
import { openPerson } from '@/features/circle-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';

const daysLeft = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

export interface MemberActions {
  givePass: (m: OwnerMemberView) => void;
  endPass: (m: OwnerMemberView) => void;
  spotlight: (m: OwnerMemberView) => void;
  withdrawSpotlight: (m: OwnerMemberView) => void;
  /** Opens the "Remove X?" sheet (reason, then remove). */
  askRemove: (m: OwnerMemberView) => void;
}

/**
 * One member, up close: their photo and where things stand, then everything you can do for them,
 * each with a line saying what it does. Removing asks once more.
 */
/** How long the panel takes to slide away before a sheet can open. */
const MODAL_CLOSE_MS = 450;

export function MemberSheet({ member, actions, membersBrowse = true, onClose }: { member: OwnerMemberView | null; actions: MemberActions; membersBrowse?: boolean; onClose: () => void }) {
  return (
    <Modal visible={!!member} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {member ? <Sheet m={member} actions={actions} browse={membersBrowse} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ m, actions, browse, onClose }: { m: OwnerMemberView; actions: MemberActions; browse: boolean; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const first = m.name.split(' ')[0];
  const p = m.person;
  // Tall enough to show a portrait photo whole, while the options still fit below it.
  const photoH = Math.round(Math.max(240, Math.min(width * 1.1, height - 420)));
  const photos = Math.min(m.photoCount, 6);
  const then = (fn: () => void) => () => {
    haptic.tap();
    onClose();
    fn();
  };

  const status: { icon: IconName; label: string; color: string }[] = [
    m.shown ? { icon: 'eye', label: 'Shown', color: c.green } : { icon: 'eyeSlash', label: 'Hidden', color: c.secondaryLabel },
    ...(m.pass ? [{ icon: 'ticket' as const, label: `Pass · ${daysLeft(m.pass.expiresAt)}d left`, color: '#F2454B' }] : []),
    ...(m.spotlightPending ? [{ icon: 'sparkles' as const, label: 'Spotlight pending', color: '#6E58E6' }] : []),
    ...(!m.ready ? [{ icon: 'clock' as const, label: 'Profile unfinished', color: c.orange }] : []),
  ];

  const spotlightOk = m.ready && !m.spotlightPending && !m.spotlightAvailableAt;
  // This panel is an iOS modal, and iOS won't show the app's sheets on top of another modal: close
  // it first, then ask once it has slid away.
  const afterClose = (fn: () => void) => {
    onClose();
    setTimeout(fn, MODAL_CLOSE_MS);
  };
  // Taking anything back always asks first.
  const sure = (title: string, body: string, label: string, fn: () => void) => () => {
    haptic.tap();
    afterClose(() => confirm(title, body, label, fn));
  };
  const rows: { key: string; icon: IconName; colors: readonly [string, string]; title: string; body: string; disabled?: boolean; danger?: boolean; onPress: () => void }[] = [
    ...(p ? [{ key: 'profile', icon: 'person' as const, colors: ['#5C8DFF', '#3A5BD9'] as const, title: 'View profile', body: 'Photos, about and interests', onPress: then(() => openPerson(p)) }] : []),
    // Members browse the circle on their own (ADR 0032). A pass is only needed when that's off,
    // so it's offered only then, though one already running can still be ended.
    ...(m.pass
      ? [{
          key: 'pass',
          icon: 'ticket' as const,
          colors: ['#FF8A6B', '#F2454B'] as const,
          title: 'End their pass',
          body: `${daysLeft(m.pass.expiresAt)} days left to browse your circle`,
          onPress: sure(`End ${first}’s pass?`, `${first} stops seeing the singles in your circle straight away. They aren’t told why.`, 'End pass', () => actions.endPass(m)),
        }]
      : browse
        ? []
        : [{
          key: 'pass',
          icon: 'ticket' as const,
          colors: ['#FF8A6B', '#F2454B'] as const,
          title: 'Give a 7-day pass',
          body: m.ready ? `For 7 days, ${first} can browse the singles here and say “Interested”` : 'Once their profile is finished',
          disabled: !m.ready,
          onPress: then(() => actions.givePass(m)),
        }]),
    m.spotlight
      ? {
          key: 'spot',
          icon: 'sparkles',
          colors: ['#A487FF', '#5B4BDB'],
          title: 'Withdraw Spotlight',
          body: m.spotlight.status === 'PROPOSED' ? 'Offered, waiting for their yes' : 'Sent this week',
          onPress: sure(
            'Withdraw this Spotlight?',
            m.spotlight.status === 'PROPOSED'
              ? `The offer to ${first} ends.`
              : `Members who haven’t answered yet stop seeing ${first}’s card. Any match already made stays.`,
            'Withdraw',
            () => actions.withdrawSpotlight(m),
          ),
        }
      : {
      key: 'spot',
      icon: 'sparkles',
      colors: ['#A487FF', '#5B4BDB'],
      title: 'Offer a Spotlight',
      body: m.spotlightAvailableAt ? `One friend at a time. Free in ${daysLeft(m.spotlightAvailableAt)}d` : !m.ready ? 'Once their profile is finished' : `Show ${first}’s card to a few singles here who fit. ${first} agrees first`,
      disabled: !spotlightOk,
      onPress: then(() => actions.spotlight(m)),
    },
    {
      key: 'remove',
      icon: 'exit',
      colors: ['#FF6B6F', '#D93644'],
      title: 'Remove from circle',
      body: 'Choose a reason. They aren’t told it',
      danger: true,
      onPress: () => {
        haptic.tap();
        afterClose(() => actions.askRemove(m));
      },
    },
  ];

  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} />
      <View style={{ backgroundColor: c.background, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, borderCurve: 'continuous', paddingBottom: insets.bottom + space.md, overflow: 'hidden' }}>
        {/* Photo header */}
        <View style={{ height: photoH }}>
          {photos ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEnabled={photos > 1}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
              style={StyleSheet.absoluteFill}
            >
              {Array.from({ length: photos }, (_, i) => (
                <PersonPhoto key={i} userId={m.userId} position={i} style={{ width, height: photoH }} />
              ))}
            </ScrollView>
          ) : (
            <LinearGradient colors={['#FF8A6B', '#C7336E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
              <Text weight="800" style={{ color: '#FFFFFF', fontSize: 72, lineHeight: 80, fontFamily: rounded }}>
                {first.charAt(0).toUpperCase()}
              </Text>
            </LinearGradient>
          )}
          <LinearGradient colors={['rgba(0,0,0,0.3)', 'transparent', 'transparent', 'rgba(0,0,0,0.72)']} locations={[0, 0.18, 0.62, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          {photos > 1 ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 12, left: space.lg, right: 60, flexDirection: 'row', gap: 4 }}>
              {Array.from({ length: photos }, (_, i) => (
                <View key={i} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i === page ? '#FFFFFF' : 'rgba(255,255,255,0.4)' }} />
              ))}
            </View>
          ) : (
            <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.7)' }} />
          )}
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={{ position: 'absolute', top: space.md, right: space.md, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18,18,22,0.45)' }}>
            <Icon name="close" size={13} color="#FFFFFF" />
          </Pressable>
          <View pointerEvents="none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: space.md, gap: 4 }}>
            <Text weight="800" numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 30, lineHeight: 34, fontFamily: rounded }}>
              {first}
              {p?.age ? <Text weight="500" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 26 }}>{`  ${p.age}`}</Text> : null}
            </Text>
            <Text variant="footnote" weight="600" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.88)' }}>
              {[p?.location, m.vouch ? VOUCH_LABELS[m.vouch] : null].filter(Boolean).join('  ·  ') || 'In your circle'}
            </Text>
          </View>
        </View>

        {/* Where things stand */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: space.lg, paddingTop: space.md }}>
          {status.map((s) => (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: `${s.color}1A` }}>
              <Icon name={s.icon} size={11} color={s.color} />
              <Text variant="caption1" weight="700" style={{ color: s.color }}>
                {s.label}
              </Text>
            </View>
          ))}
        </View>

        {/* What you can do */}
        <View style={{ marginHorizontal: space.lg, marginTop: space.md, borderRadius: radius.card - 4, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
          {rows.map((r, i) => (
            <Animated.View key={r.key} entering={reduce ? undefined : FadeInDown.delay(40 * i).duration(300)}>
              {i ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: 68 }} /> : null}
              <Pressable
                onPress={r.onPress}
                disabled={r.disabled}
                accessibilityRole="button"
                accessibilityLabel={`${r.title}. ${r.body}`}
                accessibilityState={{ disabled: !!r.disabled }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.md, opacity: r.disabled ? 0.45 : 1, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
              >
                <Icon name={r.icon} size={21} color={c.label} />
                <View style={{ flex: 1 }}>
                  <Text variant="headline" weight="700" style={r.danger ? { color: c.red } : undefined}>
                    {r.title}
                  </Text>
                  <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
                    {r.body}
                  </Text>
                </View>
                {r.danger ? null : <Icon name="chevron" size={12} color={c.tertiaryLabel} />}
              </Pressable>
            </Animated.View>
          ))}
        </View>
      </View>
    </View>
  );
}
