import { headers } from 'next/headers';

/** Where the app can be downloaded once it's published. Unset: "coming soon". */
const STORES = {
  ios: { label: 'App Store', href: process.env.NEXT_PUBLIC_APP_STORE_URL },
  android: { label: 'Google Play', href: process.env.NEXT_PUBLIC_PLAY_STORE_URL },
} as const;

type Device = keyof typeof STORES | 'other';

/** Which phone opened the link, from the user agent. Only picks the store button: never stored. */
function deviceOf(ua: string): Device {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) return 'ios';
  return 'other';
}

/**
 * Google Play hands an install's referrer to the app it installs, so the Play button carries the
 * shared link ("link=f/ABCD1234") and the app opens it after sign-up with no second tap (ADR 0070).
 * The App Store has no such thing.
 */
function withLink(store: string, appHref: string): string {
  if (!/^https:\/\/play\.google\.com\//.test(store)) return store;
  const url = new URL(store);
  url.searchParams.set('referrer', `link=${encodeURIComponent(appHref.replace(/^alarina:\/\//, ''))}`);
  return url.toString();
}

const solid = 'inline-flex h-12 items-center justify-center rounded-full bg-ink px-6 font-semibold text-white';
const outline = 'inline-flex h-12 items-center justify-center rounded-full border border-ink/15 bg-white px-4 font-semibold text-ink';

/**
 * A shared link that belongs in the app (ADR 0041, 0070). With the app installed, verified app links
 * open it directly and this page is never seen; so the page leads with getting the app, from the
 * store for the phone that opened it. Google Play passes the link through the install; on iPhone,
 * someone new taps it again afterwards.
 */
export async function AppLink({ kicker, heading, steps, appHref }: { kicker: string; heading: string; steps: string[]; appHref: string }) {
  const device = deviceOf((await headers()).get('user-agent') ?? '');
  const mine = device === 'other' ? null : STORES[device];
  const live = Object.values(STORES).flatMap((s) => (s.href ? [{ label: s.label, href: withLink(s.href, appHref) }] : []));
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
        {mine?.href ? (
          <>
            <a href={withLink(mine.href, appHref)} className={solid}>
              Get MyAlárinà on {mine.label}
            </a>
            <a href={appHref} className={outline}>
              I have the app: Open It
            </a>
          </>
        ) : (
          <>
            <a href={appHref} className={solid}>
              Open in MyAlárinà
            </a>
            {live.length ? (
              <div className="flex gap-3">
                {live.map((s) => (
                  <a key={s.label} href={s.href} className={`${outline} flex-1`}>
                    {s.label}
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-subheadline text-ink-soft">Coming soon to the App Store and Google Play.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
