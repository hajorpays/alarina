import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, Text as RNText, View } from 'react-native';
import {
  CITIES,
  citiesIn,
  DRINKING,
  GENOTYPES,
  MAX_AGE,
  MIN_AGE,
  NIGERIAN_STATES,
  RELATIONSHIP_STATUS_KEYS,
  RELATIONSHIP_STATUSES,
  SEEKING_LABELS,
  SMOKING,
  type City,
  type Drinking,
  type Gender,
  type Genotype,
  type MyRecommenderStatus,
  type NigerianState,
  type ParticipantView,
  type RelationshipIntention,
  type RelationshipStatus,
  type Smoking,
  type WantsChildren,
} from '@alarina/shared';
import { recommenderPath } from '@/features/become-recommender';
import { AgeRange, Check, goalLine, Input, INTENTIONS, Lines, putIntention, STANDARDS } from '@/features/journey-steps';
import { JOURNEY_DONE } from '@/features/onboarding';
import { ageFrom, BirthdayPicker } from '@/features/onboarding-steps';
import { WorkQuestion, workBody, workReady, type WorkAnswer } from '@/features/work-question';
import { Answer, MoveOn, Quiet, Rise, Stage, useDissolve } from '@/features/scene';
import { SetupWin } from '@/features/setup-win';
import { startFor, startIntention, startStatus } from '@/features/start-flow';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { track } from '@/lib/telemetry';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { confirm } from '@/ui/action-sheet';
import { SelectField } from '@/ui/onboard';
import { Icon } from '@/ui/icon';
import { Button, haptic, Text } from '@/ui/primitives';

/**
 * Setup after sign-up, in four short pages (ADR 0039; owner, 2027-01-01: two long lists in a row
 * were stressful). What they said before sign-up is never asked again, only shown picked; anything
 * the matching rules don't need (interests, a line about you, when you'd like to marry, more
 * photos) waits in You. Each page saves as it goes, so coming back opens the first unfinished one.
 */
type Page = 'for' | 'friend' | 'you' | 'promise' | 'meet' | 'life' | 'done';

interface Form {
  name: string;
  rel: RelationshipStatus | null;
  gender: Gender | null;
  seeking: Gender | null;
  dob: string | null;
  work: WorkAnswer;
  ticks: [boolean, boolean, boolean];
  intention: RelationshipIntention | null;
  ages: [number, number];
  /** They told us their status before sign-up, so it isn't asked again. */
  relKnown: boolean;
  /** Their goal is known: shown as a line they can change, not as a question. */
  goalKnown: boolean;
  /** They've set the ages themselves, so their birthday no longer moves them. */
  agesSet: boolean;
  state: NigerianState | null;
  area: City | null;
  kids: 'YES' | 'NO' | null;
  wantKids: WantsChildren | null;
  smoke: Smoking | null;
  drink: Drinking | null;
  genotype: Genotype | null;
  genotypeOk: boolean;
}

const MINE: Page[] = ['you', 'promise', 'meet', 'life', 'done'];
export const KIDS = { NO: 'No', YES: 'Yes' } as const;
export const WANT: Record<WantsChildren, string> = { YES: 'Yes', NO: 'No', UNSURE: 'Not sure' };
/** Short enough to sit side by side. */
export const HOPES: Record<RelationshipIntention, string> = { MARRIAGE_ORIENTED: 'Marriage', SERIOUS_RELATIONSHIP: 'Something serious', OPEN_TO_EXPLORING: 'Open, but intentional' };
const GENOTYPE_KEYS: Genotype[] = ['AA', 'AS', 'AC', 'SS', 'SC', 'UNKNOWN'];

/** A starting range around their own age, there to be changed. */
export const around = (age: number): [number, number] => [Math.max(MIN_AGE, age - 5), Math.min(MAX_AGE, age + 7)];
const begun = (v: ParticipantView) => v.status === 'ONBOARDING' || v.status === 'ACTIVE';

function finished(p: Page, v: ParticipantView): boolean {
  const pr = v.preferences;
  if (p === 'you') return begun(v) && !!v.dateOfBirth && !!v.work && (!v.matchingDetailsEnabled || !!v.gender);
  if (p === 'promise') return begun(v) && v.standardsAgreed;
  if (p === 'meet') return !!v.intention && !!v.state && pr.ageMin != null && (!v.matchingDetailsEnabled || !!v.seekingGender);
  return false;
}

export default function SetupQuick() {
  const c = useColors();
  const { me, refreshMe } = useSession();
  const [view, setView] = useState<ParticipantView>();
  const [f, setF] = useState<Form>();
  const [pages, setPages] = useState<Page[]>(MINE);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();

  useEffect(() => {
    Promise.all([api<ParticipantView>('/participants/me'), startFor(), startIntention(), startStatus()])
      .then(([v, who, hope, status]) => {
        if (v.status === 'ACTIVE') return router.replace('/discover');
        const p = v.preferences;
        const age = v.dateOfBirth ? ageFrom(v.dateOfBirth) : null;
        setF({
          name: me?.preferredName?.trim() ?? '',
          rel: v.relationshipStatus ?? status,
          relKnown: !v.relationshipStatus && who === 'friend' && !!status,
          goalKnown: !!(v.intention?.intention ?? hope),
          gender: v.gender,
          seeking: v.seekingGender,
          dob: v.dateOfBirth,
          work: { status: v.work?.status ?? null, title: v.work?.title ?? '' },
          ticks: [begun(v), begun(v), v.standardsAgreed],
          intention: v.intention?.intention ?? hope,
          ages: p.ageMin != null && p.ageMax != null ? [p.ageMin, p.ageMax] : age ? around(age) : [25, 38],
          agesSet: p.ageMin != null,
          state: v.state,
          area: v.area,
          kids: p.hasChildren === null ? null : p.hasChildren ? 'YES' : 'NO',
          wantKids: p.wantsChildren,
          smoke: p.smoking,
          drink: p.drinking,
          genotype: v.genotype,
          genotypeOk: !!v.genotype,
        });
        setView(v);
        // Who they're here for is asked only if we don't know yet.
        const friend = v.recommenderOnly || (!begun(v) && who === 'friend');
        const list: Page[] = friend ? ['friend', 'done'] : begun(v) || who === 'me' ? MINE : ['for', ...MINE];
        setPages(list);
        setIndex(begun(v) ? Math.max(0, list.findIndex((x) => !finished(x, v))) : 0);
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const page = pages[Math.min(index, pages.length - 1)]!;
  // Where setup is left off (ADR 0075): the page's name only, never an answer.
  const ready = !!f;
  useEffect(() => {
    if (ready) track('setup_step_viewed', { step: page, number: index + 1 });
  }, [ready, page, index]);

  const back = useCallback(() => {
    if (index === 0 || busy || page === 'done') return false;
    haptic.tap();
    setError(undefined);
    setIndex(index - 1);
    return true;
  }, [index, busy, page]);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const leave = () =>
    confirm('Finish setup later?', 'The pages you’ve finished are saved. You can pick up where you left off.', 'Finish Later', () => {
      haptic.tap();
      if (router.canGoBack()) router.back();
      else router.replace('/discover');
    }, false);

  const { shown, veil } = useDissolve<Page>(page);
  const [tapped, setTapped] = useState<'me' | 'friend' | null>(null);

  if (!f || !view) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, backgroundColor: c.background, padding: space.xl }}>
        {loadError ? (
          <>
            <Text align="center" color="secondaryLabel">{loadError}</Text>
            <Button title="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/discover'))} />
          </>
        ) : (
          <ActivityIndicator color={c.label} />
        )}
      </View>
    );
  }

  const set = (patch: Partial<Form>) => setF((cur) => (cur ? { ...cur, ...patch } : cur));
  const tap = (patch: Partial<Form>) => {
    haptic.tap();
    set(patch);
  };
  const go = (list: Page[], to: number) => {
    haptic.tap();
    setError(undefined);
    setPages(list);
    setIndex(to);
  };

  const genders = [...new Set(view.allowedPairings.map((p) => p.gender))];
  const seekingFor = (g: Gender | null) => [...new Set(view.allowedPairings.filter((p) => p.gender === g).map((p) => p.seekingGender))];
  const choices = seekingFor(f.gender);
  const first = f.name.trim().split(/\s+/)[0] || 'friend';
  const patch = (path: string, body: object, method: 'PATCH' | 'PUT' | 'POST' = 'PATCH') => api<ParticipantView>(`/participants/me/${path}`, { method, body });

  /** Saves the page, then moves on; the answers stay put if it fails. */
  async function save(run: () => Promise<ParticipantView | void>) {
    setBusy(true);
    setError(undefined);
    try {
      const v = await run();
      if (v) setView(v);
      haptic.tap();
      setIndex((i) => i + 1);
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }
  async function saveName(form: Form) {
    if (form.name.trim() === me?.preferredName) return;
    await api('/auth/me', { method: 'PATCH', body: { preferredName: form.name.trim() } });
    await refreshMe();
  }
  /** Who you are, once matchmaking has been agreed to (never before). */
  const aboutYou = (form: Form) => patch('basics', { dateOfBirth: form.dob, ...workBody(form.work), ...(form.gender && form.seeking ? { gender: form.gender, seekingGender: form.seeking } : {}) });

  async function finish() {
    await prefs.set(JOURNEY_DONE, '1').catch(() => undefined);
    haptic.success();
    if (pages[0] === 'friend') {
      // Matchmakers follow the recommender path (ADR 0048, 0064).
      const rec = await api<MyRecommenderStatus>(recommenderPath).catch(() => null);
      router.replace('/circles');
      router.push((rec && rec.approvalRequired && !rec.canVouch ? '/recommender' : '/friends/add') as Href);
      return;
    }
    router.replace(view!.canBeOpen ? '/discover' : '/circles');
  }

  if (shown === 'done') {
    const friend = pages[0] === 'friend';
    return (
      <SetupWin
        title={friend ? `Welcome, ${first}!` : `You’re in, ${first}!`}
        goal={friend ? null : goalLine(f, true)}
        next={friend ? 'First step: add a friend, then bring the single ones into a circle.' : view.canBeOpen ? 'First step: see who fits you.' : 'First step: join a friend’s circle, so someone who knows you can vouch for you.'}
        cta={friend ? 'Add my friends' : view.canBeOpen ? 'See who fits' : 'Find a circle'}
        onContinue={() => void finish()}
        photo={view.photos.length > 0}
        onLoveType={friend ? undefined : () => router.push('/love-profile')}
      />
    );
  }

  const screen = (): { title: string; sub?: string; body: ReactNode; ticks?: ReactNode; button?: string; off?: boolean; go?: () => void; quiet?: { title: string; go: () => void } } => {
    switch (shown) {
      case 'for':
        return {
          title: 'Who are you here for?',
          body: (
            <View style={{ gap: 8 }} accessibilityRole="radiogroup">
              <Rise i={0}><Answer ch={{ key: 'me', label: 'Myself', detail: 'I’m single and ready to meet someone', icon: 'person' }} chip={false} multi={false} on={tapped === 'me'} onPress={() => { haptic.tap(); setTapped('me'); }} /></Rise>
              <Rise i={1}><Answer ch={{ key: 'friend', label: 'My friends', detail: 'I’m here as a matchmaker', icon: 'people' }} chip={false} multi={false} on={tapped === 'friend'} onPress={() => { haptic.tap(); setTapped('friend'); }} /></Rise>
            </View>
          ),
        };
      case 'friend':
        return {
          title: f.relKnown ? 'Lovely. Just your name.' : 'Lovely. Just two things.',
          sub: 'Then bring your friends in.',
          body: (
            <>
              <Part label="Your first name"><Input value={f.name} onChange={(name) => set({ name })} placeholder="First name" maxLength={60} /></Part>
              {f.relKnown ? null : <Part label="Your status" note="Private, never shown">
                <Chips options={Object.fromEntries((view.recommenderOnly ? RELATIONSHIP_STATUS_KEYS.filter((k) => k !== 'SINGLE') : RELATIONSHIP_STATUS_KEYS).map((k) => [k, RELATIONSHIP_STATUSES[k]])) as Record<RelationshipStatus, string>} value={f.rel} onPick={(rel) => tap({ rel })} />
              </Part>}
            </>
          ),
          button: 'Continue',
          off: !f.name.trim() || !f.rel,
          go: () =>
            void save(async () => {
              await saveName(f);
              return patch('relationship-status', { status: f.rel }, 'PUT');
            }),
          quiet: view.recommenderOnly || (f.relKnown && f.rel !== 'SINGLE') ? undefined : { title: 'I’m Single, and Looking Too', go: () => go(MINE, 0) },
        };
      case 'you':
        return {
          title: 'First, you.',
          sub: 'Four short pages, and you’re in.',
          body: (
            <>
              <Part label="Your first name"><Input value={f.name} onChange={(name) => set({ name })} placeholder="First name" maxLength={60} /></Part>
              {view.matchingDetailsEnabled ? (
                <Part label="I am">
                  <Chips
                    options={Object.fromEntries(genders.map((g) => [g, SEEKING_LABELS[g]])) as Record<Gender, string>}
                    value={f.gender}
                    onPick={(gender) => {
                      const s = seekingFor(gender);
                      tap({ gender, seeking: s.length === 1 ? s[0]! : gender === f.gender ? f.seeking : null });
                    }}
                  />
                </Part>
              ) : null}
              <Part label="Your birthday" note="18+. Only your age shows">
                <BirthdayPicker bare value={f.dob} onChange={(dob) => set({ dob, ...(f.agesSet ? {} : { ages: around(ageFrom(dob)) }) })} />
              </Part>
              <Part label="Your work" note="On your profile">
                <WorkQuestion value={f.work} onChange={(work) => set({ work })} />
              </Part>
            </>
          ),
          button: 'Continue',
          off: !f.name.trim() || !f.dob || !workReady(f.work) || (view.matchingDetailsEnabled && !f.gender),
          go: () =>
            void save(async () => {
              await saveName(f);
              if (begun(view)) return aboutYou(f);
            }),
          quiet: begun(view) ? undefined : { title: 'I’m Here for My Friends', go: () => go(['friend', 'done'], 0) },
        };
      case 'promise': {
        const tick = (i: 0 | 1 | 2) => set({ ticks: f.ticks.map((x, j) => (j === i ? !x : x)) as Form['ticks'] });
        return {
          title: 'Three things we all keep to.',
          sub: 'And ours to you: nobody can search for you, and a no is never told.',
          body: (
            <>
              <Lines items={STANDARDS} />
              <Text variant="footnote" color="secondaryLabel">Breaking these can get an account removed.</Text>
            </>
          ),
          ticks: (
            <>
              <Check on={f.ticks[2]} onPress={() => tick(2)} text="I’ll keep to these three things." />
              <Check on={f.ticks[0]} onPress={() => tick(0)} text="I want to take part in matchmaking." />
              <Check on={f.ticks[1]} onPress={() => tick(1)} text="MyAlárinà may use my answers to decide who I could meet." />
            </>
          ),
          button: 'I’m In',
          off: f.ticks.includes(false),
          go: () =>
            void save(async () => {
              if (view.relationshipStatus !== 'SINGLE') await patch('relationship-status', { status: 'SINGLE' }, 'PUT');
              // Kept as it goes, so trying again after a lost connection doesn't start twice.
              if (!begun(view)) setView(await patch('start', { consentParticipation: true, consentPreferenceProcessing: true }, 'POST'));
              if (!view.standardsAgreed) await api('/participants/me/standards', { method: 'POST' });
              return aboutYou(f);
            }),
        };
      }
      case 'meet': {
        const cities = f.state ? citiesIn(f.state) : [];
        return {
          title: 'Who you’d like to meet.',
          sub: choices.length === 1 ? `You’ll meet ${choices[0] === 'MAN' ? 'men' : 'women'}. You can change the rest anytime.` : 'You can change this anytime.',
          body: (
            <>
              {choices.length > 1 ? (
                <Part label="Meeting">
                  <Chips options={Object.fromEntries(choices.map((g) => [g, SEEKING_LABELS[g]])) as Record<Gender, string>} value={f.seeking} onPick={(seeking) => tap({ seeking })} />
                </Part>
              ) : null}
              {f.goalKnown && f.intention ? <Goal text={HOPES[f.intention]} onChange={() => tap({ goalKnown: false })} /> : <Part label="Hoping for">
                <Chips options={Object.fromEntries(INTENTIONS.map((x) => [x.key, HOPES[x.key]])) as Record<RelationshipIntention, string>} value={f.intention} onPick={(intention) => tap({ intention })} />
              </Part>}
              <Part label="Where you live" note="Never your address">
                <View style={{ gap: 8 }}>
                  <SelectField label="State" options={NIGERIAN_STATES} value={f.state} onChange={(state) => set({ state, area: null })} searchable />
                  {cities.length ? <SelectField label="City or area" options={Object.fromEntries(cities.map((k) => [k, CITIES[k].label])) as Record<City, string>} value={f.area} onChange={(area) => set({ area })} noneLabel={`Elsewhere in ${NIGERIAN_STATES[f.state!]}`} /> : null}
                </View>
              </Part>
              <Part label="Their age"><AgeRange low={f.ages[0]} high={f.ages[1]} plain onChange={(lo, hi) => set({ ages: [lo, hi], agesSet: true })} /></Part>
            </>
          ),
          button: 'Continue',
          off: !f.intention || !f.state || (view.matchingDetailsEnabled && !f.seeking),
          go: () =>
            void save(async () => {
              await patch('basics', { state: f.state, area: f.area, ...(f.gender && f.seeking ? { gender: f.gender, seekingGender: f.seeking } : {}) });
              await putIntention(f, view.intention?.marriageTimeline ?? null);
              return patch('preferences', { ageMin: f.ages[0], ageMax: f.ages[1], partnerStates: [], partnerAreas: [] });
            }),
        };
      }
      default:
        return {
          title: 'Last one. One tap each.',
          sub: 'So you only meet people who want the same life.',
          body: (
            <>
              <Part label="Do you have children?"><Chips options={KIDS} value={f.kids} onPick={(kids) => tap({ kids })} /></Part>
              <Part label="Want children someday?"><Chips options={WANT} value={f.wantKids} onPick={(wantKids) => tap({ wantKids })} /></Part>
              <Part label="Do you smoke?"><Chips options={SMOKING} value={f.smoke} onPick={(smoke) => tap({ smoke })} /></Part>
              <Part label="Do you drink?"><Chips options={DRINKING} value={f.drink} onPick={(drink) => tap({ drink })} /></Part>
              <Part label="Your genotype" note="Optional, never shown to anyone">
                <Text variant="footnote" color="secondaryLabel" style={{ marginBottom: 10 }}>
                  We never introduce two people who could both pass on sickle cell. Until you add yours, you’ll only see AA. This isn’t medical advice.
                </Text>
                <Chips options={Object.fromEntries(GENOTYPE_KEYS.map((g) => [g, GENOTYPES[g]])) as Record<Genotype, string>} value={f.genotype} onPick={(g) => tap(g === f.genotype && !view.genotype ? { genotype: null, genotypeOk: false } : { genotype: g })} />
              </Part>
            </>
          ),
          ticks: f.genotype ? <Check on={f.genotypeOk} onPress={() => set({ genotypeOk: !f.genotypeOk })} text="MyAlárinà may use my genotype only to decide who I can see." /> : undefined,
          button: 'Finish',
          off: !f.kids || !f.wantKids || !f.smoke || !f.drink || (!!f.genotype && !f.genotypeOk),
          go: () =>
            void save(async () => {
              await patch('preferences', { hasChildren: f.kids === 'YES', wantsChildren: f.wantKids, smoking: f.smoke, drinking: f.drink, dealBreakers: view.preferences.dealBreakers });
              if (f.genotype && f.genotype !== view.genotype) await patch('genotype', { genotype: f.genotype, consent: true }, 'PUT');
              const v = await api<ParticipantView>('/participants/me/activate', { method: 'POST' });
              track('setup_completed', { open: false, join: !v.canBeOpen, start: false });
              return v;
            }),
        };
    }
  };
  const s = screen();
  const counted = pages.filter((p) => p !== 'done');

  return (
    <>
      <Stage
        k={shown}
        veil={veil}
        title={s.title}
        sub={s.sub}
        locked={busy || shown !== page}
        bars={counted.map((_, i) => (i < index ? 1 : 0))}
        barsLabel={`Page ${index + 1} of ${counted.length}`}
        onBack={index > 0 ? back : undefined}
        onClose={leave}
        footer={
          <>
            {s.ticks ? <View style={{ paddingBottom: 4 }}>{s.ticks}</View> : null}
            {error ? <Text variant="footnote" weight="600" align="center" style={{ color: c.red }} accessibilityLiveRegion="assertive">{error}</Text> : null}
            {s.button && s.go ? <Button title={s.button} busy={busy} disabled={s.off} onPress={s.go} /> : null}
            {s.quiet ? <View style={{ alignItems: 'center' }}><Quiet title={s.quiet.title} onPress={s.quiet.go} disabled={busy} /></View> : null}
          </>
        }
      >
        {s.body}
      </Stage>
      {shown === 'for' && tapped ? <MoveOn go={() => { setTapped(null); go(tapped === 'friend' ? ['friend', 'done'] : ['for', ...MINE], tapped === 'friend' ? 0 : 1); }} /> : null}
    </>
  );
}

/** One question on a page: its name, a quiet note beside it, and how you answer. */
export function Part({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 9 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 }}>{label}</RNText>
        {note ? <RNText maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ flexShrink: 1, color: c.secondaryLabel, fontSize: 13.5, letterSpacing: -0.1 }}>{note}</RNText> : null}
      </View>
      <View>{children}</View>
    </View>
  );
}

/** The goal they told us before sign-up: kept in sight, with a way to change it. */
function Goal({ text, onChange }: { text: string; onChange: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onChange} accessibilityRole="button" accessibilityLabel={`Your goal: ${text}. Change`} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.5 : 1 })}>
      <Icon name="flagLine" size={18} color={c.tint} />
      <RNText maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ flex: 1, color: c.label, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 }}>Your goal: {text}</RNText>
      <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 }}>Change</RNText>
    </Pressable>
  );
}

export function Chips<K extends string>({ options, value, onPick }: { options: Record<K, string>; value: K | null; onPick: (k: K) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {(Object.keys(options) as K[]).map((k) => (
        <Answer key={k} ch={{ key: k, label: options[k] }} chip multi={false} on={value === k} onPress={() => onPick(k)} />
      ))}
    </View>
  );
}
