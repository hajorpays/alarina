import type { ReactNode } from 'react';
import { CheckIcon, LockIcon, ShieldIcon } from './icons';
import { Shape, ShapeDefs, ShapedPhoto } from './landing-shapes';
import type { StockName } from './stock';

const POINTS = [
  { Icon: LockIcon, text: 'No public profile, ever' },
  { Icon: CheckIcon, text: 'Introductions only when you both say yes' },
  { Icon: ShieldIcon, text: 'You choose what is shared, and when' },
];

/**
 * Frame for single-task flows (sign-in, join, onboarding, invitation links). Phones get one
 * centred column. Desktops get a soft pastel panel on the left and the form on the right,
 * so the page uses the screen instead of looking like a stretched phone.
 *
 * `discreet` panels show no photos of couples: invitation links may be opened where others can
 * see the screen, and the page must not announce what it is about.
 */
export function FlowShell({
  children,
  title,
  photos,
  discreet = false,
}: {
  children: ReactNode;
  title: ReactNode;
  photos?: [StockName, StockName];
  discreet?: boolean;
}) {
  return (
    <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-4 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] lg:items-start lg:gap-14 lg:px-8 lg:pt-10">
      <aside
        aria-hidden="true"
        className="sticky top-24 hidden min-h-[36rem] overflow-hidden rounded-[40px] bg-[radial-gradient(110%_80%_at_0%_0%,#d9e7ff_0%,transparent_60%),radial-gradient(90%_80%_at_100%_10%,#ece2ff_0%,transparent_60%),radial-gradient(100%_80%_at_60%_100%,#dff5ea_0%,transparent_60%)] bg-[#f4f3fb] p-10 lg:flex lg:flex-col"
      >
        <ShapeDefs />
        <Shape
          name="flower"
          fill="white"
          className="pointer-events-none absolute -right-16 -top-16 size-72 opacity-70"
        />
        <Shape
          name="scallop"
          fill="white"
          className="pointer-events-none absolute -bottom-20 -left-16 size-72 opacity-60"
        />
        <p className="relative max-w-sm font-title text-5xl leading-[1.02] text-ink">{title}</p>
        {!discreet && photos ? (
          <div className="relative mt-auto flex items-end gap-4 pt-10">
            <ShapedPhoto
              photo={photos[0]}
              shape="pebble"
              backdrop="#c9b5ff"
              width={208}
              className="w-52 motion-safe:animate-float"
            />
            <ShapedPhoto
              photo={photos[1]}
              shape="star"
              backdrop="#9fc1ff"
              width={150}
              className="mb-16 w-36 motion-safe:animate-float [animation-delay:-3s]"
            />
          </div>
        ) : (
          <ul className="relative mt-auto flex flex-col gap-3 pt-10">
            {POINTS.map(({ Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-3 rounded-2xl bg-white/75 px-4 py-3 text-subheadline font-semibold text-ink backdrop-blur"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-sand">
                  <Icon size={16} />
                </span>
                {text}
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="min-w-0">{children}</div>
    </main>
  );
}
