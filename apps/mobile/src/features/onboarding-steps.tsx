import { startIntention } from '@/features/start-flow';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Platform, Pressable, View } from 'react-native';
import {
  CITIES,
  citiesIn,
  DEAL_BREAKERS,
  DISCLOSURE_FIELD_KEYS,
  DISCLOSURE_FIELDS,
  DRINKING,
  FAITH_IMPORTANCE,
  FAITHS,
  FAMILY_INVOLVEMENT,
  GENDERS,
  INTENTION_LABELS,
  INTERCULTURAL,
  INTERESTS,
  MARRIAGE_TIMELINES,
  MAX_AGE,
  MAX_INTERESTS,
  MIN_AGE,
  NIGERIAN_STATES,
  RELOCATION,
  SEEKING_LABELS,
  SMOKING,
  WANTS_CHILDREN,
  type City,
  type DealBreaker,
  type DisclosureLevel,
  type DisclosurePreview,
  type DisclosureSettings,
  type Drinking,
  type Faith,
  type FaithImportance,
  type FamilyInvolvement,
  type Gender,
  type Intercultural,
  type Interest,
  type MarriageTimeline,
  type MeResponse,
  type NigerianState,
  type ParticipantView,
  type RelationshipIntention,
  type Relocation,
  type Smoking,
  type WantsChildren,
} from '@alarina/shared';
import { api, errorMessage } from '@/lib/api';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors, useIsDark } from '@/theme/use-theme';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { fromIsoDate, toIsoDate } from '@/ui/date-row';
import { WebDateInput } from '@/ui/web-date-input';
import { ChoiceSection, FormActions, PickerRow, ToggleRow, UsageNote } from '@/ui/forms';
import { router } from 'expo-router';
import { Icon, type IconName } from '@/ui/icon';
import { Banner, Button, Field, haptic, Row, Section, Text } from '@/ui/primitives';
import { PhotoGrid } from './photo-grid';
import { PHOTOS, type PhotoName } from '@/ui/vibe';
import { BigNumber, ChoiceTiles, ContinueButton, OnboardFrame, PillChoice, Question, RangeSlider, SelectField, SwitchCard, TagCloud, Why } from '@/ui/onboard';
import { SECTION_LABELS, SECTION_STEP } from './onboarding';
import { confirmBeOpen } from '@/features/open-switch';
import { confirm } from '@/ui/action-sheet';
import { track } from '@/lib/telemetry';

export interface StepProps {
  view: ParticipantView;
  me: MeResponse;
  editing: boolean;
  onSaved: (v: ParticipantView) => void;
  onContinue: () => void;
}

function useSubmit(onSaved: (v: ParticipantView) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(fn: () => Promise<ParticipantView | void>) {
    setBusy(true);
    setError(undefined);
    try {
      const v = await fn();
      if (v) {
        haptic.success();
        onSaved(v);
      }
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError: (m: string) => (haptic.warning(), setError(m)), run };
}

/** Where this step sits in the flow; provided by the step route. */
export const StepContext = createContext<{ index: number; total: number; editing: boolean; onSkip?: () => void }>({ index: 0, total: 1, editing: false });

/** One full-screen question page with a single black pill at the bottom. */
function Shell({
  title,
  intro,
  children,
  onSubmit,
  busy,
  error,
  submitLabel,
  disabled,
  skippable,
}: {
  title: string;
  intro?: string;
  children: ReactNode;
  onSubmit: () => void;
  busy?: boolean;
  error?: string;
  submitLabel: string;
  disabled?: boolean;
  skippable?: boolean;
}) {
  const ctx = useContext(StepContext);
  return (
    <OnboardFrame
      index={ctx.editing ? undefined : ctx.index}
      total={ctx.total}
      title={title}
      intro={intro}
      error={error}
      onSkip={skippable && !ctx.editing ? ctx.onSkip : undefined}
      footer={<ContinueButton title={submitLabel} onPress={onSubmit} busy={busy} disabled={disabled} arrow={!ctx.editing} />}
    >
      {children}
    </OnboardFrame>
  );
}

const save = (editing: boolean) => (editing ? 'Save' : 'Continue');

function eighteenYearsAgo(): Date {
  const n = new Date();
  return new Date(n.getFullYear() - 18, n.getMonth(), n.getDate(), 12);
}

const opts = <K extends string>(keys: readonly K[], label: (k: K) => string) =>
  Object.fromEntries(keys.map((k) => [k, label(k)])) as Record<K, string>;

const HEARTS = { WOMAN: 'heart', MAN: 'heart' } as const;

export function ageFrom(iso: string): number {
  const d = fromIsoDate(iso);
  const n = new Date();
  return n.getFullYear() - d.getFullYear() - (n < new Date(n.getFullYear(), d.getMonth(), d.getDate()) ? 1 : 0);
}

/** A giant age above the native date wheel (iOS) or a date pill (Android). */
export function BirthdayPicker({ value, onChange, bare }: { value: string | null; /** Just the picker, without the big age above it. */ bare?: boolean; onChange: (iso: string) => void }) {
  const c = useColors();
  const dark = useIsDark();
  const max = eighteenYearsAgo();
  const min = new Date(1940, 0, 1);
  const date = value ? fromIsoDate(value) : new Date(max.getFullYear() - 10, 0, 1, 12);
  return (
    <View style={{ alignItems: 'center', gap: space.sm }}>
      {bare ? null : <BigNumber value={value ? String(ageFrom(value)) : '–'} caption="years old" />}
      {Platform.OS === 'web' ? (
        <WebDateInput label="Your birthday" value={value} onChange={onChange} minimumDate={min} maximumDate={max} wide />
      ) : Platform.OS === 'ios' ? (
        <DateTimePicker
          value={date}
          mode="date"
          display="spinner"
          themeVariant={dark ? 'dark' : 'light'}
          maximumDate={max}
          minimumDate={min}
          onChange={(_, d) => d && onChange(toIsoDate(d))}
          style={{ alignSelf: 'stretch' }}
        />
      ) : (
        <Pressable
          onPress={() =>
            DateTimePickerAndroid.open({ value: date, mode: 'date', maximumDate: max, minimumDate: min, onChange: (_, d) => d && onChange(toIsoDate(d)) })
          }
          accessibilityRole="button"
          style={({ pressed }) => ({ paddingHorizontal: space.xl, height: 48, borderRadius: radius.capsule, backgroundColor: pressed ? c.fillStrong : c.fill, justifyContent: 'center' })}
        >
          <Text weight="700">
            {value ? fromIsoDate(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Choose your birthday'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function GroupTitle({ children }: { children: string }) {
  return (
    <Text variant="caption1" weight="800" color="secondaryLabel" style={{ marginHorizontal: space.xl, marginTop: space.md, marginBottom: space.sm, letterSpacing: 1.4, textTransform: 'uppercase' }}>
      {children}
    </Text>
  );
}

// 1 ─────────────────────────────────────────────────────────────────────────
export function AboutStep({ view, onSaved, editing }: StepProps) {
  const [dob, setDob] = useState<string | null>(view.dateOfBirth);
  const [state, setState] = useState<NigerianState | null>(view.state);
  const [area, setArea] = useState<City | null>(view.area);
  const [gender, setGender] = useState<Gender | null>(view.gender);
  const [seeking, setSeeking] = useState<Gender | null>(view.seekingGender);
  const { busy, error, setError, run } = useSubmit(onSaved);
  const cities = state ? citiesIn(state) : [];
  const genderKeys = [...new Set(view.allowedPairings.map((p) => p.gender))];
  const seekingKeys = [...new Set(view.allowedPairings.filter((p) => !gender || p.gender === gender).map((p) => p.seekingGender))];

  return (
    <Shell
      title="Tell us about you"
      intro="Just the essentials. None of this is ever shown publicly."
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!dob || !state) return setError('Please add your date of birth and state.');
        if (view.matchingDetailsEnabled && (!gender || !seeking)) return setError('Please answer both questions about introductions.');
        void run(() =>
          api<ParticipantView>('/participants/me/basics', {
            method: 'PATCH',
            body: { dateOfBirth: dob, state, area, ...(view.matchingDetailsEnabled ? { gender, seekingGender: seeking } : {}) },
          }),
        );
      }}
    >
      <Question icon="calendar" title="When's your birthday?" hint="You must be 18 or older. Others see an age range at most, never your birthday.">
        <BirthdayPicker value={dob} onChange={setDob} />
      </Question>
      <Question icon="location" title="Where do you live?" hint="A broad area only, never an address.">
        <SelectField
          label="State"
          options={NIGERIAN_STATES}
          value={state}
          onChange={(v) => {
            setState(v);
            setArea(null);
          }}
          searchable
        />
        {cities.length ? (
          <SelectField
            label="City or area"
            options={opts(cities, (k) => CITIES[k].label)}
            value={area}
            onChange={setArea}
            noneLabel={`Elsewhere in ${state ? NIGERIAN_STATES[state] : 'the state'}`}
          />
        ) : null}
      </Question>
      {view.matchingDetailsEnabled ? (
        <>
          <Question icon="person" title="I am">
            <ChoiceTiles
              options={opts(genderKeys, (g) => GENDERS[g])}
              value={gender}
              onChange={(g) => {
                setGender(g);
                setSeeking(null);
              }}
            />
          </Question>
          <Question icon="heart" title="Introduce me to">
            <ChoiceTiles options={opts(seekingKeys, (g) => SEEKING_LABELS[g])} value={seeking} onChange={setSeeking} icons={HEARTS} />
          </Question>
          <Why>These two answers are encrypted and only used to decide who could be introduced to you. No one else, including your friends, can see them.</Why>
        </>
      ) : null}
    </Shell>
  );
}

// 4 ─────────────────────────────────────────────────────────────────────────
const INTENTION_CARDS: { value: RelationshipIntention; short: string; photo: PhotoName }[] = [
  { value: 'MARRIAGE_ORIENTED', short: 'Marriage-minded', photo: 'coupleSeated' },
  { value: 'SERIOUS_RELATIONSHIP', short: 'Something serious', photo: 'coupleTeal' },
  { value: 'OPEN_TO_EXPLORING', short: 'Seeing where it goes', photo: 'coupleRedDress' },
];

export function IntentionStep({ view, onSaved, editing }: StepProps) {
  const c = useColors();
  const cur = view.intention;
  const [intention, setIntention] = useState<RelationshipIntention | null>(cur?.intention ?? null);
  const [openToMarriage, setOpenToMarriage] = useState(cur?.openToMarriage ?? false);
  const [openToSerious, setOpenToSerious] = useState(cur?.openToSerious ?? false);
  const [timeline, setTimeline] = useState<MarriageTimeline | null>(cur?.marriageTimeline ?? null);
  const [available, setAvailable] = useState(cur?.availableToMeet ?? true);
  const { busy, error, setError, run } = useSubmit(onSaved);
  // Pre-filled from the questions before sign-up (ADR 0082); they still confirm it here.
  useEffect(() => {
    if (cur?.intention) return;
    void startIntention().then((v) => v && setIntention((x) => x ?? v));
  }, [cur?.intention]);

  return (
    <Shell
      title="What are you looking for?"
      intro="Only your own answer counts — we never guess it."
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!intention) return setError('Please choose what you are looking for.');
        void run(() =>
          api<ParticipantView>('/participants/me/intention', {
            method: 'PUT',
            body: { intention, openToMarriage, openToSerious, ...(timeline ? { marriageTimeline: timeline } : {}), availableToMeet: available },
          }),
        );
      }}
    >
      <View style={{ marginHorizontal: space.lg, marginBottom: space.md, gap: space.sm }} accessibilityRole="radiogroup">
        {INTENTION_CARDS.map((card) => {
          const on = intention === card.value;
          return (
            <Pressable
              key={card.value}
              onPress={() => {
                haptic.tap();
                setIntention(card.value);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${card.short}. ${INTENTION_LABELS[card.value]}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: 10,
                paddingRight: space.lg,
                borderRadius: radius.card - 2,
                borderCurve: 'continuous',
                borderWidth: 2,
                borderColor: on ? c.tint : 'transparent',
                backgroundColor: on ? c.tintedFill : c.surface,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <Image source={PHOTOS[card.photo]} contentFit="cover" style={{ width: 76, height: 76, borderRadius: 18 }} accessible={false} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text weight="700" style={{ fontSize: 18, fontFamily: rounded, color: on ? c.tint : c.label }}>
                  {card.short}
                </Text>
                <Text variant="footnote" color="secondaryLabel" numberOfLines={2}>
                  {INTENTION_LABELS[card.value]}
                </Text>
              </View>
              <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.fillStrong, backgroundColor: on ? c.tint : 'transparent' }}>
                {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {intention === 'SERIOUS_RELATIONSHIP' || intention === 'OPEN_TO_EXPLORING' ? (
        <View style={{ marginHorizontal: space.lg, marginBottom: space.md }}>
          {intention === 'SERIOUS_RELATIONSHIP' ? (
            <SwitchCard label="Also open to someone looking for marriage" value={openToMarriage} onChange={setOpenToMarriage} />
          ) : (
            <SwitchCard label="Also open to someone looking for something serious" value={openToSerious} onChange={setOpenToSerious} />
          )}
        </View>
      ) : null}
      <Question icon="calendar" title="Thinking about marriage" optional>
        <PillChoice options={MARRIAGE_TIMELINES} value={timeline} onChange={setTimeline} allowNone />
      </Question>
      <View style={{ marginHorizontal: space.lg, marginBottom: space.md }}>
        <SwitchCard label="I'm ready to meet someone now" value={available} onChange={setAvailable} />
      </View>
      <Why>We only introduce people whose intentions fit together. Your marriage timeline helps us gauge long-term fit but never rules anyone out.</Why>
    </Shell>
  );
}

// 5 ─────────────────────────────────────────────────────────────────────────
export function PartnerStep({ view, onSaved, editing }: StepProps) {
  const p = view.preferences;
  const [ageMin, setAgeMin] = useState(p.ageMin ?? 25);
  const [ageMax, setAgeMax] = useState(p.ageMax ?? 38);
  const [states, setStates] = useState<NigerianState[]>(p.partnerStates);
  const [areas, setAreas] = useState<City[]>(p.partnerAreas);
  const narrowable = states.filter((s) => citiesIn(s).length > 0);
  const { busy, error, setError, run } = useSubmit(onSaved);
  const myAge = view.age;
  // Which quick choice the current range matches, if any.
  const lean = myAge ? (Object.keys(AGE_LEANS) as AgeLean[]).find((k) => { const [a, b] = leanRange(k, myAge); return a === ageMin && b === ageMax; }) ?? null : null;

  return (
    <Shell
      title="Who would you like to meet?"
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (ageMin > ageMax) return setError('The youngest age must not be above the oldest age.');
        void run(() =>
          api<ParticipantView>('/participants/me/preferences', {
            method: 'PATCH',
            body: {
              ageMin,
              ageMax,
              partnerStates: states,
              partnerAreas: areas.filter((a) => states.length === 0 || states.includes(CITIES[a].state as NigerianState)),
            },
          }),
        );
      }}
    >
      <Question icon="sliders" title="How old are they?">
        {myAge ? (
          <PillChoice<AgeLean>
            options={AGE_LEANS}
            value={lean}
            onChange={(k) => {
              if (!k) return;
              const [a, b] = leanRange(k, myAge);
              setAgeMin(a);
              setAgeMax(b);
            }}
          />
        ) : null}
        <BigNumber value={`${ageMin}–${ageMax}`} caption="years old" size={64} />
        <RangeSlider
          label="Age range"
          min={MIN_AGE}
          max={MAX_AGE}
          low={ageMin}
          high={ageMax}
          onChange={(l, h) => {
            setAgeMin(l);
            setAgeMax(h);
          }}
        />
      </Question>
      <Question icon="location" title="Where should they live?" hint="Leave as Anywhere for all of Nigeria.">
        <SelectField label="States" options={NIGERIAN_STATES} multiple values={states} onChangeMany={setStates} searchable noneLabel="Anywhere in Nigeria" />
        {narrowable.map((st) => {
          const inState = citiesIn(st);
          return (
            <SelectField
              key={st}
              label={`Areas in ${NIGERIAN_STATES[st]}`}
              options={opts(inState, (k) => CITIES[k].label)}
              multiple
              values={areas.filter((a) => inState.includes(a))}
              onChangeMany={(picked) => setAreas([...areas.filter((a) => !inState.includes(a)), ...picked])}
              noneLabel={`Anywhere in ${NIGERIAN_STATES[st]}`}
            />
          );
        })}
      </Question>
      <Why>Your age range and places are firm rules: we only suggest people inside them, and only if you are inside theirs.</Why>
    </Shell>
  );
}

export type AgeLean = 'OLDER' | 'YOUNGER' | 'ANY';
export const AGE_LEANS: Record<AgeLean, string> = { OLDER: 'Same age or older', YOUNGER: 'Open to younger', ANY: 'Any age' };

/** One tap fills the range from your own age; the slider still fine-tunes it. */
export function leanRange(lean: AgeLean, age: number): [number, number] {
  const clamp = (n: number) => Math.min(MAX_AGE, Math.max(MIN_AGE, n));
  if (lean === 'ANY') return [MIN_AGE, MAX_AGE];
  if (lean === 'OLDER') return [clamp(age), clamp(age + 12)];
  return [clamp(age - 8), clamp(age + 8)];
}

// 6 ─────────────────────────────────────────────────────────────────────────
export function ValuesStep({ view, onSaved, editing }: StepProps) {
  const p = view.preferences;
  const [hasChildren, setHasChildren] = useState<'YES' | 'NO' | null>(p.hasChildren === null ? null : p.hasChildren ? 'YES' : 'NO');
  const [wantsChildren, setWantsChildren] = useState<WantsChildren | null>(p.wantsChildren);
  const [smoking, setSmoking] = useState<Smoking | null>(p.smoking);
  const [drinking, setDrinking] = useState<Drinking | null>(p.drinking);
  const [relocation, setRelocation] = useState<Relocation | null>(p.relocation);
  const [family, setFamily] = useState<FamilyInvolvement | null>(p.familyInvolvement);
  const [intercultural, setIntercultural] = useState<Intercultural | null>(p.intercultural);
  const [dealBreakers, setDealBreakers] = useState<DealBreaker[]>(p.dealBreakers);
  const { busy, error, setError, run } = useSubmit(onSaved);

  return (
    <>
      <Shell
        title="How do you live?"
        intro="Honest answers lead to better introductions."
        submitLabel={save(editing)}
        busy={busy}
        error={error}
        onSubmit={() => {
          if (!hasChildren || !wantsChildren || !smoking || !drinking) return setError('Please answer the four questions about children, smoking and drinking.');
          void run(() =>
            api<ParticipantView>('/participants/me/preferences', {
              method: 'PATCH',
              body: { hasChildren: hasChildren === 'YES', wantsChildren, smoking, drinking, relocation, familyInvolvement: family, intercultural, dealBreakers },
            }),
          );
        }}
      >
        <GroupTitle>The basics</GroupTitle>
        <Question icon="people" title="Do you have children?">
          <PillChoice options={{ YES: 'Yes', NO: 'No' }} value={hasChildren} onChange={setHasChildren} />
        </Question>
        <Question icon="heart" title="Children in the future?">
          <PillChoice options={WANTS_CHILDREN} value={wantsChildren} onChange={setWantsChildren} />
        </Question>
        <Question icon="leaf" title="Do you smoke?">
          <PillChoice options={SMOKING} value={smoking} onChange={setSmoking} />
        </Question>
        <Question icon="sparkles" title="Do you drink?">
          <PillChoice options={DRINKING} value={drinking} onChange={setDrinking} />
        </Question>
        <GroupTitle>Nice to know</GroupTitle>
        <Question icon="home" title="Your family's role" optional>
          <PillChoice options={FAMILY_INVOLVEMENT} value={family} onChange={setFamily} allowNone />
        </Question>
        <Question icon="globe" title="A partner from a different culture" optional>
          <PillChoice options={INTERCULTURAL} value={intercultural} onChange={setIntercultural} allowNone />
        </Question>
        <Question icon="arrows" title="Relocating for the right person" optional>
          <PillChoice options={RELOCATION} value={relocation} onChange={setRelocation} allowNone />
        </Question>
        <Question icon="block" title="Deal-breakers" optional hint="We will never suggest someone who matches one of these.">
          <TagCloud options={DEAL_BREAKERS} values={dealBreakers} onChange={setDealBreakers} />
        </Question>
        <Why>Deal-breakers are firm rules. Everything else adds to how well a suggestion fits, and a good fit never overrides a deal-breaker.</Why>
        <FaithCard view={view} onSaved={onSaved} />
      </Shell>
    </>
  );
}

function FaithCard({ view, onSaved }: { view: ParticipantView; onSaved: (v: ParticipantView) => void }) {
  const [open, setOpen] = useState(false);
  const [faith, setFaith] = useState<Faith | null>(view.faith?.faith ?? null);
  const [importance, setImportance] = useState<FaithImportance | null>(view.faith?.importance ?? null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(fn: () => Promise<ParticipantView>) {
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await fn());
      setOpen(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Section
        header="Faith (optional)"
        footer={view.faith ? undefined : 'You can tell us your faith and how much it matters in a partner. This is entirely up to you.'}
      >
        {view.faith ? <Row title={FAITHS[view.faith.faith]} subtitle={FAITH_IMPORTANCE[view.faith.importance].split(' —')[0]} /> : null}
        <Row title={view.faith ? 'Change' : 'Add Faith'} tint onPress={() => setOpen(true)} />
        {view.faith ? (
          <Row
            title="Remove and Withdraw Consent"
            destructive
            disabled={busy}
            onPress={() => confirm('Remove your faith?', 'It’s deleted and stops counting in matching.', 'Remove', () => void run(() => api<ParticipantView>('/participants/me/faith', { method: 'DELETE' })))}
          />
        ) : null}
      </Section>
    );
  }
  return (
    <>
      <ChoiceSection header="My faith" options={FAITHS} value={faith} onChange={setFaith} />
      <ChoiceSection header="In a partner, sharing my faith is" options={FAITH_IMPORTANCE} value={importance} onChange={setImportance} />
      <Section>
        <ToggleRow
          label="I agree to MyAlárinà storing my faith (encrypted) and using it only for matching."
          subtitle="It's hidden from anyone I'm introduced to unless I choose to share it, and I can remove it at any time."
          value={consent}
          onChange={setConsent}
        />
      </Section>
      {error ? <Banner message={error} /> : null}
      <FormActions>
        <Button
          title="Save Faith"
          busy={busy}
          disabled={!faith || !importance || !consent}
          onPress={() => void run(() => api<ParticipantView>('/participants/me/faith', { method: 'PUT', body: { faith, importance, consent } }))}
        />
        <Button kind="plain" title="Cancel" onPress={() => setOpen(false)} />
      </FormActions>
    </>
  );
}

// 7 ─────────────────────────────────────────────────────────────────────────
export function InterestsStep({ view, onSaved, editing }: StepProps) {
  const [interests, setInterests] = useState<Interest[]>(view.preferences.interests);
  const { busy, error, run } = useSubmit(onSaved);
  return (
    <Shell
      title="What does a good weekend look like?"
      intro={`Tap up to ${MAX_INTERESTS} things you love doing.`}
      skippable
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => void run(() => api<ParticipantView>('/participants/me/preferences', { method: 'PATCH', body: { interests } }))}
    >
      <Question title={`${interests.length} of ${MAX_INTERESTS} chosen`}>
        <TagCloud options={INTERESTS} values={interests} onChange={setInterests} max={MAX_INTERESTS} />
      </Question>
      <Why>Shared interests add a little to how well a suggestion fits, never a rule.</Why>
    </Shell>
  );
}

// 8 ─────────────────────────────────────────────────────────────────────────
const LEVEL_LABELS: Record<DisclosureLevel, string> = {
  PREVIEW: 'In the first preview',
  AFTER_MUTUAL: 'After we both say yes',
  HIDDEN: 'Never',
};

export function DisclosureEditor({ initial, onChanged }: { initial: DisclosureSettings; onChanged?: () => void }) {
  const [settings, setSettings] = useState<DisclosureSettings>(initial);
  const [preview, setPreview] = useState<DisclosurePreview>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<DisclosurePreview>('/privacy/disclosure-preview').then(setPreview).catch(() => undefined);
  }, []);

  async function change(field: keyof DisclosureSettings, level: DisclosureLevel) {
    const prev = settings;
    setSettings({ ...settings, [field]: level });
    setError(undefined);
    try {
      await api('/privacy/disclosure-permissions', { method: 'PATCH', body: { [field]: level } });
      setPreview(await api<DisclosurePreview>('/privacy/disclosure-preview'));
      onChanged?.();
    } catch (e) {
      setSettings(prev);
      setError(errorMessage(e));
    }
  }

  return (
    <>
      {error ? <Banner message={error} /> : null}
      <Section header="Who sees what">
        {DISCLOSURE_FIELD_KEYS.map((field) => {
          const def = DISCLOSURE_FIELDS[field];
          return (
            <PickerRow
              key={field}
              label={def.label}
              options={opts(def.allowed as readonly DisclosureLevel[], (l) => LEVEL_LABELS[l])}
              value={settings[field]}
              onChange={(v) => v && void change(field, v)}
            />
          );
        })}
      </Section>
      <UsageNote>
        Always included: what you are looking for (in the preview) and your first name (after you both say yes). Never shared: your phone number, date of birth, who invited you, or your friends. To share your photo, add one first under You, then Your Photo.
      </UsageNote>
      {preview ? <PreviewSections preview={preview} /> : null}
    </>
  );
}

export function PreviewSections({ preview }: { preview: DisclosurePreview }) {
  return (
    <>
      {(
        [
          ['First preview (no name)', preview.anonymousPreview],
          ['After you both say yes, also', preview.afterMutualApproval],
        ] as const
      ).map(([title, items]) => (
        <Section key={title} header={title}>
          {items.length === 0 ? <Row title="Add when you’re ready" disabled /> : items.map((i, n) => <Row key={`${i.label}-${n}`} title={i.label} value={i.value} />)}
        </Section>
      ))}
    </>
  );
}

// Photos ────────────────────────────────────────────────────────────────────
export function PhotosStep({ view, onSaved, editing }: StepProps) {
  const [current, setCurrent] = useState(view);
  const [bio, setBio] = useState(view.bio ?? '');
  const { busy, error, setError, run } = useSubmit(onSaved);
  const [photoError, setPhotoError] = useState<string>();
  return (
    <Shell
      title="Add your photos"
      intro="At least one. Everyone here has a photo."
      submitLabel={save(editing)}
      busy={busy}
      error={error ?? photoError}
      disabled={current.photos.length === 0}
      onSubmit={() => {
        if (!current.photos.length) return setError('Add at least one photo.');
        void run(() => api<ParticipantView>('/participants/me/basics', { method: 'PATCH', body: { bio: bio.trim() || null } }));
      }}
    >
      <View style={{ marginBottom: space.md }}>
        <PhotoGrid photos={current.photos} onChange={setCurrent} onError={setPhotoError} />
      </View>
      <Question title="A line about you" optional>
        <Field value={bio} onChangeText={setBio} multiline maxLength={300} placeholder="Engineer, big on Sunday brunch and good playlists." />
      </Question>
    </Shell>
  );
}

// How to meet (ADR 0034) ───────────────────────────────────────────────────
type Way = 'open' | 'join' | 'create';
const WAYS: { key: Way; icon: IconName; title: string; body: string; colors: readonly [string, string] }[] = [
  { key: 'open', icon: 'sparkles', title: 'Be open', body: 'Singles who fit see your photos, and you see theirs. Off unless you pick it.', colors: ['#F2454B', '#F2454B'] },
  { key: 'join', icon: 'people', title: 'Join a circle', body: 'Find one you belong to.', colors: ['#F2454B', '#F2454B'] },
  { key: 'create', icon: 'personAdd', title: 'Start my circle', body: 'Bring your single friends.', colors: ['#F2454B', '#F2454B'] },
];

export function ReviewStep({ view, goTo }: StepProps & { goTo: (step: (typeof SECTION_STEP)[keyof typeof SECTION_STEP]) => void }) {
  const c = useColors();
  const [ways, setWays] = useState<Way[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const complete = view.missing.length === 0;
  const toggle = (w: Way) => {
    haptic.tap();
    setWays((cur) => (cur.includes(w) ? cur.filter((x) => x !== w) : [...cur, w]));
  };
  async function finish() {
    setBusy(true);
    setError(undefined);
    try {
      await api<ParticipantView>('/participants/me/activate', { method: 'POST' });
      if (ways.includes('open')) await api('/matching/preferences', { method: 'POST', body: { action: 'OPT_IN' } });
      track('setup_completed', { open: ways.includes('open'), join: ways.includes('join'), start: ways.includes('create') });
      haptic.success();
      router.dismissAll();
      router.navigate(ways.includes('create') ? '/circle/mine' : ways.includes('join') ? '/circles' : '/discover');
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }
  if (!complete) {
    return (
      <Shell title="Almost there" submitLabel="Finish" disabled onSubmit={() => undefined}>
        <Question title="Still needed">
          {view.missing.map((m) => (
            <Pressable
              key={m}
              onPress={() => goTo(SECTION_STEP[m])}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 60, paddingHorizontal: space.lg, borderRadius: radius.md + 4, backgroundColor: pressed ? c.surfacePressed : c.background, flexDirection: 'row', alignItems: 'center' })}
            >
              <Text weight="600" style={{ flex: 1 }}>
                {SECTION_LABELS[m]}
              </Text>
              <Icon name="chevron" size={14} color={c.secondaryLabel} />
            </Pressable>
          ))}
        </Question>
      </Shell>
    );
  }
  return (
    <Shell title="How do you want to meet people?" intro="Pick any. Change it anytime." submitLabel="Finish" busy={busy} error={error} disabled={!ways.length} onSubmit={() => (ways.includes('open') ? confirmBeOpen(() => void finish()) : void finish())}>
      <View style={{ gap: space.md, paddingHorizontal: space.lg }}>
        {WAYS.map((w) => {
          const on = ways.includes(w.key);
          return (
            <Pressable
              key={w.key}
              onPress={() => toggle(w.key)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${w.title}. ${w.body}`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: 26,
                borderCurve: 'continuous',
                borderWidth: 2,
                borderColor: on ? '#F2454B' : 'transparent',
                backgroundColor: c.surface,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <Icon name={w.icon} size={26} color={c.label} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline" weight="800">
                  {w.title}
                </Text>
                <Text variant="footnote" color="secondaryLabel">
                  {w.body}
                </Text>
              </View>
              <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#F2454B' : c.fill }}>
                {on ? <Icon name="check" size={13} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {ways.includes('open') ? <Why>Open singles who fit can see your photos, first name, age and area.</Why> : null}
    </Shell>
  );
}

export function StepProgress({ index, total }: { index: number; total: number }) {
  const c = useColors();
  return (
    <View
      style={{ height: 8, marginHorizontal: space.xl, marginBottom: space.lg, borderRadius: radius.capsule, backgroundColor: c.fillStrong, overflow: 'hidden' }}
      accessibilityLabel={`Step ${index + 1} of ${total}`}
    >
      <View style={{ width: `${((index + 1) / total) * 100}%`, height: '100%', borderRadius: radius.capsule, backgroundColor: c.tint }} />
    </View>
  );
}
