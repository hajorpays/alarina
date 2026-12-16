/** Where the app can be downloaded once it's published. Unset: "coming soon". */
const STORES = [
  { label: 'App Store', href: process.env.NEXT_PUBLIC_APP_STORE_URL },
  { label: 'Google Play', href: process.env.NEXT_PUBLIC_PLAY_STORE_URL },
];

/**
 * A shared link that belongs in the app (ADR 0041): open it there if installed, or get the app.
 * An app store can't pass the link through an install, so someone new taps it again afterwards.
 */
export function AppLink({ kicker, heading, steps, appHref }: { kicker: string; heading: string; steps: string[]; appHref: string }) {
  const live = STORES.filter((s) => s.href);
  return (
    <div className="glass-strong flex flex-col gap-6 rounded-[30px] p-6 sm:p-8">
      <div>
        <p className="text-footnote font-semibold uppercase tracking-[0.14em] text-adire">{kicker}</p>
        <h1 className="mt-3 font-title text-[2.5rem] leading-[1.05] text-ink sm:text-5xl">{heading}</h1>
      </div>
      <ol className="list-decimal space-y-1 pl-5 leading-relaxed text-ink-soft">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="flex flex-col gap-3">
        <a href={appHref} className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white">
          Open in MyAlárinà
        </a>
        {live.length ? (
          <div className="flex gap-3">
            {live.map((s) => (
              <a key={s.label} href={s.href} className="inline-flex h-12 flex-1 items-center justify-center rounded-full border border-ink/15 bg-white px-4 font-semibold text-ink">
                {s.label}
              </a>
            ))}
          </div>
        ) : (
          <p className="text-subheadline text-ink-soft">Coming soon to the App Store and Google Play.</p>
        )}
      </div>
    </div>
  );
}
