'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  HOSTED_PROFILE_DAYS,
  INTENTION_LABELS,
  NIGERIAN_STATES,
  STATE_KEYS,
  type NigerianState,
  type RelationshipIntention,
  type SetUpView,
  type ShowMyProfile,
  type ShowMyProfileResult,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui';

type Answers = Omit<ShowMyProfile, 'token' | 'confirmAdultAndSingle' | 'acceptTerms'>;
type Screen = 'intro' | 'quiz' | 'shown' | 'self' | 'no' | 'closed' | 'open-app';

const STORES = [
  { label: 'App Store', href: process.env.NEXT_PUBLIC_APP_STORE_URL },
  { label: 'Google Play', href: process.env.NEXT_PUBLIC_PLAY_STORE_URL },
];

const QUESTIONS = ['about', 'gender', 'birthday', 'place', 'intention', 'ages', 'children', 'habits', 'review'] as const;
type Question = (typeof QUESTIONS)[number];

export function SetUpFlow({ token }: { token: string }) {
  const [view, setView] = useState<SetUpView>();
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<string>();
  const [screen, setScreen] = useState<Screen>('intro');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shownUntil, setShownUntil] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const [single, setSingle] = useState(false);
  const [agree, setAgree] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const [a, setA] = useState<Partial<Answers>>({});

  useEffect(() => {
    api<SetUpView>('/set-ups/view', { method: 'POST', body: { token } })
      .then((v) => {
        setView(v);
        setShownUntil(v.shownUntil);
        setA((x) => ({ ...x, state: x.state ?? v.circleState ?? undefined }));
        if (v.status === 'SHOWN') setScreen('shown');
        if (v.status === 'CLOSED') setScreen('closed');
      })
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'Something went wrong.'));
    // The photo is fetched with the token in the body, never in a URL.
    let url: string | undefined;
    fetch('/api/v1/set-ups/photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b) setPhoto((url = URL.createObjectURL(b)));
      })
      .catch(() => undefined);
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [token]);

  const age = useMemo(() => (a.dateOfBirth ? ageOf(a.dateOfBirth) : null), [a.dateOfBirth]);

  if (error) return <Notice title="This link isn’t available" body={error} />;
  if (!view) return <Skeleton />;

  const who = view.coordinatorName;
  const q: Question = QUESTIONS[step]!;
  const set = (patch: Partial<Answers>) => setA((x) => ({ ...x, ...patch }));
  const next = () => setStep((s) => Math.min(s + 1, QUESTIONS.length - 1));
  const back = () => (step === 0 ? setScreen('intro') : setStep((s) => s - 1));

  async function show() {
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<ShowMyProfileResult>('/set-ups/show', {
        method: 'POST',
        body: { token, confirmAdultAndSingle: true, acceptTerms: true, ...a },
      });
      if (res.outcome === 'OPEN_APP') setScreen('open-app');
      else {
        setShownUntil(res.shownUntil);
        setScreen('shown');
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function hide() {
    setBusy(true);
    try {
      await api('/set-ups/hide', { method: 'POST', body: { token, doNotContactAgain: noMore } });
      setScreen('closed');
      setView((v) => (v ? { ...v, status: 'CLOSED', interested: 0 } : v));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  // ─── Screens ──────────────────────────────────────────────────────────────

  if (screen === 'closed') {
    return (
      <Notice
        title={view.status === 'CLOSED' && !noMore ? 'All done' : 'Done. Nothing is shown.'}
        body={noMore ? 'We won’t email you about MyAlárinà again.' : 'This link has ended. If you joined MyAlárinà, everything is in the app.'}
      />
    );
  }

  if (screen === 'open-app') {
    return (
      <Panel>
        <Kicker>Good news</Kicker>
        <Title>You’re already on MyAlárinà</Title>
        <Lead>Open the app: {who}’s invite to {view.circleName} is waiting for you there. Nothing was shown here.</Lead>
        <Stores />
      </Panel>
    );
  }

  if (screen === 'shown') {
    return (
      <Panel>
        <Hero photo={photo} name={view.firstName} badge="Shown" />
        <Title>You’re in {view.circleName}</Title>
        <Lead>
          Only members of {who}’s circle can see you{shownUntil ? `, until ${new Date(shownUntil).toLocaleDateString('en-NG', { day: 'numeric', month: 'long' })}` : ''}.
        </Lead>
        {view.interested > 0 ? (
          <div className="flex items-center gap-3 rounded-2xl bg-clay/8 px-4 py-3">
            <span className="grid size-10 place-items-center rounded-full bg-clay text-headline font-bold text-white">{view.interested}</span>
            <p className="text-subheadline text-ink">
              {view.interested === 1 ? 'person is' : 'people are'} interested. Get the app and sign in with this email to see who.
            </p>
          </div>
        ) : (
          <p className="text-subheadline text-ink-soft">We’ll email you when someone is interested — at most once a day, never saying who.</p>
        )}
        <Stores />
        <HideBlock busy={busy} noMore={noMore} setNoMore={setNoMore} onHide={() => void hide()} label="Hide my profile" />
      </Panel>
    );
  }

  if (screen === 'self') {
    return (
      <Panel>
        <BackLink onClick={() => setScreen('intro')} />
        <Kicker>Your way</Kicker>
        <Title>Set it up in the app</Title>
        <ol className="flex flex-col gap-3">
          {['Get MyAlárinà on your phone.', 'Sign up with the email this came to.', `Say yes to ${who}’s invite — your answers, your photo.`].map((s, i) => (
            <li key={s} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-footnote font-bold text-white">{i + 1}</span>
              <span className="text-subheadline text-ink">{s}</span>
            </li>
          ))}
        </ol>
        <Stores />
        <p className="text-footnote text-ink-soft">Nothing is shown until you say yes in the app.</p>
      </Panel>
    );
  }

  if (screen === 'no') {
    return (
      <Panel>
        <BackLink onClick={() => setScreen('intro')} />
        <Title>No thanks?</Title>
        <Lead>The profile {who} set up is deleted and nothing is shown. {who} isn’t told.</Lead>
        <HideBlock busy={busy} noMore={noMore} setNoMore={setNoMore} onHide={() => void hide()} label="Yes, delete it" open />
      </Panel>
    );
  }

  if (screen === 'intro') {
    return (
      <Panel>
        <Hero photo={photo} name={view.firstName} />
        <Kicker>Set up by {who}</Kicker>
        <Title>{who} set up a profile for you</Title>
        {view.message ? <blockquote className="rounded-2xl bg-sand/70 px-4 py-3 text-subheadline italic text-ink">“{view.message}”</blockquote> : null}
        <Lead>
          For {view.circleName}. Nothing is shown to anyone unless you say yes.
        </Lead>
        <div className="flex flex-col gap-3">
          <Button onClick={() => setScreen('quiz')}>Show me in {who}’s circle</Button>
          <Button variant="secondary" onClick={() => setScreen('self')}>
            I’ll set up the app myself
          </Button>
          <button type="button" onClick={() => setScreen('no')} className="mx-auto py-2 text-subheadline font-medium text-ink-soft underline-offset-4 hover:underline">
            No thanks
          </button>
        </div>
        <p className="text-center text-footnote text-ink-soft">No account or password needed. {who} isn’t told what you choose.</p>
      </Panel>
    );
  }

  // ─── The questions, one per screen ────────────────────────────────────────

  const ready: Record<Question, boolean> = {
    about: adult && single,
    gender: !!a.gender,
    birthday: !!a.dateOfBirth && age !== null && age >= 18 && age <= 100,
    place: !!a.state,
    intention: !!a.intention,
    ages: !!a.ageMin && !!a.ageMax && a.ageMin <= a.ageMax,
    children: a.hasChildren !== undefined && !!a.wantsChildren,
    habits: !!a.smoking && !!a.drinking,
    review: agree,
  };

  return (
    <Panel>
      <div className="flex items-center gap-3">
        <button type="button" onClick={back} aria-label="Back" className="grid size-9 place-items-center rounded-full bg-white ring-1 ring-line active:scale-95">
          <span aria-hidden="true">←</span>
        </button>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={1} aria-valuemax={QUESTIONS.length} aria-valuenow={step + 1}>
          <div className="h-full rounded-full bg-clay transition-[width] duration-500 ease-[var(--ease-spring)]" style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
        </div>
      </div>

      <div key={q} className="flex animate-[rise_.35s_ease-out] flex-col gap-5">
        {q === 'about' ? (
          <>
            <Title>First, two quick things</Title>
            <Toggle on={adult} onChange={setAdult} label="I’m 18 or older" />
            <Toggle on={single} onChange={setSingle} label="I’m single" hint="MyAlárinà circles are only for singles." />
          </>
        ) : null}

        {q === 'gender' ? (
          <>
            <Title>I’m…</Title>
            <Choices value={a.gender} onPick={(gender) => { set({ gender }); next(); }} options={[{ key: 'WOMAN', label: 'A woman' }, { key: 'MAN', label: 'A man' }]} />
          </>
        ) : null}

        {q === 'birthday' ? (
          <>
            <Title>When’s your birthday?</Title>
            <input
              type="date"
              value={a.dateOfBirth ?? ''}
              max={maxBirthday()}
              onChange={(e) => {
                const dateOfBirth = e.target.value;
                const ag = dateOfBirth ? ageOf(dateOfBirth) : null;
                set({ dateOfBirth, ...(ag && !a.ageMin ? { ageMin: Math.max(18, ag - 5), ageMax: Math.min(80, ag + 10) } : {}) });
              }}
              className="h-14 w-full rounded-2xl bg-white px-4 text-title3 text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-clay"
            />
            <p className="text-footnote text-ink-soft">{age !== null && age < 18 ? 'MyAlárinà is for adults aged 18 and over.' : 'Members see your age, never your birthday.'}</p>
          </>
        ) : null}

        {q === 'place' ? (
          <>
            <Title>Where do you live?</Title>
            <select
              value={a.state ?? ''}
              onChange={(e) => set({ state: e.target.value as NigerianState })}
              className="h-14 w-full appearance-none rounded-2xl bg-white px-4 text-headline text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-clay"
            >
              <option value="" disabled>
                Choose a state
              </option>
              {STATE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {NIGERIAN_STATES[k]}
                </option>
              ))}
            </select>
          </>
        ) : null}

        {q === 'intention' ? (
          <>
            <Title>What are you looking for?</Title>
            <Choices
              value={a.intention}
              onPick={(intention) => { set({ intention }); next(); }}
              options={(Object.keys(INTENTION_LABELS) as RelationshipIntention[]).map((k) => ({ key: k, label: INTENTION_LABELS[k] }))}
            />
          </>
        ) : null}

        {q === 'ages' ? (
          <>
            <Title>Ages you’d like to meet</Title>
            <div className="flex items-center gap-3">
              <Stepper value={a.ageMin ?? 25} onChange={(ageMin) => set({ ageMin, ageMax: Math.max(ageMin, a.ageMax ?? ageMin) })} />
              <span className="text-headline text-ink-soft">to</span>
              <Stepper value={a.ageMax ?? 40} onChange={(ageMax) => set({ ageMax, ageMin: Math.min(ageMax, a.ageMin ?? ageMax) })} />
            </div>
          </>
        ) : null}

        {q === 'children' ? (
          <>
            <Title>Children</Title>
            <Group label="Do you have children?">
              <Choices compact value={a.hasChildren === undefined ? undefined : a.hasChildren ? 'Y' : 'N'} onPick={(v) => set({ hasChildren: v === 'Y' })} options={[{ key: 'Y', label: 'Yes' }, { key: 'N', label: 'No' }]} />
            </Group>
            <Group label="Would you like children?">
              <Choices compact value={a.wantsChildren} onPick={(wantsChildren) => set({ wantsChildren })} options={[{ key: 'YES', label: 'Yes' }, { key: 'NO', label: 'No' }, { key: 'UNSURE', label: 'Not sure' }]} />
            </Group>
          </>
        ) : null}

        {q === 'habits' ? (
          <>
            <Title>A little about you</Title>
            <Group label="Do you smoke?">
              <Choices compact value={a.smoking} onPick={(smoking) => set({ smoking })} options={[{ key: 'NEVER', label: 'Never' }, { key: 'SOMETIMES', label: 'Sometimes' }, { key: 'REGULARLY', label: 'Often' }]} />
            </Group>
            <Group label="Do you drink?">
              <Choices compact value={a.drinking} onPick={(drinking) => set({ drinking })} options={[{ key: 'NEVER', label: 'Never' }, { key: 'SOCIALLY', label: 'Socially' }, { key: 'REGULARLY', label: 'Often' }]} />
            </Group>
          </>
        ) : null}

        {q === 'review' ? (
          <>
            <Title>Here’s what members will see</Title>
            <div className="flex items-center gap-4 rounded-3xl bg-white p-3 ring-1 ring-line">
              <div className="size-20 shrink-0 overflow-hidden rounded-2xl bg-sand">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" className="size-full object-cover" />
                ) : null}
              </div>
              <div className="min-w-0">
                <p className="text-title3 font-semibold text-ink">
                  {view.firstName}
                  {age ? <span className="font-normal text-ink-soft">, {age}</span> : null}
                </p>
                <p className="truncate text-subheadline text-ink-soft">{a.state ? NIGERIAN_STATES[a.state] : ''}</p>
                <p className="truncate text-subheadline text-ink-soft">{a.intention ? INTENTION_LABELS[a.intention] : ''}</p>
              </div>
            </div>
            <ul className="flex flex-col gap-2 text-subheadline text-ink-soft">
              <li>• Only members of {view.circleName} — never visitors, never public.</li>
              <li>• For {HOSTED_PROFILE_DAYS} days, unless you join. Hide it any time from our emails.</li>
              <li>• Nobody can message you until you join and say yes.</li>
            </ul>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 accent-[var(--color-clay)]" />
              <span className="text-subheadline text-ink">
                I agree to the{' '}
                <Link href="/legal" className="font-semibold text-clay underline-offset-4 hover:underline" target="_blank">
                  terms and privacy notice
                </Link>{' '}
                and to my photo and these details being shown in {who}’s circle.
              </span>
            </label>
            {error ? <p role="alert" className="text-subheadline text-danger">{error}</p> : null}
          </>
        ) : null}
      </div>

      {q === 'gender' || q === 'intention' ? null : q === 'review' ? (
        <Button onClick={() => void show()} disabled={!ready.review} busy={busy}>
          Show my profile
        </Button>
      ) : (
        <Button onClick={next} disabled={!ready[q]}>
          Continue
        </Button>
      )}
    </Panel>
  );
}

// ─── Small pieces ───────────────────────────────────────────────────────────

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex animate-[rise_.4s_ease-out] flex-col gap-5 rounded-[32px] bg-ivory p-5 sm:bg-white sm:p-8 sm:shadow-[0_30px_80px_-40px_rgb(20_33_61/0.35)] sm:ring-1 sm:ring-line">{children}</div>;
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-clay">{children}</p>;
}

function Title({ children }: { children: ReactNode }) {
  return <h1 className="font-title text-[2rem] leading-[1.1] tracking-tight text-ink">{children}</h1>;
}

function Lead({ children }: { children: ReactNode }) {
  return <p className="text-body leading-relaxed text-ink-soft">{children}</p>;
}

function Hero({ photo, name, badge }: { photo?: string; name: string; badge?: string }) {
  return (
    <div className="relative mx-auto aspect-[4/5] w-full max-w-[18rem] overflow-hidden rounded-[28px] bg-sand shadow-[0_24px_60px_-30px_rgb(20_33_61/0.6)]">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt={`The photo of ${name} your friend chose`} className="size-full object-cover" />
      ) : (
        <div className="size-full animate-pulse" />
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-4 pt-12">
        <p className="text-title2 font-semibold text-white">{name}</p>
      </div>
      {badge ? <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-footnote font-semibold text-sage backdrop-blur">✓ {badge}</span> : null}
    </div>
  );
}

function Choices<T extends string>({ options, value, onPick, compact }: { options: { key: T; label: string }[]; value?: T; onPick: (v: T) => void; compact?: boolean }) {
  return (
    <div className={compact ? 'flex gap-2' : 'flex flex-col gap-3'}>
      {options.map((o) => {
        const on = value === o.key;
        return (
          <button
            key={o.key}
            type="button"
            onClick={() => onPick(o.key)}
            aria-pressed={on}
            className={`${compact ? 'h-12 flex-1 justify-center text-subheadline' : 'min-h-14 px-5 text-left text-headline'} flex items-center rounded-2xl font-semibold ring-1 transition active:scale-[0.98] ${
              on ? 'bg-ink text-white ring-ink' : 'bg-white text-ink ring-line hover:ring-ink/30'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-subheadline font-medium text-ink-soft">{label}</p>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`flex items-center gap-4 rounded-2xl p-4 text-left ring-1 transition active:scale-[0.98] ${on ? 'bg-ink text-white ring-ink' : 'bg-white text-ink ring-line'}`}
    >
      <span className={`grid size-7 shrink-0 place-items-center rounded-full ${on ? 'bg-white text-ink' : 'ring-2 ring-line'}`}>{on ? '✓' : ''}</span>
      <span>
        <span className="block text-headline font-semibold">{label}</span>
        {hint ? <span className={`block text-footnote ${on ? 'text-white/75' : 'text-ink-soft'}`}>{hint}</span> : null}
      </span>
    </button>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const clamp = (v: number) => Math.max(18, Math.min(80, v));
  return (
    <div className="flex flex-1 items-center justify-between rounded-2xl bg-white p-2 ring-1 ring-line">
      <button type="button" aria-label="Younger" onClick={() => onChange(clamp(value - 1))} className="grid size-10 place-items-center rounded-xl bg-sand text-title3 text-ink active:scale-95">
        −
      </button>
      <span className="text-title2 font-semibold tabular-nums text-ink">{value}</span>
      <button type="button" aria-label="Older" onClick={() => onChange(clamp(value + 1))} className="grid size-10 place-items-center rounded-xl bg-sand text-title3 text-ink active:scale-95">
        +
      </button>
    </div>
  );
}

function HideBlock({ busy, noMore, setNoMore, onHide, label, open }: { busy: boolean; noMore: boolean; setNoMore: (v: boolean) => void; onHide: () => void; label: string; open?: boolean }) {
  const [confirm, setConfirm] = useState(!!open);
  if (!confirm) {
    return (
      <button type="button" onClick={() => setConfirm(true)} className="mx-auto py-2 text-subheadline font-medium text-ink-soft underline-offset-4 hover:underline">
        {label}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 ring-1 ring-line">
      <label className="flex cursor-pointer items-center gap-3 text-subheadline text-ink">
        <input type="checkbox" checked={noMore} onChange={(e) => setNoMore(e.target.checked)} className="size-5 accent-[var(--color-clay)]" />
        Don’t email me about MyAlárinà again
      </label>
      <Button variant="secondary" onClick={onHide} busy={busy} className="text-danger">
        {label}
      </Button>
    </div>
  );
}

function Stores() {
  const live = STORES.filter((s) => s.href);
  return live.length ? (
    <div className="flex gap-3">
      {live.map((s) => (
        <a key={s.label} href={s.href} className="inline-flex h-12 flex-1 items-center justify-center rounded-full bg-ink px-4 font-semibold text-white active:scale-[0.97]">
          {s.label}
        </a>
      ))}
    </div>
  ) : (
    <p className="rounded-2xl bg-sand/70 px-4 py-3 text-center text-subheadline text-ink-soft">The app is coming soon to the App Store and Google Play.</p>
  );
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-fit text-subheadline font-medium text-ink-soft">
      ← Back
    </button>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <Panel>
      <Title>{title}</Title>
      <Lead>{body}</Lead>
    </Panel>
  );
}

function Skeleton() {
  return (
    <Panel>
      <div className="mx-auto aspect-[4/5] w-full max-w-[18rem] animate-pulse rounded-[28px] bg-sand" />
      <div className="h-8 w-3/4 animate-pulse rounded-xl bg-sand" />
      <div className="h-12 animate-pulse rounded-full bg-sand" />
    </Panel>
  );
}

function ageOf(dob: string): number {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age;
}

function maxBirthday(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 18);
  return d.toISOString().slice(0, 10);
}
