'use client';

import { Dialog } from 'radix-ui';
import { X } from 'lucide-react';
import { AnimatePresence, motion, useDragControls } from 'motion/react';
import type { ReactNode } from 'react';
import { useCalm } from '@/lib/appearance';
import { cn } from '@/lib/cn';
import { usePhone } from '@/lib/use-phone';

/**
 * A glass panel that slides in from the right (details, decisions), or a centred dialog
 * (`side="center"`, confirmations). Focus-trapped and closable with Escape (Radix).
 * On phones both are an iOS sheet (HIG): rising from the bottom with a grabber, a centred title,
 * a round close button, drag down to dismiss, full-width buttons above the home indicator.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  side = 'right',
  footer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  side?: 'right' | 'center';
  footer?: ReactNode;
}) {
  const calm = useCalm();
  const phone = usePhone();
  const t = calm ? { duration: 0 } : { type: 'spring' as const, stiffness: 320, damping: 34 };

  const motionProps = phone
    ? {
        initial: { y: '100%' },
        animate: { y: 0 },
        exit: { y: '100%' },
        transition: calm ? { duration: 0 } : { type: 'spring' as const, stiffness: 380, damping: 40 },
        drag: 'y' as const,
        dragConstraints: { top: 0, bottom: 0 },
        dragElastic: { top: 0, bottom: 0.6 },
        dragListener: false,
      }
    : {
        initial: side === 'right' ? { x: '104%' } : { opacity: 0, scale: 0.94 },
        animate: side === 'right' ? { x: 0 } : { opacity: 1, scale: 1 },
        exit: side === 'right' ? { x: '104%' } : { opacity: 0, scale: 0.96 },
        transition: t,
      };

  const controls = useDragControls();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] max-md:bg-black/40 max-md:backdrop-blur-none"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount>
              <motion.div
                {...motionProps}
                dragControls={phone ? controls : undefined}
                onDragEnd={
                  phone
                    ? (_, info) => {
                        if (info.offset.y > 120 || info.velocity.y > 600) onOpenChange(false);
                      }
                    : undefined
                }
                className={cn(
                  'glass-strong fixed z-50 flex flex-col text-fg',
                  phone
                    ? 'inset-x-0 bottom-0 max-h-[94dvh] rounded-t-[14px] !border-0 bg-[var(--ios-bar)] backdrop-blur-2xl backdrop-saturate-150'
                    : side === 'right'
                      ? 'inset-2 rounded-tile !bg-bg sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[min(560px,calc(100vw-24px))]'
                      : 'left-1/2 top-1/2 max-h-[calc(100dvh-24px)] w-[min(460px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-tile !bg-bg',
                )}
              >
                {phone ? (
                  <div className="touch-none select-none" onPointerDown={(e) => controls.start(e)}>
                    <div aria-hidden className="mx-auto mt-[5px] h-[5px] w-9 rounded-full bg-[var(--ios-gray)] opacity-50" />
                    <div className="relative flex min-h-[44px] items-center justify-center px-14 pt-1.5">
                      <Dialog.Title className="truncate text-center text-[17px] font-semibold">{title}</Dialog.Title>
                      <Dialog.Close
                        className="absolute right-4 top-1/2 grid size-[30px] -translate-y-1/2 place-items-center rounded-full bg-[var(--ios-fill)] text-[var(--ios-gray)]"
                        aria-label="Close"
                      >
                        <X className="size-[15px]" strokeWidth={3} />
                      </Dialog.Close>
                    </div>
                    {description ? (
                      <Dialog.Description className="px-5 pb-2 text-center text-[13px] text-[var(--ios-gray)]">{description}</Dialog.Description>
                    ) : (
                      <Dialog.Description className="sr-only">Details</Dialog.Description>
                    )}
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-4 p-5 pb-3 sm:p-6 sm:pb-3">
                    <div>
                      <Dialog.Title className="font-display text-[20px] font-bold tracking-tight">{title}</Dialog.Title>
                      {description ? (
                        <Dialog.Description className="mt-1 text-[13px] text-fg-soft">{description}</Dialog.Description>
                      ) : (
                        <Dialog.Description className="sr-only">Details</Dialog.Description>
                      )}
                    </div>
                    <Dialog.Close className="glass grid size-9 place-items-center rounded-full text-fg-soft hover:text-fg" aria-label="Close">
                      <X className="size-4" />
                    </Dialog.Close>
                  </div>
                )}
                <div className={cn('min-h-0 flex-1 overflow-y-auto', phone ? 'px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2' : 'px-5 pb-5 sm:px-6 sm:pb-6')}>
                  {children}
                </div>
                {footer && (
                  <div
                    className={cn(
                      'flex gap-2 border-t border-edge',
                      phone
                        ? 'flex-col-reverse border-[var(--ios-separator)] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 [&>*]:!h-[50px] [&>*]:w-full [&>*]:!rounded-[12px] [&>*]:!text-[17px]'
                        : 'flex-wrap justify-end p-4',
                    )}
                  >
                    {footer}
                  </div>
                )}
              </motion.div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
