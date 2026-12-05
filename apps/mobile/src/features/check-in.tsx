import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { CheckInRequest } from '@alarina/shared';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { PillButton } from '@/ui/pill-button';
import { Text } from '@/ui/primitives';

const hoursLeft = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 3_600_000));

/**
 * "Ade wants to check in on you and Dayo" (ADR 0043). Yes joins the group chat; Not now is never
 * shown to anyone, so it needs no second ask.
 */
export function CheckInRequests({ requests, onAnswer }: { requests: CheckInRequest[]; onAnswer: (r: CheckInRequest, yes: boolean) => Promise<void> }) {
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.lg, gap: space.sm }}>
      {requests.map((r) => (
        <RequestCard key={r.id} r={r} onAnswer={onAnswer} />
      ))}
    </View>
  );
}

function RequestCard({ r, onAnswer }: { r: CheckInRequest; onAnswer: (r: CheckInRequest, yes: boolean) => Promise<void> }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const answer = async (yes: boolean) => {
    setBusy(true);
    try {
      await onAnswer(r, yes);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      style={{ padding: space.lg, gap: space.md, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tintedFill }}>
          <Icon name="bubble" size={18} color={c.tint} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" weight="800" style={{ fontFamily: rounded }}>
            {`${r.fromName} would like to check in`}
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            {`On you and ${r.withName}. Yes opens a group chat with them.`}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <PillButton title="Yes" icon="check" size="medium" disabled={busy} onPress={() => void answer(true)} style={{ flex: 1 }} />
        <PillButton title="Not now" tone="gray" size="medium" disabled={busy} onPress={() => void answer(false)} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Icon name="lock" size={10} color={c.tertiaryLabel} />
        <Text variant="caption1" color="tertiaryLabel" style={{ flex: 1 }}>
          {`Nobody is told if you say not now · ${hoursLeft(r.expiresAt)}h left`}
        </Text>
      </View>
    </Animated.View>
  );
}
