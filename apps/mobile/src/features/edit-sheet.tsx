import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/lib/api';
import { radius, rounded, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

export interface EditSheetConfig {
  title: string;
  value: string;
  /** Text to start typing from, when it differs from the saved value. */
  initial?: string;
  placeholder?: string;
  maxLength: number;
  minLength?: number;
  multiline?: boolean;
  hint?: string;
  save: (value: string) => Promise<void>;
}

/** Edit one thing right where you are: a sheet slides up, you type, Save. No new screen. */
export function EditSheet({ config, onClose }: { config: EditSheetConfig | null; onClose: () => void }) {
  return (
    <Modal visible={!!config} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {config ? <Sheet key={config.title} config={config} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ config, onClose }: { config: EditSheetConfig; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [value, setValue] = useState(config.initial ?? config.value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const trimmed = value.trim();
  const ok = trimmed.length >= (config.minLength ?? 0) && trimmed !== config.value.trim();

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await config.save(trimmed);
      haptic.success();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} />
      <View style={{ backgroundColor: c.background, borderTopLeftRadius: radius.hero, borderTopRightRadius: radius.hero, borderCurve: 'continuous', padding: space.lg, paddingBottom: insets.bottom + space.lg, gap: space.md }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.fillStrong, marginBottom: space.xs }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text weight="800" style={{ flex: 1, fontSize: 22, fontFamily: rounded }}>
            {config.title}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancel" style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
            <Icon name="close" size={13} color={c.secondaryLabel} />
          </Pressable>
        </View>
        <View style={{ borderRadius: radius.lg + 2, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: 1.5, borderColor: `${c.tint}66`, padding: space.md }}>
          <TextInput
            value={value}
            onChangeText={setValue}
            autoFocus
            multiline={config.multiline}
            maxLength={config.maxLength}
            placeholder={config.placeholder}
            placeholderTextColor={c.placeholder}
            returnKeyType={config.multiline ? 'default' : 'done'}
            onSubmitEditing={config.multiline ? undefined : () => ok && void save()}
            style={[typeRamp.body, { color: c.label, fontSize: 18, lineHeight: 25, fontFamily: rounded, minHeight: config.multiline ? 110 : undefined, textAlignVertical: 'top', paddingVertical: 2 }]}
          />
          <Text variant="caption1" color="tertiaryLabel" align="right">
            {value.length}/{config.maxLength}
          </Text>
        </View>
        {error ? (
          <Text variant="footnote" weight="600" style={{ color: c.red }}>
            {error}
          </Text>
        ) : config.hint ? (
          <Text variant="footnote" color="secondaryLabel">
            {config.hint}
          </Text>
        ) : null}
        <Pressable
          onPress={() => void save()}
          disabled={!ok || busy}
          accessibilityRole="button"
          style={({ pressed }) => ({ borderRadius: 26, opacity: ok ? 1 : 0.45, transform: [{ scale: pressed ? 0.97 : 1 }] })}
        >
          <LinearGradient colors={['#FF7A59', c.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="headline" weight="800" style={{ color: '#FFFFFF' }}>
              {busy ? 'Saving…' : 'Save'}
            </Text>
          </LinearGradient>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
