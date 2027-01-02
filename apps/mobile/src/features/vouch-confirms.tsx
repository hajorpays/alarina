import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { confirmsComplete, VOUCH_CONFIRM_KEYS, VOUCH_CONFIRMS, VOUCH_LABELS, type CircleVouch, type VouchConfirm } from '@alarina/shared';
import { Pick } from '@/features/vouch-ui';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { BottomSheet } from '@/ui/bottom-sheet';
import { Icon } from '@/ui/icon';
import { Button, haptic, Text } from '@/ui/primitives';

/** What you personally know about a friend (ADR 0084): the first two are needed, the rest if true. */
export function ConfirmList({ value, onChange }: { value: VouchConfirm[]; onChange: (v: VouchConfirm[]) => void }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>
      {VOUCH_CONFIRM_KEYS.map((k, i) => {
        const on = value.includes(k);
        return (
          <Pressable
            key={k}
            onPress={() => {
              haptic.tap();
              onChange(on ? value.filter((x) => x !== k) : [...value, k]);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${VOUCH_CONFIRMS[k].ask}${VOUCH_CONFIRMS[k].required ? '' : ', optional'}`}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 58, paddingHorizontal: space.lg, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
          >
            <Text variant="callout" weight="600" style={{ flex: 1 }}>
              {VOUCH_CONFIRMS[k].ask}
            </Text>
            {VOUCH_CONFIRMS[k].required || on ? null : (
              <Text variant="footnote" color="tertiaryLabel">
                If true
              </Text>
            )}
            <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.tint : 'transparent', borderWidth: on ? 0 : 1.5, borderColor: c.tertiaryLabel }}>
              {on ? <Icon name="check" size={12} color={c.onTint} weight="bold" /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The ticks, to read: on someone's profile (`shown`) or about yourself before you say yes (`you`). */
export function ConfirmedLines({ items, as = 'shown' }: { items: VouchConfirm[]; as?: 'shown' | 'you' }) {
  const c = useColors();
  return (
    <View style={{ gap: 10 }}>
      {items.map((k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="check" size={14} color={c.green} weight="bold" />
          <Text variant="callout" weight="600" style={{ flex: 1 }}>
            {VOUCH_CONFIRMS[k][as]}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Vouch for a friend as you bring them into your circle. They see every tick before they say yes. */
export function VouchSheet({ name, askHow, busy, onClose, onVouch }: { name: string | null; askHow?: boolean; busy?: boolean; onClose: () => void; onVouch: (confirms: VouchConfirm[], how: CircleVouch) => void }) {
  return (
    <BottomSheet visible={!!name} onClose={onClose}>
      {name ? <Body key={name} name={name} askHow={askHow} busy={busy} onVouch={onVouch} /> : null}
    </BottomSheet>
  );
}

function Body({ name, askHow, busy, onVouch }: { name: string; askHow?: boolean; busy?: boolean; onVouch: (confirms: VouchConfirm[], how: CircleVouch) => void }) {
  const first = name.split(' ')[0];
  const [confirms, setConfirms] = useState<VouchConfirm[]>([]);
  const [how, setHow] = useState<CircleVouch>('KNOWN_PERSONALLY');
  return (
    <View style={{ gap: space.lg, paddingTop: space.xs }}>
      <View style={{ gap: 4 }}>
        <Text weight="800" style={{ fontSize: 28, lineHeight: 33, letterSpacing: -0.7, fontFamily: rounded }}>
          Vouch for {first}
        </Text>
        <Text variant="subheadline" color="secondaryLabel">
          Tick what you know. {first} sees it first.
        </Text>
      </View>
      {askHow ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup">
          <Pick label="I know them" on={how === 'KNOWN_PERSONALLY'} onPress={() => setHow('KNOWN_PERSONALLY')} />
          <Pick label="Through a friend" on={how === 'THROUGH_FRIEND'} onPress={() => setHow('THROUGH_FRIEND')} />
        </View>
      ) : null}
      <ConfirmList value={confirms} onChange={setConfirms} />
      <Button title={`Add ${first}`} busy={busy} disabled={!confirmsComplete(confirms)} onPress={() => onVouch(confirms, how)} />
    </View>
  );
}
