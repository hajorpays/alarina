import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
import type { ContactChannels } from '@alarina/shared';
import { factsFor, goalFor, planFor, questionsFor, replyFor, saveAnswers, stepsFor, type Answers, type Question } from '@/features/start-flow';
import { BEAT_MS, HowItGoes, type Beat } from '@/features/start-ending';
import { api } from '@/lib/api';
import { Answer, MoveOn, Rise, Stage, useDissolve, WhiteButton } from '@/features/scene';
import { Button, haptic } from '@/ui/primitives';

/**
 * Before sign-up (ADR 0082): your goal, a few questions, each answered back, then the ending:
 * how it goes for you, playing by itself. Type and a sheet for the questions, no pictures. Tapping an answer moves on; a page that only says something has a button.
 * Answers stay on this phone.
 */
type Stop = 'hello' | 'ending' | `ask:${string}` | `reply:${string}`;

export default function Start() {
  const [at, setAt] = useState<Stop>('hello');
  const [answers, setAnswers] = useState<Answers>({});
  const [picked, setPicked] = useState<string[]>([]);
  /** The question whose one answer was just tapped. */
  const [tapped, setTapped] = useState<string | null>(null);
  const { shown, veil } = useDissolve<Stop>(at);
  // Plus is only mentioned while it's really on offer (ADR 0065).
  const [plus, setPlus] = useState(false);
  useEffect(() => {
    api<ContactChannels>('/auth/channels')
      .then((ch) => setPlus(!!ch.plus))
      .catch(() => undefined);
  }, []);
  const [beat, setBeat] = useState<Beat>(0);

  const list = questionsFor(answers);
  const find = (s: Stop) => list.findIndex((q) => s === `ask:${q.key}` || s === `reply:${q.key}`);
  const index = find(at);
  const friend = answers.for?.[0] === 'friend';
  const q = list[find(shown)];
  const replying = at.startsWith('reply:');

  function ask(i: number) {
    const next = list[i];
    if (!next) return;
    setPicked(answers[next.key] ?? []);
    setAt(`ask:${next.key}`);
  }
  function onward() {
    haptic.tap();
    if (index + 1 < list.length) ask(index + 1);
    else {
      setBeat(0);
      setAt('ending');
    }
  }
  function answer(to: Question, keys: string[]) {
    setTapped(null);
    if (!keys.length) return;
    haptic.impact();
    setAnswers((a) => ({ ...a, [to.key]: keys }));
    setAt(`reply:${to.key}`);
  }
  function tap(to: Question, key: string) {
    if (at !== shown) return; // Already on its way.
    haptic.tap();
    if (!to.multi) {
      setPicked([key]);
      setTapped(to.key);
      return;
    }
    const max = to.multi;
    setPicked((cur) => {
      if (cur.includes(key)) return cur.filter((x) => x !== key);
      if (key === 'none') return ['none'];
      const without = cur.filter((x) => x !== 'none');
      return without.length >= max ? without : [...without, key];
    });
  }

  /** One step back; false when there's nothing before this. */
  const back = () => {
    setTapped(null);
    if (at === 'hello') return false;
    if (index < 0) ask(list.length - 1);
    else if (replying) ask(index);
    else if (index > 0) ask(index - 1);
    else setAt('hello');
    return true;
  };
  const backRef = useRef(back);
  useEffect(() => {
    backRef.current = back;
  });
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => backRef.current());
    return () => sub.remove();
  }, []);

  async function finish() {
    await saveAnswers(answers);
    // Pushed, so Back returns to the plan with everything still picked.
    router.push('/sign-in?from=create' as Href);
  }

  const goal = goalFor(answers);
  const view = (): { over?: string; title: string; sub?: string; art?: (w: number, h: number) => React.ReactNode; body?: React.ReactNode; foot?: React.ReactNode } => {
    if (shown === 'hello')
      return {
        title: 'Love finds you through your people.',
        sub: 'Tell us where you want to be. We’ll show you the way there.',
        foot: (
          <>
            <Button title="Let’s Go" onPress={() => ask(0)} />
            <WhiteButton title="I Have an Account" onPress={() => router.push('/sign-in?from=have' as Href)} />
          </>
        ),
      };
    if (shown === 'ending') {
      const steps = stepsFor(answers);
      return {
        over: goal ?? undefined,
        title: steps[beat] ?? '',
        art: (w, h) => <HowItGoes beat={beat} onBeat={setBeat} friend={friend} facts={factsFor(answers, plus)} plan={planFor(answers, plus)} steps={steps} w={w} h={h} />,
        foot: <Button title="Create My Account" onPress={() => void finish()} />,
      };
    }
    if (!q) return { title: '' };
    if (shown.startsWith('reply:')) {
      return { over: q.key === 'looking' || q.key === 'story' ? undefined : (goal ?? undefined), title: replyFor(q, answers[q.key] ?? [], plus), foot: <Button title="Continue" onPress={onward} /> };
    }
    const chips = q.choices.length > 4;
    const on = at === shown ? picked : (answers[q.key] ?? []);
    const rule = !q.multi ? null : q.multi >= q.choices.length ? 'Pick Any' : `Pick Up to ${q.multi}`;
    return {
      over: q.key === 'for' || q.key === 'looking' || q.key === 'story' ? undefined : (goal ?? undefined),
      title: q.title,
      sub: q.hint,
      body: (
        <View style={{ flexDirection: chips ? 'row' : 'column', flexWrap: chips ? 'wrap' : 'nowrap', gap: 8 }} accessibilityRole={q.multi ? undefined : 'radiogroup'}>
          {q.choices.map((ch, i) => (
            <Rise key={ch.key} i={i}>
              <Answer ch={ch} chip={chips} multi={!!q.multi} on={on.includes(ch.key)} onPress={() => tap(q, ch.key)} />
            </Rise>
          ))}
        </View>
      ),
      foot: rule ? <Button title={on.length ? 'Continue' : rule} disabled={!on.length} onPress={() => answer(q, picked)} /> : null,
    };
  };
  const v = view();
  const ending = shown === 'ending';
  const bars = at === 'hello' ? undefined : ending ? [0, 1, 2, 3].map((i) => (i <= beat ? 1 : 0)) : list.map((_, i) => (index < 0 || i < index || (i === index && replying) ? 1 : 0));

  return (
    <View style={{ flex: 1 }}>
      <Stage
        k={ending ? `ending${beat}` : shown}
        artKey={shown}
        veil={veil}
        over={v.over}
        title={v.title}
        sub={v.sub}
        art={v.art}
        footer={v.foot}
        bars={bars}
        playing={ending ? { i: beat, ms: BEAT_MS } : undefined}
        barsLabel={index >= 0 ? `Question ${index + 1} of ${list.length}` : undefined}
        onBack={() => {
          haptic.tap();
          if (back()) return;
          if (router.canGoBack()) router.back();
          else router.replace('/sign-in');
        }}
      >
        {v.body}
      </Stage>
      {q && tapped === q.key && at === shown ? <MoveOn go={() => answer(q, picked)} /> : null}
    </View>
  );
}
