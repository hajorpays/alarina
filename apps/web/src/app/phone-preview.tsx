import { CheckIcon, LockIcon, ShieldIcon, SparkIcon } from '@/components/icons';

/**
 * A static picture of the introduction screen on an unfolded book-style foldable phone, for the
 * landing page. Fictional content. Everything is sized in `em` off a container-width font size,
 * so the device scales as one piece from a 320px phone up to the desktop column.
 */
export function PhonePreview() {
  return (
    <div
      className="relative mx-auto w-full max-w-[540px] [container-type:inline-size]"
      aria-hidden="true"
    >
      <div className="relative text-[2.6cqw]">
        {/* Top-edge buttons (on the top edge when unfolded) */}
        <span className="absolute -top-[0.22em] right-[14%] h-[0.32em] w-[3.4em] rounded-t-full bg-gradient-to-b from-[#d9d5cd] to-[#9c978f]" />
        <span className="absolute -top-[0.22em] right-[26%] h-[0.32em] w-[2em] rounded-t-full bg-gradient-to-b from-[#d9d5cd] to-[#9c978f]" />

        {/* Titanium band */}
        <div className="relative rounded-[2.6em] bg-gradient-to-br from-[#ecebe7] via-[#a9a59e] to-[#dedbd5] p-[0.28em] shadow-[0_2.4em_4em_-1.6em_rgb(20_16_40/0.55),0_0.6em_1.2em_-0.6em_rgb(20_16_40/0.35)]">
          {/* Black bezel */}
          <div className="rounded-[2.35em] bg-[#0b0b0f] p-[0.55em] shadow-[inset_0_0_0_0.06em_rgb(255_255_255/0.18)]">
            {/* Display: near 4:3 when unfolded */}
            <div className="relative aspect-[4/3.05] overflow-hidden rounded-[1.85em] bg-white">
              {/* Status bar */}
              <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-[1.6em] pt-[0.85em] text-[0.82em] font-semibold text-ink">
                <span>9:41</span>
                <span className="flex items-center gap-[0.4em]">
                  <svg viewBox="0 0 18 12" className="h-[0.75em]" fill="currentColor">
                    <rect x="0" y="8" width="3" height="4" rx="0.8" />
                    <rect x="5" y="5.5" width="3" height="6.5" rx="0.8" />
                    <rect x="10" y="3" width="3" height="9" rx="0.8" />
                    <rect x="15" y="0" width="3" height="12" rx="0.8" />
                  </svg>
                  <span className="relative flex h-[0.8em] w-[1.7em] items-center rounded-[0.28em] border border-ink/40 p-[0.1em]">
                    <span className="h-full w-[78%] rounded-[0.15em] bg-ink" />
                  </span>
                </span>
              </div>

              {/* Two panes, one either side of the hinge */}
              <div className="grid h-full grid-cols-2 gap-[1.6em] px-[1.4em] pb-[1.8em] pt-[2.6em]">
                {/* Left pane */}
                <div className="flex min-h-0 flex-col">
                  <p className="text-[0.72em] font-semibold uppercase tracking-wider text-[#5b4bdb]">
                    Suggested by a friend
                  </p>
                  <p className="text-[1.45em] font-extrabold leading-tight tracking-tight text-ink">
                    A possible introduction
                  </p>
                  <div className="relative mt-[0.7em] min-h-0 flex-1 overflow-hidden rounded-[1.2em]">
                    <span className="absolute inset-0 bg-gradient-to-br from-[#e5eeff] via-[#ece5ff] to-[#dff5ea]" />
                    <span className="absolute left-1/2 top-[40%] flex size-[3.4em] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/70 text-ink">
                      <LockIcon className="size-[1.4em]" />
                    </span>
                    <span className="absolute left-[0.7em] top-[0.7em] inline-flex items-center gap-[0.3em] rounded-full bg-white/80 px-[0.7em] py-[0.3em] text-[0.68em] font-semibold text-ink">
                      <LockIcon className="size-[1.1em]" /> Name after two yeses
                    </span>
                    <div className="absolute inset-x-0 bottom-0 p-[0.9em] pt-[2.5em] text-ink">
                      <p className="text-[0.68em] uppercase tracking-wider text-ink-soft">
                        Looking for
                      </p>
                      <p className="text-[1.05em] font-semibold">Marriage-oriented</p>
                      <p className="text-[0.72em] text-ink-soft">
                        30–34 · Abuja · Books, Afrobeats
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right pane */}
                <div className="flex min-h-0 flex-col">
                  <p className="text-[0.72em] font-semibold uppercase tracking-wider text-ink-soft">
                    Why you might click
                  </p>
                  <ul className="mt-[0.5em] space-y-[0.55em] text-[0.8em] leading-snug text-ink">
                    {[
                      'You both want a marriage-oriented relationship',
                      'Similar hopes for family life',
                      'You’re both in Abuja',
                    ].map((t) => (
                      <li key={t} className="flex gap-[0.5em]">
                        <span className="mt-[0.1em] flex size-[1.3em] shrink-0 items-center justify-center rounded-full bg-sage/15 text-sage">
                          <CheckIcon className="size-[0.9em]" />
                        </span>
                        {t}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-[0.9em] flex flex-wrap gap-[0.35em] text-[0.66em] font-semibold">
                    <span className="inline-flex items-center gap-[0.3em] rounded-full bg-white px-[0.7em] py-[0.35em] text-ink ring-1 ring-ink/10">
                      <ShieldIcon className="size-[1.2em] text-[#5b4bdb]" /> Identity verified
                    </span>
                    <span className="inline-flex items-center gap-[0.3em] rounded-full bg-white px-[0.7em] py-[0.35em] text-ink ring-1 ring-ink/10">
                      <SparkIcon className="size-[1.2em] text-coral" /> Friend recommended
                    </span>
                  </div>
                  <figure className="mt-[0.9em] rounded-[1em] bg-[#f6f7fb] p-[0.8em]">
                    <blockquote className="text-[0.78em] leading-snug text-ink">
                      “You both light up talking about books. I think you’d really get on.”
                    </blockquote>
                    <figcaption className="mt-[0.4em] text-[0.64em] font-semibold text-ink-soft">
                      A note from the friend who suggested this
                    </figcaption>
                  </figure>
                  <div className="mt-auto grid gap-[0.45em] text-[0.82em] font-semibold">
                    <span className="rounded-full bg-[#14213d] py-[0.75em] text-center text-white">
                      Yes, introduce us
                    </span>
                    <span className="rounded-full bg-white py-[0.75em] text-center text-ink ring-1 ring-ink/10">
                      Not for me
                    </span>
                  </div>
                </div>
              </div>

              {/* Hinge crease */}
              <span className="pointer-events-none absolute inset-y-0 left-1/2 w-[2.4em] -translate-x-1/2 bg-gradient-to-r from-transparent via-black/[0.06] to-transparent" />
              <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/35" />
              {/* Home indicator */}
              <span className="absolute bottom-[0.55em] left-1/2 h-[0.3em] w-[7em] -translate-x-1/2 rounded-full bg-ink/80" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
