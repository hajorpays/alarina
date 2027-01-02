import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import * as WebBrowser from 'expo-web-browser';
import { ActivityIndicator, View } from 'react-native';
import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  CLIENT_HEADER_VALUE_NATIVE,
  DRINKING,
  HOSTED_PROFILE_DAYS,
  NIGERIAN_STATES,
  SEEKING_LABELS,
  SMOKING,
  type Drinking,
  type Gender,
  type NigerianState,
  type RelationshipIntention,
  type SetUpView,
  type ShowMyProfile,
  type ShowMyProfileResult,
  type Smoking,
  type WantsChildren,
} from '@alarina/shared';
import { AgeRange, Check } from '@/features/journey-steps';
import { ageFrom, BirthdayPicker } from '@/features/onboarding-steps';
import { Quiet, Stage, useDissolve } from '@/features/scene';
import { around, Chips, HOPES, KIDS, Part, WANT } from '@/features/setup-quick';
import { api, errorMessage, IS_WEB } from '@/lib/api';
import { API_URL, WEB_URL } from '@/lib/config';
import { useSession } from '@/lib/session';
import { radius, space } from '@/theme/tokens';
import { useColors } from '@/theme/use-theme';
import { SelectField } from '@/ui/onboard';
import { Button, haptic, Text } from '@/ui/primitives';

/**
 * Where a friend answers the profile someone set up for them (ADR 0055). No account needed: the
 * link in their email is the proof. Nothing is shown to anyone before they agree at the end, and
 * "No thanks" deletes their photo, name and email at once.
 */
type Page = 'intro' | 'you' | 'hopes' | 'life' | 'agree' | 'shown' | 'no' | 'deleted' | 'ended' | 'account';
const ASKED: Page[] = ['you', 'hopes', 'life', 'agree'];

interface Answers {
  gender: Gender | null;
  dob: string | null;
  state: NigerianState | null;
  intention: RelationshipIntention | null;
  ages: [number, number];
  agesSet: boolean;
  kids: 'YES' | 'NO' | null;
  wantKids: WantsChildren | null;
  smoke: Smoking | null;
  drink: Drinking | null;
  /** Single and 18+; the terms; being shown. Each ticked by them, never for them. */
  ticks: [boolean, boolean, boolean];
}

/** The photo, asked for with the token in the body so it never sits in an address. */
async function photoOf(token: string): Promise<string | null> {
  const res = await fetch(`${API_URL}/api/v1/set-ups/photo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', [CLIENT_HEADER]: IS_WEB ? CLIENT_HEADER_VALUE : CLIENT_HEADER_VALUE_NATIVE },
    body: JSON.stringify({ token }),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  return new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => done(null);
    r.readAsDataURL(blob);
  });
}

export default function FriendSetUp({ token }: { token: string }) {
  const c = useColors();
  const { status } = useSession();
  const [view, setView] = useState<SetUpView>();
  const [photo, setPhoto] = useState<string | null>(null);
  const [page, setPage] = useState<Page>('intro');
  const [noMore, setNoMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [loadError, setLoadError] = useState<string>();
  const [a, setA] = useState<Answers>({
    gender: null, dob: null, state: null, intention: null, ages: [25, 38], agesSet: false, kids: null, wantKids: null, smoke: null, drink: null, ticks: [false, false, false],
  });

  useEffect(() => {
    api<SetUpView>('/set-ups/view', { method: 'POST', body: { token } })
      .then((v) => {
        setView(v);
        setA((x) => ({ ...x, state: x.state ?? v.circleState }));
        setPage(v.status === 'SHOWN' ? 'shown' : v.status === 'CLOSED' ? 'ended' : 'intro');
        if (v.status !== 'CLOSED') void photoOf(token).then(setPhoto).catch(() => undefined);
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
  }, [token]);

  const { shown, veil } = useDissolve<Page>(page);

  if (!view) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, backgroundColor: c.background, padding: space.xl }}>
        {loadError ? (
          <>
            <Text align="center" color="secondaryLabel">{loadError}</Text>
            <Button title="Go to MyAlárinà" onPress={() => router.replace('/')} />
          </>
        ) : (
          <ActivityIndicator color={c.label} />
        )}
      </View>
    );
  }

  const who = view.coordinatorName;
  const set = (patch: Partial<Answers>) => setA((x) => ({ ...x, ...patch }));
  const tap = (patch: Partial<Answers>) => {
    haptic.tap();
    set(patch);
  };
  const go = (to: Page) => {
    haptic.tap();
    setError(undefined);
    setPage(to);
  };
  const tick = (i: 0 | 1 | 2) => set({ ticks: a.ticks.map((x, j) => (j === i ? !x : x)) as Answers['ticks'] });
  const signUp = () => router.replace((status === 'signedIn' || status === 'locked' ? '/' : '/sign-in?from=create') as Href);
  const until = view.shownUntil ? new Date(view.shownUntil).toLocaleDateString('en-NG', { day: 'numeric', month: 'long' }) : null;

  async function run(work: () => Promise<Page>) {
    setBusy(true);
    setError(undefined);
    try {
      const to = await work();
      haptic.success();
      setPage(to);
    } catch (e) {
      setError(errorMessage(e));
      haptic.warning();
    } finally {
      setBusy(false);
    }
  }

  const sayYes = () =>
    run(async () => {
      const body: ShowMyProfile = {
        token,
        confirmAdultAndSingle: true,
        acceptTerms: true,
        gender: a.gender!,
        dateOfBirth: a.dob!,
        state: a.state!,
        intention: a.intention!,
        ageMin: a.ages[0],
        ageMax: a.ages[1],
        hasChildren: a.kids === 'YES',
        wantsChildren: a.wantKids!,
        smoking: a.smoke!,
        drinking: a.drink!,
      };
      const r = await api<ShowMyProfileResult>('/set-ups/show', { method: 'POST', body });
      if (r.outcome === 'OPEN_APP') return 'account';
      setView((v) => (v ? { ...v, status: 'SHOWN', shownUntil: r.shownUntil } : v));
      return 'shown';
    });

  const sayNo = () =>
    run(async () => {
      await api('/set-ups/hide', { method: 'POST', body: { token, doNotContactAgain: noMore } });
      setPhoto(null);
      return 'deleted';
    });

  const card = (line: string, small = false) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      {photo ? (
        <Image source={{ uri: photo }} contentFit="cover" accessibilityLabel={`The photo ${who} chose`} style={{ width: small ? 58 : 96, height: small ? 72 : 120, borderRadius: radius.card - 2, backgroundColor: c.fill }} />
      ) : (
        <View style={{ width: small ? 58 : 96, height: small ? 72 : 120, borderRadius: radius.card - 2, backgroundColor: c.fill }} />
      )}
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="title3" weight="700">{view.firstName}</Text>
        <Text variant="subheadline" color="secondaryLabel">{line}</Text>
      </View>
    </View>
  );

  const screen = (): { title: string; sub?: string; body?: ReactNode; ticks?: ReactNode; button: string; go: () => void; off?: boolean; quiet?: { title: string; go: () => void }[] } => {
    switch (shown) {
      case 'intro':
        return {
          title: `${who} set up a profile for you.`,
          sub: 'Nobody sees it unless you say yes.',
          body: card(view.message ? `“${view.message}”` : `For ${view.circleName}`),
          button: 'Continue',
          go: () => go('you'),
          quiet: [{ title: 'No Thanks', go: () => go('no') }],
        };
      case 'you':
        return {
          title: 'First, you.',
          sub: 'Four short pages. You say yes at the end.',
          body: (
            <>
              <Part label="I am">
                <Chips options={{ WOMAN: SEEKING_LABELS.WOMAN, MAN: SEEKING_LABELS.MAN }} value={a.gender} onPick={(gender) => tap({ gender })} />
              </Part>
              <Part label="Your birthday" note="18+. Only your age shows">
                <BirthdayPicker bare value={a.dob} onChange={(dob) => set({ dob, ...(a.agesSet ? {} : { ages: around(ageFrom(dob)) }) })} />
              </Part>
              <Part label="Where you live" note="Never your address">
                <SelectField label="State" options={NIGERIAN_STATES} value={a.state} onChange={(state) => set({ state })} searchable />
              </Part>
            </>
          ),
          button: 'Continue',
          off: !a.gender || !a.dob || !a.state,
          go: () => go('hopes'),
        };
      case 'hopes':
        return {
          title: 'Who you’d like to meet.',
          body: (
            <>
              <Part label="Hoping for"><Chips options={HOPES} value={a.intention} onPick={(intention) => tap({ intention })} /></Part>
              <Part label="Their age"><AgeRange low={a.ages[0]} high={a.ages[1]} plain onChange={(lo, hi) => set({ ages: [lo, hi], agesSet: true })} /></Part>
            </>
          ),
          button: 'Continue',
          off: !a.intention,
          go: () => go('life'),
        };
      case 'life':
        return {
          title: 'One tap each.',
          sub: 'So you only meet people who want the same life.',
          body: (
            <>
              <Part label="Do you have children?"><Chips options={KIDS} value={a.kids} onPick={(kids) => tap({ kids })} /></Part>
              <Part label="Want children someday?"><Chips options={WANT} value={a.wantKids} onPick={(wantKids) => tap({ wantKids })} /></Part>
              <Part label="Do you smoke?"><Chips options={SMOKING} value={a.smoke} onPick={(smoke) => tap({ smoke })} /></Part>
              <Part label="Do you drink?"><Chips options={DRINKING} value={a.drink} onPick={(drink) => tap({ drink })} /></Part>
            </>
          ),
          button: 'Continue',
          off: !a.kids || !a.wantKids || !a.smoke || !a.drink,
          go: () => go('agree'),
        };
      case 'agree':
        return {
          title: 'Your yes is what counts.',
          sub: `Only members of ${view.circleName} will see you, for ${HOSTED_PROFILE_DAYS} days. Hide it anytime.`,
          body: (
            <>
              {card([a.dob ? String(ageFrom(a.dob)) : null, a.state ? NIGERIAN_STATES[a.state] : null, a.intention ? HOPES[a.intention] : null].filter(Boolean).join(' · '), true)}
              <View style={{ alignItems: 'flex-start' }}>
                <Quiet title="Read the Terms and Privacy Notice" onPress={() => void WebBrowser.openBrowserAsync(`${WEB_URL}/legal`)} />
              </View>
            </>
          ),
          ticks: (
            <>
              <Check on={a.ticks[0]} onPress={() => tick(0)} text="I’m single and 18 or older." />
              <Check on={a.ticks[1]} onPress={() => tick(1)} text="I agree to the Terms and Privacy Notice." />
              <Check on={a.ticks[2]} onPress={() => tick(2)} text={`Show my photo and details in ${who}’s circle, and use my answers to decide who I could meet.`} />
            </>
          ),
          button: 'Yes, Show Me',
          off: a.ticks.includes(false),
          go: () => void sayYes(),
          quiet: [{ title: 'No Thanks', go: () => go('no') }],
        };
      case 'shown':
        return {
          title: view.interested ? `${view.interested} interested in you.` : 'You’re in.',
          sub: `Only members of ${view.circleName} can see you${until ? `, until ${until}` : ''}. ${view.interested ? 'Create your account with this email to see who.' : 'We’ll email you when someone’s interested.'}`,
          button: 'Create My Account',
          go: signUp,
          quiet: [{ title: 'Hide My Profile', go: () => go('no') }],
        };
      case 'no':
        return {
          title: view.status === 'SHOWN' ? 'Hide your profile?' : 'No thanks?',
          sub: `We delete your photo, name and email right away.${view.status === 'SHOWN' ? '' : ` ${who} isn’t told.`}`,
          body: <Check on={noMore} onPress={() => setNoMore(!noMore)} text="Don’t email me about MyAlárinà again." />,
          button: 'Delete My Details',
          go: () => void sayNo(),
        };
      case 'deleted':
        return { title: 'Done. Your details are deleted.', sub: 'Nothing is shown to anyone. You can close this page.', button: 'See What MyAlárinà Is', go: () => router.replace('/') };
      case 'account':
        return { title: 'You already have an account.', sub: `Nothing was shown here. ${who}’s invite is waiting for you inside.`, button: 'Open MyAlárinà', go: () => router.replace('/') };
      default:
        return { title: 'This link has ended.', sub: 'If you joined MyAlárinà, everything is in your account.', button: 'Go to MyAlárinà', go: () => router.replace('/') };
    }
  };
  const s = screen();
  const at = ASKED.indexOf(page);
  const back: Page | null = page === 'no' ? (view.status === 'SHOWN' ? 'shown' : 'intro') : at > 0 ? ASKED[at - 1]! : at === 0 ? 'intro' : null;

  return (
    <Stage
      k={shown}
      veil={veil}
      title={s.title}
      sub={s.sub}
      locked={busy || shown !== page}
      bars={at >= 0 ? ASKED.map((_, i) => (i < at ? 1 : 0)) : undefined}
      barsLabel={at >= 0 ? `Page ${at + 1} of ${ASKED.length}` : undefined}
      onBack={back ? () => go(back) : undefined}
      footer={
        <>
          {s.ticks ? <View style={{ paddingBottom: 4 }}>{s.ticks}</View> : null}
          {error ? <Text variant="footnote" weight="600" align="center" style={{ color: c.red }} accessibilityLiveRegion="assertive">{error}</Text> : null}
          <Button title={s.button} busy={busy} disabled={s.off} onPress={s.go} />
          {s.quiet?.map((q) => <View key={q.title} style={{ alignItems: 'center' }}><Quiet title={q.title} onPress={q.go} disabled={busy} /></View>)}
        </>
      }
    >
      {s.body}
    </Stage>
  );
}
