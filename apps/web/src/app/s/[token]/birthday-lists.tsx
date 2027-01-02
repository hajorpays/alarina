'use client';

import { useState } from 'react';
import { birthdayFits, birthdayIso, latestAdultBirthday, type BirthdayParts } from '@alarina/shared';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Day, month and year lists where an under-18 birthday, or a date that isn't real, can't be picked. */
export function BirthdayLists({ value, onChange }: { value?: string; onChange: (iso: string) => void }) {
  const [parts, setParts] = useState<BirthdayParts>(() => {
    const [y = 0, m = 0, d = 0] = (value ?? '').split('-').map(Number);
    return { y, m, d };
  });
  const latest = latestAdultBirthday();
  const newest = Number(latest.slice(0, 4));

  const list = (key: keyof BirthdayParts, label: string, options: { n: number; text: string }[], width: string) => (
    <select
      aria-label={`Birthday ${label.toLowerCase()}`}
      value={parts[key] || ''}
      onChange={(e) => {
        const next = { ...parts, [key]: Number(e.target.value) };
        setParts(next);
        if (next.y && next.m && next.d) onChange(birthdayIso(next));
      }}
      className={`h-14 min-w-0 appearance-none rounded-2xl bg-white px-2 text-center text-headline ring-1 ring-line [text-align-last:center] focus:outline-none focus:ring-2 focus:ring-clay ${width} ${parts[key] ? 'text-ink' : 'text-ink-soft'}`}
    >
      <option value="" disabled>
        {label}
      </option>
      {options.map((o) => (
        <option key={o.n} value={o.n} disabled={!birthdayFits({ ...parts, [key]: o.n }, latest)}>
          {o.text}
        </option>
      ))}
    </select>
  );

  return (
    <div role="group" aria-label="Your birthday" className="flex gap-2">
      {list('d', 'Day', Array.from({ length: 31 }, (_, i) => ({ n: i + 1, text: String(i + 1) })), 'flex-[3]')}
      {list('m', 'Month', MONTHS.map((text, i) => ({ n: i + 1, text })), 'flex-[5]')}
      {list('y', 'Year', Array.from({ length: 83 }, (_, i) => ({ n: newest - i, text: String(newest - i) })), 'flex-[4]')}
    </div>
  );
}
