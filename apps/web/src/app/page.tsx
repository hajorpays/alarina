import Link from 'next/link';
import { SiteHeader } from '@/components/ui';

const steps = [
  {
    title: 'A friend thinks of you',
    body: 'Someone who knows you well sends a private invitation. It is only an invitation — nothing happens unless you say yes.',
  },
  {
    title: 'You decide, privately',
    body: 'Accept or decline on your own terms. If you join, you choose what you share and who can ever see it.',
  },
  {
    title: 'Introductions need two yeses',
    body: 'When someone could be a good fit, you each decide independently. Details are shared only when you both agree.',
  },
];

const promises = [
  ['No public profiles', 'There is nothing to browse, search or swipe. Nobody can look you up.'],
  [
    'Your participation stays private',
    'No one learns you are here unless you choose to tell them.',
  ],
  [
    'Declines stay quiet',
    'If an introduction does not go ahead, no one is told who declined or why.',
  ],
  [
    'Matchmakers never read your messages',
    'Friends help you meet people. Your conversations remain yours alone.',
  ],
] as const;

export default function LandingPage() {
  return (
    <>
      <SiteHeader
        right={
          <Link
            href="/sign-in"
            className="inline-flex min-h-11 items-center rounded-full border border-ink/20 px-5 text-sm font-medium hover:bg-sand"
          >
            Sign in
          </Link>
        }
      />

      <main>
        <section className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pt-20">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-sage">Now in Lagos</p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl leading-[1.1] text-ink sm:text-6xl">
            Love finds you through your people.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-soft">
            Alárinà is a private introduction service powered by the friends who know you best.
            <span className="mt-2 block font-medium text-ink">
              Private by default. Trusted by design. Your choice, always.
            </span>
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/sign-in"
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-7 text-base font-medium text-ivory hover:bg-ink-soft"
            >
              Get started
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-ink/20 px-7 text-base font-medium hover:bg-sand"
            >
              How it works
            </a>
          </div>
        </section>

        <section id="how-it-works" className="border-y border-line bg-sand/60">
          <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
            <h2 className="font-display text-3xl text-ink">How it works</h2>
            <ol className="mt-10 grid gap-8 sm:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title}>
                  <span className="font-display text-2xl text-clay">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold text-ink">{s.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-soft">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
          <h2 className="font-display text-3xl text-ink">Our privacy promises</h2>
          <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {promises.map(([title, body]) => (
              <div key={title} className="border-l-2 border-clay pl-4">
                <dt className="font-semibold text-ink">{title}</dt>
                <dd className="mt-1 leading-relaxed text-ink-soft">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
          <div className="rounded-3xl bg-ink px-6 py-12 text-ivory sm:px-12">
            <h2 className="font-display text-3xl">Happily settled? Be a matchmaker.</h2>
            <p className="mt-4 max-w-2xl leading-relaxed text-ivory/80">
              Married, engaged and partnered people are welcome to join purely to help friends meet
              someone special. You can suggest introductions — the people involved always make their
              own decisions.
            </p>
            <Link
              href="/sign-in"
              className="mt-8 inline-flex min-h-12 items-center rounded-full bg-ivory px-7 font-medium text-ink hover:bg-sand"
            >
              Join as a matchmaker
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-8 text-sm text-ink-soft sm:flex-row sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Alárinà · Lagos pilot</p>
          <p className="max-w-md">
            Verification and friend recommendations add confidence, but are never a guarantee of
            anyone&apos;s character. Always meet safely. ·{' '}
            <Link href="/legal" className="underline underline-offset-4">
              Terms &amp; privacy
            </Link>
          </p>
        </div>
      </footer>
    </>
  );
}
