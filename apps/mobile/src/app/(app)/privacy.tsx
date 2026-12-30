import { router } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import * as Sharing from 'expo-sharing';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  CLIENT_HEADER_VALUE_NATIVE,
  DELETE_ACCOUNT_CONFIRMATION,
  MAX_PRIVACY_DETAILS,
  NOTIFICATION_PUSH,
  PRIVACY_REQUEST_STATUS_LABELS,
  PRIVACY_REQUEST_TYPES,
  REPORT_CATEGORIES,
  type ActivitySettings,
  type NotificationPreferencesView,
  type PrivacyRequestView,
  type ReportReceipt,
} from '@alarina/shared';
import { api, ApiError, errorMessage, IS_WEB, tokenStore } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { shortDate } from '@/lib/format';
import { usePush } from '@/lib/push';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/use-load';
import { radius, rounded, space, type as typeRamp } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { ask, confirm } from '@/ui/action-sheet';
import { Icon, type IconName } from '@/ui/icon';
import { RefreshScroll } from '@/ui/refresh-scroll';
import { Banner, haptic, Loading, Text, ErrorState } from '@/ui/primitives';
import { HoldButton } from '@/ui/hold-button';
import { Toggle } from '@/ui/toggle';
import { analyticsAvailable, analyticsEnabled, setAnalyticsEnabled } from '@/lib/telemetry';

interface ConsentRow {
  type: string;
  status: 'GRANTED' | 'WITHDRAWN';
  grantedAt: string;
  withdrawnAt: string | null;
}

const WITHDRAWABLE: Record<string, { label: string; effect: string }> = {
  MESSAGING: { label: 'Messaging', effect: 'You will not be able to send messages until you agree again in a conversation.' },
  MARKETING_COMMUNICATIONS: { label: 'Marketing messages', effect: 'We will stop sending you news and offers.' },
};

const ALERT_CHOICES: { key: keyof NotificationPreferencesView; label: string; hint: string; icon: IconName }[] = [
  { key: 'introductions', label: 'Introductions', hint: 'Waiting for your answer, or you both said yes.', icon: 'heart' },
  { key: 'messages', label: 'Messages', hint: 'A message you haven’t read yet.', icon: 'bubble' },
  { key: 'account', label: 'Your account', hint: 'Verification, recommendations, requests for help.', icon: 'person' },
  { key: 'quietHours', label: 'Quiet hours', hint: 'Nothing from 10pm to 7am.', icon: 'moon' },
];

/** NDPA 2023 rights in one place: access, correction, objection, withdrawal and deletion. */
export default function Privacy() {
  const c = useColors();
  const { signOut } = useSession();
  const push = usePush();
  const { data, setData, error, setError, reload, refreshing, refresh } = useLoad(async () => {
    const [consents, requests, reports, prefs, activity] = await Promise.all([
      api<ConsentRow[]>('/privacy/consents'),
      api<PrivacyRequestView[]>('/privacy/requests'),
      api<ReportReceipt[]>('/reports/mine'),
      api<NotificationPreferencesView>('/notifications/preferences'),
      api<ActivitySettings>('/discover/activity'),
    ]);
    return { consents, requests, reports, prefs, activity };
  });
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [reqType, setReqType] = useState<'CORRECTION' | 'OBJECTION' | null>(null);
  const [reqDetails, setReqDetails] = useState('');
  const [confirmText, setConfirmText] = useState('');
  // "Share app usage" (ADR 0075): only shown when this build has analytics set up.
  const [usage, setUsage] = useState(true);
  useEffect(() => {
    if (analyticsAvailable) void analyticsEnabled().then(setUsage);
  }, []);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(undefined);
    setNotice(undefined);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REAUTH_REQUIRED') {
        ask('Please sign in again', `${e.message}\n\nFor your security, sign in with a new code, then try again.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In Again', onPress: () => void signOut() },
        ]);
        return;
      }
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(undefined);
    }
  }

  const download = () =>
    run('export', async () => {
      const token = await tokenStore.get();
      const res = await fetch(`${API_URL}/api/v1/privacy/export`, {
        headers: { [CLIENT_HEADER]: IS_WEB ? CLIENT_HEADER_VALUE : CLIENT_HEADER_VALUE_NATIVE, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        credentials: IS_WEB ? 'include' : undefined,
      }).catch(() => {
        throw new ApiError(0, 'NETWORK', "We couldn't reach MyAlárinà. Check your connection and try again.");
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new ApiError(res.status, undefined, body.message ?? 'Please try again later.');
      }
      if (IS_WEB) {
        // The browser saves it straight to Downloads; nothing stays in the page.
        const url = URL.createObjectURL(new Blob([await res.text()], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'alarina-my-data.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1_000);
        setNotice('Your data is downloaded. Keep the file somewhere private.');
        await reload();
        return;
      }
      const file = new File(Paths.cache, 'alarina-my-data.json');
      if (file.exists) file.delete();
      file.create();
      await file.write(await res.text());
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Your MyAlárinà data', UTI: 'public.json' });
      // Don't leave a copy in the app's cache once it's been handed to the share sheet.
      file.delete();
      setNotice('Your data is ready. Keep the file somewhere private.');
      await reload();
    });

  const savePrefs = (next: NotificationPreferencesView) =>
    run('prefs', async () => {
      if (!data) return;
      setData({ ...data, prefs: next });
      const saved = await api<NotificationPreferencesView>('/notifications/preferences', { method: 'PUT', body: next });
      setData({ ...data, prefs: saved });
    });

  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;
  const active = (type: string) => data.consents.some((x) => x.type === type && x.status === 'GRANTED');
  const canDelete = confirmText.trim().toUpperCase() === DELETE_ACCOUNT_CONFIRMATION && busy !== 'delete';
  const alertsOn = ALERT_CHOICES.filter((ch) => ch.key !== 'quietHours' && data.prefs[ch.key]).length;

  return (
    <RefreshScroll onRefresh={refresh} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 80 }}>
      {/* At a glance: what's true about your privacy right now. */}
      <View style={{ marginHorizontal: space.lg, marginTop: space.sm, padding: space.xl, gap: space.lg, borderRadius: radius.card, borderCurve: 'continuous', backgroundColor: c.surface }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Icon name="secretLock" size={40} color={c.tint} duo bounce />
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight="800" style={{ fontSize: 24, lineHeight: 28, letterSpacing: -0.4, fontFamily: rounded }}>
              You’re in control
            </Text>
            <Text variant="footnote" color="secondaryLabel">
              Your alerts, permissions and data.
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Fact icon="privateEye" title="Hidden" line="from search" />
          <Fact icon="bellBadge" title={push.status === 'on' ? `${alertsOn} on` : 'Off'} line="alerts" />
          <Fact icon="lock" title={active('MESSAGING') ? 'On' : 'Off'} line="messaging" />
        </View>
      </View>

      {error ? <View style={{ marginTop: space.md }}><Banner message={error} /></View> : null}
      {notice ? <View style={{ marginTop: space.md }}><Banner message={notice} tone="green" /></View> : null}

      {/* Notifications */}
      <Heading title="Notifications" hint="Every alert looks exactly like this. At most one every two hours, three a day." />
      <View style={{ marginHorizontal: space.lg, marginBottom: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.surface }}>
        <View style={{ width: 38, height: 38, borderRadius: 10, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
          <Text weight="800" style={{ color: '#FFFFFF', fontFamily: rounded, fontSize: 18 }}>A</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheadline" weight="700" numberOfLines={1}>
            {NOTIFICATION_PUSH.title}
          </Text>
          <Text variant="footnote" color="secondaryLabel" numberOfLines={1}>
            {NOTIFICATION_PUSH.body}
          </Text>
        </View>
        <Text variant="caption2" color="tertiaryLabel">now</Text>
      </View>
      <Group>
        <SwitchRow
          first
          icon="device"
          label="On this phone"
          hint={push.status === 'denied' ? 'Turned off in Settings' : push.status === 'unavailable' ? push.reason : undefined}
          value={push.status === 'on'}
          disabled={push.status === 'unavailable' || push.busy}
          onChange={(on) => void (on ? push.enable() : push.disable())}
        />
        {ALERT_CHOICES.map((ch) => (
          <SwitchRow key={ch.key} icon={ch.icon} label={ch.label} hint={ch.hint} value={data.prefs[ch.key]} onChange={(v) => void savePrefs({ ...data.prefs, [ch.key]: v })} />
        ))}
      </Group>

      {/* Permissions */}
      <Heading title="Permissions" hint="Who sees you is set in Discover and your circles." />
      <Group>
        {Object.entries(WITHDRAWABLE).map(([type, w], i) => {
          const on = active(type);
          return (
            <Row key={type} first={i === 0} icon={type === 'MESSAGING' ? 'bubble' : 'envelope'} label={w.label} hint={on ? w.effect : 'Off'}>
              {on ? (
                <Pressable
                  disabled={busy === type}
                  onPress={() =>
                    confirm(`Withdraw ${w.label.toLowerCase()}?`, w.effect, 'Withdraw', () =>
                      void run(type, async () => {
                        const consents = await api<ConsentRow[]>('/privacy/withdraw-consent', { method: 'POST', body: { type } });
                        setData({ ...data, consents });
                        setNotice('Done. This permission has been withdrawn.');
                      }),
                    )
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => ({ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: pressed ? c.fillStrong : c.fill })}
                >
                  <Text variant="footnote" weight="700">{busy === type ? '…' : 'Withdraw'}</Text>
                </Pressable>
              ) : null}
            </Row>
          );
        })}
        <SwitchRow
          icon="clock"
          label="Show when you’re active"
          hint="“Active today” or “this week” in Discover, never a time. Turn it off and you won’t see others’ either."
          value={data.activity.show}
          onChange={(show) => {
            setData({ ...data, activity: { show } });
            void api<ActivitySettings>('/discover/activity', { method: 'PUT', body: { show } }).catch((e) => {
              setData({ ...data, activity: { show: !show } });
              setError(errorMessage(e));
            });
          }}
        />
        <Row icon="hand" label="Blocked people" hint="Never suggested to you, and they can’t see you" onPress={() => router.push('/blocked')} />
        {analyticsAvailable ? (
          <SwitchRow
            icon="sliders"
            label="Share app usage"
            hint="Which screens get used, never who you are or what you write. Helps us make the app better."
            value={usage}
            onChange={(v) => {
              setUsage(v);
              void setAnalyticsEnabled(v);
            }}
          />
        ) : null}
      </Group>

      {/* Your data */}
      <Heading title="Your data" hint="Reports others made about you are left out, to protect them." />
      <Group>
        <Row first icon="download" label={busy === 'export' ? 'Preparing…' : 'Download my data'} hint="Everything we hold about you, as a file" onPress={busy === 'export' ? undefined : () => void download()} />
        <Row
          icon="pencil"
          label="Ask for a correction"
          hint="Something we hold is wrong"
          onPress={() => {
            setReqType(reqType === 'CORRECTION' ? null : 'CORRECTION');
          }}
          open={reqType === 'CORRECTION'}
        />
        <Row
          icon="hand"
          label="Object to how we use it"
          hint="Tell us what you’d like us to stop"
          onPress={() => {
            setReqType(reqType === 'OBJECTION' ? null : 'OBJECTION');
          }}
          open={reqType === 'OBJECTION'}
        />
        {reqType ? (
          <View style={{ padding: space.lg, paddingTop: space.sm, gap: space.md }}>
            <TextInput
              value={reqDetails}
              onChangeText={setReqDetails}
              multiline
              autoFocus
              maxLength={MAX_PRIVACY_DETAILS}
              placeholder={reqType === 'CORRECTION' ? 'What should it say?' : 'What would you like us to stop?'}
              placeholderTextColor={c.placeholder}
              style={[typeRamp.body, { minHeight: 96, padding: space.md, borderRadius: 18, backgroundColor: c.background, color: c.label, textAlignVertical: 'top' }]}
            />
            <Pressable
              disabled={reqDetails.trim().length < 5 || busy === 'request'}
              onPress={() =>
                void run('request', async () => {
                  const requests = await api<PrivacyRequestView[]>('/privacy/requests', { method: 'POST', body: { type: reqType, details: reqDetails.trim() } });
                  setData({ ...data, requests });
                  setReqType(null);
                  setReqDetails('');
                  setNotice('Request sent. Our team will reply here.');
                })
              }
              accessibilityRole="button"
              style={({ pressed }) => ({ height: 50, borderRadius: 25, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: reqDetails.trim().length < 5 ? c.fillStrong : pressed ? c.tintPressed : c.tint })}
            >
              <Text variant="headline" weight="700" style={{ color: reqDetails.trim().length < 5 ? c.tertiaryLabel : '#FFFFFF' }}>
                {busy === 'request' ? 'Sending…' : 'Send request'}
              </Text>
            </Pressable>
          </View>
        ) : null}
        {data.requests.map((r) => (
          <Row key={r.id} icon="doc" label={PRIVACY_REQUEST_TYPES[r.type]} hint={shortDate(r.createdAt)}>
            <Status text={PRIVACY_REQUEST_STATUS_LABELS[r.status]} />
          </Row>
        ))}
      </Group>

      {data.reports.length ? (
        <>
          <Heading title="Reports you made" hint="We never tell anyone who reported them." />
          <Group>
            {data.reports.map((r, i) => (
              <Row key={r.id} first={i === 0} icon="flag" label={REPORT_CATEGORIES[r.category]} hint={shortDate(r.createdAt)}>
                <Status text={r.status === 'REVIEWED' ? 'Reviewed' : 'Received'} green={r.status === 'REVIEWED'} />
              </Row>
            ))}
          </Group>
        </>
      ) : null}

      {/* Delete */}
      <Heading title="Delete account" hint="Immediate and permanent. Consents and safety reports are kept up to 12 months where the law requires, then deleted." />
      <View style={{ marginHorizontal: space.lg, padding: space.lg, gap: space.md, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface }}>
        <TextInput
          value={confirmText}
          onChangeText={setConfirmText}
          placeholder={`Type ${DELETE_ACCOUNT_CONFIRMATION} to confirm`}
          placeholderTextColor={c.placeholder}
          autoCapitalize="characters"
          autoCorrect={false}
          style={[typeRamp.body, { height: 50, paddingHorizontal: space.lg, borderRadius: 25, backgroundColor: c.background, color: c.label, letterSpacing: 1 }]}
        />
        <HoldButton
          title="Hold to delete my account"
          holdTitle="Keep holding to delete…"
          disabled={!canDelete}
          onConfirm={() =>
            void run('delete', async () => {
              await api('/privacy/delete-account', { method: 'POST', body: { confirmation: confirmText } });
              await tokenStore.clear();
              await Notifications.setBadgeCountAsync(0).catch(() => undefined);
              await signOut();
            })
          }
        />
        <Text variant="caption1" color="secondaryLabel" align="center">
          Only need a break? Turn off “Be open” or leave a circle instead.
        </Text>
      </View>
    </RefreshScroll>
  );
}

/** A section title, like the You tab's. */
function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ marginHorizontal: space.xl, marginTop: space.xxl, marginBottom: space.md, gap: 2 }}>
      <Text weight="700" style={{ fontSize: 21, letterSpacing: -0.2, fontFamily: rounded }}>
        {title}
      </Text>
      {hint ? (
        <Text variant="footnote" color="secondaryLabel">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** One white card holding rows, like the You tab's account list. */
function Group({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={{ marginHorizontal: space.lg, borderRadius: radius.card - 2, borderCurve: 'continuous', backgroundColor: c.surface, overflow: 'hidden' }}>{children}</View>;
}

function Fact({ icon, title, line }: { icon: IconName; title: string; line: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, paddingVertical: space.md, paddingHorizontal: space.md, gap: 6, borderRadius: 18, borderCurve: 'continuous', backgroundColor: c.background }}>
      <Icon name={icon} size={20} color={c.tint} duo />
      <View>
        <Text variant="subheadline" weight="800" style={{ fontFamily: rounded }} numberOfLines={1}>{title}</Text>
        <Text variant="caption1" color="secondaryLabel" numberOfLines={1}>{line}</Text>
      </View>
    </View>
  );
}

/** A row: icon, title and line, and either a chevron (tappable) or whatever sits on the right. */
function Row({ icon, label, hint, first, onPress, open, children }: { icon: IconName; label: string; hint?: string; first?: boolean; onPress?: () => void; open?: boolean; children?: ReactNode }) {
  const c = useColors();
  const body = (
    <>
      <View style={{ width: 28, alignItems: 'center' }}>
        <Icon name={icon} size={20} color={c.label} weight="medium" />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 10, paddingRight: space.lg, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text weight="600" style={{ fontSize: 17, fontFamily: rounded }}>{label}</Text>
          {hint ? <Text variant="footnote" color="secondaryLabel">{hint}</Text> : null}
        </View>
        {children ?? (onPress ? <Icon name={open ? 'chevronDown' : 'chevron'} size={13} color={c.tertiaryLabel} /> : null)}
      </View>
    </>
  );
  const row = { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.lg } as const;
  if (!onPress) return <View style={row}>{body}</View>;
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => [row, { backgroundColor: pressed ? c.surfacePressed : 'transparent' }]}
    >
      {body}
    </Pressable>
  );
}

function SwitchRow({ icon, label, hint, value, disabled, first, onChange }: { icon: IconName; label: string; hint?: string; value: boolean; disabled?: boolean; first?: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row icon={icon} label={label} hint={hint} first={first}>
      <Toggle
        value={value}
        disabled={disabled}
        onValueChange={(v) => {
          haptic.tap();
          onChange(v);
        }}
        accessibilityLabel={label}
      />
    </Row>
  );
}

function Status({ text, green }: { text: string; green?: boolean }) {
  const c = useColors();
  return (
    <View style={{ height: 26, paddingHorizontal: 11, borderRadius: 13, justifyContent: 'center', backgroundColor: green ? `${c.green}1F` : c.fill }}>
      <Text variant="caption1" weight="700" style={{ color: green ? c.green : c.secondaryLabel }}>{text}</Text>
    </View>
  );
}
