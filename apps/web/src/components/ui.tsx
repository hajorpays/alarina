import Link from 'next/link';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { Logo } from './brand';

export function Wordmark({ className = '' }: { className?: string }) {
  return <Logo className={className} size={28} />;
}

/** Translucent, sticky top bar in the iOS style. */
export function SiteHeader({ right, left }: { right?: ReactNode; left?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-ivory/70 shadow-[inset_0_-1px_0_rgb(20_33_61/0.06)] backdrop-blur-2xl backdrop-saturate-[1.6]">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        {left ?? (
          <Link href="/" aria-label="MyAlárinà home" className="site-brand rounded-lg">
            <Wordmark />
          </Link>
        )}
        {right}
      </div>
    </header>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'dark';
  busy?: boolean;
};

export const buttonStyles = {
  base: 'inline-flex min-h-[3.125rem] select-none items-center justify-center gap-2 rounded-full px-6 text-headline font-semibold transition-[transform,background-color,box-shadow,opacity] duration-300 ease-[var(--ease-spring)] active:scale-[0.97] active:opacity-80 active:duration-100 disabled:cursor-not-allowed disabled:active:scale-100',
  primary:
    'bg-ink text-snow shadow-[0_14px_30px_-14px_rgb(20_33_61/0.7)] hover:bg-indigo-soft disabled:bg-ink/40 disabled:shadow-none',
  dark: 'bg-ink text-snow hover:bg-indigo-soft disabled:bg-ink/40',
  /** On navy panels and photos. */
  light:
    'bg-white text-ink shadow-[0_14px_30px_-14px_rgb(0_0_0/0.5)] hover:bg-blush disabled:opacity-50',
  secondary: 'bg-white text-ink ring-1 ring-ink/15 hover:bg-sand disabled:opacity-50',
  quiet: 'bg-transparent px-0! text-clay underline-offset-4 hover:underline disabled:opacity-50',
} as const;

/** Class string for links styled as buttons. */
export function linkButton(variant: Exclude<keyof typeof buttonStyles, 'base'> = 'primary') {
  return `${buttonStyles.base} ${buttonStyles[variant]}`;
}

export function Button({
  variant = 'primary',
  busy,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${buttonStyles.base} ${buttonStyles[variant]} ${className}`}
    >
      {busy ? (
        <>
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
          />
          Please wait…
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function TextField({
  label,
  hint,
  error,
  id,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  id: string;
}) {
  const describedBy =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="px-1 text-subheadline font-semibold text-ink">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="min-h-[3.25rem] rounded-2xl border border-line bg-white px-4 text-body text-ink shadow-[inset_0_1px_2px_rgb(20_33_61/0.04)] transition-shadow placeholder:text-ink-soft/50 focus:border-clay focus:shadow-[0_0_0_4px_rgb(91_75_219/0.14)] focus:outline-none aria-[invalid=true]:border-danger"
        {...rest}
      />
      {hint && (
        <p id={`${id}-hint`} className="px-1 text-footnote text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="px-1 text-footnote text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`glass rounded-[28px] p-5 sm:p-6 ${className}`}>{children}</section>;
}

/** Small rounded status label. */
export function Pill({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'good' | 'dark';
  className?: string;
}) {
  const tones = {
    neutral: 'bg-sand text-ink-soft',
    accent: 'bg-blush text-clay-deep',
    good: 'bg-sage/15 text-sage',
    dark: 'glass-dark',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-semibold ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** iOS-style large title block. */
export function PageTitle({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="animate-rise">
      {eyebrow && (
        <p className="text-footnote font-semibold uppercase tracking-[0.18em] text-ink-soft">
          {eyebrow}
        </p>
      )}
      <h1 className="mt-2 font-title text-[2.75rem] leading-[1.02] text-ink sm:text-6xl">
        {title}
      </h1>
      {children && <div className="mt-3 text-body leading-relaxed text-ink-soft">{children}</div>}
    </div>
  );
}
