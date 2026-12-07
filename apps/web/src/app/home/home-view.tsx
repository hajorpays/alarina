'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import type {
  ConversationSummary,
  IntroductionSummary,
  MeResponse,
  NominationSummary,
  ParticipantView,
  TrustedByEntry,
} from '@alarina/shared';
import { api, ApiError } from '@/lib/api';
import { linkButton, SiteHeader } from '@/components/ui';
import { AdireAvatar } from '@/components/art';
import { Shape } from '@/components/landing-shapes';
import {
  ChatIcon,
  ChevronRight,
  LockIcon,
  MatchIcon,
  PlusIcon,
  ShieldIcon,
  SparkIcon,
} from '@/components/icons';
import { NameCard } from './name-card';
import { FeedbackPrompt } from './feedback-card';
import { NominationsCard } from './nominations-card';
import { TrustedByCard } from './matchmaking-card';

/**
 * A Nigerian-language greeting with English beside it. The language rotates by day (Yoruba,
 * Hausa, Igbo) so no single region is the default. Pending review by native speakers.
 */
const GREETINGS = [
  { lang: 'yo', morning: 'Ẹ káàárọ̀', afternoon: 'Ẹ káàsán', evening: 'Ẹ kúùrọ̀lẹ́' },
  { lang: 'ha', morning: 'Ina kwana', afternoon: 'Barka da rana', evening: 'Barka da yamma' },
  { lang: 'ig', morning: 'Ụtụtụ ọma', afternoon: 'Ehihie ọma', evening: 'Mgbede ọma' },
] as const;

function greeting(now = new Date()): { local: string; lang: string; en: string } {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
  const g = GREETINGS[day % GREETINGS.length]!;
  const h = now.getHours();
  if (h < 12) return { local: g.morning, lang: g.lang, en: 'Good morning' };
  if (h < 16) return { local: g.afternoon, lang: g.lang, en: 'Good afternoon' };
  return { local: g.evening, lang: g.lang, en: 'Good evening' };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Home answers one question: "what needs me right now?" The hero adapts to that (an
 * introduction waiting for an answer, unread chats, unfinished setup, or nothing at all), with
 * friend tools and invitations below. Account, devices and settings live in the sidebar and on
 * the privacy page rather than here (product owner, 2026-11-17: "a lot going on").
 */
export function HomeView() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse>();
  const [nominations, setNominations] = useState<NominationSummary[]>([]);
  const [participant, setParticipant] = useState<ParticipantView>();
  const [trustedBy, setTrustedBy] = useState<TrustedByEntry[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [intros, setIntros] = useState<IntroductionSummary[]>([]);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    try {
      const [m, n, p, t, c, i] = await Promise.all([
        api<MeResponse>('/auth/me'),
        api<NominationSummary[]>('/nominations'),
        api<ParticipantView>('/participants/me'),
        api<TrustedByEntry[]>('/trusted-by'),
        api<ConversationSummary[]>('/conversations'),
        // A summary only; the hero still works if it can't be loaded.
        api<IntroductionSummary[]>('/introductions').catch(() => [] as IntroductionSummary[]),
      ]);
      setMe(m);
      setNominations(n);
      setParticipant(p);
      setTrustedBy(t);
      setConversations(c);
      setIntros(i);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) router.replace('/sign-in');
      else setError(e instanceof ApiError ? e.message : 'Something went wrong.');
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!me) {
    return (
      <>
        <SiteHeader />
        <main className="mx-auto max-w-2xl px-4 py-10 lg:max-w-6xl lg:px-10" aria-busy="true">
          {error ? (
            <p role="alert" className="rounded-2xl bg-danger/10 p-4 text-danger">
              {error}
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="h-4 w-40 skeleton rounded-full" />
              <div className="h-14 w-64 skeleton rounded-2xl" />
              <div className="h-64 skeleton rounded-[36px]" />
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="h-24 skeleton rounded-[24px]" />
                <div className="h-24 skeleton rounded-[24px]" />
                <div className="h-24 skeleton rounded-[24px]" />
              </div>
              <span className="sr-only">Loading your account…</span>
            </div>
          )}
        </main>
      </>
    );
  }

  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const awaiting = intros.filter((i) => i.stage === 'AWAITING_YOU').length;
  const has = (...roles: string[]) => roles.some((r) => me.roles.includes(r as never));
  const staffLinks = [
    has('VERIFICATION_REVIEWER') && { href: '/review', title: 'Verification review' },
    has('SAFETY_REVIEWER', 'SUPER_ADMIN') && { href: '/safety', title: 'Safety review' },
    has('ANALYST', 'SUPER_ADMIN') && { href: '/analytics', title: 'Pilot analytics' },
    has('SUPPORT_AGENT', 'SUPER_ADMIN') && { href: '/support', title: 'Support' },
    has('OPERATIONS_ADMIN', 'SUPER_ADMIN') && { href: '/operations', title: 'Pause switches' },
  ].filter(Boolean) as { href: string; title: string }[];
  const g = greeting();
  const named = Boolean(me.preferredName);
  // Matchmaker mode: not taking part in matchmaking themselves (ADR 0030).
  const helper =
    participant !== undefined &&
    (participant.status === 'NOT_STARTED' || participant.status === 'WITHDRAWN');

  return (
    <>
      <SiteHeader
        right={
          <Link
            href="/privacy"
            aria-label="Your account"
            className="rounded-full shadow-card ring-2 ring-white"
          >
            <AdireAvatar seed={me.id} initial={me.preferredName?.[0]} size={38} />
          </Link>
        }
      />
      <main className="pb-tabbar mx-auto flex max-w-2xl flex-col gap-8 px-4 pt-6 lg:max-w-6xl lg:px-10 lg:pt-10">
        <header className="animate-rise">
          <p className="text-subheadline font-semibold text-ink-soft">
            <span className="text-clay" lang={g.lang}>
              {g.local}
            </span>
            <span className="text-ink-soft/70"> · {g.en}</span>
          </p>
          <h1 className="mt-1 font-title text-[3.25rem] leading-none text-ink sm:text-6xl">
            {me.preferredName ?? 'Welcome'}
            <span className="text-clay">.</span>
          </h1>
        </header>

        {error && (
          <p role="alert" className="rounded-2xl bg-danger/10 p-4 text-subheadline text-danger">
            {error}
          </p>
        )}

        {!named && <NameCard onSaved={setMe} />}

        <Hero participant={participant} awaiting={awaiting} unread={unread} />

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-10">
          <div className="flex min-w-0 flex-col gap-8">
            {named && !helper && (
              <section aria-labelledby="help-heading">
                <SectionHeading id="help-heading">Help friends meet</SectionHeading>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ActionTile
                    href="/nominate"
                    Icon={PlusIcon}
                    title="Nominate a friend"
                    text="Send a private invitation"
                  />
                  <ActionTile
                    href="/introduce"
                    Icon={SparkIcon}
                    title="Suggest two friends"
                    text="You think they'd click"
                  />
                  <ActionTile
                    href="/refer"
                    Icon={MatchIcon}
                    title="Refer a friend"
                    text="Through another matchmaker"
                  />
                </div>
              </section>
            )}
            {nominations.length > 0 && (
              <NominationsCard items={nominations} onChange={() => void load()} limit={3} />
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-6" aria-label="More">
            <TrustedByCard entries={trustedBy} onChange={() => void load()} />
            {staffLinks.length > 0 && (
              <section aria-labelledby="staff-heading">
                <SectionHeading id="staff-heading">Staff tools</SectionHeading>
                <ul className="divide-y divide-ink/[0.06] overflow-hidden rounded-[24px] bg-white shadow-card">
                  {staffLinks.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        className="flex min-h-13 items-center gap-3 px-4 text-subheadline font-semibold text-ink hover:bg-sand/60"
                      >
                        <ShieldIcon size={18} className="text-ink-soft" />
                        <span className="flex-1">{l.title}</span>
                        <ChevronRight size={16} className="text-ink-soft/60" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {helper && (
              <Link
                href="/refer"
                className="lift flex items-center gap-3 rounded-[24px] bg-white p-4 shadow-card"
              >
                <MatchIcon size={20} />
                <span className="flex-1">
                  <span className="block text-subheadline font-semibold text-ink">
                    Refer a friend
                  </span>
                  <span className="block text-footnote text-ink-soft">
                    Through another matchmaker
                  </span>
                </span>
                <ChevronRight size={16} className="text-ink-soft/60" />
              </Link>
            )}
            <FeedbackPrompt />
            {helper && !participant?.recommenderOnly && (
              <p className="px-1 text-footnote text-ink-soft">
                Looking for someone yourself?{' '}
                <Link href="/join" className="font-semibold text-clay">
                  {participant?.status === 'WITHDRAWN' ? 'Rejoin matchmaking' : 'Join matchmaking'}
                </Link>
              </p>
            )}
            <p className="flex items-start gap-2 px-1 text-footnote leading-snug text-ink-soft">
              <LockIcon size={14} className="mt-0.5 shrink-0" />
              <span>
                Nobody can see that you have joined Alárinà. Your account, devices and data are on
                the{' '}
                <Link
                  href="/privacy"
                  className="font-semibold text-ink underline underline-offset-4"
                >
                  privacy page
                </Link>
                .
              </span>
            </p>
          </aside>
        </div>
      </main>
    </>
  );
}

/** The one thing that matters most right now. */
function Hero({
  participant,
  awaiting,
  unread,
}: {
  participant?: ParticipantView;
  awaiting: number;
  unread: number;
}) {
  const status = participant?.status;
  const chats = (
    <Link href="/messages" className={linkButton('secondary')}>
      <ChatIcon size={20} /> Chats
      {unread > 0 && (
        <span className="rounded-full bg-clay px-2 py-0.5 text-caption font-bold text-snow">
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );

  let eyebrow: string;
  let title: ReactNode;
  let text: string;
  let actions: ReactNode;
  let big: string | undefined;

  if (awaiting > 0) {
    eyebrow = 'Waiting for you';
    big = String(awaiting);
    title = (
      <>
        {awaiting === 1 ? 'A new introduction' : 'New introductions'} <em>for you.</em>
      </>
    );
    text = 'Names are shared only if you both say yes.';
    actions = (
      <>
        <Link href="/introductions" className={linkButton('primary')}>
          Review {awaiting === 1 ? 'it' : plural(awaiting, 'introduction')}
        </Link>
        {chats}
      </>
    );
  } else if (status === 'ACTIVE' && unread > 0) {
    eyebrow = 'Chats';
    big = String(unread);
    title = (
      <>
        {unread === 1 ? 'An unread message' : 'Unread messages'} <em>waiting.</em>
      </>
    );
    text = 'Only the two of you can read your conversations.';
    actions = (
      <Link href="/messages" className={linkButton('primary')}>
        <ChatIcon size={20} /> Open chats
      </Link>
    );
  } else if (status === 'ACTIVE') {
    const paused = participant?.pool.status !== 'OPTED_IN';
    eyebrow = paused ? 'Introductions paused' : 'Your matches';
    title = paused ? (
      <>
        Taking a break? <em>That is fine.</em>
      </>
    ) : (
      <>
        Someone could be <em>thinking of you.</em>
      </>
    );
    text = paused
      ? 'Turn them back on whenever you like.'
      : "We'll let you know when someone suitable comes up.";
    actions = (
      <>
        <Link href={paused ? '/matchmaking' : '/introductions'} className={linkButton('primary')}>
          {paused ? 'Matchmaking settings' : 'Your introductions'}
        </Link>
        {chats}
      </>
    );
  } else if (status === 'ONBOARDING') {
    const left = participant?.missing.length ?? 0;
    eyebrow = 'Finish setting up';
    title =
      left === 0 ? (
        <>
          You are <em>ready to go.</em>
        </>
      ) : (
        <>
          Almost there, <em>{plural(left, 'step')} left.</em>
        </>
      );
    text =
      left === 0
        ? 'Review your answers and turn on matchmaking when you are ready.'
        : 'Your answers are saved as you go.';
    actions = (
      <Link href="/onboarding" className={linkButton('primary')}>
        Continue
      </Link>
    );
  } else {
    eyebrow = 'Matchmaker';
    title = (
      <>
        Help someone meet <em>their person.</em>
      </>
    );
    text = 'Nominate a friend, or suggest two who might click. They always decide.';
    actions = (
      <>
        <Link href="/nominate" className={linkButton('primary')}>
          Nominate a friend
        </Link>
        <Link href="/introduce" className={linkButton('secondary')}>
          Suggest two friends
        </Link>
      </>
    );
  }

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate overflow-hidden rounded-[36px] bg-[#f4f3fb] bg-[radial-gradient(90%_120%_at_0%_0%,#d9e7ff_0%,transparent_55%),radial-gradient(70%_110%_at_100%_0%,#ece2ff_0%,transparent_60%),radial-gradient(80%_100%_at_70%_100%,#dff5ea_0%,transparent_60%)] p-6 shadow-card sm:p-10"
    >
      <Shape
        name="flower"
        fill="white"
        className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 opacity-70"
      />
      <Shape
        name="scallop"
        fill="white"
        className="pointer-events-none absolute -bottom-28 right-40 -z-10 hidden size-64 opacity-50 sm:block"
      />
      <div className="flex items-end justify-between gap-6">
        <div className="max-w-xl">
          <p className="text-footnote font-semibold uppercase tracking-[0.18em] text-ink-soft">
            {eyebrow}
          </p>
          <h2
            id="hero-heading"
            className="mt-3 font-title text-[2.5rem] leading-[1.02] text-ink sm:text-[3.5rem]"
          >
            {title}
          </h2>
          <p className="mt-3 max-w-md text-body leading-relaxed text-ink-soft">{text}</p>
          <div className="mt-6 flex flex-wrap gap-3">{actions}</div>
        </div>
        {big && (
          <p
            aria-hidden="true"
            className="hidden font-title text-[9rem] leading-[0.8] text-clay/90 md:block"
          >
            {big}
          </p>
        )}
      </div>
    </section>
  );
}

function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="mb-3 px-1 text-footnote font-semibold uppercase tracking-[0.16em] text-ink-soft"
    >
      {children}
    </h2>
  );
}

function ActionTile({
  href,
  Icon,
  title,
  text,
}: {
  href: string;
  Icon: ComponentType<{ size?: number }>;
  title: string;
  text: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 rounded-[24px] bg-white p-4 shadow-card ring-1 ring-ink/[0.04] transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-float active:scale-[0.98] sm:flex-col sm:items-start sm:gap-6 sm:p-5"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-blush text-clay">
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-headline font-semibold text-ink">{title}</span>
        <span className="mt-0.5 block text-subheadline text-ink-soft">{text}</span>
      </span>
      <ChevronRight
        size={18}
        className="shrink-0 text-ink-soft/50 transition-transform group-hover:translate-x-0.5 sm:hidden"
      />
    </Link>
  );
}
