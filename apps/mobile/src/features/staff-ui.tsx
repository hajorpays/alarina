import * as Device from 'expo-device';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, TextInput, View } from 'react-native';
import { isAdminRole, type Role, type SignInResponse } from '@alarina/shared';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radius, space } from '@/theme/tokens';
import { BottomSheet } from '@/ui/bottom-sheet';
import { useColors } from '@/theme/use-theme';
import { showActionSheet } from '@/ui/action-sheet';
import { Icon } from '@/ui/icon';
import { haptic, Text } from '@/ui/primitives';

/** Roles that open the staff tools (CLAUDE.md §5.4). */
export function useStaffRoles() {
  const { me } = useSession();
  const roles = new Set<Role>(me?.roles ?? []);
  return { has: (...r: Role[]) => r.some((x) => roles.has(x)), any: [...roles].some(isAdminRole) };
}

/**
 * Runs a staff action. When the server wants a recent sign-in (ADR 0020 step-up), it asks for
 * the password, swaps in the fresh session, and tries the action once more.
 */
export function useStaffAction() {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [asking, setAsking] = useState(false);
  const retry = useRef<(() => Promise<void>) | null>(null);

  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') {
        retry.current = fn;
        setAsking(true);
      } else {
        setError(errorMessage(e));
        haptic.warning();
      }
    } finally {
      setBusy(undefined);
    }
  }, []);

  const sheet = (
    <ConfirmItsYou
      visible={asking}
      onClose={() => setAsking(false)}
      onConfirmed={() => {
        setAsking(false);
        const fn = retry.current;
        retry.current = null;
        if (fn) void run('retry', fn);
      }}
    />
  );
  return { busy, error, setError, run, sheet };
}

const DEVICE = `${Device.modelName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android phone')} · Alárinà app`.slice(0, 120);

/** "Confirm it's you": your password starts a fresh session, so you stay signed in. */
function ConfirmItsYou({ visible, onClose, onConfirmed }: { visible: boolean; onClose: () => void; onConfirmed: () => void }) {
  const c = useColors();
  const { completeSignIn, signOut } = useSession();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function confirm() {
    if (!password || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<SignInResponse>('/auth/reauth', { method: 'POST', body: { password, deviceLabel: DEVICE } });
      await completeSignIn(res.sessionToken, res.user);
      setPassword('');
      haptic.success();
      onConfirmed();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose}>
        <View style={{ gap: space.md }}>
          <Text variant="title3" weight="800">
            Confirm it’s you
          </Text>
          <Text variant="subheadline" color="secondaryLabel">
            This action needs a recent sign-in. Enter your password.
          </Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoFocus
            autoComplete="current-password"
            textContentType="password"
            placeholder="Password"
            placeholderTextColor={c.placeholder}
            onSubmitEditing={() => void confirm()}
            style={{ height: 52, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: c.surface, color: c.label, fontSize: 17 }}
          />
          {error ? (
            <Text variant="footnote" style={{ color: c.red }}>
              {error}
            </Text>
          ) : null}
          <Pressable
            onPress={() => void confirm()}
            disabled={!password || busy}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: c.label, opacity: !password ? 0.35 : pressed || busy ? 0.85 : 1 })}
          >
            {busy ? <ActivityIndicator color={c.background} /> : <Text variant="headline" weight="700" style={{ color: c.background }}>Confirm</Text>}
          </Pressable>
          <Pressable onPress={() => void signOut()} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: space.sm }}>
            <Text variant="footnote" weight="600" color="secondaryLabel">
              No password? Sign out and sign in again
            </Text>
          </Pressable>
        </View>
    </BottomSheet>
  );
}

/** Two or three plain tabs at the top of a staff list. */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: c.fill }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              haptic.tap();
              onChange(o.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.surface : 'transparent' }}
          >
            <Text variant="subheadline" weight={on ? '700' : '500'} color={on ? 'label' : 'secondaryLabel'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function StaffCard({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={{ padding: space.lg, gap: space.sm, borderRadius: radius.card - 6, borderCurve: 'continuous', backgroundColor: c.surface }}>{children}</View>;
}

/** A labelled choice; tapping lists the options. */
export function Choice<T extends string>({ label, value, options, onChange, placeholder = 'Choose…' }: { label: string; value: T | ''; options: Record<T, string>; onChange: (v: T) => void; placeholder?: string }) {
  const c = useColors();
  const keys = Object.keys(options) as T[];
  return (
    <Pressable
      onPress={() => showActionSheet(label, undefined, keys.map((k) => ({ label: options[k], onPress: () => onChange(k) })))}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ? options[value] : placeholder}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: pressed ? c.surfacePressed : c.surface })}
    >
      <Text variant="subheadline" color="secondaryLabel">
        {label}
      </Text>
      <Text variant="body" weight="600" numberOfLines={1} align="right" style={{ flex: 1 }} color={value ? 'label' : 'tertiaryLabel'}>
        {value ? options[value] : placeholder}
      </Text>
      <Icon name="chevronDown" size={13} color={c.tertiaryLabel} />
    </Pressable>
  );
}

/** A small flat button for staff cards. */
export function StaffButton({ title, onPress, busy, disabled, primary }: { title: string; onPress: () => void; busy?: boolean; disabled?: boolean; primary?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md, backgroundColor: primary ? c.label : c.fill, opacity: disabled ? 0.35 : pressed || busy ? 0.8 : 1 })}
    >
      {busy ? (
        <ActivityIndicator color={primary ? c.background : c.label} />
      ) : (
        <Text variant="subheadline" weight="700" numberOfLines={1} style={{ color: primary ? c.background : c.label }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <Text variant="footnote" color="secondaryLabel" style={{ paddingHorizontal: space.xs }}>
      {children}
    </Text>
  );
}

export function ErrorLine({ message }: { message?: string }) {
  const c = useColors();
  if (!message) return null;
  return (
    <Text variant="footnote" weight="600" style={{ color: c.red, paddingHorizontal: space.xs }}>
      {message}
    </Text>
  );
}

export const when = (iso: string, time = true) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit' } : {}) });
