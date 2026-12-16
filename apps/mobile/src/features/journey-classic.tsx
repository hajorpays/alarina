import { router } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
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
  type Smoking,
  type WantsChildren,
} from '@alarina/shared';
import { AGE_LEANS, ageFrom, BirthdayPicker, leanRange, type AgeLean } from '@/features/onboarding-steps';
import { JOURNEY_DONE } from '@/features/onboarding';
import { PhotoGrid } from '@/features/photo-grid';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { prefs } from '@/lib/storage';
import { radius, rounded, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { Icon, type IconName } from '@/ui/icon';
import { Mascot, mascotName } from '@/ui/mascot';
import { BigNumber, RangeSlider, SelectField, TagCloud } from '@/ui/onboard';
import { haptic, Text } from '@/ui/primitives';
import { confirmBeOpen } from '@/features/open-switch';


type Goal = 'me' | 'friends' | 'both';
type Way = 'open' | 'join' | 'create';
type StepId =
  | 'goal' | 'name' | 'gender' | 'meet' | 'promise' | 'intention' | 'timeline' | 'seeking' | 'birthday' | 'place'
  | 'ages' | 'kids' | 'wantKids' | 'smoke' | 'drink' | 'genotype' | 'interests' | 'photo' | 'bio' | 'how' | 'done';

const DATING: StepId[] = ['goal', 'name', 'gender', 'meet', 'promise', 'intention', 'timeline', 'seeking', 'birthday', 'place', 'ages', 'kids', 'wantKids', 'smoke', 'drink', 'genotype', 'interests', 'photo', 'bio', 'how', 'done'];
const FRIENDS_ONLY: StepId[] = ['goal', 'name', 'meet', 'done'];

/** The setup in four parts, so people can see how far along they are. */
const CHAPTERS: { name: string; steps: StepId[] }[] = [
  { name: 'About you', steps: ['goal', 'name', 'gender', 'meet', 'promise'] },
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
  name: string;
  gender: Gender | null;
  seeking: Gender | null;
  consent: [boolean, boolean];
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
    goal: v.status === 'NOT_STARTED' ? null : 'me',
    name,
    gender: v.gender,
    seeking: v.seekingGender,
    consent: v.status === 'NOT_STARTED' ? [false, false] : [true, true],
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
 * The guided setup for someone new (ADR 0039): their goal first, then one question per screen,
 * with their companion (Obi or Phebe) alongside. Answers are saved as they go, so leaving and
 * coming back picks up where they stopped. The detailed editors in You stay as they are.
 */
export default function JourneyClassic() {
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
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = stepsFor(a?.goal ?? null, a?.intention ?? null, view?.matchingDetailsEnabled ?? true);
  const step = steps[Math.min(index, steps.length - 1)]!;
  const companion = companionFor(a?.gender);
  const buddy = mascotName(companion.name);
  const first = a?.name.trim().split(/\s+/)[0] || 'friend';
  const age = a?.dob ? ageFrom(a.dob) : null;

  const back = useCallback(() => {
    if (index === 0 || busy) return false;
    haptic.tap();
    setError(undefined);
    // Steps already saved stay saved; going back just lets you change them.
    setIndex((i) => Math.max(0, i - 1));
    return true;
  }, [index, busy]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back);
    return () => sub.remove();
  }, [back]);

  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((cur) => (cur ? { ...cur, [k]: v } : cur));
  const next = () => {
    haptic.tap();
    setError(undefined);
    setIndex((i) => Math.min(i + 1, steps.length - 1));
  };
  /** A single tap answers and moves on. */
  const pick = <K extends keyof Answers>(k: K, v: Answers[K], save?: (ans: Answers) => Promise<void>) => {
    set(k, v);
    haptic.tap();
    if (save && a) void submit(() => save({ ...a, [k]: v }));
    else setTimeout(next, 220);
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
      router.replace('/circles');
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

  // ─── Each screen: what the companion says, the one question, and the answer ───
  let say: string;
  let title: string;
  let hint: string | undefined;
  let body: ReactNode = null;
  let cta: { label: string; disabled?: boolean; onPress: () => void } | null = null;
  let skip: (() => void) | null = null;
  let mood: 'happy' | 'cheer' | 'calm' = 'happy';

  switch (step) {
    case 'goal':
      say = 'Hi! I help people find love through the friends who know them best.';
      title = 'What brings you to MyAlárinà?';
      body = (
        <Options>
          <Option icon="heart" title="Find someone for me" body="I’m single and ready to meet someone" on={a.goal === 'me'} onPress={() => pick('goal', 'me')} />
          <Option icon="people" title="Help my friends find love" body="I’m here as a matchmaker" on={a.goal === 'friends'} onPress={() => pick('goal', 'friends')} />
          <Option icon="sparkles" title="Both" body="Find someone, and play cupid for friends" on={a.goal === 'both'} onPress={() => pick('goal', 'both')} />
        </Options>
      );
      break;
    case 'name':
      say = a.goal === 'friends' ? 'A matchmaker! Your friends are lucky to have you.' : 'Love that. Let’s get you ready, it only takes a few minutes.';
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
        <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.md }}>
          <Mascot name={buddy} size={168} mood="cheer" />
          <Text variant="subheadline" color="secondaryLabel" align="center">
            {companion.meaning}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: space.sm }}>
            <Pledge icon="quote" text="A word for you each day, to keep your heart open." />
            <Pledge icon="bell" text="A gentle nudge when someone new shows up in a friend’s circle." />
            <Pledge icon="star" text={a.goal === 'friends' ? 'A cheer every time you bring a friend in.' : 'A cheer every time you make a move.'} />
          </View>
        </View>
      );
      cta = { label: 'Let’s Go', onPress: next };
      break;
    case 'promise':
      say = `Before we go on, here’s my promise to you, ${first}.`;
      title = 'Private by default';
      body = (
        <View style={{ gap: space.sm }}>
          <Pledge icon="eyeSlash" text="Nobody can search for you. There’s no public profile." />
          <Pledge icon="people" text="Only friends who know you, and singles who fit you, can see you." />
          <Pledge icon="lock" text="If you say no to someone, they’re never told." />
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
      say = 'Now, who’s catching your eye?';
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
      say = 'Just a broad area. Never your address.';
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
      say = age ? `${age}, a great age to meet someone.` : 'Let’s talk ages.';
      title = 'What ages feel right?';
      body = (
        <View style={{ gap: space.lg }}>
          {age ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {(Object.keys(AGE_LEANS) as AgeLean[]).map((k) => (
                <Chip key={k} label={AGE_LEANS[k]} on={lean === k} onPress={() => set('ages', leanRange(k, age))} />
              ))}
            </View>
          ) : null}
          <BigNumber value={`${a.ages[0]}–${a.ages[1]}`} caption="years old" size={64} />
          <RangeSlider min={18} max={70} low={a.ages[0]} high={a.ages[1]} onChange={(lo, hi) => set('ages', [lo, hi])} label="Age range" />
        </View>
      );
      cta = { label: 'Continue', onPress: () => void submit(() => preferences({ ageMin: a.ages[0], ageMax: a.ages[1], partnerStates: [], partnerAreas: [] })) };
      break;
    case 'kids':
      say = 'A few quick ones about life. Tap and go.';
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
      say = 'These start the best conversations.';
      title = 'What do you love doing?';
      hint = `Pick up to ${MAX_INTERESTS}.`;
      body = <TagCloud options={INTERESTS} values={a.interests} onChange={(v) => set('interests', v)} max={MAX_INTERESTS} />;
      cta = { label: 'Continue', disabled: !a.interests.length, onPress: () => void submit(() => preferences({ interests: a.interests })) };
      break;
    case 'photo':
      say = 'Everyone here has a real photo. Natural light and a real smile work best.';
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
      say = `Last one, ${first}! Pick as many as you like.`;
      title = 'How would you like to meet people?';
      body = (
        <Options>
          {WAYS.map((w) => (
            <Option
              key={w.key}
              icon={w.icon}
              title={w.title}
              body={w.body}
              multi
              on={a.ways.includes(w.key)}
              onPress={() => { haptic.tap(); set('ways', a.ways.includes(w.key) ? a.ways.filter((x) => x !== w.key) : [...a.ways, w.key]); }}
            />
          ))}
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
            });
          if (a.ways.includes('open')) confirmBeOpen(finish);
          else finish();
        },
      };
      break;
    case 'done':
    default:
      mood = 'cheer';
      say = '';
      title = a.goal === 'friends' ? `Welcome, ${first}!` : `You’re in, ${first}!`;
      body = (
        <View style={{ alignItems: 'center', gap: space.lg, paddingTop: space.lg }}>
          <Mascot name={buddy} size={180} mood="cheer" />
          <Text variant="body" align="center" color="secondaryLabel" style={{ maxWidth: 300 }}>
            {a.goal === 'friends'
              ? 'Add your friends, and bring the single ones into a circle. I’ll cheer you on.'
              : 'I’ll drop a word for you each day, and let you know when someone new shows up. Go say hello.'}
          </Text>
        </View>
      );
      cta = { label: 'Let’s Go', onPress: () => void finish() };
      break;
  }

  const showBack = index > 0 && step !== 'done';
  // Only the parts this person's path goes through.
  const parts = CHAPTERS.map((ch) => ({ name: ch.name, steps: steps.filter((x) => ch.steps.includes(x)) })).filter((ch) => ch.steps.length);
  const partIndex = Math.max(0, parts.findIndex((ch) => ch.steps.includes(step)));
  const counted = steps.filter((x) => x !== 'done');
  const done = step === 'done';

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.lg, gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Pressable
            onPress={back}
            disabled={!showBack}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, opacity: showBack ? 1 : 0, transform: [{ scale: pressed ? 0.92 : 1 }] })}
          >
            <Icon name="back" size={17} color={c.label} />
          </Pressable>
          <View style={{ flex: 1, gap: 7 }} accessibilityLabel={done ? 'All done' : `${parts[partIndex]?.name}. Question ${index + 1} of ${counted.length}`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text variant="footnote" weight="800">{done ? 'All done' : parts[partIndex]?.name}</Text>
              <Text variant="caption1" weight="700" color="secondaryLabel">{done ? '100%' : `${index + 1} of ${counted.length}`}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {parts.map((ch, i) => {
                const at = ch.steps.indexOf(step);
                const fill = done || i < partIndex ? 1 : i > partIndex ? 0 : (at + 1) / ch.steps.length;
                return <Segment key={ch.name} fill={fill} grow={ch.steps.length} />;
              })}
            </View>
          </View>
          <Pressable onPress={skip ?? undefined} disabled={!skip} hitSlop={12} accessibilityRole="button" style={{ minWidth: 40, alignItems: 'flex-end', opacity: skip ? 1 : 0 }}>
            <Text variant="subheadline" weight="700" color="secondaryLabel">Skip</Text>
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingBottom: space.xl, gap: space.xl }} showsVerticalScrollIndicator={false}>
          {say ? (
            <Animated.View entering={reduce ? undefined : FadeIn.duration(350)} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <Mascot name={buddy} size={64} mood={mood} />
              <View style={{ flex: 1, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: 22, borderBottomLeftRadius: 6, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.separator }}>
                <Text variant="subheadline" weight="500">{say}</Text>
              </View>
            </Animated.View>
          ) : null}
          <Animated.View entering={reduce ? undefined : FadeInRight.duration(380).easing(Easing.out(Easing.cubic))} style={{ gap: space.xs }}>
            <Text style={{ fontFamily: rounded, fontSize: 32, lineHeight: 37, fontWeight: '800', letterSpacing: -0.6 }} align={step === 'meet' || step === 'done' ? 'center' : undefined}>
              {title}
            </Text>
            {hint ? <Text variant="subheadline" color="secondaryLabel">{hint}</Text> : null}
          </Animated.View>
          <Animated.View entering={reduce ? undefined : FadeInRight.delay(70).duration(420).easing(Easing.out(Easing.cubic))}>{body}</Animated.View>
        </ScrollView>

        {cta || error ? (
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.md, gap: space.sm }}>
            {error ? <Text variant="footnote" weight="600" style={{ color: c.red }} align="center">{error}</Text> : null}
            {cta ? (
              <Pressable
                onPress={cta.onPress}
                disabled={cta.disabled || busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: cta.disabled || busy }}
                style={({ pressed }) => ({ height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: cta.disabled ? c.fillStrong : pressed ? c.tintPressed : c.tint, transform: [{ scale: pressed ? 0.98 : 1 }] })}
              >
                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text variant="headline" weight="700" style={{ color: cta.disabled ? c.tertiaryLabel : '#FFFFFF' }}>{cta.label}</Text>}
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>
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

/** One part of the progress bar; it fills smoothly in the app's coral. */
function Segment({ fill, grow }: { fill: number; grow: number }) {
  const c = useColors();
  const reduce = useReducedMotion();
  const w = useSharedValue(fill);
  useEffect(() => {
    w.set(reduce ? fill : withTiming(fill, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [fill, reduce, w]);
  const style = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }));
  return (
    <View style={{ flex: grow, height: 6, borderRadius: 3, backgroundColor: c.fillStrong, overflow: 'hidden' }}>
      <Animated.View style={[{ height: 6, borderRadius: 3, backgroundColor: c.tint }, style]} />
    </View>
  );
}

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
      <View style={{ width: 24, height: 24, borderRadius: multi ? 7 : 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.fillStrong, backgroundColor: on ? c.tint : 'transparent' }}>
        {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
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
        backgroundColor: on ? c.tint : c.surface,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text weight="800" style={{ fontFamily: rounded, fontSize: wide ? 17 : 24, color: on ? '#FFFFFF' : c.label }}>{label}</Text>
    </Pressable>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ height: 40, paddingHorizontal: space.lg, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? c.tint : c.surface }}>
      <Text variant="subheadline" weight="700" style={{ color: on ? '#FFFFFF' : c.label }}>{label}</Text>
    </Pressable>
  );
}

function Check({ on, onPress, text }: { on: boolean; onPress: () => void; text: string }) {
  const c = useColors();
  return (
    <Pressable onPress={() => { haptic.tap(); onPress(); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: space.xs }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: c.tertiaryLabel, backgroundColor: on ? c.tint : 'transparent' }}>
        {on ? <Icon name="check" size={12} color="#FFFFFF" /> : null}
      </View>
      <Text variant="subheadline" style={{ flex: 1 }}>{text}</Text>
    </Pressable>
  );
}

function Pledge({ icon, text }: { icon: IconName; text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface }}>
      <Icon name={icon} size={20} color={c.tint} />
      <Text variant="subheadline" weight="500" style={{ flex: 1 }}>{text}</Text>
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
      style={{ minHeight: multiline ? 120 : 60, paddingHorizontal: space.lg, paddingVertical: multiline ? space.md : 0, borderRadius: 20, backgroundColor: c.surface, color: c.label, fontSize: multiline ? 17 : 22, fontWeight: multiline ? '400' : '700', textAlignVertical: multiline ? 'top' : 'center' }}
    />
  );
}

