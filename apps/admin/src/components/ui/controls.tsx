'use client';

import { Slider as RSlider, Switch as RSwitch } from 'radix-ui';
import { Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'glass' | 'ghost' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110',
  glass: 'glass hover:bg-[var(--glass-hover)] text-fg',
  ghost: 'text-fg-soft hover:text-fg hover:bg-[var(--glass)]',
  danger: 'bg-bad text-white hover:brightness-110',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  busy?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'glass', size = 'md', busy, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || busy}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-pill font-semibold transition-[filter,background,transform] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-8 px-3 text-[12.5px]' : 'h-10 px-4 text-[14px]',
        // Phones: 44pt touch targets and iOS text sizes (15pt small, 17pt regular).
        size === 'sm' ? 'max-md:min-h-[36px] max-md:text-[15px]' : 'max-md:min-h-[44px] max-md:px-5 max-md:text-[17px]',
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/** A round glass icon button (top bar, tile corners). Always give it a label. */
export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        'glass inline-flex size-10 items-center justify-center rounded-full text-fg-soft transition hover:bg-[var(--glass-hover)] hover:text-fg active:scale-95',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

type ChipTone = 'neutral' | 'ok' | 'warn' | 'bad' | 'accent';
const CHIP: Record<ChipTone, string> = {
  neutral: 'bg-[var(--glass)] text-fg-soft border border-edge',
  ok: 'bg-ok/15 text-ok',
  warn: 'bg-warn/15 text-warn',
  bad: 'bg-bad/15 text-bad',
  accent: 'bg-accent-soft text-accent',
};

export function Chip({ tone = 'neutral', children, className, dot }: { tone?: ChipTone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 text-[11.5px] font-semibold', CHIP[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/** A toggle with a springy thumb. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <RSwitch.Root
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-300 disabled:opacity-50',
        // Phones: the iOS switch, 51×31 with a 27pt thumb, system green when on.
        'max-md:h-[31px] max-md:w-[51px] max-md:p-[2px]',
        checked ? 'bg-ok max-md:bg-[var(--ios-green)]' : 'bg-[rgb(127_127_127/0.35)] max-md:bg-[var(--ios-fill-strong)]',
      )}
    >
      <RSwitch.Thumb asChild>
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 32 }}
          className={cn(
            'block size-6 rounded-full bg-white shadow-md max-md:size-[27px] max-md:shadow-[0_3px_8px_rgb(0_0_0/0.15),0_3px_1px_rgb(0_0_0/0.06)]',
            checked ? 'ml-auto' : 'ml-0',
          )}
        />
      </RSwitch.Thumb>
    </RSwitch.Root>
  );
}

export function Slider({ value, onChange, min, max, step, label }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string }) {
  return (
    <RSlider.Root
      value={[value]}
      onValueChange={(v) => onChange(v[0] ?? value)}
      min={min}
      max={max}
      step={step}
      aria-label={label}
      className="relative flex h-6 w-full touch-none select-none items-center"
    >
      <RSlider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-[rgb(127_127_127/0.3)]">
        <RSlider.Range className="absolute h-full bg-accent" />
      </RSlider.Track>
      <RSlider.Thumb className="block size-5 rounded-full border border-edge bg-white shadow-md transition-transform hover:scale-110" />
    </RSlider.Root>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={cn(
        'glass h-11 w-full rounded-ctl px-4 text-[14px] text-fg placeholder:text-fg-faint focus:outline-none focus:ring-2 focus:ring-accent',
        className,
      )}
      {...rest}
    />
  );
});

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-semibold text-fg-soft">{label}</span>
      {children}
      {hint && <span className="text-[12px] text-fg-faint">{hint}</span>}
    </label>
  );
}
