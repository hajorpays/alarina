import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JOIN_INTRO_MAX } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { radius, rounded, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/**
 * Ask to join a circle (ADR 0033): an optional hello, and a plain line saying the coordinator
 * will see your profile. Sending is the consent; nothing is shared before it.
 */
export function JoinSheet({
  open,
  circleId,
  circleName,
  owner,
  onClose,
  onSent,
}: {
  open: boolean;
  circleId: string;
  circleName: string;
  owner: string;
  onClose: () => void;
  onSent: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {open ? <Sheet circleId={circleId} circleName={circleName} owner={owner} onClose={onClose} onSent={onSent} /> : null}
    </Modal>
  );
}

function Sheet({ circleId, circleName, owner, onClose, onSent }: { circleId: string; circleName: string; owner: string; onClose: () => void; onSent: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState('');
  const [single, setSingle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function send() {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/circles/${circleId}/join`, { method: 'POST', body: { note: note.trim() || null, shareProfile: true, single: true } });
      haptic.success();
      onSent();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]} />
      <View style={{ backgroundColor: c.background, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, borderCurve: 'continuous', padding: space.lg, paddingBottom: insets.bottom + space.lg, gap: space.md, overflow: 'hidden' }}>
        <LinearGradient colors={[`${c.tint}26`, `${c.tint}00`]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 160 }} pointerEvents="none" />
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.fillStrong }} />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xs }}>
          <Icon name="personAdd" size={26} color={c.label} />
          <View style={{ flex: 1 }}>
            <Text weight="800" numberOfLines={1} style={{ fontSize: 22, fontFamily: rounded }}>
              Request to join
            </Text>
            <Text variant="footnote" weight="600" color="secondaryLabel" numberOfLines={1}>
              {circleName}
            </Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel" style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
            <Icon name="close" size={13} color={c.secondaryLabel} />
          </Pressable>
        </View>

        <View style={{ borderRadius: radius.lg + 2, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: 1.5, borderColor: note ? `${c.tint}88` : c.separator, padding: space.md }}>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={JOIN_INTRO_MAX}
            placeholder={`Say hi to ${owner} (optional)`}
            placeholderTextColor={c.placeholder}
            accessibilityLabel={`A note to ${owner}`}
            style={[typeRamp.body, { color: c.label, fontSize: 17, lineHeight: 24, minHeight: 92, textAlignVertical: 'top', paddingVertical: 2 }]}
          />
          <Text variant="caption1" color="tertiaryLabel" align="right">
            {note.length}/{JOIN_INTRO_MAX}
          </Text>
        </View>

        {/* Singles Circles are only for singles: you say so yourself before asking. */}
        <Pressable
          onPress={() => {
            haptic.tap();
            setSingle((v) => !v);
          }}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: single }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1.5, borderColor: single ? c.tint : c.separator, backgroundColor: single ? `${c.tint}14` : c.surface, transform: [{ scale: pressed ? 0.98 : 1 }] })}
        >
          <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: single ? c.tint : 'transparent', borderWidth: single ? 0 : 2, borderColor: c.fillStrong }}>
            {single ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
          </View>
          <Text variant="subheadline" weight="700" style={{ flex: 1 }}>
            I’m single and open to meeting someone
          </Text>
        </Pressable>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: `${c.green}14` }}>
          <Icon name="lock" size={16} color={c.green} />
          <Text variant="footnote" weight="600" style={{ flex: 1 }}>
            {`${owner} sees your profile and photos to decide.`}
          </Text>
        </View>

        {error ? (
          <Text variant="footnote" weight="600" style={{ color: c.red }}>
            {error}
          </Text>
        ) : null}

        <Pressable
          onPress={() => {
            haptic.impact();
            void send();
          }}
          disabled={busy || !single}
          accessibilityRole="button"
          accessibilityLabel="Send request"
          style={({ pressed }) => ({ opacity: single ? 1 : 0.45, borderRadius: 28, shadowColor: c.tint, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6, transform: [{ scale: pressed ? 0.97 : 1 }] })}
        >
          <LinearGradient colors={['#FF7A59', c.tint, '#D9365E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy ? 'Sending…' : 'Send request'}
            </Text>
            {busy ? null : <Icon name="arrowRight" size={14} color="#FFFFFF" />}
          </LinearGradient>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
