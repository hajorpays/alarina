'use client';

import type { ReactNode } from 'react';

/** Single choice shown as large, tappable cards (mobile-first, accessible radio group). */
export function ChoiceGroup<T extends string>({
  name,
  legend,
  hint,
  options,
  value,
  onChange,
  error,
}: {
  name: string;
  legend: string;
  hint?: string;
  options: Record<T, string> | readonly { value: T; label: string; description?: string }[];
  value: T | null | undefined;
  onChange: (v: T) => void;
  error?: string;
}) {
  const list = Array.isArray(options)
    ? (options as readonly { value: T; label: string; description?: string }[])
    : (Object.entries(options) as [T, string][]).map(([v, label]) => ({
        value: v,
        label,
        description: undefined,
      }));
  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={error ? `${name}-error` : undefined}
    >
      <legend className="mb-1 text-subheadline font-medium text-ink">{legend}</legend>
      {hint && <p className="-mt-1 mb-1 text-subheadline text-ink-soft">{hint}</p>}
      {list.map((o) => {
        const checked = value === o.value;
        return (
          <label
            key={o.value}
            className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${checked ? 'border-clay bg-white' : 'border-line bg-white'}`}
          >
            <input
              type="radio"
              name={name}
              checked={checked}
              onChange={() => onChange(o.value)}
              className="mt-1 size-4 shrink-0 accent-[var(--color-clay)]"
            />
            <span>
              <span className="block font-medium text-ink">{o.label}</span>
              {o.description && (
                <span className="block text-subheadline text-ink-soft">{o.description}</span>
              )}
            </span>
          </label>
        );
      })}
      {error && (
        <p id={`${name}-error`} role="alert" className="text-subheadline text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Multiple choice shown as toggle chips. */
export function ChipGroup<T extends string>({
  legend,
  hint,
  options,
  value,
  onChange,
  max,
}: {
  legend: string;
  hint?: string;
  options: Record<T, string>;
  value: T[];
  onChange: (v: T[]) => void;
  max?: number;
}) {
  const atMax = max !== undefined && value.length >= max;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-subheadline font-medium text-ink">{legend}</legend>
      {hint && <p className="-mt-1 mb-1 text-subheadline text-ink-soft">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {(Object.entries(options) as [T, string][]).map(([k, label]) => {
          const on = value.includes(k);
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              disabled={!on && atMax}
              onClick={() => onChange(on ? value.filter((v) => v !== k) : [...value, k])}
              className={`min-h-11 rounded-full border px-4 text-subheadline transition-colors disabled:opacity-40 ${on ? 'border-ink bg-ink text-snow' : 'border-line bg-white text-ink hover:bg-sand'}`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Checkbox({
  id,
  checked,
  onChange,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-ink">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 size-5 shrink-0 accent-[var(--color-clay)]"
      />
      <span>{children}</span>
    </label>
  );
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-subheadline font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="min-h-12 rounded-2xl border border-line bg-white px-4 text-body text-ink focus:border-clay focus:outline-none"
      >
        {children}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="text-subheadline text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-subheadline text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Plain-language note on how an answer is used — CLAUDE.md §6.5 "explain which answers influence matching". */
export function UsageNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl bg-sand p-4 text-subheadline leading-relaxed text-ink-soft">
      {children}
    </p>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl bg-danger/10 p-3 text-subheadline text-danger">
      {message}
    </p>
  );
}

/** A short optional note (400 characters, matching MAX_INTRODUCTION_NOTE). */
export function NoteField({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-subheadline font-medium text-ink">
        {label} <span className="font-normal text-ink-soft">(optional)</span>
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={400}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="rounded-2xl border border-line bg-white px-4 py-3 text-body text-ink focus:border-clay focus:outline-none"
      />
      {hint && (
        <p id={`${id}-hint`} className="text-subheadline text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}
