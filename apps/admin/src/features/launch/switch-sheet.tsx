'use client';

import { ArrowRight, Check, Heart, MessagesSquare, Plus, UserRound, UsersRound, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Dialog } from 'radix-ui';
import { useEffect, useState } from 'react';
import { ActionError } from '@/components/ui/confirm';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { usePhone } from '@/lib/use-phone';

const OUT = [0.22, 0.9, 0.24, 1] as const;
/** Long enough to see how things are now before they change. */
const SEE_NOW_MS = 1100;

/**
 * Starting Founding Circles, or opening to everyone (ADR 0083). Instead of explaining it, a small
 * phone shows Discover as it is now and then as it will be; one line, one button.
 */
export function SwitchSheet({ open, opening, done, met, total, busy, error, onClose, onConfirm }: { open: boolean; /** True when this opens the pool, false when it starts Founding Circles. */ opening: boolean; /** It went through: says so, and waits for Done. */ done: boolean; met: number; total: number; busy: boolean; error: unknown; onClose: () => void; onConfirm: () => void }) {
  const calm = useCalm();
  const phone = usePhone();
  // Done takes the same spot as Start, so an impatient extra tap must not close the good news.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!done) return setSettled(false);
    const t = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(t);
  }, [done]);
  const from = phone ? { y: '100%' } : { opacity: 0, y: 24, scale: 0.97 };
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} />
            </Dialog.Overlay>
            <div className="pointer-events-none fixed inset-0 z-50 grid items-end md:place-items-center md:p-6">
              <Dialog.Content asChild forceMount aria-describedby="launch-what">
                <motion.div
                  initial={calm ? false : from}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={calm ? { opacity: 0 } : { ...from, transition: { duration: 0.2, ease: 'easeIn' } }}
                  transition={calm ? { duration: 0 } : { duration: 0.32, ease: OUT }}
                  className="pointer-events-auto relative grid max-h-[96dvh] w-full overflow-y-auto rounded-t-[32px] bg-bg text-fg md:w-[min(820px,100%)] md:grid-cols-[1fr_1.05fr] md:overflow-hidden md:rounded-[36px]"
                >
                  <div className="grid h-[340px] place-items-center bg-tile-ink md:h-[min(600px,92dvh)]">
                    {/* The whole phone, always: scaled to fit rather than cut off. */}
                    <div className="relative h-[308px] w-[138px] md:h-[504px] md:w-[225px] [@media(max-height:640px)]:md:h-[420px] [@media(max-height:640px)]:md:w-[188px]">
                      <div className="absolute left-0 top-0 origin-top-left scale-[0.55] md:scale-90 [@media(max-height:640px)]:md:scale-75">
                        <Phone opening={opening} />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:p-10">
                    <motion.div
                      key={done ? 'done' : 'ask'}
                      role={done ? 'status' : undefined}
                      className="flex flex-1 flex-col justify-center"
                      initial={calm || !done ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: calm ? 0 : 0.32, ease: OUT }}
                    >
                      {done ? <Tick calm={calm} /> : null}
                      <Dialog.Title className="font-display text-[36px] font-extrabold leading-[1] tracking-tighter md:text-[48px]">{done ? (opening ? 'You’re open' : 'It’s on') : opening ? 'Open to everyone?' : 'Start Founding Circles?'}</Dialog.Title>
                      <Dialog.Description id="launch-what" className="mt-4 text-balance text-[17px] leading-snug text-fg-soft">
                        {done
                          ? opening
                            ? 'Singles who said yes can see each other now.'
                            : 'Discover now says “Opening soon”.'
                          : opening
                            ? 'Singles who said yes start seeing each other.'
                            : 'Singles meet only through circles, until you open.'}
                      </Dialog.Description>
                      {opening && !done ? (
                        <div className="mt-7 flex items-center gap-3">
                          <div className="flex gap-1.5" aria-hidden>
                            {Array.from({ length: total }, (_, i) => (
                              <span key={i} className={cn('h-2 w-9 rounded-full', i < met ? 'bg-accent' : 'bg-fg/15')} />
                            ))}
                          </div>
                          <span className="text-[14px] font-semibold">{`${met} of ${total} goals met`}</span>
                        </div>
                      ) : null}
                    </motion.div>
                    {error ? <div className="mt-5"><ActionError error={error} /></div> : null}
                    <button
                      onClick={done ? () => settled && onClose() : onConfirm}
                      disabled={busy}
                      aria-busy={busy}
                      className={cn(done ? 'bg-fg text-bg' : 'bg-accent text-accent-fg', 'group relative mt-8 flex h-16 w-full items-center justify-between overflow-hidden rounded-full pl-7 pr-2.5 text-[18px] font-bold transition-[transform,background-color] active:scale-[0.98]')}
                    >
                      {/* Busy: the button is the progress bar (docs/motion.md). */}
                      {busy ? <motion.span aria-hidden className="absolute inset-y-0 left-0 bg-black/15" initial={{ width: 0 }} animate={{ width: '92%' }} transition={{ duration: calm ? 0 : 2.4, ease: 'easeOut' }} /> : null}
                      <span className="relative">{done ? 'Done' : busy ? (opening ? 'Opening…' : 'Starting…') : opening ? 'Open now' : 'Start now'}</span>
                      <span className="relative grid size-11 place-items-center rounded-full bg-white text-[#111114] transition-transform group-hover:translate-x-0.5">
                        {done ? <Check className="size-5" strokeWidth={3} /> : <ArrowRight className="size-5" />}
                      </span>
                    </button>
                    <p className="mt-4 text-center text-[13.5px] text-fg-soft">{done ? 'Reaches everyone within 10 seconds.' : 'You can switch back any time.'}</p>
                  </div>

                  <Dialog.Close disabled={busy} aria-label="Close" className="absolute right-4 top-4 grid size-11 place-items-center rounded-full text-white transition-transform active:scale-90 md:right-5 md:top-5 md:text-fg">
                    <X className="size-5" />
                  </Dialog.Close>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** A tick that draws itself: the change went through. */
function Tick({ calm }: { calm: boolean }) {
  return (
    <svg viewBox="0 0 52 40" className="mb-5 h-12 w-16 fill-none stroke-accent" aria-hidden>
      <motion.path d="M4 21 L19 35 L48 5" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: calm ? 0 : 0.42, ease: OUT }} />
    </svg>
  );
}

/** Discover, before and after. Example photos only (the app's own model photos), never members. */
function Phone({ opening }: { opening: boolean }) {
  const calm = useCalm();
  const [after, setAfter] = useState(calm);
  useEffect(() => {
    if (calm) return;
    const t = setTimeout(() => setAfter(true), SEE_NOW_MS);
    return () => clearTimeout(t);
  }, [calm]);
  const waiting = opening ? !after : after;
  return (
    <div aria-hidden className="h-[560px] w-[250px] shrink-0 rounded-[42px] bg-[#0b0b0d] p-[7px] ring-1 ring-white/20">
      <div className="relative h-full overflow-hidden rounded-[35px] bg-[#f6f6f9] text-[#111114]">
        <div className="mx-auto mt-2.5 h-[18px] w-[70px] rounded-full bg-[#0b0b0d]" />
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={waiting ? 'waiting' : 'open'}
            className="px-4 pt-3"
            initial={calm ? false : { x: 250 }}
            animate={{ x: 0 }}
            exit={calm ? { opacity: 0 } : { x: -250 }}
            transition={calm ? { duration: 0 } : { duration: 0.42, ease: OUT }}
          >
            <p className="font-display text-[23px] font-extrabold leading-tight tracking-tight">{waiting ? 'Opening soon' : 'Discover'}</p>
            {waiting ? (
              <div className="mt-2 flex gap-1">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-black/10">
                    <motion.span className="block h-full rounded-full bg-[#f2444b]" initial={calm ? false : { width: 0 }} animate={{ width: i < 3 ? '100%' : 0 }} transition={calm ? { duration: 0 } : { delay: 0.35 + i * 0.1, duration: 0.3 }} />
                  </span>
                ))}
              </div>
            ) : null}
            <div className={cn('relative mt-3 overflow-hidden rounded-[24px] bg-[#1c1c1e]', waiting ? 'h-[286px]' : 'h-[300px]')}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a small static picture of our own */}
              <img src={waiting ? '/launch/m-tunde.webp' : '/launch/w-amara.webp'} alt="" className="size-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/0 via-55%" />
              <p className="absolute inset-x-4 bottom-4 pr-12 font-display text-[21px] font-extrabold leading-[1.05] tracking-tight text-white">{waiting ? 'Who makes everyone laugh?' : 'Amara, 29'}</p>
              <span className="absolute bottom-3.5 right-3.5 grid size-10 place-items-center rounded-full bg-white">{waiting ? <Plus className="size-4" strokeWidth={2.6} /> : <Heart className="size-4" strokeWidth={2.6} />}</span>
            </div>
            <div className="mt-3 grid h-11 place-items-center rounded-full bg-[#f2444b] text-[14px] font-bold text-white">{waiting ? 'Invite on WhatsApp' : 'Interested'}</div>
          </motion.div>
        </AnimatePresence>
        <div className="absolute inset-x-3 bottom-3 flex h-12 items-center justify-around rounded-full bg-white text-black/45">
          <Heart className="size-5 text-[#f2444b]" />
          <UsersRound className="size-5" />
          <MessagesSquare className="size-5" />
          <UserRound className="size-5" />
        </div>
      </div>
    </div>
  );
}
