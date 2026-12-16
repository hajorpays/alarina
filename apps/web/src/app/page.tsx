import Link from 'next/link';
import { Logo } from '@/components/brand';
import { ChatIcon, CheckIcon, LockIcon, ShieldIcon, SparkIcon, UserIcon } from '@/components/icons';
import { Shape, ShapeDefs, ShapedPhoto } from '@/components/landing-shapes';
import { memberAppUrl } from '@/lib/member-app';
import { PhonePreview } from './phone-preview';

/*
 * Landing page (product owner, 2026-11-17, after the "Dating Landing Page UI Design" Dribbble
 * reference): a soft sky–lilac–mint wash, an airy serif headline, real portraits cut into
 * organic shapes, white petals and navy pills. Photos are Unsplash models, never members.
 * Every number on this page is a product rule, not a usage metric: nothing is invented.
 */

const btn =
  'inline-flex min-h-13 items-center justify-center gap-2 rounded-full px-7 text-body font-semibold transition-transform duration-300 hover:-translate-y-0.5 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#14213d]';

const steps = [
  {
    n: '01',
    photo: 'friendsGreen' as const,
    shape: 'blob' as const,
    tint: '#cfe0ff',
    title: 'A friend thinks of you',
    body: 'Someone who knows you well sends a private invitation. Nothing happens unless you say yes.',
  },
  {
    n: '02',
    photo: 'womanLocs' as const,
    shape: 'scallop' as const,
    tint: '#e4d8ff',
    title: 'You decide, privately',
    body: 'Join on your own terms. Choose what you share, and who can ever see it.',
  },
  {
    n: '03',
    photo: 'coupleRedDress' as const,
    shape: 'flower' as const,
    tint: '#cdeedd',
    title: 'Two yeses, then hello',
    body: 'You each decide alone. Names and photos are shared only when you both agree.',
  },
];

const facts = [
  {
    big: '2',
    label: 'yeses before a name',
    body: 'Nobody learns who you are until you both agree to meet.',
  },
  {
    big: '0',
    label: 'public profiles',
    body: 'Nothing to browse, search or swipe. Nobody can look you up.',
  },
  {
    big: '1',
    label: 'friend to start',
    body: 'Every journey can begin with someone who already knows you.',
  },
];

const promises = [
  {
    Icon: LockIcon,
    title: 'Private by default',
    body: 'No one learns you are here unless you choose to tell them.',
  },
  {
    Icon: CheckIcon,
    title: 'Declines stay quiet',
    body: 'If an introduction does not go ahead, no one is told who declined or why.',
  },
  {
    Icon: ShieldIcon,
    title: 'Identity checked',
    body: 'Everyone is verified before an introduction. A check, never a guarantee.',
  },
  {
    Icon: ChatIcon,
    title: 'Chats stay yours',
    body: 'Matchmakers help you meet people. They never read your conversations.',
  },
];

export default function LandingPage() {
  return (
    <div className="bg-white text-[#14213d]">
      <ShapeDefs />
      <main className="overflow-x-clip">
        <Hero />

        {/* How it works */}
        <section
          id="how-it-works"
          className="mx-auto max-w-6xl scroll-mt-8 px-4 py-24 sm:px-6 sm:py-32"
        >
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-footnote font-semibold uppercase tracking-[0.2em] text-[#14213d]/50">
              How it works
            </p>
            <h2 className="reveal mt-4 font-elegant text-5xl leading-[1.02] sm:text-7xl">
              Introductions, the way <em className="text-[#5b4bdb]">we&apos;ve always</em> done
              them.
            </h2>
          </div>
          <ol className="mt-16 grid gap-6 sm:grid-cols-3">
            {steps.map((s) => (
              <li
                key={s.n}
                className="reveal group rounded-[36px] bg-[#f6f7fb] p-6 transition-colors duration-500 hover:bg-[#f1f0fa] sm:p-7"
              >
                <div className="flex items-start justify-between">
                  <span className="font-elegant text-5xl text-[#14213d]/25">{s.n}</span>
                  <ShapedPhoto
                    photo={s.photo}
                    shape={s.shape}
                    backdrop={s.tint}
                    className="w-28 transition-transform duration-700 group-hover:rotate-6 sm:w-32"
                    width={128}
                  />
                </div>
                <h3 className="mt-8 text-2xl font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-[#14213d]/60">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Before the profile */}
        <section className="px-3 sm:px-4">
          <div className="relative mx-auto max-w-[1400px] overflow-hidden rounded-[44px] bg-gradient-to-br from-[#eef4ff] via-[#f3efff] to-[#e9f7f0] px-5 py-20 sm:px-12 sm:py-28">
            <Shape
              name="flower"
              fill="white"
              className="pointer-events-none absolute -right-24 -top-24 size-96 opacity-70"
            />
            <Shape
              name="flower"
              fill="white"
              className="pointer-events-none absolute -bottom-32 left-[30%] size-80 rotate-12 opacity-50"
            />
            <div className="reveal relative mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1fr_1.05fr]">
              <div>
                <h2 className="reveal font-elegant text-5xl leading-[1.02] sm:text-7xl">
                  Meet the person <em className="text-[#5b4bdb]">before</em> the profile.
                </h2>
                <p className="mt-6 max-w-md text-lg leading-relaxed text-[#14213d]/65">
                  Every introduction starts with what matters: what you are both looking for, and
                  why a friend or our matching thinks you would click. Names and photos follow only
                  after two yeses.
                </p>
                <Link href={memberAppUrl('/sign-in')} className={`${btn} mt-8 bg-[#14213d] text-white`}>
                  Get started <span aria-hidden="true">→</span>
                </Link>
                <dl className="mt-14 grid grid-cols-3 gap-4 sm:gap-8">
                  {facts.map((f) => (
                    <div key={f.label}>
                      <dt className="font-elegant text-6xl leading-none sm:text-7xl">{f.big}</dt>
                      <dd className="mt-2 text-subheadline font-semibold">{f.label}</dd>
                      <dd className="mt-1 hidden text-footnote leading-snug text-[#14213d]/55 sm:block">
                        {f.body}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <PhonePreview />
            </div>
          </div>
        </section>

        {/* Promises */}
        <section id="privacy" className="mx-auto max-w-6xl scroll-mt-8 px-4 py-24 sm:px-6 sm:py-32">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div className="relative mx-auto w-full max-w-md">
              <ShapedPhoto
                photo="womanPortrait"
                shape="pebble"
                backdrop="#e4d8ff"
                className="w-full"
                width={448}
                turn={-4}
              />
              <span className="absolute bottom-[12%] left-0 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-subheadline font-semibold shadow-[0_18px_40px_-18px_rgb(20_33_61/0.45)] motion-safe:animate-float">
                <LockIcon size={16} /> Nobody knows you&apos;re here
              </span>
            </div>
            <div>
              <h2 className="reveal font-elegant text-5xl leading-[1.02] sm:text-7xl">
                Private by default. <em className="text-[#14213d]/40">Trusted by design.</em>
              </h2>
              <dl className="mt-10 grid gap-4 sm:grid-cols-2">
                {promises.map((p) => (
                  <div key={p.title} className="rounded-[28px] bg-[#f6f7fb] p-6">
                    <span className="flex size-11 items-center justify-center rounded-full bg-white shadow-[0_8px_20px_-10px_rgb(20_33_61/0.3)]">
                      <p.Icon size={20} />
                    </span>
                    <dt className="mt-5 text-lg font-semibold">{p.title}</dt>
                    <dd className="mt-1 leading-relaxed text-[#14213d]/60">{p.body}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        {/* Matchmakers */}
        <section id="matchmakers" className="scroll-mt-8 px-3 pb-24 sm:px-4">
          <div className="relative mx-auto max-w-[1400px] overflow-hidden rounded-[44px] bg-gradient-to-br from-[#e9f7f0] via-[#eef4ff] to-[#f3efff] px-5 py-20 text-center sm:px-12 sm:py-28">
            <Shape
              name="scallop"
              fill="white"
              className="pointer-events-none absolute -left-20 top-10 size-72 opacity-60"
            />
            <Shape
              name="flower"
              fill="white"
              className="pointer-events-none absolute -right-16 bottom-0 size-80 opacity-60"
            />
            <ShapedPhoto
              photo="coupleStudio"
              shape="scallop"
              backdrop="#cfe0ff"
              className="absolute left-[6%] top-[14%] hidden w-40 lg:block motion-safe:animate-float"
              width={160}
            />
            <ShapedPhoto
              photo="manGlasses"
              shape="blob"
              backdrop="#cdeedd"
              className="absolute bottom-[12%] right-[8%] hidden w-36 lg:block motion-safe:animate-float [animation-delay:-3s]"
              width={144}
              turn={8}
            />
            <div className="relative mx-auto max-w-2xl">
              <p className="text-footnote font-semibold uppercase tracking-[0.2em] text-[#14213d]/50">
                For matchmakers
              </p>
              <h2 className="reveal mt-4 font-elegant text-5xl leading-[1.02] sm:text-7xl">
                Happily settled? Be someone&apos;s <em className="text-[#e0452b]">alárinà.</em>
              </h2>
              <p className="mx-auto mt-6 max-w-lg text-lg leading-relaxed text-[#14213d]/65">
                Married or settled? Nominate a friend without an account. You suggest; they always
                decide.
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
                <Link href="/help-a-friend" className={`${btn} bg-[#14213d] text-white`}>
                  Nominate a friend
                </Link>
                <Link
                  href={memberAppUrl('/sign-in')}
                  className={`${btn} bg-white/70 ring-1 ring-[#14213d]/15 backdrop-blur`}
                >
                  Create an account
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col gap-6 border-t border-[#14213d]/[0.08] px-4 py-10 text-subheadline text-[#14213d]/60 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div>
          <Logo size={24} />
          <p className="mt-3">© {new Date().getFullYear()} MyAlárinà · Made with care in Nigeria</p>
        </div>
        <p className="max-w-md leading-relaxed">
          Verification and friend recommendations add confidence, but are never a guarantee of
          anyone&apos;s character. Always meet safely. ·{' '}
          <Link href="/legal" className="font-semibold text-[#14213d] underline underline-offset-4">
            Terms &amp; privacy
          </Link>
        </p>
      </footer>
    </div>
  );
}

function Hero() {
  return (
    <section className="px-3 pt-3 sm:px-4 sm:pt-4">
      <div className="relative mx-auto flex min-h-[calc(100svh-1.5rem)] max-w-[1400px] flex-col overflow-hidden rounded-[44px] bg-[radial-gradient(120%_90%_at_0%_0%,#d9e7ff_0%,transparent_55%),radial-gradient(90%_80%_at_100%_10%,#ece2ff_0%,transparent_60%),radial-gradient(100%_80%_at_60%_100%,#dff5ea_0%,transparent_60%)] bg-[#f4f3fb]">
        {/* Petals */}
        <Shape
          name="flower"
          fill="white"
          className="pointer-events-none absolute -left-20 top-[22%] size-72 opacity-70 sm:size-96"
        />
        <Shape
          name="flower"
          fill="white"
          className="pointer-events-none absolute right-[18%] -top-28 size-80 rotate-12 opacity-60"
        />
        <Shape
          name="star"
          fill="white"
          className="pointer-events-none absolute -bottom-24 right-[30%] size-72 opacity-50"
        />

        {/* Nav */}
        <header className="relative z-20 flex items-center justify-between px-5 py-5 sm:px-10">
          <Logo size={28} />
          <nav
            aria-label="Sections"
            className="hidden items-center gap-8 text-subheadline font-medium text-[#14213d]/70 md:flex"
          >
            <a href="#how-it-works" className="hover:text-[#14213d]">
              How it works
            </a>
            <a href="#privacy" className="hover:text-[#14213d]">
              Privacy
            </a>
            <a href="#matchmakers" className="hover:text-[#14213d]">
              Matchmakers
            </a>
          </nav>
          <Link
            href={memberAppUrl('/sign-in')}
            className="inline-flex min-h-11 items-center rounded-full px-5 text-subheadline font-semibold ring-1 ring-[#14213d]/20 transition-colors hover:bg-white/70"
          >
            Sign in
          </Link>
        </header>

        {/* Portraits (models via Unsplash) */}
        <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
          <ShapedPhoto
            photo="womanSmile"
            shape="pebble"
            backdrop="#ffd9c7"
            priority
            width={208}
            turn={-6}
            className="absolute bottom-[9%] left-[3%] w-32 sm:w-40 lg:bottom-auto lg:left-[9%] lg:top-[46%] lg:w-52 motion-safe:animate-float"
          />
          <ShapedPhoto
            photo="manSmile"
            shape="star"
            backdrop="#9fc1ff"
            priority
            width={160}
            className="absolute bottom-[2%] left-[36%] w-24 sm:w-32 lg:bottom-auto lg:left-auto lg:right-[17%] lg:top-[14%] lg:w-40 motion-safe:animate-float [animation-delay:-2s]"
          />
          <ShapedPhoto
            photo="womanBraids"
            shape="blob"
            backdrop="#c9b5ff"
            priority
            width={288}
            turn={6}
            className="absolute -right-6 bottom-[6%] w-40 sm:right-[2%] sm:w-56 lg:right-[10%] lg:w-72 motion-safe:animate-float [animation-delay:-4s]"
          />
          <ShapedPhoto
            photo="manCap"
            shape="flower"
            backdrop="#bfe9d4"
            width={160}
            className="absolute bottom-[3%] left-[34%] hidden w-36 sm:block lg:left-[40%] lg:w-40 motion-safe:animate-float [animation-delay:-5s]"
          />
        </div>

        {/* Copy */}
        <div className="relative z-10 flex flex-1 flex-col items-center px-5 pb-56 pt-10 text-center sm:pb-64 sm:pt-16 lg:pb-40">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/70 px-4 py-1.5 text-footnote font-semibold backdrop-blur motion-safe:animate-rise">
            <span className="size-2 rounded-full bg-[#1fa463]" aria-hidden="true" />
            Private introductions across Nigeria
          </p>
          <h1 className="mt-7 max-w-4xl font-elegant text-[2.75rem] leading-[0.98] tracking-[-0.04em] sm:text-[4.25rem] lg:text-[5.5rem] motion-safe:animate-rise">
            Love finds you <br className="hidden sm:block" />
            through <em className="text-[#5b4bdb]">your people.</em>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-[#14213d]/65 motion-safe:animate-rise">
            Meet someone special through the friends who know you best. No swiping, no public
            profile, just two yeses.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row motion-safe:animate-rise">
            <Link
              href={memberAppUrl('/sign-in')}
              className={`${btn} bg-[#14213d] text-white shadow-[0_18px_36px_-18px_rgb(20_33_61/0.7)]`}
            >
              Get started <span aria-hidden="true">→</span>
            </Link>
            <a
              href="#how-it-works"
              className={`${btn} bg-white/60 ring-1 ring-[#14213d]/20 backdrop-blur hover:bg-white`}
            >
              Learn more
            </a>
          </div>
        </div>

        {/* Bottom corners */}
        <div className="relative z-10 hidden items-end justify-between px-10 pb-9 lg:flex">
          <p className="text-subheadline leading-snug text-[#14213d]/70">
            Private by default.
            <br />
            Your choice, always.
          </p>
          <ul className="flex gap-2 text-footnote font-semibold">
            {[
              { Icon: SparkIcon, t: 'Friend-introduced' },
              { Icon: ShieldIcon, t: 'ID verified' },
              { Icon: UserIcon, t: 'Both say yes' },
            ].map(({ Icon, t }) => (
              <li
                key={t}
                className="reveal inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-2 backdrop-blur"
              >
                <Icon size={14} /> {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
