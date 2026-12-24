import { router } from 'expo-router';
import { isValidElement, useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeInUp, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CITIES,
  citiesIn,
  companionFor,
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
  LOVE_WORDS,
  WORD_THEMES,
  MAX_AGE,
  MIN_AGE,
  type MyRecommenderStatus,
} from '@alarina/shared';
import { AGE_LEANS, ageFrom, BirthdayPicker, leanRange, type AgeLean } from '@/features/onboarding-steps';
import { JOURNEY_DONE } from '@/features/onboarding';
import { PhotoGrid } from '@/features/photo-grid';
import { SetupWin } from '@/features/setup-win';
import { api, errorMessage } from '@/lib/api';
import { recommenderPath } from '@/features/become-recommender';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { rounded, serif, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { PersonPhoto } from '@/ui/kit';
import { confirmBeOpen } from '@/features/open-switch';
import { Mascot, mascotName, type MascotName } from '@/ui/mascot';
import { RangeSlider, SelectField, TagCloud } from '@/ui/onboard';
import { haptic, Text } from '@/ui/primitives';
import { confirm } from '@/ui/action-sheet';
import { track } from '@/lib/telemetry';


type Goal = 'me' | 'friends' | 'both';
type Way = 'open' | 'join' | 'create';
type StepId =
  | 'goal' | 'status' | 'name' | 'gender' | 'meet' | 'promise' | 'standards' | 'intention' | 'timeline' | 'seeking' | 'birthday' | 'place'
  | 'ages' | 'kids' | 'wantKids' | 'smoke' | 'drink' | 'genotype' | 'interests' | 'photo' | 'bio' | 'how' | 'done';

// "Find someone for me" (or "Both") already says you're single, so the dating path never asks
// again: picking it saves SINGLE (ADR 0048). Only matchmakers are asked, since they may be either.
const DATING: StepId[] = ['goal', 'name', 'gender', 'meet', 'promise', 'standards', 'intention', 'timeline', 'seeking', 'birthday', 'place', 'ages', 'kids', 'wantKids', 'smoke', 'drink', 'genotype', 'interests', 'photo', 'bio', 'how', 'done'];
const FRIENDS_ONLY: StepId[] = ['goal', 'status', 'name', 'meet', 'done'];

/** The setup in four parts, so people can see how far along they are. */
const CHAPTERS: { name: string; steps: StepId[] }[] = [
  { name: 'About you', steps: ['goal', 'status', 'name', 'gender', 'meet', 'promise', 'standards'] },
  { name: 'What you want', steps: ['intention', 'timeline', 'seeking', 'birthday', 'place', 'ages'] },
  { name: 'Your life', steps: ['kids', 'wantKids', 'smoke', 'drink', 'genotype'] },
  { name: 'Your profile', steps: ['interests', 'photo', 'bio', 'how'] },
];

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

const INTENTIONS: { key: RelationshipIntention; title: string; body: string; icon: IconName }[] = [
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
    case 'goal': case 'name': case 'meet': case 'promise': return started;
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
 * The guided setup as a conversation with your companion (ADR 0039, chat style): each question
 * arrives as a message, you answer in the sheet below, and your answer joins the thread. Your card
 * fills in at the top as you go. Same questions and saving as the classic setup.
 *
 * Previously: the guided setup for someone new (ADR 0039): their goal first, then one question per screen,
 * with their companion (Obi or Phebe) alongside. Answers are saved as they go, so leaving and
 * coming back picks up where they stopped. The detailed editors in You stay as they are.
 */
export default function JourneyChat() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { me, refreshMe } = useSession();
  const [view, setView] = useState<ParticipantView>();
  const [a, setA] = useState<Answers>();
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  // Which question has finished "typing"; the companion types for a moment before each one.
  const [ready, setReady] = useState<StepId | null>(null);
  // The furthest question reached, so changing an earlier answer can jump straight back.
  const [furthest, setFurthest] = useState(0);
  // New members meet Obi and Phebe first, before the conversation starts.
  const [introDone, setIntroDone] = useState(false);
  const thread = useRef<ComponentRef<typeof ScrollView>>(null);
  const { height } = useWindowDimensions();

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
        setIndex(Math.max(0, first));
        setFurthest(Math.max(0, first));
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = stepsFor(a?.goal ?? null, a?.intention ?? null, view?.matchingDetailsEnabled ?? true);
  const step = steps[Math.min(index, steps.length - 1)]!;
  const companion = companionFor(a?.gender);
  // The companion is the opposite gender to you (ADR 0039), so until you've said yours, MyAlárinà
  // itself asks the first questions; Obi or Phebe takes over from "I'm …".
  const early = step === 'goal' || step === 'status' || step === 'name' || step === 'gender';
  const buddy = mascotName(companion.name);
  const face: Face = early && !a?.gender ? 'guide' : buddy;
  const first = a?.name.trim().split(/\s+/)[0] || 'friend';
  const age = a?.dob ? ageFrom(a.dob) : null;

  useEffect(() => {
    const t = setTimeout(() => setReady(step), reduce ? 0 : 650);
    return () => clearTimeout(t);
  }, [step, reduce]);
  // Where setup is left off (ADR 0075): the step's name only, never the answer.
  useEffect(() => track('setup_step_viewed', { step, number: steps.indexOf(step) + 1 }), [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = useCallback(() => {
    if (index === 0 || busy) return false;
    haptic.tap();
    setError(undefined);
    // Steps already saved stay saved; going back just lets you change them.
    setIndex((i) => Math.max(0, i - 1));
    return true;
  }, [index, busy]);

  // A way out at any point: answers so far are saved, and setup picks up here next time.
  const leave = useCallback(() => {
    confirm('Finish setup later?', 'Your answers so far are saved. You can pick up where you left off.', 'Finish Later', () => {
      haptic.tap();
      if (router.canGoBack()) router.back();
      else router.replace('/discover');
    }, false);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((cur) => (cur ? { ...cur, [k]: v } : cur));
  const next = () => {
    haptic.tap();
    setError(undefined);
    setIndex((i) => {
      const to = Math.min(i + 1, steps.length - 1);
      setFurthest((f) => Math.max(f, to));
      return to;
    });
  };
  /** A single tap answers and moves on. */
  const pick = <K extends keyof Answers>(k: K, v: Answers[K], save?: (ans: Answers) => Promise<void>) => {
    set(k, v);
    haptic.tap();
    if (save && a) void submit(() => save({ ...a, [k]: v }));
    else setTimeout(next, 220);
  };

  /**
   * "Find someone for me" and "Both" mean you're single: say so once, here, and move on (ADR 0048).
   * "Help my friends" goes on to ask, because a matchmaker may be single or not.
   */
  const chooseGoal = (g: Goal) => {
    if (g === 'friends' || a?.rel === 'SINGLE') return pick('goal', g);
    pick('goal', g, async () => {
      saveV(await api<ParticipantView>('/participants/me/relationship-status', { method: 'PUT', body: { status: 'SINGLE' } }));
      set('rel', 'SINGLE');
    });
  };

  async function submit(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      next();
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  const saveV = (v: ParticipantView) => setView(v);
  const basics = async (body: object) => saveV(await api<ParticipantView>('/participants/me/basics', { method: 'PATCH', body }));
  const preferences = async (body: object) => saveV(await api<ParticipantView>('/participants/me/preferences', { method: 'PATCH', body }));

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

  if (!a || !view) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, backgroundColor: c.background, padding: space.xl }}>
        {loadError ? (
          <>
            <Text align="center" color="secondaryLabel">{loadError}</Text>
            <Pressable onPress={() => router.back()} accessibilityRole="button"><Text weight="700">Close</Text></Pressable>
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
    let cta: { label: string; disabled?: boolean; onPress: () => void } | null = null;
    let skip: (() => void) | null = null;
    let mood: 'happy' | 'cheer' | 'calm' = 'happy';

    switch (step) {
      case 'goal':
        say = 'Let’s start with you.';
        title = 'What brings you to MyAlárinà?';
        body = (
          <Options>
            {/* Someone who said they're not single only helps friends (ADR 0048). */}
            {view.recommenderOnly ? null : <Option icon="heart" title="Find someone for me" body="I’m single and ready to meet someone" on={a.goal === 'me'} onPress={() => chooseGoal('me')} />}
            <Option icon="people" title="Help my friends find love" body="I’m here as a matchmaker" on={a.goal === 'friends'} onPress={() => chooseGoal('friends')} />
            {view.recommenderOnly ? null : <Option icon="sparkles" title="Both" body="Find someone, and play cupid for friends" on={a.goal === 'both'} onPress={() => chooseGoal('both')} />}
          </Options>
        );
        break;
      case 'status': {
        // Only matchmakers see this: they may be single themselves, or married, engaged or taken.
        say = 'A matchmaker! Lovely. One quick thing first.';
        title = 'And you, what’s your status?';
        hint = 'Private, never shown to anyone. If you’re single, you can meet someone here too, anytime.';
        const save = async (ans: Answers) => {
          saveV(await api<ParticipantView>('/participants/me/relationship-status', { method: 'PUT', body: { status: ans.rel } }));
          // Married, engaged or in a relationship: here to help friends, never to date (ADR 0048).
          if (ans.rel !== 'SINGLE') set('goal', 'friends');
        };
        body = (
          <Options>
            {RELATIONSHIP_STATUS_KEYS.map((k) => (
              <Option key={k} icon={k === 'SINGLE' ? 'heart' : 'people'} title={k === 'SINGLE' ? 'Yes, I’m single' : RELATIONSHIP_STATUSES[k]} on={a.rel === k} onPress={() => pick('rel', k, save)} />
            ))}
          </Options>
        );
        break;
      }
      case 'name':
        say = a.goal === 'friends'
          ? 'Your friends are lucky to have you.'
          : 'Love that. Let’s get you ready, it only takes a few minutes.';
        title = 'What should I call you?';
        hint = 'Your first name is how friends find you.';
        body = <Input value={a.name} onChange={(v) => set('name', v)} placeholder="First name" autoFocus maxLength={60} />;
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
              <Option key={g} icon="person" title={GENDERS[g]} on={a.gender === g} onPress={() => { set('seeking', null); pick('gender', g); }} />
            ))}
          </Options>
        );
        break;
      case 'meet':
        mood = 'cheer';
        say = '';
        title = `I’m ${companion.name}.`;
        body = (
          <GuideCard
            name={companion.name}
            meaning={companion.meaning}
            buddy={buddy}
            friends={a.goal === 'friends'}
          />
        );
        cta = { label: 'Let’s Go', onPress: next };
        break;
      case 'promise':
        say = `Before we go on, here’s my promise to you, ${first}.`;
        title = 'Private by default';
        body = (
          <View style={{ gap: space.sm }}>
            <PrivacyPromise />
            <View style={{ height: space.sm }} />
            <Check on={a.consent[0]} onPress={() => set('consent', [!a.consent[0], a.consent[1]])} text="I want to take part in matchmaking." />
            <Check on={a.consent[1]} onPress={() => set('consent', [a.consent[0], !a.consent[1]])} text="MyAlárinà may use my answers to decide who I could meet." />
          </View>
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
        title = 'Here for something real';
        body = (
          <View style={{ gap: space.md }}>
            <Standards />
            <Check on={a.standards} onPress={() => set('standards', !a.standards)} text="I’m here for something real, and I’ll keep to these." />
          </View>
        );
        cta = {
          label: 'I Agree',
          disabled: !a.standards,
          onPress: () => void submit(async () => saveV(await api<ParticipantView>('/participants/me/standards', { method: 'POST' }))),
        };
        break;
      case 'intention': {
        say = 'Only your answer counts. I never guess.';
        title = 'What are you hoping to find?';
        const save = (ans: Answers) => putIntention(ans, ans.intention === 'OPEN_TO_EXPLORING' ? null : ans.timeline).then(saveV);
        body = (
          <Options>
            {INTENTIONS.map((x) => (
              <Option key={x.key} icon={x.icon} title={x.title} body={x.body} on={a.intention === x.key} onPress={() => pick('intention', x.key, save)} />
            ))}
          </Options>
        );
        break;
      }
      case 'timeline':
        say = a.intention === 'MARRIAGE_ORIENTED' ? 'Marriage-minded. I love that.' : 'Something serious. Beautiful.';
        title = 'When would you like to be married?';
        body = (
          <Options>
            {(Object.keys(MARRIAGE_TIMELINES) as MarriageTimeline[]).map((k) => (
              <Option key={k} title={MARRIAGE_TIMELINES[k]} on={a.timeline === k} onPress={() => pick('timeline', k, (ans) => putIntention(ans, k).then(saveV))} />
            ))}
          </Options>
        );
        skip = next;
        break;
      case 'seeking':
        say = a.intention ? `${INTENTIONS.find((x) => x.key === a.intention)?.title}, noted. I’ll only show you people who want the same.` : 'Now, who’s catching your eye?';
        title = 'Who would you like to meet?';
        body = (
          <Options>
            {seekingKeys.map((g) => (
              <Option key={g} icon="heart" title={SEEKING_LABELS[g]} on={a.seeking === g} onPress={() => pick('seeking', g, (ans) => basics({ gender: ans.gender, seekingGender: g }))} />
            ))}
          </Options>
        );
        break;
      case 'birthday':
        say = 'Your birthday stays private. People see your age, never the date.';
        title = 'When’s your birthday?';
        body = <BirthdayPicker value={a.dob} onChange={(v) => set('dob', v)} />;
        cta = { label: 'Continue', disabled: !a.dob, onPress: () => void submit(() => basics({ dateOfBirth: a.dob })) };
        break;
      case 'place':
        say = 'So I can find people near you. Just a broad area, never your address.';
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
        say = age ? `${age}, a great age to meet someone. Who should I look for?` : 'Who should I look for?';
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
        break;
      case 'wantKids':
        say = 'Good to know early.';
        title = 'Would you like children someday?';
        body = <Options>{(Object.keys(WANTS_CHILDREN) as WantsChildren[]).map((k) => <Option key={k} title={WANTS_CHILDREN[k]} on={a.wantKids === k} onPress={() => pick('wantKids', k)} />)}</Options>;
        break;
      case 'smoke':
        say = 'No judgement here.';
        title = 'Do you smoke?';
        body = <Options>{(Object.keys(SMOKING) as Smoking[]).map((k) => <Option key={k} title={SMOKING[k]} on={a.smoke === k} onPress={() => pick('smoke', k)} />)}</Options>;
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
                onPress={() => pick('drink', k, (ans) => preferences({ hasChildren: ans.kids === 'YES', wantsChildren: ans.wantKids, smoking: ans.smoke, drinking: k, dealBreakers: [] }))}
              />
            ))}
          </Options>
        );
        break;
      case 'genotype':
        mood = 'calm';
        say = `This one stays between us, ${first}. Nobody ever sees it, not even your friends.`;
        title = 'What’s your genotype?';
        body = (
          <View style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {(['AA', 'AS', 'AC', 'SS', 'SC'] as Genotype[]).map((g) => (
                <Tile key={g} label={GENOTYPES[g]} on={a.genotype === g} onPress={() => { haptic.tap(); set('genotype', g); }} />
              ))}
              <Tile label={GENOTYPES.UNKNOWN} wide on={a.genotype === 'UNKNOWN'} onPress={() => { haptic.tap(); set('genotype', 'UNKNOWN'); }} />
            </View>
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
        mood = 'cheer';
        say = '';
        title = a.goal === 'friends' ? `Welcome, ${first}!` : `You’re all set, ${first}!`;
        const goal = goalLine(a, true);
        body = (
          <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.lg }}>
            <Mascot name={buddy} size={150} mood="cheer" />
            {a.goal !== 'friends' && goal ? (
              <View style={{ alignSelf: 'stretch', padding: space.lg, gap: 4, borderRadius: 24, borderCurve: 'continuous', backgroundColor: c.surface }}>
                <Text variant="caption1" weight="800" color="secondaryLabel" style={{ letterSpacing: 1, textTransform: 'uppercase' }}>Your goal</Text>
                <Text weight="800" style={{ fontFamily: rounded, fontSize: 20, lineHeight: 25 }}>Meet {goal}</Text>
              </View>
            ) : null}
            <Text variant="body" align="center" color="secondaryLabel" style={{ maxWidth: 300 }}>
              {a.goal === 'friends'
                ? 'Next: become a recommender, then bring your single friends in. I’ll cheer you on.'
                : a.ways.includes('create')
                  ? 'Your first step: start your circle and bring in two single friends.'
                  : a.ways.includes('join')
                    ? 'Your first step: find a friend’s circle to join.'
                    : 'Your first step: see who fits you. I’ll let you know when someone new shows up.'}
            </Text>
          </View>
        );
        cta = {
          label: a.goal === 'friends' ? 'Add my friends' : a.ways.includes('create') ? 'Start my circle' : a.ways.includes('join') ? 'Find a circle' : 'See who fits',
          onPress: () => void finish(),
        };
        break;
      }
    }


    return { say, title, hint, body, cta, skip, mood };
  };

  const cur = screen(step);
  const counted = steps.filter((x) => x !== 'done');
  const done = step === 'done';
  const pct = done ? 100 : Math.round((index / counted.length) * 100);
  const showBack = index > 0 && !done;
  const typing = ready !== step;
  // The intro and the finish are shown in the conversation itself; everything else is answered below.
  const inline = step === 'meet' || step === 'done';
  // A typed answer uses a message bar; choices and pickers open in the sheet.
  const typed = isValidElement(cur.body) && cur.body.type === Input;
  const inThread = inline;
  const chapterOf = (x: StepId | undefined) => CHAPTERS.findIndex((ch) => !!x && ch.steps.includes(x));
  const history = steps.slice(0, index);

  if (!introDone && index === 0 && view.status === 'NOT_STARTED') {
    return (
      <Intro
        onLater={leave}
        onChoose={(g) => {
          setIntroDone(true);
          chooseGoal(g);
        }}
      />
    );
  }

  // The finish is its own moment, full screen: a win, not one more message in the thread.
  if (done && a) {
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
        buddy={buddy}
        onLoveType={a.goal === 'friends' ? undefined : () => router.push('/love-profile')}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* Header, laid out like the app's own chats: back, your companion, skip, close; then how far along you are. */}
      <View style={{ paddingTop: insets.top, backgroundColor: c.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
        <View style={{ height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.md }}>
          <Pressable
            onPress={back}
            disabled={!showBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, opacity: showBack ? 1 : 0.35, transform: [{ scale: pressed ? 0.92 : 1 }] })}
          >
            <Icon name="back" size={17} color={c.label} />
          </Pressable>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md }} accessibilityLabel={face === 'guide' ? 'MyAlárinà' : companion.name}>
            <GuideFace face={face} size={40} mood={cur.mood} still={typing} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="headline" weight="800" numberOfLines={1}>{face === 'guide' ? 'MyAlárinà' : companion.name}</Text>
              {typing ? (
                <Text variant="caption1" weight="700" style={{ color: c.tint }}>typing…</Text>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.green }} />
                  <Text variant="caption1" weight="700" color="secondaryLabel" numberOfLines={1}>
                    Here to help
                  </Text>
                </View>
              )}
            </View>
          </View>
          {cur.skip ? (
            <Pressable
              onPress={cur.skip}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
            >
              <Text variant="subheadline" weight="700">Skip</Text>
            </Pressable>
          ) : null}
          {!done ? (
            <Pressable
              onPress={leave}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Finish setup later"
              style={({ pressed }) => ({ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill, transform: [{ scale: pressed ? 0.92 : 1 }] })}
            >
              <Icon name="close" size={14} color={c.label} />
            </Pressable>
          ) : null}
        </View>
        <Progress steps={counted} at={done ? counted.length : index} />
      </View>

      {a.goal !== 'friends' && index > steps.indexOf('name') ? <CardPreview a={a} view={view} age={age} pct={pct} agesSet={index > steps.indexOf('ages') && steps.includes('ages')} /> : null}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          ref={thread}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => thread.current?.scrollToEnd({ animated: !reduce })}
          contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, gap: space.sm }}
          showsVerticalScrollIndicator={false}
        >
          {history.map((s, i) => {
            const past = screen(s);
            return (
              <View key={s} style={{ gap: space.xs }}>
                {i > 0 && chapterOf(s) !== chapterOf(history[i - 1]) ? <Divider label={CHAPTERS[chapterOf(s)]?.name} /> : null}
                <Said>{past.title}</Said>
                <Reply
                  text={replyText(s, a, age)}
                  photo={s === 'photo' && view.photos[0] ? view.photos[0].updatedAt : undefined}
                  latest={i === history.length - 1}
                  onPress={() => {
                    haptic.tap();
                    setError(undefined);
                    setIndex(i);
                  }}
                />
              </View>
            );
          })}

          {history.length && chapterOf(step) >= 0 && chapterOf(step) !== chapterOf(history[history.length - 1]) ? <Divider label={CHAPTERS[chapterOf(step)]?.name} /> : null}
          {typing ? (
            <Typing face={face} />
          ) : (
            <Animated.View key={step} entering={reduce ? undefined : FadeInDown.duration(320)} style={{ gap: space.xs }}>
              {cur.say ? <Said avatar={face}>{cur.say}</Said> : null}
              <Said avatar={cur.say ? undefined : face} big hint={cur.hint}>{cur.title}</Said>
              {inThread ? <View style={{ paddingTop: inline ? space.sm : space.xs }}>{cur.body}</View> : null}
            </Animated.View>
          )}
          {index < furthest && !done ? (
            <Pressable
              onPress={() => {
                haptic.tap();
                setError(undefined);
                setIndex(Math.min(furthest, steps.length - 1));
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, marginTop: space.sm, borderRadius: 17, backgroundColor: c.label, opacity: pressed ? 0.8 : 1 })}
            >
              <Text variant="footnote" weight="700" style={{ color: c.background }}>Back to where I was</Text>
              <Icon name="arrowRight" size={12} color={c.background} />
            </Pressable>
          ) : null}
        </ScrollView>

        {/* A typed answer: a message bar with a send button. */}
        {!typing && typed ? (
          <Animated.View
            key={`bar-${step}`}
            entering={reduce ? undefined : FadeInUp.duration(280)}
            style={{ paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: insets.bottom + space.sm, gap: space.xs, backgroundColor: c.surface, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}
          >
            {error ? <Text variant="footnote" weight="600" style={{ color: c.red }} align="center">{error}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <View style={{ flex: 1 }}>{cur.body}</View>
              {cur.cta ? (
                <Pressable
                  onPress={cur.cta.onPress}
                  disabled={cur.cta.disabled || busy}
                  accessibilityRole="button"
                  accessibilityLabel={cur.cta.label}
                  style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: cur.cta?.disabled ? c.fillStrong : pressed ? c.tintPressed : c.tint, transform: [{ scale: pressed ? 0.92 : 1 }] })}
                >
                  {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="send" size={18} color={cur.cta.disabled ? c.tertiaryLabel : '#FFFFFF'} />}
                </Pressable>
              ) : null}
            </View>
          </Animated.View>
        ) : null}

        {/* Anything bigger (a date, a place, a photo): a sheet at the bottom, like a keyboard. */}
        {!typing && !typed && ((!inThread && cur.body) || cur.cta || error) ? (
          <Animated.View
            key={`answer-${step}`}
            entering={reduce ? undefined : FadeInUp.duration(320)}
            style={{ maxHeight: height * 0.52, borderTopLeftRadius: 30, borderTopRightRadius: 30, borderCurve: 'continuous', backgroundColor: c.surface, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}
          >
            {!inThread && cur.body ? (
              <>
                <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: space.sm, backgroundColor: c.fillStrong }} />
                <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ padding: space.lg, paddingTop: space.md, paddingBottom: cur.cta ? space.md : insets.bottom + space.md, gap: space.md }} showsVerticalScrollIndicator={false}>
                  {cur.body}
                </ScrollView>
              </>
            ) : null}
            {error || cur.cta ? (
              <View style={{ paddingHorizontal: space.lg, paddingTop: inThread ? space.md : 0, paddingBottom: insets.bottom + space.md, gap: space.sm }}>
                {error ? <Text variant="footnote" weight="600" style={{ color: c.red }} align="center">{error}</Text> : null}
                {cur.cta ? (
                  <Pressable
                    onPress={cur.cta.onPress}
                    disabled={cur.cta.disabled || busy}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: cur.cta.disabled || busy }}
                    style={({ pressed }) => ({ height: 56, borderRadius: 28, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: cur.cta?.disabled ? c.fillStrong : pressed ? c.tintPressed : c.tint, transform: [{ scale: pressed ? 0.98 : 1 }] })}
                  >
                    {busy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Text variant="headline" weight="700" style={{ color: cur.cta.disabled ? c.tertiaryLabel : '#FFFFFF' }}>{cur.cta.label}</Text>
                        {!cur.cta.disabled ? <Icon name="arrowRight" size={15} color="#FFFFFF" /> : null}
                      </>
                    )}
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** What your answer says, as your own message in the conversation. */
function replyText(s: StepId, a: Answers, age: number | null): string {
  const skipped = 'Skipped for now';
  switch (s) {
    case 'goal':
      return a.goal === 'friends' ? 'Help my friends find love' : a.goal === 'both' ? 'Both!' : 'Find someone for me';
    case 'status':
      return a.rel === 'SINGLE' ? 'Yes, I’m single' : a.rel ? RELATIONSHIP_STATUSES[a.rel] : skipped;
    case 'name':
      return a.name.trim() || skipped;
    case 'gender':
      return a.gender ? GENDERS[a.gender] : skipped;
    case 'meet':
      return 'Let’s go';
    case 'promise':
      return 'I’m in';
    case 'standards':
      return 'I agree';
    case 'intention':
      return INTENTIONS.find((x) => x.key === a.intention)?.title ?? skipped;
    case 'timeline':
      return a.timeline ? MARRIAGE_TIMELINES[a.timeline] : skipped;
    case 'seeking':
      return a.seeking ? SEEKING_LABELS[a.seeking] : skipped;
    case 'birthday':
      return age ? `I’m ${age}` : skipped;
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
      return a.genotype ? 'Answered. Kept private.' : skipped;
    case 'interests':
      return a.interests.length ? a.interests.slice(0, 3).map((k) => INTERESTS[k]).join(', ') + (a.interests.length > 3 ? ` +${a.interests.length - 3}` : '') : skipped;
    case 'photo':
      return 'Photo added';
    case 'bio':
      return a.bio.trim() || skipped;
    case 'how':
      return a.ways.map((w) => WAYS.find((x) => x.key === w)?.title).filter(Boolean).join(', ');
    default:
      return '';
  }
}

/** The companion speaking. `big` for the question itself. */
function Said({ children, avatar, big, hint }: { children: ReactNode; avatar?: Face; big?: boolean; hint?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, paddingRight: space.xxl }}>
      <View style={{ width: 30 }}>{avatar ? <GuideFace face={avatar} size={30} still /> : null}</View>
      <View style={{ flexShrink: 1, paddingHorizontal: space.lg, paddingVertical: big ? space.md : 10, borderRadius: 22, borderBottomLeftRadius: 6, borderCurve: 'continuous', backgroundColor: c.surface, gap: 4 }}>
        {big ? (
          <Text weight="800" style={{ fontFamily: rounded, fontSize: 21, lineHeight: 26, letterSpacing: -0.3 }}>{children}</Text>
        ) : (
          <Text variant="subheadline" weight="500">{children}</Text>
        )}
        {big && hint ? <Text variant="footnote" color="secondaryLabel">{hint}</Text> : null}
      </View>
    </View>
  );
}

/**
 * Your answer, on the right in coral. Every answer can be tapped to change it (a small pencil says
 * so), and the latest one has a "Change" button under it.
 */
function Reply({ text, photo, latest, onPress }: { text: string; photo?: string | null; latest?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'flex-end', gap: 6 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${photo ? 'Your photo' : text}. Change this answer`}
        style={({ pressed }) => ({ maxWidth: '80%', transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: photo ? 6 : space.lg, paddingRight: 12, paddingVertical: photo ? 6 : 10, borderRadius: 22, borderBottomRightRadius: 6, borderCurve: 'continuous', backgroundColor: c.label }}>
          {photo !== undefined ? (
            <PersonPhoto own position={0} version={photo} style={{ width: 96, height: 120, borderRadius: 16 }} />
          ) : (
            <Text variant="subheadline" weight="700" style={{ color: c.background, flexShrink: 1 }}>{text}</Text>
          )}
          <Icon name="pencil" size={11} color="rgba(255,255,255,0.75)" />
        </View>
      </Pressable>
      {latest ? (
        <Pressable
          onPress={onPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Change my last answer"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
        >
          <Icon name="undo" size={11} color={c.label} />
          <Text variant="caption1" weight="800" style={{ color: c.label }}>Change</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Who's talking: Obi or Phebe, or MyAlárinà itself before your companion is known. */
type Face = MascotName | 'guide';
function GuideFace({ face, size, mood, still }: { face: Face; size: number; mood?: 'happy' | 'cheer' | 'calm'; still?: boolean }) {
  const c = useColors();
  if (face !== 'guide') return <Mascot name={face} size={size} mood={mood} still={still} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.tint }}>
      <Text weight="800" style={{ color: '#FFFFFF', fontFamily: rounded, fontSize: size * 0.46, lineHeight: size * 0.56 }}>
        A
      </Text>
    </View>
  );
}

/** Three dots, the way a friend types. */
function Typing({ face }: { face: Face }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
      <GuideFace face={face} size={30} still />
      <View style={{ flexDirection: 'row', gap: 5, paddingHorizontal: 16, height: 42, alignItems: 'center', borderRadius: 21, borderBottomLeftRadius: 6, backgroundColor: c.surface }}>
        {[0, 1, 2].map((i) => (
          <Dot key={i} i={i} />
        ))}
      </View>
    </View>
  );
}

function Dot({ i }: { i: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    v.set(withDelay(i * 140, withRepeat(withTiming(1, { duration: 360, easing: Easing.inOut(Easing.sin) }), -1, true)));
  }, [i, reduce, v]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + v.get() * 0.65, transform: [{ translateY: -v.get() * 3 }] }));
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.secondaryLabel }, style]} />;
}

/**
 * How far along you are, at a glance: one bar per part of the setup ("About you", "What you
 * want"…), each filling as you answer, with the part's name and "Part 2 of 4". A short path that
 * is all one part (matchmakers) shows a bar per question instead.
 */
function Progress({ steps, at }: { steps: StepId[]; at: number }) {
  const c = useColors();
  const parts = CHAPTERS.map((ch) => ({ name: ch.name, steps: steps.filter((s) => ch.steps.includes(s)) })).filter((p) => p.steps.length);
  const byQuestion = parts.length < 2;
  const finished = at >= steps.length;
  const current = steps[Math.min(at, steps.length - 1)];
  const segments = byQuestion
    ? steps.map((_, i) => (i < at ? 1 : 0))
    : parts.map((p) => {
        const answered = p.steps.filter((s) => steps.indexOf(s) < at).length;
        return answered / p.steps.length;
      });
  const partIndex = byQuestion ? 0 : Math.max(0, parts.findIndex((p) => current && p.steps.includes(current)));
  const left = finished ? 'All done' : byQuestion ? (parts[0]?.name ?? 'About you') : parts[partIndex]!.name;
  const right = finished ? null : byQuestion ? `${at + 1} of ${steps.length}` : `Part ${partIndex + 1} of ${parts.length}`;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={finished ? 'Setup complete' : `${left}, ${right}`}
      style={{ paddingHorizontal: space.lg, paddingBottom: 12, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {finished ? <Icon name="checkCircle" size={15} color={c.green} /> : null}
          <Text variant="footnote" weight="800">{left}</Text>
        </View>
        {right ? (
          <Text variant="footnote" weight="600" color="secondaryLabel" style={{ fontVariant: ['tabular-nums'] }}>
            {right}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {segments.map((f, i) => (
          <Segment key={i} fill={finished ? 1 : f} on={!finished && (byQuestion ? i === at : i === partIndex)} />
        ))}
      </View>
    </View>
  );
}

/** One bar: a soft track, filled in coral; the one you're on is slightly darker so you can find it. */
function Segment({ fill, on }: { fill: number; on: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const w = useSharedValue(fill);
  useEffect(() => {
    w.set(reduce ? fill : withTiming(fill, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [fill, reduce, w]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, w.get())) * 100}%` }));
  return (
    <View style={{ flex: 1, height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: on ? c.fillStrong : c.fill }}>
      <Animated.View style={[{ height: '100%', borderRadius: 3, backgroundColor: c.tint }, style]} />
    </View>
  );
}

/** Your card, filling in as you answer: what people will see, and that the rest stays private. */
/** The goal, in one sentence built from your own answers: "a marriage-minded man, 28–35, near Lekki". */
function goalLine(a: Answers, agesSet: boolean): string | null {
  const kind = a.intention === 'MARRIAGE_ORIENTED' ? 'marriage-minded' : a.intention === 'SERIOUS_RELATIONSHIP' ? 'serious' : a.intention === 'OPEN_TO_EXPLORING' ? 'open-hearted' : null;
  const who = a.seeking === 'MAN' ? 'man' : a.seeking === 'WOMAN' ? 'woman' : 'someone';
  if (!kind && who === 'someone') return null;
  const head = kind ? `a ${kind} ${who}` : who === 'someone' ? 'someone' : `a ${who}`;
  const place = a.area ? CITIES[a.area].label : a.state ? NIGERIAN_STATES[a.state] : null;
  return [head, agesSet ? `${a.ages[0]}–${a.ages[1]}` : null, place ? `near ${place}` : null].filter(Boolean).join(', ');
}

function CardPreview({ a, view, age, pct, agesSet }: { a: Answers; view: ParticipantView; age: number | null; pct: number; agesSet: boolean }) {
  const c = useColors();
  const name = a.name.trim().split(/\s+/)[0] || 'You';
  const goal = goalLine(a, agesSet);
  const photo = view.photos.find((p) => p.position === 0);
  return (
    <View style={{ marginHorizontal: space.lg, marginTop: space.md, marginBottom: space.xs, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: 8, paddingRight: space.md, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
      {photo ? (
        <PersonPhoto own position={0} version={photo.updatedAt} style={{ width: 46, height: 46, borderRadius: 15 }} />
      ) : (
        <View style={{ width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.fill }}>
          <Text weight="800" style={{ fontFamily: rounded, fontSize: 20, color: c.label }}>{name.charAt(0).toUpperCase()}</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="headline" weight="800" numberOfLines={1} style={{ fontFamily: rounded }}>
          {age ? `${name}, ${age}` : name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name={goal ? 'heart' : 'lock'} size={10} color={c.secondaryLabel} />
          <Text variant="caption1" color="secondaryLabel" numberOfLines={1} style={{ flexShrink: 1 }}>
            {goal ? `Looking for ${goal}` : 'Your card · only people who fit you see it'}
          </Text>
        </View>
      </View>
      <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: c.fill }}>
        <Text variant="caption1" weight="800" style={{ color: c.label }}>{pct}%</Text>
      </View>
    </View>
  );
}

function putIntention(a: Answers, timeline: MarriageTimeline | null) {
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


function Options({ children }: { children: ReactNode }) {
  return <View style={{ gap: space.sm }}>{children}</View>;
}

function Option({ icon, title, body, on, onPress, multi }: { icon?: IconName; title: string; body?: string; on: boolean; onPress: () => void; multi?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={multi ? { checked: on } : { selected: on }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: body ? 76 : 60,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderRadius: 22,
        borderCurve: 'continuous',
        borderWidth: 2,
        borderColor: on ? c.tint : 'transparent',
        backgroundColor: on ? c.tintedFill : c.surface,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      {icon ? <Icon name={icon} size={22} color={on ? c.tint : c.label} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" weight="700">{title}</Text>
        {body ? <Text variant="footnote" color="secondaryLabel">{body}</Text> : null}
      </View>
      <View style={{ width: 24, height: 24, borderRadius: multi ? 7 : 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.fillStrong, backgroundColor: on ? c.label : 'transparent' }}>
        {on ? <Icon name="check" size={12} color={c.background} /> : null}
      </View>
    </Pressable>
  );
}

/**
 * Before the chat: a photo of friends, Obi and Phebe, the app's promise, and one question that
 * welcomes both kinds of people: those looking for love, and those helping a friend find it.
 */
function Intro({ onChoose, onLater }: { onChoose: (g: Goal) => void; onLater: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { height } = useWindowDimensions();
  const heroH = Math.round(height * 0.42);
  const mascot = Math.round(Math.min(132, heroH * 0.36));
  const enter = (d: number) => (reduce ? undefined : FadeInDown.delay(d).duration(560).easing(Easing.out(Easing.cubic)));
  const choose = (g: Goal) => {
    haptic.tap();
    onChoose(g);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      {/* Obi and Phebe, saying hello. */}
      <View style={{ marginTop: insets.top + space.xs, marginHorizontal: space.md, height: heroH, borderRadius: 40, borderCurve: 'continuous', backgroundColor: c.tintedFill, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', top: space.lg, left: space.xl, right: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text weight="800" style={{ fontFamily: rounded, fontSize: 22, letterSpacing: -0.4 }}>MyAlárinà</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: c.surface }}>
            <Icon name="lock" size={11} color={c.tint} />
            <Text variant="footnote" weight="700">Private by default</Text>
          </View>
          <Pressable onPress={onLater} hitSlop={10} accessibilityRole="button" accessibilityLabel="Finish setup later" style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 })}>
            <Icon name="close" size={12} color={c.label} />
          </Pressable>
          </View>
        </View>

        <View style={{ position: 'absolute', left: 0, right: 0, bottom: heroH * 0.08, alignItems: 'center' }}>
          {/* Each one says its own name and wears a name tag. */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
            {(['Obi', 'Phebe'] as const).map((n, i) => (
              <View key={n} style={{ alignItems: 'center' }}>
                <Animated.View entering={reduce ? undefined : FadeIn.delay(500 + i * 450).duration(180)} style={{ marginBottom: space.xs }}>
                  <Speech text={`Hi, I’m ${n}!`} side={i === 0 ? 'left' : 'right'} />
                </Animated.View>
                <Mascot name={n} size={mascot} mood={i === 0 ? 'cheer' : 'happy'} />
                <View style={{ marginTop: -6, height: 26, paddingHorizontal: 12, borderRadius: 13, justifyContent: 'center', backgroundColor: c.label }}>
                  <Text variant="caption1" weight="800" style={{ color: c.background, letterSpacing: 0.4 }}>{n}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.xxl, paddingBottom: insets.bottom + space.sm }}>
        <Animated.View entering={enter(120)} style={{ gap: space.sm }}>
          <Text variant="caption1" weight="800" style={{ color: c.tint, letterSpacing: 1.2, textTransform: 'uppercase' }}>Welcome to MyAlárinà</Text>
          <Text style={{ fontFamily: rounded, fontSize: 36, lineHeight: 40, fontWeight: '800', letterSpacing: -1 }}>Love finds you through your people.</Text>
          <Text variant="body" color="secondaryLabel">Looking for love, or helping a friend find it? Obi and Phebe are your guides here, and one of them will walk with you.</Text>
        </Animated.View>

        <Animated.View entering={enter(260)} style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Choice icon="heartFill" title="Find someone for me" filled onPress={() => choose('me')} />
            <Choice icon="heartHand" title="Help my friends find love" onPress={() => choose('friends')} />
          </View>
          <Pressable onPress={() => choose('both')} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
            <Text variant="subheadline" weight="700">Both</Text>
            <Icon name="arrowRight" size={12} color={c.label} />
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
            <Icon name="eyeSlash" size={11} color={c.secondaryLabel} />
            <Text variant="caption1" color="secondaryLabel">Nobody is told you joined. Takes about 5 minutes.</Text>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

function Choice({ icon, title, filled, onPress }: { icon: IconName; title: string; filled?: boolean; onPress: () => void }) {
  const c = useColors();
  const fg = filled ? '#FFFFFF' : c.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: 1,
        height: 132,
        padding: space.lg,
        justifyContent: 'space-between',
        borderRadius: 28,
        borderCurve: 'continuous',
        backgroundColor: filled ? (pressed ? c.tintPressed : c.tint) : c.surface,
        borderWidth: filled ? 0 : StyleSheet.hairlineWidth,
        borderColor: c.separator,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Icon name={icon} size={30} color={filled ? '#FFFFFF' : c.tint} duo bounce />
        <Icon name="arrowRight" size={14} color={fg} />
      </View>
      <Text variant="headline" weight="800" style={{ color: fg, fontFamily: rounded, lineHeight: 21 }}>{title}</Text>
    </Pressable>
  );
}

/** A little speech bubble above a mascot. */
function Speech({ text, side }: { text: string; side: 'left' | 'right' }) {
  const c = useColors();
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, borderBottomLeftRadius: side === 'left' ? 4 : 18, borderBottomRightRadius: side === 'right' ? 4 : 18, backgroundColor: c.surface }}>
      <Text variant="subheadline" weight="700">{text}</Text>
    </View>
  );
}

/**
 * The companion's introduction in the chat: an ink card with who they are, what they'll do, and a
 * real line from the word for the day to show what's coming.
 */
function GuideCard({ name, meaning, buddy, friends }: { name: string; meaning: string; buddy: MascotName; friends: boolean }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const items: { icon: IconName; title: string; line: string }[] = [
    { icon: 'quoteBubble', title: 'A word each day', line: 'To keep your heart open.' },
    { icon: 'bellBadge', title: 'A quiet nudge', line: 'When someone new joins a friend’s circle.' },
    { icon: 'clap', title: 'A cheer', line: friends ? 'Every time you bring a friend in.' : 'Every time you make a move.' },
  ];
  const sample = LOVE_WORDS[0]!;
  return (
    <View style={{ marginLeft: 38, borderRadius: 28, borderCurve: 'continuous', backgroundColor: '#111114', overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, paddingBottom: space.md }}>
        <Mascot name={buddy} size={58} mood="cheer" onInk />
        <View style={{ flex: 1 }}>
          <Text variant="caption1" weight="800" style={{ color: c.tint, letterSpacing: 1.2, textTransform: 'uppercase' }}>Your guide</Text>
          <Text weight="800" style={{ color: '#FFFFFF', fontFamily: rounded, fontSize: 26, lineHeight: 30, letterSpacing: -0.5 }}>{name}</Text>
          <Text variant="caption1" style={{ color: 'rgba(255,255,255,0.55)' }}>{meaning}</Text>
        </View>
      </View>
      {items.map((it, i) => (
        <Animated.View
          key={it.title}
          entering={reduce ? undefined : FadeInDown.delay(150 + i * 110).duration(420).easing(Easing.out(Easing.cubic))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' }}
        >
          <View style={{ width: 34, alignItems: 'center' }}>
            <Icon name={it.icon} size={24} color={c.tint} duo bounce />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="subheadline" weight="800" style={{ color: '#FFFFFF' }}>{it.title}</Text>
            <Text variant="caption1" style={{ color: 'rgba(255,255,255,0.6)' }}>{it.line}</Text>
          </View>
        </Animated.View>
      ))}
      <Animated.View
        entering={reduce ? undefined : FadeInDown.delay(520).duration(420)}
        style={{ margin: space.sm, marginTop: space.xs, padding: space.lg, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', gap: 6 }}
      >
        <Text style={{ fontFamily: serif, fontSize: 18, lineHeight: 24, color: '#FFFFFF' }}>“{sample.text}”</Text>
        <Text variant="caption1" weight="800" style={{ color: 'rgba(255,255,255,0.8)', letterSpacing: 0.6 }}>{WORD_THEMES[sample.theme]} · a taste of tomorrow</Text>
      </Animated.View>
    </View>
  );
}

/** A quiet label where a new part of the setup begins. */
function Divider({ label }: { label?: string }) {
  const c = useColors();
  if (!label) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }}>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: c.separator }} />
      <Text variant="caption1" weight="800" color="secondaryLabel" style={{ letterSpacing: 1, textTransform: 'uppercase' }}>{label}</Text>
      <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: c.separator }} />
    </View>
  );
}

function Tile({ label, on, onPress, wide }: { label: string; on: boolean; onPress: () => void; wide?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({
        width: wide ? '100%' : '31.5%',
        height: wide ? 56 : 72,
        borderRadius: 20,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? c.label : c.surface,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text weight="800" style={{ fontFamily: rounded, fontSize: wide ? 17 : 24, color: on ? c.background : c.label }}>{label}</Text>
    </Pressable>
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
              backgroundColor: c.surface,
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
function AgeRange({ low, high, custom, onChange }: { low: number; high: number; custom: boolean; onChange: (lo: number, hi: number) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm, padding: space.lg, paddingBottom: space.sm, borderRadius: 22, borderCurve: 'continuous', backgroundColor: c.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="footnote" weight="700" color="secondaryLabel">
          {custom ? 'Your own range' : 'Or fine-tune it'}
        </Text>
        <Text variant="footnote" weight="600" color="tertiaryLabel">Drag the ends</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text weight="800" style={{ fontFamily: rounded, fontSize: 40, lineHeight: 46, letterSpacing: -1, fontVariant: ['tabular-nums'] }}>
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

function Check({ on, onPress, text }: { on: boolean; onPress: () => void; text: string }) {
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

/** The community standards: three short rules, and what happens if they're broken. */
function Standards() {
  const c = useColors();
  const items: { icon: IconName; title: string; line: string }[] = [
    { icon: 'heartLine', title: 'Here for something real', line: 'No hookups and no sexual requests.' },
    { icon: 'block', title: 'No money in dating', line: 'No paid or “sugar” arrangements, and never ask for money.' },
    { icon: 'peopleLine', title: 'Respect, always', line: 'Kind words, no pressure. A no is a no.' },
  ];
  return (
    <View style={{ borderRadius: 26, borderCurve: 'continuous', backgroundColor: c.background, overflow: 'hidden' }}>
      {items.map((it, i) => (
        <View key={it.title} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.separator }}>
          <View style={{ width: 26, alignItems: 'center' }}>
            <Icon name={it.icon} size={20} color={c.tint} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="subheadline" weight="800">{it.title}</Text>
            <Text variant="footnote" color="secondaryLabel">{it.line}</Text>
          </View>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator }}>
        <Icon name="shieldLine" size={13} color={c.secondaryLabel} />
        <Text variant="caption1" color="secondaryLabel" style={{ flex: 1 }}>
          Breaking these can get an account removed, and a verified ID means it stays removed.
        </Text>
      </View>
    </View>
  );
}

/** The privacy promise: three short, clear guarantees in one clean card. */
function PrivacyPromise() {
  const c = useColors();
  const reduce = useReducedMotion();
  const items: { icon: IconName; title: string; line: string }[] = [
    { icon: 'privateEye', title: 'Nobody can search for you', line: 'There’s no public profile to find.' },
    { icon: 'vouched', title: 'Only the right people see you', line: 'Friends who know you, and singles who fit you.' },
    { icon: 'secretLock', title: 'Saying no is private', line: 'If you say no to someone, they’re never told.' },
  ];
  return (
    <View style={{ borderRadius: 26, borderCurve: 'continuous', backgroundColor: c.background, overflow: 'hidden' }}>
      {items.map((it, i) => (
        <Animated.View
          key={it.title}
          entering={reduce ? undefined : FadeInDown.delay(i * 110).duration(420).easing(Easing.out(Easing.cubic))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.separator }}
        >
          <View style={{ width: 34, alignItems: 'center' }}>
            <Icon name={it.icon} size={26} color={c.tint} duo bounce />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="subheadline" weight="800" style={{ fontFamily: rounded }}>{it.title}</Text>
            <Text variant="footnote" color="secondaryLabel">{it.line}</Text>
          </View>
          <Icon name="check" size={13} color={c.green} />
        </Animated.View>
      ))}
    </View>
  );
}

function Input({ value, onChange, placeholder, autoFocus, multiline, maxLength }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; multiline?: boolean; maxLength?: number }) {
  const c = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={c.placeholder}
      autoFocus={autoFocus}
      multiline={multiline}
      maxLength={maxLength}
      autoCapitalize="sentences"
      style={{ minHeight: 48, maxHeight: 130, paddingHorizontal: 18, paddingTop: multiline ? 13 : 0, paddingBottom: multiline ? 13 : 0, borderRadius: 24, backgroundColor: c.background, color: c.label, fontSize: 17, fontWeight: '500', textAlignVertical: multiline ? 'top' : 'center' }}
    />
  );
}

