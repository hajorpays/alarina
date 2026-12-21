import { Stack } from 'expo-router';
import { ID_CHECK } from '@/lib/config';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { CITIES, citiesIn, NIGERIAN_STATES, type City, type NigerianState, type PlusFeature, type PlusSettingsUpdate, type PlusSettingsView } from '@alarina/shared';
import { PlusSheet } from '@/features/plus-sheet';
import { LockLine, Pick, PhotoPage } from '@/features/vouch-ui';
import { api, errorMessage } from '@/lib/api';
import { isPlusRequired, refreshPlus, usePlus } from '@/lib/plus';
import { useLoad } from '@/lib/use-load';
import { rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { ContinueButton, SelectField, SwitchCard } from '@/ui/onboard';
import { Banner, ErrorState, haptic, Loading, Text } from '@/ui/primitives';
import { Em, OnPhoto, PhotoCard } from '@/ui/vibe';

const TRIP_DAYS = [3, 7, 14, 30] as const;

/**
 * Plus settings (ADR 0065 §2.3–2.5): Private Mode, trust filters and Travel Mode. Everyone can open
 * it; without Plus each switch opens the Plus sheet (the server refuses anyway). Full screen.
 */
export default function PlusSettings() {
  const c = useColors();
  const plus = usePlus();
  const { data, setData, error, reload } = useLoad(() => api<PlusSettingsView>('/plus/settings'));
  const [sheet, setSheet] = useState<PlusFeature | null>(null);
  const [busy, setBusy] = useState<string>();
  const [err, setErr] = useState<string>();
  const [state, setState] = useState<NigerianState | null>(null);
  const [city, setCity] = useState<City | null>(null);
  const [abroad, setAbroad] = useState(false);
  const [days, setDays] = useState<number>(7);
  const header = <Stack.Screen options={{ headerShown: false }} />;

  if (!data || !plus)
    return (
      <>
        {header}
        {error ? <ErrorState message={error} onRetry={reload} /> : <Loading kind="form" />}
      </>
    );
  const s = data;
  const has = plus.plus;
  // No Plus and nobody is asked to pay yet: show what's coming, switches resting.
  const resting = !has && !plus.paywall;

  async function save(key: string, body: PlusSettingsUpdate, feature: PlusFeature) {
    const turningOn = Object.values(body).some((v) => v === true || (v !== null && typeof v === 'object'));
    if (turningOn && !has) {
      setSheet(feature);
      return;
    }
    setBusy(key);
    setErr(undefined);
    try {
      setData(await api<PlusSettingsView>('/plus/settings', { method: 'PUT', body }));
      haptic.success();
    } catch (e) {
      if (isPlusRequired(e)) {
        void refreshPlus().catch(() => undefined);
        setSheet(feature);
      } else setErr(errorMessage(e));
    } finally {
      setBusy(undefined);
    }
  }

  const cities = state ? citiesIn(state) : [];
  const until = s.travel ? new Date(s.travel.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : null;
  const place = s.travel ? (s.travel.city ? CITIES[s.travel.city as City].label : NIGERIAN_STATES[s.travel.state as NigerianState]) : null;

  return (
    <>
      {header}
      <PhotoPage
        photo="coupleTeal"
        kicker="MyAlárinà Plus"
        title={
          <>
            Seen by <Em>the right people</Em>.
          </>
        }
        line={resting ? 'Coming soon with Plus.' : 'Yours to switch on and off.'}
      >
        {err ? (
          <View style={{ marginHorizontal: space.xl, marginBottom: space.lg }}>
            <Banner message={err} inline />
          </View>
        ) : null}

        <Section icon="privateEye" title="Private Mode">
          <SwitchCard
            label="Go private"
            subtitle="Only your circles and people you like see you."
            value={s.privateMode}
            onChange={(v) => void save('private', { privateMode: v }, 'PRIVATE_MODE')}
          />
        </Section>

        <Section icon="shieldLine" title="Trust filters">
          {ID_CHECK ? <SwitchCard label="Verified ID only" value={s.onlyVerifiedId} onChange={(v) => void save('id', { onlyVerifiedId: v }, 'TRUST_FILTERS')} /> : null}
          <SwitchCard label="Recommended by two or more" value={s.onlyRecommendedTwice} onChange={(v) => void save('rec', { onlyRecommendedTwice: v }, 'TRUST_FILTERS')} />
          <SwitchCard label="Vouched for in your circles" value={s.onlyVouchedInMyCircles} onChange={(v) => void save('vouch', { onlyVouchedInMyCircles: v }, 'TRUST_FILTERS')} />
          <LockLine>Who vouched always stays private.</LockLine>
        </Section>

        <View style={{ marginTop: space.md }}>
          <PhotoCard photo="coupleDenim" height={260}>
            <OnPhoto variant="kicker">Travel Mode</OnPhoto>
            <OnPhoto variant="title">{s.travel ? `Meeting people in ${place}` : 'Heading somewhere?'}</OnPhoto>
            <OnPhoto dim>{s.travel ? `Until ${until}` : 'Meet open singles there before you land.'}</OnPhoto>
          </PhotoCard>
        </View>

        {s.travel ? (
          <View style={{ marginHorizontal: space.xl, gap: space.md }}>
            <ContinueButton title="I’m back home" arrow={false} busy={busy === 'travel'} onPress={() => void save('travel', { travel: null }, 'TRAVEL')} />
          </View>
        ) : (
          <View style={{ marginHorizontal: space.xl, gap: space.md }}>
            <SelectField
              label="Where to"
              options={NIGERIAN_STATES}
              value={state}
              searchable
              placeholder="Choose a state"
              onChange={(v) => {
                if (!has && !resting) return setSheet('TRAVEL');
                setState(v);
                setCity(null);
              }}
            />
            {cities.length ? (
              <SelectField
                label="City or area"
                options={Object.fromEntries(cities.map((k) => [k, CITIES[k].label])) as Record<City, string>}
                value={city}
                onChange={setCity}
                noneLabel={`Anywhere in ${state ? NIGERIAN_STATES[state] : 'the state'}`}
              />
            ) : null}
            <SwitchCard label="I live abroad" subtitle="Meet people there while you’re away." value={abroad} onChange={setAbroad} />
            <Text variant="headline" weight="700" style={{ fontFamily: rounded, marginTop: space.sm }}>
              For
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {TRIP_DAYS.map((d) => (
                <Pick key={d} label={`${d} days`} on={days === d} onPress={() => setDays(d)} />
              ))}
            </View>
            <View style={{ marginTop: space.md }}>
              <ContinueButton
                title="Start Travel Mode"
                busy={busy === 'travel'}
                disabled={resting || (has && !state)}
                onPress={() => {
                  if (!state) return setSheet('TRAVEL');
                  void save('travel', { travel: { state, city, fromAbroad: abroad, days } }, 'TRAVEL');
                }}
              />
            </View>
            <LockLine>Their own preferences still decide who sees you.</LockLine>
          </View>
        )}

        {!has && plus.paywall ? (
          <Pressable onPress={() => setSheet('PRIVATE_MODE')} accessibilityRole="button" style={{ alignSelf: 'center', padding: space.lg, marginTop: space.lg }}>
            <Text variant="body" weight="800" style={{ color: c.tint, fontFamily: rounded }}>
              {plus.trialAvailable ? 'Try Plus free' : 'Get Plus'}
            </Text>
          </Pressable>
        ) : null}
      </PhotoPage>
      <PlusSheet feature={sheet} visible={!!sheet} onClose={() => setSheet(null)} />
    </>
  );
}

function Section({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ marginHorizontal: space.xl, marginBottom: space.xxl, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name={icon} size={20} color={c.tint} />
        <Text variant="title3" weight="800" style={{ fontFamily: rounded }}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}
