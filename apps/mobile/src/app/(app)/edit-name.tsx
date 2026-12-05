import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { MeResponse } from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space } from '@/theme/tokens';
import { Banner, Button, Field, haptic, Section } from '@/ui/primitives';

const NAME = /^\p{L}[\p{L}\p{M}' .-]{0,39}$/u;

export default function EditName() {
  const { me, refreshMe } = useSession();
  const [name, setName] = useState(me?.preferredName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const valid = NAME.test(name.trim());

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await api<MeResponse>('/auth/me', { method: 'PATCH', body: { preferredName: name.trim() } });
      await refreshMe();
      haptic.success();
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ paddingTop: space.lg }}>
      {error ? <Banner message={error} /> : null}
      <Section footer="How friends know you. Letters, spaces, hyphens and apostrophes.">
        <Field
          placeholder="First name"
          value={name}
          onChangeText={setName}
          autoFocus
          autoCapitalize="words"
          textContentType="givenName"
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={() => valid && void save()}
        />
      </Section>
      <View style={{ paddingHorizontal: space.lg }}>
        <Button title="Save" onPress={() => void save()} busy={busy} disabled={!valid} />
      </View>
    </View>
  );
}
