import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PoolView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { launchNow, useLaunch } from '@/lib/launch';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, confirmPoints } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';


/** What "Everyone who fits" does, said plainly before anyone turns it on (ADR 0034). Off by default. */
export const BE_OPEN_TITLE = 'Let everyone who fits see you?';
export const BE_OPEN_POINTS: { icon: IconName; text: string }[] = [
  { icon: 'peopleLine', text: 'Singles who fit what you want, and want someone like you, see you in Discover.' },
  { icon: 'eyeLine', text: 'They see your photos, first name, age and area. You see theirs.' },
  { icon: 'lockLine', text: 'Never public or searchable. Nobody is told if someone passes.' },
  { icon: 'undo', text: 'Switch back to just your circles any time.' },
];

/** Asks once, with the full picture, before turning "Everyone who fits" on. */
export function confirmBeOpen(onYes: () => void) {
  // While circles come first (ADR 0083) it starts on opening day, so it says so.
  const points = launchNow().founding ? [{ icon: 'calendar' as const, text: 'It starts when MyAlárinà opens to everyone. Until then, only your circles see you.' }, ...BE_OPEN_POINTS] : BE_OPEN_POINTS;
  confirmPoints(BE_OPEN_TITLE, points, 'Yes, Let Them See Me', onYes, 'Not Now');
}

/**
 * "Meet singles" on the You page (ADR 0034). It answers one question at a glance — who can see
 * me? — with two lines: your circles (always) and singles outside them (this switch). Turning it
 * on asks once with what it shares; turning it off offers a break first.
 */
export function OpenSwitch({ pool, onChange }: { pool: PoolView; onChange: (p: PoolView) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const { founding } = useLaunch();
  const on = pool.status === 'OPTED_IN';
  const paused = pool.status === 'PAUSED';
  const ready = on && pool.considered;
  const blocker = on && !ready ? (pool.blockers[0] ?? 'Finishing setup') : null;

  async function act(action: 'OPT_IN' | 'PAUSE' | 'RESUME' | 'OPT_OUT', pauseDays?: number) {
    setBusy(true);
    try {
      onChange(await api<PoolView>('/matching/preferences', { method: 'POST', body: { action, pauseDays } }));
      haptic.success();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const turnOn = () => confirmBeOpen(() => void act('OPT_IN'));
  // Same words as the cards, no new ideas: a plain yes or no.
  const turnOff = () =>
    confirm('Just your circles?', 'Singles outside your circles will stop seeing you, and you’ll stop seeing them. You can switch back any time.', 'Just My Circles', () => void act('OPT_OUT'), false);

  const pick = (everyone: boolean) => {
    if (busy) return;
    haptic.tap();
    if (everyone && !on) return paused ? void act('RESUME') : turnOn();
    if (!everyone && (on || paused)) turnOff();
  };
  const everyone = on;
  const status = blocker
    ? { color: c.orange, icon: 'clock' as const, text: blocker }
    : paused
      ? { color: c.orange, icon: 'pause' as const, text: `Paused${pool.pausedUntil ? ` until ${shortDate(pool.pausedUntil)}` : ''}. Tap “Everyone who fits” to come back.` }
      : ready
        ? { color: c.green, icon: 'checkCircle' as const, text: founding ? 'You’re in for opening day. Until then, only your circles see you.' : 'You’re visible to singles who fit. Never public or searchable.' }
        : null;

  return (
    <View style={{ marginHorizontal: space.lg, gap: space.sm }} accessibilityRole="radiogroup">
      <Choice
        on={!everyone}
        title="Just my circles"
        body="Only people in circles I’ve joined can see me."
        onPress={() => pick(false)}
        disabled={busy}
      />
      <Choice
        on={everyone}
        title="Everyone who fits"
        body="Any single on MyAlárinà who fits what I want, and wants someone like me. I see them too."
        onPress={() => pick(true)}
        disabled={busy}
      />
      {status ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingHorizontal: space.xs, paddingTop: 2 }}>
          <View style={{ marginTop: 1 }}>
            <Icon name={status.icon} size={14} color={status.color} />
          </View>
          <Text variant="footnote" color="secondaryLabel" style={{ flex: 1 }}>
            {status.text}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** One option: a title, one line under it, and a radio mark. The chosen one gets a coral outline. */
function Choice({ on, title, body, onPress, disabled }: { on: boolean; title: string; body: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={`${title}. ${body}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.lg,
        borderRadius: radius.card - 4,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        borderColor: on ? c.tint : 'transparent',
        backgroundColor: c.surface,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight="600" style={{ fontSize: 17, fontFamily: rounded }}>
          {title}
        </Text>
        <Text variant="footnote" color="secondaryLabel">
          {body}
        </Text>
      </View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 7 : 1.5, borderColor: on ? c.tint : c.tertiaryLabel }} />
    </Pressable>
  );
}
