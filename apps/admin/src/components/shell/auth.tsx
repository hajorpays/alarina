'use client';

import { BadgeCheck, LockKeyhole, Monitor, Moon, ShieldAlert, Sun, UsersRound, ScrollText } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTheme } from 'next-themes';
import { useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { Mark } from './mark';
import { switchTheme } from '@/motion/ink-wipe';

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * The signed-out screens: a showcase of the dashboard's look on wide screens (decorative only,
 * no figures), and the sign-in card. Same room, glass and solid tiles as the dashboard itself.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  // Exactly one screen tall: nothing here scrolls the page. Only the card scrolls inside itself
  // if a very short screen needs it.
  return (
    <main className="relative flex h-dvh flex-col overflow-hidden lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Showcase />
      <MobileHero />
      <ThemeSwitch />
      <section className="relative flex min-h-0 shrink-0 flex-col lg:h-dvh lg:items-center lg:justify-center lg:px-8">
        <div className="flex min-h-0 w-full flex-col lg:max-w-[440px]">{children}</div>
      </section>
    </main>
  );
}

/** The glass card the steps live in; content changes slide and un-blur in place. */
export function AuthCard({ stepKey, title, sub, steps, children }: { stepKey: string; title: string; sub: ReactNode; steps?: ReactNode; children: ReactNode }) {
  const calm = useCalm();
  return (
    <motion.div
      initial={calm ? false : { opacity: 0, y: 60 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE, delay: 0.1 }}
      className={cn(
        'glass-strong relative max-h-[72dvh] overflow-y-auto overflow-x-hidden [scrollbar-width:none]',
        // Phones: a sheet rising from the bottom edge, clear of the home indicator.
        'rounded-t-[32px] px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:px-8',
        // Wide screens: a floating card.
        'lg:max-h-[calc(100dvh-48px)] lg:rounded-tile lg:p-8',
      )}
    >
      <div aria-hidden className="mx-auto mb-5 h-1.5 w-10 rounded-full bg-fg-faint/30 lg:hidden" />
      {/* A soft accent glow in the corner, like light on glass. */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-56 rounded-full bg-accent opacity-[0.16] blur-3xl" />
      {steps}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stepKey}
          initial={calm ? { opacity: 0 } : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={calm ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: -24, transition: { duration: 0.18 } }}
          transition={{ duration: 0.35, ease: EASE }}
          className="relative"
        >
          <h1 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] sm:text-[28px]">{title}</h1>
          <p className="mb-6 mt-1.5 text-[14px] leading-relaxed text-fg-soft">{sub}</p>
          {children}
        </motion.div>
      </AnimatePresence>
      <p className="mt-6 flex items-center justify-center gap-2 text-center text-[12px] text-fg-faint">
        <LockKeyhole className="size-3.5" />
        Staff only · every sign-in is recorded
      </p>
    </motion.div>
  );
}

const STEP_NAMES = ['Email', 'Code', 'Authenticator'] as const;

/** Where you are in sign-in: email → emailed code → authenticator. */
export function Steps({ at }: { at: 0 | 1 | 2 }) {
  return (
    <ol className="relative mb-7 grid grid-cols-3 gap-2" aria-label="Sign-in steps">
      {STEP_NAMES.map((name, i) => {
        const done = i < at;
        const current = i === at;
        return (
          <li key={name} aria-current={current ? 'step' : undefined} className="flex flex-col gap-2">
            <span className="relative h-1.5 overflow-hidden rounded-pill bg-[var(--glass)]">
              <motion.span
                className="absolute inset-y-0 left-0 rounded-pill bg-accent"
                initial={false}
                animate={{ width: done ? '100%' : current ? '55%' : '0%' }}
                transition={{ duration: 0.5, ease: EASE }}
              />
            </span>
            <span className={cn('text-[11.5px] font-semibold', current ? 'text-fg' : done ? 'text-fg-soft' : 'text-fg-faint')}>{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Six boxes for a 6-digit code: typing moves on, Backspace moves back, pasting fills them all.
 * One real value underneath, so password managers and SMS/email autofill still work.
 */
export function CodeInput({ value, onChange, onComplete, disabled, label = 'Code' }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; label?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const calm = useCalm();

  const set = (next: string) => {
    const v = next.replace(/\D/g, '').slice(0, 6);
    onChange(v);
    if (v.length === 6) onComplete?.(v);
    refs.current[Math.min(v.length, 5)]?.focus();
  };

  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (value[i]) set(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) {
        set(value.slice(0, i - 1) + value.slice(i));
        refs.current[i - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus();
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    set(e.clipboardData.getData('text'));
  };

  return (
    <div role="group" aria-label={label} className="grid grid-cols-6 gap-2 sm:gap-2.5">
      {Array.from({ length: 6 }, (_, i) => {
        const filled = !!value[i];
        const active = i === Math.min(value.length, 5);
        return (
          <motion.input
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            aria-label={`${label} digit ${i + 1}`}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            autoFocus={i === 0}
            disabled={disabled}
            maxLength={i === 0 ? 6 : 1}
            value={value[i] ?? ''}
            onChange={(e) => {
              const typed = e.target.value.replace(/\D/g, '');
              if (!typed) return;
              // A whole code arriving in one box (autofill) fills them all.
              if (typed.length > 1) set(typed);
              else set((value.slice(0, i) + typed + value.slice(i + 1)).slice(0, 6));
            }}
            onKeyDown={(e) => onKey(i, e)}
            onPaste={onPaste}
            onFocus={(e) => e.currentTarget.select()}
            animate={filled && !calm ? { scale: [1, 1.08, 1] } : { scale: 1 }}
            transition={{ duration: 0.22 }}
            className={cn(
              'glass h-14 w-full rounded-ctl text-center font-mono text-[22px] font-semibold text-fg caret-accent outline-none transition-[box-shadow,border-color] sm:h-16 sm:text-[24px]',
              'focus:ring-2 focus:ring-accent',
              filled && 'border-accent/50',
              active && !filled && 'ring-1 ring-accent/40',
            )}
          />
        );
      })}
    </div>
  );
}

/** Theme: dark → light → system, the same cycle as the dashboard's top bar. */
function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const next = theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark';
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <button
      type="button"
      onClick={(e) => switchTheme(next, setTheme, { x: e.clientX, y: e.clientY })}
      aria-label={`Theme: ${theme ?? 'system'} (switch to ${next})`}
      className="glass absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 grid size-11 place-items-center rounded-full text-fg-soft transition hover:text-fg sm:right-6 lg:top-6"
    >
      <Icon className="size-[18px]" />
    </button>
  );
}

/**
 * Wide screens: what the dashboard feels like, as floating tiles. Decorative only, with no
 * numbers or people, so nothing here can be mistaken for real figures.
 */
function Showcase() {
  const calm = useCalm();
  const float = (i: number) =>
    calm ? {} : { animate: { y: [0, -8, 0] }, transition: { duration: 6 + i, repeat: Infinity, ease: 'easeInOut' as const, delay: i * 0.4 } };
  const enter = (i: number) => ({
    initial: calm ? false : { opacity: 0, y: 24, scale: 0.96 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { duration: 0.7, ease: EASE, delay: 0.15 + i * 0.08 },
  });

  return (
    <aside aria-hidden className="relative hidden h-dvh min-h-0 overflow-hidden p-6 lg:flex">
      <div className="glass relative flex min-h-0 w-full flex-col justify-between gap-6 overflow-hidden rounded-tile p-8 xl:p-10">
        <div className="pointer-events-none absolute -left-32 bottom-[-120px] size-[420px] rounded-full bg-accent opacity-[0.18] blur-3xl" />

        <motion.div {...enter(0)} className="relative flex items-center gap-3">
          <Mark size={44} />
          <div>
            <div className="font-display text-[20px] font-bold tracking-tight">MyAlárinà Admin</div>
            <div className="text-[12.5px] text-fg-faint">For the MyAlárinà team</div>
          </div>
        </motion.div>

        <div className="relative grid min-h-0 grid-cols-6 gap-4 [@media(max-height:760px)]:hidden">
          <motion.div {...enter(1)} className="col-span-3">
            <motion.div {...float(0)} className="tile-solid flex h-[clamp(7rem,18dvh,10rem)] flex-col justify-between rounded-tile bg-tile-coral p-5">
              <ShieldAlert className="size-6" strokeWidth={1.8} />
              <div>
                <div className="font-display text-[19px] font-bold">Safety</div>
                <div className="text-[12.5px] opacity-75">Reports, handled with care</div>
              </div>
            </motion.div>
          </motion.div>
          <motion.div {...enter(2)} className="col-span-3">
            <motion.div {...float(1)} className="glass-strong flex h-[clamp(7rem,18dvh,10rem)] items-center justify-center rounded-tile p-5">
              <svg viewBox="0 0 120 120" className="size-28 -rotate-90">
                <circle cx="60" cy="60" r="48" fill="none" stroke="var(--glass)" strokeWidth="12" />
                <motion.circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray="301.6"
                  initial={{ strokeDashoffset: 301.6 }}
                  animate={{ strokeDashoffset: calm ? 90 : [301.6, 90, 140, 90] }}
                  transition={{ duration: calm ? 0 : 3.2, ease: 'easeInOut', repeat: calm ? 0 : Infinity, repeatType: 'reverse', repeatDelay: 1.5 }}
                />
              </svg>
            </motion.div>
          </motion.div>
          <motion.div {...enter(3)} className="col-span-2">
            <motion.div {...float(2)} className="tile-solid flex h-[clamp(6.5rem,16dvh,9rem)] flex-col justify-between rounded-tile bg-tile-sky p-5">
              <BadgeCheck className="size-6" strokeWidth={1.8} />
              <div className="font-display text-[16px] font-bold">Verification</div>
            </motion.div>
          </motion.div>
          <motion.div {...enter(4)} className="col-span-2">
            <motion.div {...float(3)} className="tile-solid flex h-[clamp(6.5rem,16dvh,9rem)] flex-col justify-between rounded-tile bg-tile-mint p-5">
              <UsersRound className="size-6" strokeWidth={1.8} />
              <div className="font-display text-[16px] font-bold">Circles</div>
            </motion.div>
          </motion.div>
          <motion.div {...enter(5)} className="col-span-2">
            <motion.div {...float(4)} className="tile-solid flex h-[clamp(6.5rem,16dvh,9rem)] flex-col justify-between rounded-tile bg-tile-sand p-5">
              <ScrollText className="size-6" strokeWidth={1.8} />
              <div className="font-display text-[16px] font-bold">Audit log</div>
            </motion.div>
          </motion.div>
        </div>

        <motion.div {...enter(6)} className="relative">
          <h2 className="font-display text-[34px] font-bold leading-[1.1] tracking-[-0.02em] xl:text-[40px]">
            Look after the people
            <br />
            who trust us.
          </h2>
          <p className="mt-3 max-w-md text-[14.5px] leading-relaxed text-fg-soft">
            Private by default. Every look is recorded, and only the tools your role needs are shown.
          </p>
        </motion.div>
      </div>
    </aside>
  );
}

/**
 * Phones and tablets: the top of the screen is the brand. The mark glows and breathes, the
 * dashboard's colour tiles float around it, and the sign-in sheet rises from the bottom.
 * Decorative only (no figures); hidden from screen readers.
 */
function MobileHero() {
  const calm = useCalm();
  const tiles = [
    { Icon: ShieldAlert, cls: 'bg-tile-coral left-[8%] top-[18%] -rotate-12', d: 0 },
    { Icon: BadgeCheck, cls: 'bg-tile-sky right-[10%] top-[14%] rotate-12', d: 1 },
    { Icon: UsersRound, cls: 'bg-tile-mint left-[14%] bottom-[14%] rotate-6', d: 2 },
    { Icon: ScrollText, cls: 'bg-tile-sand right-[12%] bottom-[18%] -rotate-6', d: 3 },
  ];
  return (
    <div aria-hidden className="relative flex min-h-[200px] flex-1 flex-col items-center justify-center overflow-hidden px-6 lg:hidden">
      {/* Accent light behind the mark. */}
      <motion.div
        className="absolute left-1/2 top-1/2 size-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent opacity-25 blur-[80px]"
        animate={calm ? undefined : { scale: [1, 1.15, 1], opacity: [0.22, 0.32, 0.22] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
      />
      {tiles.map(({ Icon, cls, d }) => (
        <motion.div
          key={d}
          initial={calm ? false : { opacity: 0, scale: 0.6 }}
          animate={calm ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, -10, 0] }}
          transition={
            calm
              ? { duration: 0 }
              : { opacity: { duration: 0.5, delay: 0.2 + d * 0.1 }, scale: { duration: 0.6, delay: 0.2 + d * 0.1, ease: EASE }, y: { duration: 5 + d, repeat: Infinity, ease: 'easeInOut' } }
          }
          className={cn('tile-solid absolute grid size-14 place-items-center rounded-[18px] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] [@media(max-height:640px)]:hidden', cls)}
        >
          <Icon className="size-6" strokeWidth={1.8} />
        </motion.div>
      ))}
      <motion.div
        initial={calm ? false : { opacity: 0, scale: 0.7 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.8, ease: EASE }}
        className="relative flex flex-col items-center text-center"
      >
        <span className="relative">
          {!calm && (
            <motion.span
              className="absolute inset-0 rounded-[22px] ring-2 ring-accent"
              animate={{ scale: [1, 1.35], opacity: [0.6, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          <Mark size={68} />
        </span>
        <div className="mt-4 font-display text-[26px] font-bold tracking-[-0.02em]">MyAlárinà Admin</div>
        <div className="mt-1 text-[13.5px] text-fg-soft">Look after the people who trust us.</div>
      </motion.div>
    </div>
  );
}

