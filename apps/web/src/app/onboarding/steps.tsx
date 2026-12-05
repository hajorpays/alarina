'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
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
  CITIES,
  NIGERIAN_STATES,
  citiesIn,
  MARRIAGE_TIMELINES,
  MAX_AGE,
  MAX_INTERESTS,
  MIN_AGE,
  RELOCATION,
  SEEKING_LABELS,
  SMOKING,
  WANTS_CHILDREN,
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
  type City,
  type NigerianState,
  type MarriageTimeline,
  type MeResponse,
  type ParticipantView,
  type RelationshipIntention,
  type Relocation,
  type Smoking,
  type WantsChildren,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { StockPhoto, type StockName } from '@/components/stock';
import { Button } from '@/components/ui';
import { VerificationPanel } from '@/components/verification-panel';
import {
  Checkbox,
  ChipGroup,
  ChoiceGroup,
  FormError,
  SelectField,
  UsageNote,
} from '@/components/form';

export interface StepProps {
  view: ParticipantView;
  me: MeResponse;
  /** Called after a successful save with the fresh record. */
  onSaved: (v: ParticipantView) => void;
  /** Move on without saving (informational steps). */
  onContinue: () => void;
  editing: boolean;
}

function useSubmit(onSaved: (v: ParticipantView) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(fn: () => Promise<ParticipantView | void>) {
    setBusy(true);
    setError(undefined);
    try {
      const v = await fn();
      if (v) onSaved(v);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

function Shell({
  title,
  intro,
  children,
  onSubmit,
  busy,
  error,
  submitLabel,
  disabled,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  onSubmit: () => void;
  busy?: boolean;
  error?: string;
  submitLabel: string;
  disabled?: boolean;
}) {
  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div>
        <h1 className="font-title text-[2.75rem] leading-[1.02] text-ink">{title}</h1>
        {intro && <div className="mt-2 leading-relaxed text-ink-soft">{intro}</div>}
      </div>
      {children}
      <FormError message={error} />
      <Button type="submit" busy={busy} disabled={disabled}>
        {submitLabel}
      </Button>
    </form>
  );
}

const save = (editing: boolean) => (editing ? 'Save' : 'Save and continue');

function maxDob(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()))
    .toISOString()
    .slice(0, 10);
}

// 1 ─────────────────────────────────────────────────────────────────────────
export function AboutStep({ view, onSaved, editing }: StepProps) {
  const [dob, setDob] = useState(view.dateOfBirth ?? '');
  const [state, setState] = useState<NigerianState | ''>(view.state ?? '');
  const [area, setArea] = useState<City | ''>(view.area ?? '');
  const cityOptions = state ? citiesIn(state) : [];
  const [gender, setGender] = useState<Gender | null>(view.gender);
  const [seeking, setSeeking] = useState<Gender | null>(view.seekingGender);
  const { busy, error, setError, run } = useSubmit(onSaved);

  const genderOptions = [...new Set(view.allowedPairings.map((p) => p.gender))];
  const seekingOptions = [
    ...new Set(
      view.allowedPairings
        .filter((p) => !gender || p.gender === gender)
        .map((p) => p.seekingGender),
    ),
  ];

  return (
    <Shell
      title="About you"
      intro="Just the essentials. None of this is ever shown publicly."
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!dob || !state) return setError('Please add your date of birth and state.');
        if (view.matchingDetailsEnabled && (!gender || !seeking))
          return setError('Please answer both questions about introductions.');
        void run(() =>
          api<ParticipantView>('/participants/me/basics', {
            method: 'PATCH',
            body: {
              dateOfBirth: dob,
              state,
              area: area || null,
              ...(view.matchingDetailsEnabled ? { gender, seekingGender: seeking } : {}),
            },
          }),
        );
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="dob" className="text-subheadline font-medium text-ink">
          Date of birth
        </label>
        <input
          id="dob"
          type="date"
          max={maxDob()}
          value={dob}
          onChange={(e) => setDob(e.target.value)}
          aria-describedby="dob-hint"
          className="min-h-12 rounded-2xl border border-line bg-white px-4 text-lg text-ink focus:border-clay focus:outline-none"
        />
        <p id="dob-hint" className="text-subheadline text-ink-soft">
          You must be 18 or older. Others see an age range at most — never your birthday.
        </p>
      </div>
      <SelectField
        id="state"
        label="Which state do you live in?"
        value={state}
        onChange={(v) => {
          setState(v as NigerianState | '');
          setArea('');
        }}
      >
        <option value="">Choose a state</option>
        {(Object.entries(NIGERIAN_STATES) as [NigerianState, string][]).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </SelectField>
      {cityOptions.length > 0 && (
        <SelectField
          id="area"
          label="City or area (optional)"
          value={area}
          onChange={(v) => setArea(v as City | '')}
          hint="A broad area only — never an address."
        >
          <option value="">Elsewhere in {state ? NIGERIAN_STATES[state] : 'the state'}</option>
          {cityOptions.map((c) => (
            <option key={c} value={c}>
              {CITIES[c].label}
            </option>
          ))}
        </SelectField>
      )}
      {view.matchingDetailsEnabled && (
        <>
          <ChoiceGroup
            name="gender"
            legend="I am"
            options={genderOptions.map((g) => ({ value: g, label: GENDERS[g] }))}
            value={gender}
            onChange={(g) => {
              setGender(g);
              setSeeking(null);
            }}
          />
          <ChoiceGroup
            name="seeking"
            legend="I'd like to be introduced to"
            options={seekingOptions.map((g) => ({ value: g, label: SEEKING_LABELS[g] }))}
            value={seeking}
            onChange={setSeeking}
          />
          <UsageNote>Encrypted, and used only to decide who could be introduced to you.</UsageNote>
        </>
      )}
    </Shell>
  );
}

// 2 ─────────────────────────────────────────────────────────────────────────
export function PhoneStep({ me, onContinue }: StepProps) {
  return (
    <Shell
      title={me.emailMasked ? 'Your email is verified' : 'Your phone is verified'}
      submitLabel="Continue"
      onSubmit={onContinue}
    >
      <p className="rounded-2xl border border-sage/40 bg-sage/5 p-5 text-ink">
        <span className="font-medium">{me.emailMasked ?? me.phoneMasked}</span> — confirmed with a
        code when you signed in.
      </p>
      <UsageNote>
        {me.emailMasked
          ? 'Never shown to anyone you are introduced to.'
          : 'Never shown to anyone you are introduced to.'}
      </UsageNote>
    </Shell>
  );
}

// 3 ─────────────────────────────────────────────────────────────────────────
export function IdentityStep({ onContinue }: StepProps) {
  return (
    <Shell
      title="Identity verification"
      intro="Everyone is verified before introductions. Do it now or later."
      submitLabel="Continue"
      onSubmit={onContinue}
    >
      <VerificationPanel />
    </Shell>
  );
}

// 4 ─────────────────────────────────────────────────────────────────────────
export function IntentionStep({ view, onSaved, editing }: StepProps) {
  const cur = view.intention;
  const [intention, setIntention] = useState<RelationshipIntention | null>(cur?.intention ?? null);
  const [openToMarriage, setOpenToMarriage] = useState(cur?.openToMarriage ?? false);
  const [openToSerious, setOpenToSerious] = useState(cur?.openToSerious ?? false);
  const [timeline, setTimeline] = useState<MarriageTimeline | null>(cur?.marriageTimeline ?? null);
  const [available, setAvailable] = useState(cur?.availableToMeet ?? true);
  const { busy, error, setError, run } = useSubmit(onSaved);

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
            body: {
              intention,
              openToMarriage,
              openToSerious,
              ...(timeline ? { marriageTimeline: timeline } : {}),
              availableToMeet: available,
            },
          }),
        );
      }}
    >
      <IntentionCards value={intention} onChange={setIntention} />
      {intention === 'SERIOUS_RELATIONSHIP' && (
        <Checkbox id="otm" checked={openToMarriage} onChange={setOpenToMarriage}>
          I&apos;m also open to meeting someone who is looking for marriage
        </Checkbox>
      )}
      {intention === 'OPEN_TO_EXPLORING' && (
        <Checkbox id="ots" checked={openToSerious} onChange={setOpenToSerious}>
          I&apos;m also open to meeting someone looking for something serious
        </Checkbox>
      )}
      <ChoiceGroup
        name="timeline"
        legend="Thinking about marriage (optional)"
        options={MARRIAGE_TIMELINES}
        value={timeline}
        onChange={setTimeline}
      />
      <Checkbox id="available" checked={available} onChange={setAvailable}>
        I&apos;m available and willing to meet someone right now
      </Checkbox>
      <UsageNote>We only introduce people whose intentions fit together.</UsageNote>
    </Shell>
  );
}

const INTENTION_CARDS: { value: RelationshipIntention; photo: StockName; short: string }[] = [
  { value: 'MARRIAGE_ORIENTED', photo: 'coupleSeated', short: 'Marriage-minded' },
  { value: 'SERIOUS_RELATIONSHIP', photo: 'coupleTeal', short: 'Something serious' },
  { value: 'OPEN_TO_EXPLORING', photo: 'coupleRedDress', short: 'Open to exploring' },
];

/**
 * Big picture cards in a scroll-snap row (the next card peeks in). They are real radio
 * inputs, so arrow keys, screen readers and form semantics all work as usual.
 */
function IntentionCards({
  value,
  onChange,
}: {
  value: RelationshipIntention | null;
  onChange: (v: RelationshipIntention) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-3 text-subheadline font-semibold text-ink">I&apos;m looking for</legend>
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none]">
        {INTENTION_CARDS.map((c) => {
          const checked = value === c.value;
          return (
            <label
              key={c.value}
              className={`relative aspect-[3/4] w-[72%] shrink-0 cursor-pointer snap-center overflow-hidden rounded-[28px] shadow-float transition-transform duration-500 ease-[var(--ease-spring)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-clay sm:w-60 ${
                checked
                  ? 'scale-100 ring-[3px] ring-[#14213d]'
                  : 'scale-[0.97] ring-1 ring-white/50'
              }`}
            >
              <input
                type="radio"
                name="intention"
                value={c.value}
                checked={checked}
                onChange={() => onChange(c.value)}
                className="sr-only"
              />
              <StockPhoto name={c.photo} sizes="(max-width: 640px) 72vw, 240px" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
              <span
                aria-hidden="true"
                className={`absolute right-3 top-3 flex size-8 items-center justify-center rounded-full transition-all duration-300 ${
                  checked
                    ? 'scale-100 bg-[#14213d] text-white'
                    : 'scale-90 bg-white/70 text-transparent'
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              </span>
              <span className="absolute inset-x-2.5 bottom-2.5 rounded-[20px] bg-white p-3.5 text-[#14213d]">
                <span className="block text-lg font-bold leading-tight">{c.short}</span>
                <span className="mt-0.5 block text-footnote leading-snug text-[#14213d]/60">
                  {INTENTION_LABELS[c.value]}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// 5 ─────────────────────────────────────────────────────────────────────────
const AGES = Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, i) => MIN_AGE + i);

export function PartnerStep({ view, onSaved, editing }: StepProps) {
  const p = view.preferences;
  const [ageMin, setAgeMin] = useState(String(p.ageMin ?? ''));
  const [ageMax, setAgeMax] = useState(String(p.ageMax ?? ''));
  const [states, setStates] = useState<NigerianState[]>(p.partnerStates);
  const [areas, setAreas] = useState<City[]>(p.partnerAreas);
  // Cities can only narrow a state that is picked (or any state, when none is picked).
  const narrowable = states.filter((s) => citiesIn(s).length > 0);
  const { busy, error, setError, run } = useSubmit(onSaved);

  return (
    <Shell
      title="Who you'd like to meet"
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => {
        if (!ageMin || !ageMax) return setError('Please choose an age range.');
        if (Number(ageMin) > Number(ageMax))
          return setError('The youngest age must not be above the oldest age.');
        void run(() =>
          api<ParticipantView>('/participants/me/preferences', {
            method: 'PATCH',
            body: {
              ageMin: Number(ageMin),
              ageMax: Number(ageMax),
              partnerStates: states,
              // Drop cities whose state is no longer picked.
              partnerAreas: areas.filter(
                (c) => states.length === 0 || states.includes(CITIES[c].state),
              ),
            },
          }),
        );
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <SelectField id="ageMin" label="From age" value={ageMin} onChange={setAgeMin}>
          <option value="">—</option>
          {AGES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </SelectField>
        <SelectField id="ageMax" label="To age" value={ageMax} onChange={setAgeMax}>
          <option value="">—</option>
          {AGES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </SelectField>
      </div>
      <ChipGroup
        legend="Which states? (optional)"
        hint="Leave all unselected for anywhere in Nigeria."
        options={NIGERIAN_STATES}
        value={states}
        onChange={setStates}
      />
      {narrowable.map((s) => {
        const inState = citiesIn(s);
        return (
          <ChipGroup
            key={s}
            legend={`Anywhere in particular in ${NIGERIAN_STATES[s]}? (optional)`}
            hint={`Leave all unselected for anywhere in ${NIGERIAN_STATES[s]}.`}
            options={
              Object.fromEntries(inState.map((c) => [c, CITIES[c].label])) as Record<City, string>
            }
            value={areas.filter((c) => inState.includes(c))}
            onChange={(picked) =>
              setAreas([...areas.filter((c) => !inState.includes(c)), ...picked])
            }
          />
        );
      })}
      <UsageNote>Age range and places are firm rules, both ways.</UsageNote>
    </Shell>
  );
}

// 6 ─────────────────────────────────────────────────────────────────────────
export function ValuesStep({ view, onSaved, editing }: StepProps) {
  const p = view.preferences;
  const [hasChildren, setHasChildren] = useState<'YES' | 'NO' | null>(
    p.hasChildren === null ? null : p.hasChildren ? 'YES' : 'NO',
  );
  const [wantsChildren, setWantsChildren] = useState<WantsChildren | null>(p.wantsChildren);
  const [smoking, setSmoking] = useState<Smoking | null>(p.smoking);
  const [drinking, setDrinking] = useState<Drinking | null>(p.drinking);
  const [relocation, setRelocation] = useState<Relocation | null>(p.relocation);
  const [family, setFamily] = useState<FamilyInvolvement | null>(p.familyInvolvement);
  const [intercultural, setIntercultural] = useState<Intercultural | null>(p.intercultural);
  const [dealBreakers, setDealBreakers] = useState<DealBreaker[]>(p.dealBreakers);
  const { busy, error, setError, run } = useSubmit(onSaved);

  return (
    <div className="flex flex-col gap-10">
      <Shell
        title="Values and lifestyle"
        intro="Honest answers lead to better introductions."
        submitLabel={save(editing)}
        busy={busy}
        error={error}
        onSubmit={() => {
          if (!hasChildren || !wantsChildren || !smoking || !drinking)
            return setError(
              'Please answer the four questions about children, smoking and drinking.',
            );
          void run(() =>
            api<ParticipantView>('/participants/me/preferences', {
              method: 'PATCH',
              body: {
                hasChildren: hasChildren === 'YES',
                wantsChildren,
                smoking,
                drinking,
                relocation,
                familyInvolvement: family,
                intercultural,
                dealBreakers,
              },
            }),
          );
        }}
      >
        <ChoiceGroup
          name="hasChildren"
          legend="Do you have children?"
          options={{ YES: 'Yes', NO: 'No' }}
          value={hasChildren}
          onChange={setHasChildren}
        />
        <ChoiceGroup
          name="wantsChildren"
          legend="Children in the future"
          options={WANTS_CHILDREN}
          value={wantsChildren}
          onChange={setWantsChildren}
        />
        <ChoiceGroup
          name="smoking"
          legend="Do you smoke?"
          options={SMOKING}
          value={smoking}
          onChange={setSmoking}
        />
        <ChoiceGroup
          name="drinking"
          legend="Do you drink?"
          options={DRINKING}
          value={drinking}
          onChange={setDrinking}
        />
        <ChoiceGroup
          name="family"
          legend="Family and your choice of partner (optional)"
          options={FAMILY_INVOLVEMENT}
          value={family}
          onChange={setFamily}
        />
        <ChoiceGroup
          name="intercultural"
          legend="Open to a partner from a different cultural background? (optional)"
          options={INTERCULTURAL}
          value={intercultural}
          onChange={setIntercultural}
        />
        <ChoiceGroup
          name="relocation"
          legend="Relocating for the right person (optional)"
          options={RELOCATION}
          value={relocation}
          onChange={setRelocation}
        />
        <ChipGroup
          legend="Deal-breakers (optional)"
          hint="We will never suggest someone who matches one of these."
          options={DEAL_BREAKERS}
          value={dealBreakers}
          onChange={setDealBreakers}
        />
        <UsageNote>Deal-breakers are firm rules. Everything else adds to fit.</UsageNote>
      </Shell>
      <FaithCard view={view} onSaved={onSaved} />
    </div>
  );
}

function FaithCard({
  view,
  onSaved,
}: {
  view: ParticipantView;
  onSaved: (v: ParticipantView) => void;
}) {
  const [open, setOpen] = useState(false);
  const [faith, setFaith] = useState<Faith | null>(view.faith?.faith ?? null);
  const [importance, setImportance] = useState<FaithImportance | null>(
    view.faith?.importance ?? null,
  );
  const [consent, setConsent] = useState(false);
  const { busy, error, setError, run } = useSubmit((v) => {
    onSaved(v);
    setOpen(false);
  });

  if (!open) {
    return (
      <section className="rounded-[24px] glass p-5">
        <h2 className="font-semibold text-ink">Faith (optional)</h2>
        <p className="mt-1 text-subheadline text-ink-soft">
          {view.faith
            ? `You told us: ${FAITHS[view.faith.faith]} · ${FAITH_IMPORTANCE[view.faith.importance].split(' —')[0]}.`
            : 'Optional.'}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            {view.faith ? 'Change' : 'Add faith'}
          </Button>
          {view.faith && (
            <Button
              type="button"
              variant="quiet"
              busy={busy}
              onClick={() =>
                void run(() => api<ParticipantView>('/participants/me/faith', { method: 'DELETE' }))
              }
            >
              Remove and withdraw consent
            </Button>
          )}
        </div>
        <FormError message={error} />
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-5 rounded-[24px] glass p-5">
      <h2 className="font-semibold text-ink">Faith (optional)</h2>
      <ChoiceGroup
        name="faith"
        legend="My faith"
        options={FAITHS}
        value={faith}
        onChange={setFaith}
      />
      <ChoiceGroup
        name="importance"
        legend="In a partner, sharing my faith is"
        options={FAITH_IMPORTANCE}
        value={importance}
        onChange={setImportance}
      />
      <Checkbox id="faith-consent" checked={consent} onChange={setConsent}>
        I agree to Alárinà storing my faith (encrypted) and using it only for matching. It is hidden
        from anyone I&apos;m introduced to unless I choose to share it, and I can remove it at any
        time.
      </Checkbox>
      <FormError message={error} />
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          busy={busy}
          disabled={!faith || !importance || !consent}
          onClick={() => {
            if (!faith || !importance) return setError('Please answer both questions.');
            void run(() =>
              api<ParticipantView>('/participants/me/faith', {
                method: 'PUT',
                body: { faith, importance, consent },
              }),
            );
          }}
        >
          Save faith
        </Button>
        <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

// 7 ─────────────────────────────────────────────────────────────────────────
export function InterestsStep({ view, onSaved, editing }: StepProps) {
  const [interests, setInterests] = useState<Interest[]>(view.preferences.interests);
  const { busy, error, run } = useSubmit(onSaved);
  return (
    <Shell
      title="What do you enjoy?"
      intro={`Pick up to ${MAX_INTERESTS}. This is optional.`}
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() =>
        void run(() =>
          api<ParticipantView>('/participants/me/preferences', {
            method: 'PATCH',
            body: { interests },
          }),
        )
      }
    >
      <ChipGroup
        legend="Interests"
        options={INTERESTS}
        value={interests}
        onChange={setInterests}
        max={MAX_INTERESTS}
      />
      <UsageNote>
        Shared interests add a little to how well a suggestion fits — never a rule.
      </UsageNote>
    </Shell>
  );
}

// 8 ─────────────────────────────────────────────────────────────────────────
const LEVEL_LABELS: Record<DisclosureLevel, string> = {
  PREVIEW: 'In the first preview',
  AFTER_MUTUAL: 'Only after we both say yes',
  HIDDEN: 'Never',
};

export function PrivacyStep({ view, onSaved, editing }: StepProps) {
  const [settings, setSettings] = useState<DisclosureSettings>(view.disclosure);
  const [preview, setPreview] = useState<DisclosurePreview>();
  const { busy, error, run } = useSubmit(onSaved);

  useEffect(() => {
    api<DisclosurePreview>('/privacy/disclosure-preview')
      .then(setPreview)
      .catch(() => undefined);
  }, [view]);

  async function change(field: keyof DisclosureSettings, level: DisclosureLevel) {
    const next = { ...settings, [field]: level };
    setSettings(next);
    try {
      await api('/privacy/disclosure-permissions', { method: 'PATCH', body: { [field]: level } });
      setPreview(await api<DisclosurePreview>('/privacy/disclosure-preview'));
    } catch {
      setSettings(settings);
    }
  }

  return (
    <Shell
      title="What others may see"
      intro="They see an anonymous preview first. Your name is shared only once you both say yes."
      submitLabel={save(editing)}
      busy={busy}
      error={error}
      onSubmit={() => void run(() => api<ParticipantView>('/participants/me'))}
    >
      {DISCLOSURE_FIELD_KEYS.map((field) => {
        const def = DISCLOSURE_FIELDS[field];
        return (
          <SelectField
            key={field}
            id={`disc-${field}`}
            label={def.label}
            value={settings[field]}
            onChange={(v) => void change(field, v as DisclosureLevel)}
            hint={'note' in def ? def.note : undefined}
          >
            {def.allowed.map((lvl) => (
              <option key={lvl} value={lvl}>
                {LEVEL_LABELS[lvl]}
              </option>
            ))}
          </SelectField>
        );
      })}
      <UsageNote>
        Always shared: what you&apos;re looking for, and your first name after you both say yes.
        Never shared: your contact details, date of birth, who invited you, or your friends.
      </UsageNote>
      {preview && <PreviewPanel preview={preview} />}
    </Shell>
  );
}

export function PreviewPanel({ preview }: { preview: DisclosurePreview }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(
        [
          ['First preview (no name)', preview.anonymousPreview],
          ['After you both say yes, also', preview.afterMutualApproval],
        ] as const
      ).map(([title, items]) => (
        <div key={title} className="rounded-[24px] glass p-4">
          <p className="text-subheadline font-semibold text-ink">{title}</p>
          {items.length === 0 ? (
            <p className="mt-2 text-subheadline text-ink-soft">Nothing yet.</p>
          ) : (
            <dl className="mt-2 space-y-1 text-subheadline">
              {items.map((i, idx) => (
                <div key={`${i.label}-${idx}`} className="flex gap-2">
                  <dt className="text-ink-soft">{i.label}:</dt>
                  <dd className="text-ink">{i.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </div>
  );
}

// 9 ─────────────────────────────────────────────────────────────────────────
export function CircleStep({ onContinue }: StepProps) {
  return (
    <Shell title="Your trusted circle" submitLabel="Continue" onSubmit={onContinue}>
      <p className="leading-relaxed text-ink-soft">
        They see your name and the permission you give, never your answers or conversations.
      </p>
      <Link
        href="/trusted-circle"
        className="inline-flex min-h-12 items-center justify-center rounded-full glass px-6 text-subheadline font-semibold text-ink transition-transform hover:bg-white/80 active:scale-[0.97]"
      >
        Manage trusted circle
      </Link>
      <p className="text-subheadline text-ink-soft">This is optional — you can do it later.</p>
    </Shell>
  );
}

// 10 ────────────────────────────────────────────────────────────────────────
export const SECTION_LABELS: Record<ParticipantView['missing'][number], string> = {
  basics: 'About you',
  matchingDetails: 'Who you would like to be introduced to',
  intention: 'What you are looking for',
  partner: 'Age range',
  lifestyle: 'Values and lifestyle',
  photos: 'A photo (add it in the Alárinà app)',
};

export function ReviewStep({
  view,
  onSaved,
  goTo,
}: StepProps & { goTo: (section: ParticipantView['missing'][number]) => void }) {
  const { busy, error, run } = useSubmit(onSaved);
  const complete = view.missing.length === 0;
  return (
    <Shell
      title="Review and activate"
      intro="This doesn't put you forward for anyone yet."
      submitLabel="Activate my matchmaking"
      busy={busy}
      error={error}
      disabled={!complete}
      onSubmit={() =>
        void run(() => api<ParticipantView>('/participants/me/activate', { method: 'POST' }))
      }
    >
      {complete ? (
        <p className="rounded-2xl border border-sage/40 bg-sage/5 p-5 text-ink">
          Everything we need is in place.
        </p>
      ) : (
        <div className="rounded-[24px] glass p-5">
          <p className="font-medium text-ink">Still needed:</p>
          <ul className="mt-2 space-y-1">
            {view.missing.map((m) => (
              <li key={m}>
                <button
                  type="button"
                  className="text-clay underline underline-offset-4"
                  onClick={() => goTo(m)}
                >
                  {SECTION_LABELS[m]}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <UsageNote>You can change any answer later.</UsageNote>
    </Shell>
  );
}
