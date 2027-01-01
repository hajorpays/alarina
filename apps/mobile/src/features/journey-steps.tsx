import { router } from 'expo-router';
import { Children, useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, Text as RNText, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import {
  CITIES,
  citiesIn,
  DRINKING,
  GENDERS,
  GENOTYPES,
  INTERESTS,
  MARRIAGE_TIMELINES,
  MAX_INTERESTS,
  NIGERIAN_STATES,
  SEEKING_LABELS,
  SMOKING,
  WANTS_CHILDREN,
  type City,
  type Drinking,
  type Gender,
  type Genotype,
  type Interest,
  type MarriageTimeline,
  type NigerianState,
  type ParticipantView,
  type RelationshipIntention,
  RELATIONSHIP_STATUS_KEYS,
  RELATIONSHIP_STATUSES,
  type RelationshipStatus,
  type Smoking,
  type WantsChildren,
  MAX_AGE,
  MIN_AGE,
  type MyRecommenderStatus,
} from '@alarina/shared';
import { AGE_LEANS, ageFrom, BirthdayPicker, leanRange, type AgeLean } from '@/features/onboarding-steps';
import { JOURNEY_DONE } from '@/features/onboarding';
import { PhotoGrid } from '@/features/photo-grid';
import { SetupWin } from '@/features/setup-win';
import { startIntention } from '@/features/start-flow';
import { Answer, MoveOn, Quiet, Stage, useDissolve } from '@/features/scene';
import { api, errorMessage } from '@/lib/api';
import { recommenderPath } from '@/features/become-recommender';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { DUR, EASE_IN, stagger } from '@/ui/motion';
import { confirmBeOpen } from '@/features/open-switch';
import { RangeSlider, SelectField, TagCloud } from '@/ui/onboard';
import { Button, haptic, Text } from '@/ui/primitives';
import { confirm } from '@/ui/action-sheet';
import { track } from '@/lib/telemetry';


type Goal = 'me' | 'friends' | 'both';
type Way = 'open' | 'join' | 'create';
type StepId =
  | 'goal' | 'status' | 'name' | 'gender' | 'promise' | 'standards' | 'intention' | 'timeline' | 'seeking' | 'birthday' | 'place'
  | 'ages' | 'kids' | 'wantKids' | 'smoke' | 'drink' | 'genotype' | 'interests' | 'photo' | 'bio' | 'how' | 'done';

// "Find someone for me" (or "Both") already says you're single, so the dating path never asks
// again: picking it saves SINGLE (ADR 0048). Only matchmakers are asked, since they may be either.
const DATING: StepId[] = ['goal', 'name', 'gender', 'promise', 'standards', 'intention', 'timeline', 'seeking', 'birthday', 'place', 'ages', 'kids', 'wantKids', 'smoke', 'drink', 'genotype', 'interests', 'photo', 'bio', 'how', 'done'];
const FRIENDS_ONLY: StepId[] = ['goal', 'status', 'name', 'done'];

/** The setup in four parts, so people can see how far along they are. */
const CHAPTERS: { name: string; steps: StepId[] }[] = [
  { name: 'About you', steps: ['goal', 'status', 'name', 'gender', 'promise', 'standards'] },
  { name: 'What you want', steps: ['intention', 'timeline', 'seeking', 'birthday', 'place', 'ages'] },
  { name: 'Your life', steps: ['kids', 'wantKids', 'smoke', 'drink', 'genotype'] },
  { name: 'Your profile', steps: ['interests', 'photo', 'bio', 'how'] },
];

/** Each step as a row in the list: its icon and short name. */
const ROWS: Record<Exclude<StepId, 'done'>, { name: string; icon: IconName }> = {
  goal: { name: 'Here for', icon: 'heartLine' },
  status: { name: 'Your status', icon: 'personLine' },
  name: { name: 'Your name', icon: 'personLine' },
  gender: { name: 'You are', icon: 'personLine' },
  promise: { name: 'Our promise', icon: 'lockLine' },
  standards: { name: 'Your promise', icon: 'shieldLine' },
  intention: { name: 'Hoping for', icon: 'heartLine' },
  timeline: { name: 'Married by', icon: 'calendar' },
  seeking: { name: 'Meeting', icon: 'peopleLine' },
  birthday: { name: 'Your age', icon: 'calendar' },
  place: { name: 'You live in', icon: 'location' },
  ages: { name: 'Their age', icon: 'peopleLine' },
  kids: { name: 'Children', icon: 'peopleLine' },
  wantKids: { name: 'Want children', icon: 'heartLine' },
  smoke: { name: 'Smoking', icon: 'leaf' },
  drink: { name: 'Drinking', icon: 'leaf' },
  genotype: { name: 'Genotype', icon: 'lockLine' },
  interests: { name: 'You love', icon: 'sparkles' },
  photo: { name: 'Your photo', icon: 'camera' },
  bio: { name: 'About you', icon: 'pencil' },
  how: { name: 'Meeting people', icon: 'heartHand' },
};

function stepsFor(goal: Goal | null, intention: RelationshipIntention | null, matchingDetails: boolean): StepId[] {
  if (goal === 'friends') return FRIENDS_ONLY;
  return DATING.filter((s) => !(s === 'timeline' && intention === 'OPEN_TO_EXPLORING') && !((s === 'gender' || s === 'seeking') && !matchingDetails));
}

interface Answers {
  goal: Goal | null;
  rel: RelationshipStatus | null;
  name: string;
  gender: Gender | null;
  seeking: Gender | null;
  consent: [boolean, boolean];
  /** Ticked the community standards. */
  standards: boolean;
  intention: RelationshipIntention | null;
  timeline: MarriageTimeline | null;
  dob: string | null;
  state: NigerianState | null;
  area: City | null;
  ages: [number, number];
  kids: 'YES' | 'NO' | null;
  wantKids: WantsChildren | null;
  smoke: Smoking | null;
  drink: Drinking | null;
  genotype: Genotype | null;
  genotypeConsent: boolean;
  interests: Interest[];
  bio: string;
  ways: Way[];
}

export const INTENTIONS: { key: RelationshipIntention; title: string; body: string; icon: IconName }[] = [
  { key: 'MARRIAGE_ORIENTED', title: 'Marriage-minded', body: 'I’m looking for my husband or wife', icon: 'heart' },
  { key: 'SERIOUS_RELATIONSHIP', title: 'Something serious', body: 'A committed relationship, and we’ll see', icon: 'sparkles' },
  { key: 'OPEN_TO_EXPLORING', title: 'Seeing where it goes', body: 'Dating with intent, at my own pace', icon: 'leaf' },
];

const WAYS: { key: Way; icon: IconName; title: string; body: string }[] = [
  { key: 'open', icon: 'sparkles', title: 'Be open', body: 'Singles who fit see your photos, and you see theirs. Off unless you pick it.' },
  { key: 'join', icon: 'people', title: 'Join a friend’s circle', body: 'People your friends know personally.' },
  { key: 'create', icon: 'personAdd', title: 'Start my own circle', body: 'Bring your single friends together.' },
];

/** Answers already given (when coming back to a half-finished setup). */
function fromView(v: ParticipantView, name: string): Answers {
  const p = v.preferences;
  return {
    // Not single: here for friends only (ADR 0048).
    goal: v.recommenderOnly ? 'friends' : v.status === 'NOT_STARTED' ? null : 'me',
    rel: v.relationshipStatus,
    name,
    gender: v.gender,
    seeking: v.seekingGender,
    consent: v.status === 'NOT_STARTED' ? [false, false] : [true, true],
    standards: v.standardsAgreed,
    intention: v.intention?.intention ?? null,
    timeline: v.intention?.marriageTimeline ?? null,
    dob: v.dateOfBirth,
    state: v.state,
    area: v.area,
    ages: [p.ageMin ?? 25, p.ageMax ?? 38],
    kids: p.hasChildren === null ? null : p.hasChildren ? 'YES' : 'NO',
    wantKids: p.wantsChildren,
    smoke: p.smoking,
    drink: p.drinking,
    genotype: v.genotype,
    genotypeConsent: !!v.genotype,
    interests: p.interests,
    bio: v.bio ?? '',
    ways: [],
  };
}

/** Steps that are already answered, skipped when someone comes back to finish. */
function answered(step: StepId, v: ParticipantView): boolean {
  const p = v.preferences;
  const started = v.status !== 'NOT_STARTED';
  switch (step) {
    case 'goal': case 'name': case 'promise': return started;
    case 'status': return v.relationshipStatus !== null;
    case 'standards': return v.standardsAgreed;
    case 'gender': return started && (!v.matchingDetailsEnabled || !!v.gender);
    case 'intention': case 'timeline': return !!v.intention;
    case 'seeking': return !v.matchingDetailsEnabled || !!v.seekingGender;
    case 'birthday': return !!v.dateOfBirth;
    case 'place': return !!v.state;
    case 'ages': return p.ageMin != null;
    case 'kids': return p.hasChildren != null;
    case 'wantKids': return !!p.wantsChildren;
    case 'smoke': return !!p.smoking;
    case 'drink': return !!p.drinking;
    case 'genotype': return !!v.genotype;
    case 'interests': return p.interests.length > 0;
    case 'photo': case 'bio': return v.photos.length > 0;
    default: return false;
  }
}

/**
 * The guided setup for someone new (ADR 0039), in the same scene as the questions before sign-up
 * (ADR 0082): one question at a time, above a sheet with the answers.
 * Answers save as you go, so leaving and coming back picks up where you stopped. Tap the progress
 * to see every answer and change any of them.
 */
export default function JourneySteps() {
  const c = useColors();
  const { me, refreshMe } = useSession();
  const [view, setView] = useState<ParticipantView>();
  const [a, setA] = useState<Answers>();
  // Where they are; the furthest question reached, so changing an earlier answer can jump straight
  // back; and `jump`: once this change is saved, go there rather than on to the next.
  const [{ index, furthest }, setPos] = useState({ index: 0, furthest: 0, jump: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  // Every answer so far, as one list.
  const [overview, setOverview] = useState(false);

  useEffect(() => {
    api<ParticipantView>('/participants/me')
      .then((v) => {
        if (v.status === 'ACTIVE') {
          router.replace('/discover');
          return;
        }
        setView(v);
        const answers = fromView(v, me?.preferredName?.trim() ?? '');
        setA(answers);
        const first = stepsFor(answers.goal, answers.intention, v.matchingDetailsEnabled).findIndex((s) => !answered(s, v));
        setPos({ index: Math.max(0, first), furthest: Math.max(0, first), jump: false });
        // What they said before sign-up comes picked; they confirm it here (ADR 0082).
        if (!answers.intention) void startIntention().then((said) => said && setA((cur) => (cur && !cur.intention ? { ...cur, intention: said } : cur)));
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = stepsFor(a?.goal ?? null, a?.intention ?? null, view?.matchingDetailsEnabled ?? true);
  const step = steps[Math.min(index, steps.length - 1)]!;
  const first = a?.name.trim().split(/\s+/)[0] || 'friend';
  const age = a?.dob ? ageFrom(a.dob) : null;

  // Where setup is left off (ADR 0075): the step's name only, never the answer.
  useEffect(() => track('setup_step_viewed', { step, number: steps.indexOf(step) + 1 }), [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = useCallback(() => {
    if (overview) {
      setOverview(false);
      return true;
    }
    if (index === 0 || busy) return false;
    haptic.tap();
    setError(undefined);
    // Steps already saved stay saved; going back just lets you change them.
    setPos((p) => ({ ...p, index: Math.max(0, p.index - 1) }));
    return true;
  }, [index, busy, overview]);

  // A way out at any point: answers so far are saved, and setup picks up here next time.
  const leave = useCallback(() => {
    confirm('Finish setup later?', 'Your answers so far are saved. You can pick up where you left off.', 'Finish Later', () => {
      haptic.tap();
      if (router.canGoBack()) router.back();
      else router.replace('/discover');
    }, false);
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((cur) => (cur ? { ...cur, [k]: v } : cur));
  const next = () => {
    haptic.tap();
    setError(undefined);
    setPos((p) => {
      const to = Math.min(p.jump ? p.furthest : p.index + 1, steps.length - 1);
      return { index: to, furthest: Math.max(p.furthest, to), jump: false };
    });
  };
  /** The question whose one answer was just tapped: it shows as chosen, saves, and moves on. */
  const [tapped, setTapped] = useState<StepId | null>(null);
  const pick = <K extends keyof Answers>(k: K, v: Answers[K]) => {
    set(k, v);
    setTapped(step);
    haptic.tap();
  };

  async function submit(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      next();
    } catch (e) {
      setPos((p) => ({ ...p, jump: false }));
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  const saveV = (v: ParticipantView) => setView(v);
  const basics = async (body: object) => saveV(await api<ParticipantView>('/participants/me/basics', { method: 'PATCH', body }));
  const preferences = async (body: object) => saveV(await api<ParticipantView>('/participants/me/preferences', { method: 'PATCH', body }));

  /** The four lifestyle answers save together, once the last is in; after that, on every change. */
  const lifestyle = () => {
    if (!a?.kids || !a.wantKids || !a.smoke || !a.drink) return next();
    void submit(() => preferences({ hasChildren: a.kids === 'YES', wantsChildren: a.wantKids, smoking: a.smoke, drinking: a.drink, dealBreakers: [] }));
  };

  async function finish() {
    if (!a) return;
    await prefs.set(JOURNEY_DONE, '1').catch(() => undefined);
    haptic.success();
    if (a.goal === 'friends') {
      // Matchmakers (everyone who isn't single, and anyone here to help friends) follow the
      // recommender path: when the team approves recommenders, their first step is applying
      // (ADR 0048, 0064); otherwise, adding a friend.
      const rec = await api<MyRecommenderStatus>(recommenderPath).catch(() => null);
      router.replace('/circles');
      router.push(rec && rec.approvalRequired && !rec.canVouch ? '/recommender' : '/friends/add');
      return;
    }
    router.replace(a.ways.includes('create') ? '/circle/mine' : a.ways.includes('join') ? '/circles' : '/discover');
  }

  // What's on screen, a beat behind `step` while the blur passes over.
  const key: StepId | 'all' = overview ? 'all' : step;
  const { shown, veil } = useDissolve<StepId | 'all'>(key);
  const listing = shown === 'all';
  const on: StepId = listing ? step : shown;

  if (!a || !view) {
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

  const genderKeys = [...new Set(view.allowedPairings.map((p) => p.gender))];
  const seekingKeys = [...new Set(view.allowedPairings.filter((p) => !a.gender || p.gender === a.gender).map((p) => p.seekingGender))];
  const cities = a.state ? citiesIn(a.state) : [];
  const lean = age ? (Object.keys(AGE_LEANS) as AgeLean[]).find((k) => { const [lo, hi] = leanRange(k, age); return lo === a.ages[0] && hi === a.ages[1]; }) ?? null : null;

  // ─── Each question: what the companion says, the question, and how you answer ───
  const screen = (step: StepId) => {
    let say: string;
    let title: string;
    let hint: string | undefined;
    let body: ReactNode = null;
    /** `tap`: tapping an answer does it, so there's no button. */
    let cta: { label: string; tap?: boolean; disabled?: boolean; onPress: () => void } | null = null;
    let skip: (() => void) | null = null;
    /** Ticks that must stay in view beside the button, however short the phone. */
    let ticks: ReactNode = null;

    switch (step) {
      case 'goal':
        say = 'Let’s start with you.';
        title = 'What brings you to MyAlárinà?';
        body = (
          <Options>
            {/* Someone who said they're not single only helps friends (ADR 0048). */}
            {view.recommenderOnly ? null : <Option icon="heart" title="Find someone for me" body="I’m single and ready to meet someone" on={a.goal === 'me'} onPress={() => pick('goal', 'me')} />}
            <Option icon="people" title="Help my friends find love" body="I’m here as a matchmaker" on={a.goal === 'friends'} onPress={() => pick('goal', 'friends')} />
            {view.recommenderOnly ? null : <Option icon="sparkles" title="Both" body="Find someone, and play cupid for friends" on={a.goal === 'both'} onPress={() => pick('goal', 'both')} />}
          </Options>
        );
        cta = {
          label: 'Continue',
          tap: true,
          disabled: !a.goal,
          // "Find someone for me" and "Both" mean you're single: saved once, here (ADR 0048).
          // "Help my friends" goes on to ask, because a matchmaker may be single or not.
          onPress: () => {
            if (a.goal === 'friends' || a.rel === 'SINGLE') return next();
            void submit(async () => {
              saveV(await api<ParticipantView>('/participants/me/relationship-status', { method: 'PUT', body: { status: 'SINGLE' } }));
              set('rel', 'SINGLE');
            });
          },
        };
        break;
      case 'status': {
        // Only matchmakers see this: they may be single themselves, or married, engaged or taken.
        say = 'A matchmaker! Lovely. One quick thing first.';
        title = 'And you, what’s your status?';
        hint = 'Private, never shown to anyone. If you’re single, you can meet someone here too, anytime.';
        const save = async () => {
          saveV(await api<ParticipantView>('/participants/me/relationship-status', { method: 'PUT', body: { status: a.rel } }));
          // Married, engaged or in a relationship: here to help friends, never to date (ADR 0048).
          if (a.rel !== 'SINGLE') set('goal', 'friends');
        };
        body = (
          <Options>
            {RELATIONSHIP_STATUS_KEYS.map((k) => (
              <Option key={k} icon={k === 'SINGLE' ? 'heart' : 'people'} title={k === 'SINGLE' ? 'Yes, I’m single' : RELATIONSHIP_STATUSES[k]} on={a.rel === k} onPress={() => pick('rel', k)} />
            ))}
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.rel, onPress: () => void submit(save) };
        break;
      }
      case 'name':
        say = a.goal === 'friends'
          ? 'Your friends are lucky to have you.'
          : 'Love that. Let’s get you ready, it only takes a few minutes.';
        title = 'What’s your first name?';
        hint = 'Your first name is how friends find you.';
        body = <Input value={a.name} onChange={(v) => set('name', v)} placeholder="First name" big autoFocus maxLength={60} />;
        cta = {
          label: 'Continue',
          disabled: !a.name.trim(),
          onPress: () =>
            void submit(async () => {
              if (a.name.trim() !== me?.preferredName) {
                await api('/auth/me', { method: 'PATCH', body: { preferredName: a.name.trim() } });
                await refreshMe();
              }
            }),
        };
        break;
      case 'gender':
        say = `Nice to meet you, ${first}.`;
        title = 'I am a…';
        hint = 'Private. Only used to decide who you could meet.';
        body = (
          <Options>
            {genderKeys.map((g) => (
              <Option key={g} icon="person" title={GENDERS[g]} on={a.gender === g} onPress={() => { if (g !== a.gender) set('seeking', null); pick('gender', g); }} />
            ))}
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.gender, onPress: () => (a.seeking ? void submit(() => basics({ gender: a.gender, seekingGender: a.seeking })) : next()) };
        break;
      case 'promise':
        say = `Before we go on, here’s our promise to you, ${first}.`;
        title = 'Private by default';
        body = <Lines items={PROMISES} />;
        ticks = (
          <>
            <Check on={a.consent[0]} onPress={() => set('consent', [!a.consent[0], a.consent[1]])} text="I want to take part in matchmaking." />
            <Check on={a.consent[1]} onPress={() => set('consent', [a.consent[0], !a.consent[1]])} text="MyAlárinà may use my answers to decide who I could meet." />
          </>
        );
        cta = {
          label: 'I’m In',
          disabled: !a.consent[0] || !a.consent[1],
          onPress: () =>
            void submit(async () => {
              if (view.status === 'NOT_STARTED' || view.status === 'WITHDRAWN') {
                saveV(await api<ParticipantView>('/participants/me/start', { method: 'POST', body: { consentParticipation: true, consentPreferenceProcessing: true } }));
              }
            }),
        };
        break;
      case 'standards':
        say = 'One more promise, and this one is yours.';
        title = 'Three things we all keep to';
        body = (
          <View style={{ gap: space.md }}>
            <Lines items={STANDARDS} />
            <Text variant="footnote" color="secondaryLabel">Breaking these can get an account removed, and a verified ID means it stays removed.</Text>
          </View>
        );
        ticks = <Check on={a.standards} onPress={() => set('standards', !a.standards)} text="I’m here for something real, and I’ll keep to these." />;
        cta = {
          label: 'I Agree',
          disabled: !a.standards,
          onPress: () => void submit(async () => saveV(await api<ParticipantView>('/participants/me/standards', { method: 'POST' }))),
        };
        break;
      case 'intention': {
        say = 'Only your answer counts. We never guess.';
        title = 'What are you hoping to find?';
        hint = a.intention && !view.intention ? 'You told us this earlier. Tap to confirm, or pick another.' : undefined;
        body = (
          <Options>
            {INTENTIONS.map((x) => (
              <Option key={x.key} icon={x.icon} title={x.title} body={x.body} on={a.intention === x.key} onPress={() => pick('intention', x.key)} />
            ))}
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.intention, onPress: () => void submit(() => putIntention(a, a.intention === 'OPEN_TO_EXPLORING' ? null : a.timeline).then(saveV)) };
        break;
      }
      case 'timeline':
        say = a.intention === 'MARRIAGE_ORIENTED' ? 'Marriage-minded. We love that.' : 'Something serious. Beautiful.';
        title = 'When would you like to be married?';
        body = (
          <Options>
            {(Object.keys(MARRIAGE_TIMELINES) as MarriageTimeline[]).map((k) => (
              <Option key={k} title={MARRIAGE_TIMELINES[k]} on={a.timeline === k} onPress={() => pick('timeline', k)} />
            ))}
          </Options>
        );
        skip = next;
        cta = { label: 'Continue', tap: true, disabled: !a.timeline, onPress: () => void submit(() => putIntention(a, a.timeline).then(saveV)) };
        break;
      case 'seeking':
        say = a.intention ? `${INTENTIONS.find((x) => x.key === a.intention)?.title}, noted. We’ll only show you people who want the same.` : 'Now, who’s catching your eye?';
        title = 'Who would you like to meet?';
        body = (
          <Options>
            {seekingKeys.map((g) => (
              <Option key={g} icon="heart" title={SEEKING_LABELS[g]} on={a.seeking === g} onPress={() => pick('seeking', g)} />
            ))}
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.seeking, onPress: () => void submit(() => basics({ gender: a.gender, seekingGender: a.seeking })) };
        break;
      case 'birthday':
        say = 'Your birthday stays private. People see your age, never the date.';
        title = 'When’s your birthday?';
        body = <BirthdayPicker value={a.dob} onChange={(v) => set('dob', v)} />;
        cta = { label: 'Continue', disabled: !a.dob, onPress: () => void submit(() => basics({ dateOfBirth: a.dob })) };
        break;
      case 'place':
        say = 'So we can find people near you. Just a broad area, never your address.';
        title = 'Where do you live?';
        body = (
          <View style={{ gap: space.sm }}>
            <SelectField label="State" options={NIGERIAN_STATES} value={a.state} onChange={(v) => { set('state', v); set('area', null); }} searchable />
            {cities.length ? (
              <SelectField label="City or area" options={Object.fromEntries(cities.map((k) => [k, CITIES[k].label])) as Record<City, string>} value={a.area} onChange={(v) => set('area', v)} noneLabel={`Elsewhere in ${a.state ? NIGERIAN_STATES[a.state] : 'the state'}`} />
            ) : null}
          </View>
        );
        cta = { label: 'Continue', disabled: !a.state, onPress: () => void submit(() => basics({ state: a.state, area: a.area })) };
        break;
      case 'ages':
        say = age ? `${age}, a great age to meet someone. Who should we look for?` : 'Who should we look for?';
        title = 'What ages feel right?';
        body = (
          <View style={{ gap: space.xl }}>
            {age ? <AgePresets age={age} lean={lean} onPick={(k) => set('ages', leanRange(k, age))} /> : null}
            <AgeRange low={a.ages[0]} high={a.ages[1]} custom={!lean} onChange={(lo, hi) => set('ages', [lo, hi])} />
          </View>
        );
        cta = { label: 'Continue', onPress: () => void submit(() => preferences({ ageMin: a.ages[0], ageMax: a.ages[1], partnerStates: [], partnerAreas: [] })) };
        break;
      case 'kids':
        say = `Halfway there, ${first}. A few quick ones, so you only meet people who want the same life.`;
        title = 'Do you have children?';
        body = (
          <Options>
            <Option title="Yes" on={a.kids === 'YES'} onPress={() => pick('kids', 'YES')} />
            <Option title="No" on={a.kids === 'NO'} onPress={() => pick('kids', 'NO')} />
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.kids, onPress: lifestyle };
        break;
      case 'wantKids':
        say = 'Good to know early.';
        title = 'Would you like children someday?';
        body = <Options>{(Object.keys(WANTS_CHILDREN) as WantsChildren[]).map((k) => <Option key={k} title={WANTS_CHILDREN[k]} on={a.wantKids === k} onPress={() => pick('wantKids', k)} />)}</Options>;
        cta = { label: 'Continue', tap: true, disabled: !a.wantKids, onPress: lifestyle };
        break;
      case 'smoke':
        say = 'No judgement here.';
        title = 'Do you smoke?';
        body = <Options>{(Object.keys(SMOKING) as Smoking[]).map((k) => <Option key={k} title={SMOKING[k]} on={a.smoke === k} onPress={() => pick('smoke', k)} />)}</Options>;
        cta = { label: 'Continue', tap: true, disabled: !a.smoke, onPress: lifestyle };
        break;
      case 'drink':
        say = 'Last lifestyle one.';
        title = 'Do you drink?';
        body = (
          <Options>
            {(Object.keys(DRINKING) as Drinking[]).map((k) => (
              <Option
                key={k}
                title={DRINKING[k]}
                on={a.drink === k}
                onPress={() => pick('drink', k)}
              />
            ))}
          </Options>
        );
        cta = { label: 'Continue', tap: true, disabled: !a.drink, onPress: lifestyle };
        break;
      case 'genotype':
        say = `This one stays private, ${first}. Nobody ever sees it, not even your friends.`;
        title = 'What’s your genotype?';
        body = (
          <View style={{ gap: space.md }}>
            <Options chips>
              {(['AA', 'AS', 'AC', 'SS', 'SC', 'UNKNOWN'] as Genotype[]).map((g) => (
                <Option key={g} chip title={GENOTYPES[g]} on={a.genotype === g} onPress={() => { haptic.tap(); set('genotype', g); }} />
              ))}
            </Options>
            <Check on={a.genotypeConsent} onPress={() => set('genotypeConsent', !a.genotypeConsent)} text="I agree to MyAlárinà using my genotype only to decide who I can see. It’s never shown to anyone." />
            <Text variant="footnote" color="secondaryLabel">
              We never introduce two people who could both pass on sickle cell, so AS won’t see AS or SS. If you don’t know yet, you’ll see AA for now; a quick test at any clinic will tell you. This isn’t medical advice.
            </Text>
          </View>
        );
        cta = {
          label: 'Continue',
          disabled: !a.genotype || !a.genotypeConsent,
          onPress: () => void submit(async () => saveV(await api<ParticipantView>('/participants/me/genotype', { method: 'PUT', body: { genotype: a.genotype, consent: true } }))),
        };
        skip = next;
        break;
      case 'interests':
        say = 'Nearly done. These start your first conversations.';
        title = 'What do you love doing?';
        hint = `Pick up to ${MAX_INTERESTS}.`;
        body = <TagCloud options={INTERESTS} values={a.interests} onChange={(v) => set('interests', v)} max={MAX_INTERESTS} />;
        cta = { label: 'Continue', disabled: !a.interests.length, onPress: () => void submit(() => preferences({ interests: a.interests })) };
        break;
      case 'photo':
        say = 'This is what people who fit you see first. Natural light and a real smile work best.';
        title = 'Add a photo that feels like you';
        body = <PhotoGrid photos={view.photos} onChange={saveV} onError={setError} />;
        cta = { label: 'Continue', disabled: !view.photos.length, onPress: next };
        break;
      case 'bio':
        say = 'Optional, but it really helps.';
        title = 'A line about you';
        body = <Input value={a.bio} onChange={(v) => set('bio', v)} placeholder="Engineer, big on Sunday brunch and good playlists." multiline maxLength={300} />;
        cta = { label: a.bio.trim() ? 'Continue' : 'Skip for now', onPress: () => void submit(async () => { if (a.bio.trim()) await basics({ bio: a.bio.trim() }); }) };
        break;
      case 'how':
        say = `Last one, ${first}! You can add more ways later.`;
        title = 'How would you like to meet people?';
        body = (
          <Options>
            {WAYS.map((w) => {
              // "Be open" is earned: someone who knows you vouches first (a circle, or a recommendation).
              const locked = w.key === 'open' && !view.canBeOpen;
              return (
                <Option
                  key={w.key}
                  icon={locked ? 'lockLine' : w.icon}
                  title={w.title}
                  body={locked ? 'Unlocks once a recommender you know vouches for you.' : w.body}
                  multi
                  on={!locked && a.ways.includes(w.key)}
                  onPress={() => {
                    haptic.tap();
                    if (locked) return;
                    set('ways', a.ways.includes(w.key) ? a.ways.filter((x) => x !== w.key) : [...a.ways, w.key]);
                  }}
                />
              );
            })}
          </Options>
        );
        hint = a.ways.includes('open') ? 'With “Be open”, singles outside your circles who fit can see your photos, first name, age and area.' : undefined;
        cta = {
          label: 'Finish',
          disabled: !a.ways.length,
          onPress: () => {
            const finish = () =>
              void submit(async () => {
                saveV(await api<ParticipantView>('/participants/me/activate', { method: 'POST' }));
                if (a.ways.includes('open')) await api('/matching/preferences', { method: 'POST', body: { action: 'OPT_IN' } });
                track('setup_completed', { open: a.ways.includes('open'), join: a.ways.includes('join'), start: a.ways.includes('create') });
              });
            if (a.ways.includes('open')) confirmBeOpen(finish);
            else finish();
          },
        };
        break;
      case 'done':
      default: {
        say = '';
        title = '';
        cta = {
          label: a.goal === 'friends' ? 'Add my friends' : a.ways.includes('create') ? 'Start my circle' : a.ways.includes('join') ? 'Find a circle' : 'See who fits',
          onPress: () => void finish(),
        };
        break;
      }
    }


    return { say, title, hint, body, cta, skip, ticks };
  };

  const cur = screen(on);

  // The finish is its own moment, full screen: a win, not one more step in the list.
  if (on === 'done') {
    return (
      <SetupWin
        title={a.goal === 'friends' ? `Welcome, ${first}!` : `You’re in, ${first}!`}
        goal={a.goal === 'friends' ? null : goalLine(a, true)}
        next={
          a.goal === 'friends'
            ? 'First step: add a friend, then bring the single ones into a circle.'
            : a.ways.includes('create')
              ? 'First step: start your circle and bring in two single friends.'
              : a.ways.includes('join')
                ? 'First step: find a friend’s circle to join.'
                : 'First step: see who fits you. We’ll let you know when someone new shows up.'
        }
        cta={cur.cta?.label ?? 'Continue'}
        onContinue={() => void finish()}
        photo={view.photos.length > 0}
        onLoveType={a.goal === 'friends' ? undefined : () => router.push('/love-profile')}
      />
    );
  }

  const open = (i: number) => {
    haptic.tap();
    setError(undefined);
    setOverview(false);
    setPos((p) => ({ ...p, index: Math.min(i, steps.length - 1), jump: false }));
  };
  const counted = steps.filter((x): x is Exclude<StepId, 'done'> => x !== 'done');
  const parts = CHAPTERS.map((ch) => ({ name: ch.name, steps: counted.filter((s) => ch.steps.includes(s)) })).filter((p) => p.steps.length);
  // A short path that is all one part (matchmakers) shows a bar per question instead.
  const bars = parts.length < 2 ? counted.map((_, i) => (i < index ? 1 : 0)) : parts.map((p) => p.steps.filter((s) => counted.indexOf(s) < index).length / p.steps.length);
  // Some changes lead to a question that has to be asked again, so there's no jumping past it.
  const resume = index < furthest && !(on === 'goal' && a.goal === 'friends') && !(on === 'gender' && !a.seeking);
  const goBack = () => {
    setTapped(null);
    if (!cur.cta || cur.cta.disabled) return open(furthest);
    setPos((p) => ({ ...p, jump: true }));
    cur.cta.onPress();
  };

  const go = cur.cta?.onPress;

  return (
    <>
    <Stage
      k={shown}
      veil={veil}
      title={listing ? 'Everything so far.' : cur.title}
      sub={listing ? 'Tap any answer to change it.' : cur.say}
      locked={busy || shown !== key}
      bars={bars}
      barsLabel={`${parts.find((p) => p.steps.includes(counted[Math.min(index, counted.length - 1)]!))?.name}. Step ${index + 1} of ${counted.length}. See all your answers`}
      onBars={() => {
        haptic.tap();
        setOverview((o) => !o);
      }}
      onBack={index > 0 || overview ? back : undefined}
      onClose={leave}
      footer={
        listing ? (
          <Button title="Continue" onPress={() => open(furthest)} />
        ) : (
          <>
            {cur.ticks ? <View style={{ paddingBottom: 4 }}>{cur.ticks}</View> : null}
            {error ? <Text variant="footnote" weight="600" align="center" style={{ color: c.red }} accessibilityLiveRegion="assertive">{error}</Text> : null}
            {cur.cta && !cur.cta.tap ? <Button title={cur.cta.label} busy={busy} disabled={cur.cta.disabled} onPress={cur.cta.onPress} /> : null}
            {cur.skip || resume ? (
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
                {cur.skip ? <Quiet title="Skip for Now" onPress={cur.skip} disabled={busy} /> : null}
                {resume ? <Quiet title="Back to Where I Was" onPress={goBack} disabled={busy} /> : null}
              </View>
            ) : null}
          </>
        )
      }
    >
      {listing ? (
        <View>
          {counted.map((s, i) => {
            const reached = i < furthest || i < index;
            return (
              <Pressable key={s} onPress={() => open(i)} disabled={i > furthest} accessibilityRole="button" accessibilityLabel={reached ? `${ROWS[s].name}: ${replyText(s, a, age)}. Change` : ROWS[s].name} style={({ pressed }) => ({ height: 46, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.5 : reached || i === furthest ? 1 : 0.4 })}>
                <Icon name={ROWS[s].icon} size={18} color={reached ? c.tint : c.tertiaryLabel} />
                <RNText maxFontSizeMultiplier={1.2} style={{ color: c.label, fontSize: 16, fontWeight: '500', letterSpacing: -0.3 }}>{ROWS[s].name}</RNText>
                <RNText maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ flex: 1, textAlign: 'right', color: c.secondaryLabel, fontSize: 15, letterSpacing: -0.25 }}>{reached ? replyText(s, a, age) : ''}</RNText>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <>
          {cur.hint ? <RNText maxFontSizeMultiplier={1.4} style={{ color: c.secondaryLabel, fontSize: 15.5, lineHeight: 21, letterSpacing: -0.2 }}>{cur.hint}</RNText> : null}
          {cur.body}
        </>
      )}
    </Stage>
    {!busy && tapped === on && shown === key ? <MoveOn go={() => { setTapped(null); go(); }} /> : null}
    </>
  );
}

/** Your answer, as it reads in the list. */
function replyText(s: StepId, a: Answers, age: number | null): string {
  const skipped = 'Add later';
  switch (s) {
    case 'goal':
      return a.goal === 'friends' ? 'Help my friends find love' : a.goal === 'both' ? 'Both!' : 'Find someone for me';
    case 'status':
      return a.rel === 'SINGLE' ? 'Yes, I’m single' : a.rel ? RELATIONSHIP_STATUSES[a.rel] : skipped;
    case 'name':
      return a.name.trim() || skipped;
    case 'gender':
      return a.gender ? GENDERS[a.gender] : skipped;
    case 'promise':
      return 'Private by default';
    case 'standards':
      return 'Agreed';
    case 'intention':
      return INTENTIONS.find((x) => x.key === a.intention)?.title ?? skipped;
    case 'timeline':
      return a.timeline ? MARRIAGE_TIMELINES[a.timeline] : skipped;
    case 'seeking':
      return a.seeking ? SEEKING_LABELS[a.seeking] : skipped;
    case 'birthday':
      return age ? `${age}` : skipped;
    case 'place':
      return a.area ? `${CITIES[a.area].label}, ${a.state ? NIGERIAN_STATES[a.state] : ''}` : a.state ? NIGERIAN_STATES[a.state] : skipped;
    case 'ages':
      return `${a.ages[0]} to ${a.ages[1]}`;
    case 'kids':
      return a.kids === 'YES' ? 'Yes' : a.kids === 'NO' ? 'No' : skipped;
    case 'wantKids':
      return a.wantKids ? WANTS_CHILDREN[a.wantKids] : skipped;
    case 'smoke':
      return a.smoke ? SMOKING[a.smoke] : skipped;
    case 'drink':
      return a.drink ? DRINKING[a.drink] : skipped;
    case 'genotype':
      return a.genotype ? 'Kept private' : skipped;
    case 'interests':
      return a.interests.length ? a.interests.slice(0, 3).map((k) => INTERESTS[k]).join(', ') + (a.interests.length > 3 ? ` +${a.interests.length - 3}` : '') : skipped;
    case 'photo':
      return 'Added';
    case 'bio':
      return a.bio.trim() || skipped;
    case 'how':
      return a.ways.map((w) => WAYS.find((x) => x.key === w)?.title).filter(Boolean).join(', ');
    default:
      return '';
  }
}

type GoalAnswers = Pick<Answers, 'intention' | 'seeking' | 'ages' | 'area' | 'state'>;

/** The goal, in one sentence built from your own answers: "a marriage-minded man, 28–35, near Lekki". */
export function goalLine(a: GoalAnswers, agesSet: boolean): string | null {
  const kind = a.intention === 'MARRIAGE_ORIENTED' ? 'marriage-minded' : a.intention === 'SERIOUS_RELATIONSHIP' ? 'serious' : a.intention === 'OPEN_TO_EXPLORING' ? 'open-hearted' : null;
  const who = a.seeking === 'MAN' ? 'man' : a.seeking === 'WOMAN' ? 'woman' : 'someone';
  if (!kind && who === 'someone') return null;
  const head = kind ? `a ${kind} ${who}` : who === 'someone' ? 'someone' : `a ${who}`;
  const place = a.area ? CITIES[a.area].label : a.state ? NIGERIAN_STATES[a.state] : null;
  return [head, agesSet ? `${a.ages[0]}–${a.ages[1]}` : null, place ? `near ${place}` : null].filter(Boolean).join(', ');
}

export function putIntention(a: Pick<Answers, 'intention'>, timeline: MarriageTimeline | null) {
  return api<ParticipantView>('/participants/me/intention', {
    method: 'PUT',
    body: {
      intention: a.intention,
      openToMarriage: a.intention !== 'OPEN_TO_EXPLORING',
      openToSerious: true,
      ...(timeline ? { marriageTimeline: timeline } : {}),
      availableToMeet: true,
    },
  });
}

// ─── Pieces ──────────────────────────────────────────────────────────────────


function Options({ children, chips }: { children: ReactNode; chips?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <View style={{ flexDirection: chips ? 'row' : 'column', flexWrap: chips ? 'wrap' : 'nowrap', gap: 8 }}>
      {Children.map(children, (child, i) =>
        child ? <Animated.View entering={reduce ? undefined : FadeInDown.duration(DUR.base).delay(140 + stagger(i)).easing(EASE_IN)}>{child}</Animated.View> : null,
      )}
    </View>
  );
}

function Option({ icon, title, body, on, onPress, multi, chip }: { icon?: IconName; title: string; body?: string; on: boolean; onPress: () => void; multi?: boolean; chip?: boolean }) {
  return <Answer ch={{ key: title, label: title, detail: body, icon }} chip={!!chip} multi={!!multi} on={on} onPress={onPress} />;
}

interface Line {
  icon: IconName;
  title: string;
  line: string;
}

/** The privacy promise. */
const PROMISES: Line[] = [
  { icon: 'privateEye', title: 'Nobody can search for you', line: 'There’s no public profile to find.' },
  { icon: 'vouched', title: 'Only the right people see you', line: 'Friends who know you, and singles who fit you.' },
  { icon: 'secretLock', title: 'Saying no is private', line: 'If you say no to someone, they’re never told.' },
];

/** The community standards (ADR 0058). */
export const STANDARDS: Line[] = [
  { icon: 'heartLine', title: 'Here for something real', line: 'No hookups and no sexual requests.' },
  { icon: 'block', title: 'No money in dating', line: 'No paid or “sugar” arrangements, and never ask for money.' },
  { icon: 'peopleLine', title: 'Respect, always', line: 'Kind words, no pressure. A no is a no.' },
];

/** Three short points, straight on the page. */
export function Lines({ items }: { items: Line[] }) {
  const c = useColors();
  const reduce = useReducedMotion();
  return (
    <View style={{ gap: 16 }}>
      {items.map((it, i) => (
        <Animated.View key={it.title} entering={reduce ? undefined : FadeInDown.duration(DUR.slow).delay(140 + stagger(i)).easing(EASE_IN)} style={{ flexDirection: 'row', gap: 14 }}>
          <View style={{ width: 24, alignItems: 'center', paddingTop: 1 }}>
            <Icon name={it.icon} size={21} color={c.tint} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: c.label, fontSize: 17.5, lineHeight: 22, fontWeight: '600', letterSpacing: -0.4 }}>{it.title}</RNText>
            <RNText maxFontSizeMultiplier={1.3} style={{ color: c.secondaryLabel, fontSize: 14.5, lineHeight: 19, letterSpacing: -0.15 }}>{it.line}</RNText>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * Quick picks for the age range: three clear cards, each showing the range it sets, with a radio
 * mark so it's obvious they're tappable and which one is on.
 */
function AgePresets({ age, lean, onPick }: { age: number; lean: AgeLean | null; onPick: (k: AgeLean) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
      {(Object.keys(AGE_LEANS) as AgeLean[]).map((k) => {
        const on = lean === k;
        const [lo, hi] = leanRange(k, age);
        return (
          <Pressable
            key={k}
            onPress={() => {
              haptic.tap();
              onPick(k);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${AGE_LEANS[k]}, ${lo} to ${hi}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              minHeight: 60,
              paddingHorizontal: space.lg,
              borderRadius: 18,
              borderCurve: 'continuous',
              borderWidth: on ? 2 : 1.5,
              borderColor: on ? c.tint : c.separator,
              backgroundColor: 'transparent',
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <Text variant="body" weight={on ? '800' : '600'} style={{ flex: 1 }}>
              {AGE_LEANS[k]}
            </Text>
            <Text variant="subheadline" weight="700" color="secondaryLabel" style={{ fontVariant: ['tabular-nums'] }}>
              {lo}–{hi}
            </Text>
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: on ? 0 : 2,
                borderColor: c.tertiaryLabel,
                backgroundColor: on ? c.tint : 'transparent',
              }}
            >
              {on ? <Icon name="check" size={11} color="#FFFFFF" /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The range itself: the two ages, big and clear, with the slider to fine-tune them. */
export function AgeRange({ low, high, custom, plain, onChange }: { low: number; high: number; custom?: boolean; /** Without the line above, where the page already says what it is. */ plain?: boolean; onChange: (lo: number, hi: number) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm, padding: space.lg, paddingBottom: space.sm, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.fill }}>
      {plain ? null : (
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="footnote" weight="700" color="secondaryLabel">
          {custom ? 'Your own range' : 'Or fine-tune it'}
        </Text>
        <Text variant="footnote" weight="600" color="tertiaryLabel">Drag the ends</Text>
      </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text weight="800" style={{ fontSize: 40, lineHeight: 46, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>
          {low}–{high}
        </Text>
        <Text variant="subheadline" weight="600" color="secondaryLabel">years old</Text>
      </View>
      <RangeSlider min={MIN_AGE} max={MAX_AGE} low={low} high={high} onChange={onChange} label="Age range" />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 }}>
        <Text variant="caption2" weight="600" color="tertiaryLabel">{MIN_AGE}</Text>
        <Text variant="caption2" weight="600" color="tertiaryLabel">{MAX_AGE}</Text>
      </View>
    </View>
  );
}

export function Check({ on, onPress, text }: { on: boolean; onPress: () => void; text: string }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: space.xs }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.tertiaryLabel, backgroundColor: on ? c.label : 'transparent' }}>
        {on ? <Icon name="check" size={12} color={c.background} /> : null}
      </View>
      <Text variant="subheadline" style={{ flex: 1 }}>{text}</Text>
    </Pressable>
  );
}

/** Typing an answer: `big` writes straight on the page, at the size of the question. */
export function Input({ value, onChange, placeholder, autoFocus, multiline, maxLength, big }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; multiline?: boolean; maxLength?: number; big?: boolean }) {
  const c = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      placeholderTextColor={c.placeholder}
      selectionColor={c.tint}
      autoFocus={autoFocus}
      multiline={multiline}
      maxLength={maxLength}
      autoCapitalize="sentences"
      style={[
        { color: c.label, outlineWidth: 0 },
        big
          ? { height: 56, fontSize: 32, fontWeight: '600', letterSpacing: -1.1, borderBottomWidth: 2, borderColor: value.trim() ? c.tint : c.fillStrong }
          : { minHeight: multiline ? 112 : 56, maxHeight: 150, paddingHorizontal: 17, paddingVertical: 15, borderRadius: 19, borderCurve: 'continuous', backgroundColor: c.fill, fontSize: 17, lineHeight: 23, fontWeight: '500', textAlignVertical: multiline ? 'top' : 'center' },
      ]}
    />
  );
}
