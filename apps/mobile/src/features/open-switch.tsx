import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PoolView } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { shortDate } from '@/lib/format';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm, showActionSheet } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { Glass } from '@/ui/kit';
import { haptic, Text } from '@/ui/primitives';
import { toast } from '@/ui/toast-store';
import { Toggle } from '@/ui/toggle';

const CORAL = ['#FF8A6B', '#F2454B'] as const;

/** What "Be open" does, said plainly before anyone turns it on (ADR 0034). Off by default. */
export const BE_OPEN_TITLE = 'Be open to singles who fit?';
const PARAGRAPH = String.fromCharCode(10, 10);
export const BE_OPEN_EXPLAINER = [
  'Other open singles who fit what you want, and whom you fit, will see your photos, first name, age and area in Discover. Not just people in your circles.',
  'You’ll see theirs too.',
  'You’re never public or searchable, and nobody learns who passed.',
  'Turn it off any time and you disappear from their Discover.',
].join(PARAGRAPH);

/** Asks once, with the full picture, before turning "Be open" on. */
export function confirmBeOpen(onYes: () => void) {
  confirm(BE_OPEN_TITLE, BE_OPEN_EXPLAINER, 'Turn on', onYes, false);
}

/**
 * "Be open" (ADR 0034): see, and be seen by, other open singles who fit. Turning it on asks once
 * with what it shares; turning it off offers a break first.
 */
export function OpenSwitch({ pool, onChange }: { pool: PoolView; onChange: (p: PoolView) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const on = pool.status === 'OPTED_IN';
  const paused = pool.status === 'PAUSED';
  const ready = on && pool.considered;
  const dot = ready ? c.green : on || paused ? c.orange : c.tertiaryLabel;
  const label = ready ? 'Open' : on ? 'Almost open' : paused ? 'On a break' : 'Not open';
  const hint = on && !ready ? pool.blockers[0] : paused && pool.pausedUntil ? `Until ${shortDate(pool.pausedUntil)}` : undefined;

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
  const turnOff = () =>
    showActionSheet('Stop being open?', 'Circles and friends aren’t affected.', [
      { label: 'Take 2 weeks off', onPress: () => void act('PAUSE', 14) },
      { label: 'Take a month off', onPress: () => void act('PAUSE', 30) },
      { label: 'Turn off', destructive: true, onPress: () => void act('OPT_OUT') },
    ]);

  return (
    <Glass style={{ marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 10, paddingRight: space.md, borderRadius: 26 }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Icon name="sparkles" size={19} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
          <Text variant="headline" weight="800">
            {label}
          </Text>
        </View>
        <Text variant="caption1" color="secondaryLabel" numberOfLines={2}>
          {hint ?? (on ? 'Open singles who fit can see you' : 'Off. Only your circles can see you')}
        </Text>
      </View>
      {paused ? (
        <Pressable
          onPress={() => {
            haptic.tap();
            void act('RESUME');
          }}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: 34, paddingHorizontal: 16, borderRadius: 17, overflow: 'hidden', justifyContent: 'center', opacity: pressed || busy ? 0.7 : 1 })}
        >
          <LinearGradient colors={CORAL} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>
            Resume
          </Text>
        </Pressable>
      ) : (
        <Toggle
          value={on}
          disabled={busy}
          onValueChange={(v) => {
            haptic.tap();
            if (v) turnOn();
            else turnOff();
          }}
          trackColor={{ true: '#F2454B', false: c.fillStrong }}
          thumbColor="#FFFFFF"
          // react-native-web colours the thumb separately when on.
          {...({ activeThumbColor: '#FFFFFF' } as object)}
          ios_backgroundColor={c.fillStrong}
          accessibilityLabel="Be open"
        />
      )}
    </Glass>
  );
}
