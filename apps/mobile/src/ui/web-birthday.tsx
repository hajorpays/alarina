import { createElement, useState } from 'react';
import { View } from 'react-native';
import { useColors, useIsDark } from '@/theme/use-theme';

/** The app's own font: the page body has none, so a plain select would fall back to Times. */
const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

type Parts = { y: number; m: number; d: number };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const isoOf = (x: Date) => iso(x.getFullYear(), x.getMonth() + 1, x.getDate());

/** Whether some real date no later than `max` fits what's chosen so far (0 = not chosen yet). */
function fits({ y, m, d }: Parts, max: string): boolean {
  const day = d || 1;
  return (m ? [m] : MONTHS.map((_, i) => i + 1)).some((mm) => day <= new Date(y || 2000, mm, 0).getDate() && (!y || iso(y, mm, day) <= max));
}

/**
 * Day, month and year lists (web build only). The browser's own date box treats its latest date
 * as a hint: typed dates and the iPhone wheel go past it, so an under-18 birthday could be
 * chosen. Here anything that would be too young, or isn't a real date, can't be picked.
 */
export function WebBirthday({ value, onChange, minimumDate, maximumDate }: { value: string | null; onChange: (iso: string) => void; minimumDate: Date; maximumDate: Date }) {
  const c = useColors();
  const dark = useIsDark();
  const [parts, setParts] = useState<Parts>(() => {
    const [y = 0, m = 0, d = 0] = (value ?? '').split('-').map(Number);
    return { y, m, d };
  });
  const max = isoOf(maximumDate);
  const first = minimumDate.getFullYear();
  const years = Array.from({ length: maximumDate.getFullYear() - first + 1 }, (_, i) => maximumDate.getFullYear() - i);

  const list = (key: keyof Parts, label: string, options: { n: number; text: string }[], flex: number) =>
    createElement(
      'select',
      {
        'aria-label': `Birthday ${label.toLowerCase()}`,
        value: parts[key] || '',
        onChange: (e: { target: { value: string } }) => {
          const next = { ...parts, [key]: Number(e.target.value) };
          setParts(next);
          if (next.y && next.m && next.d) onChange(iso(next.y, next.m, next.d));
        },
        style: {
          appearance: 'none',
          border: 'none',
          colorScheme: dark ? 'dark' : 'light',
          backgroundColor: c.fill,
          color: parts[key] ? c.label : c.secondaryLabel,
          fontFamily: SYSTEM_FONT,
          fontSize: 17,
          fontWeight: 700,
          height: 52,
          padding: '0 8px',
          borderRadius: 999,
          flex,
          minWidth: 0,
          textAlign: 'center',
          textAlignLast: 'center',
          cursor: 'pointer',
        },
      },
      createElement('option', { value: '', disabled: true }, label),
      ...options.map((o) => createElement('option', { key: o.n, value: o.n, disabled: !fits({ ...parts, [key]: o.n }, max) }, o.text)),
    );

  return (
    <View role="group" accessibilityLabel="Your birthday" style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
      {list('d', 'Day', Array.from({ length: 31 }, (_, i) => ({ n: i + 1, text: String(i + 1) })), 3)}
      {list('m', 'Month', MONTHS.map((text, i) => ({ n: i + 1, text })), 5)}
      {list('y', 'Year', years.map((n) => ({ n, text: String(n) })), 4)}
    </View>
  );
}
