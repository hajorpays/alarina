import { birthdayFits, birthdayIso, latestAdultBirthday, type BirthdayParts } from '@alarina/shared';
import { createElement, useState } from 'react';
import { View } from 'react-native';
import { useColors, useIsDark } from '@/theme/use-theme';

/** The app's own font: the page body has none, so a plain select would fall back to Times. */
const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Day, month and year lists (web build only). The browser's own date box treats its latest date
 * as a hint: typed dates and the iPhone wheel go past it, so an under-18 birthday could be
 * chosen. Here anything that would be too young, or isn't a real date, can't be picked.
 */
export function WebBirthday({ value, onChange, firstYear }: { value: string | null; onChange: (iso: string) => void; firstYear: number }) {
  const c = useColors();
  const dark = useIsDark();
  const [parts, setParts] = useState<BirthdayParts>(() => {
    const [y = 0, m = 0, d = 0] = (value ?? '').split('-').map(Number);
    return { y, m, d };
  });
  const latest = latestAdultBirthday();
  const newest = Number(latest.slice(0, 4));
  const years = Array.from({ length: newest - firstYear + 1 }, (_, i) => newest - i);

  const list = (key: keyof BirthdayParts, label: string, options: { n: number; text: string }[], flex: number) =>
    createElement(
      'select',
      {
        'aria-label': `Birthday ${label.toLowerCase()}`,
        value: parts[key] || '',
        onChange: (e: { target: { value: string } }) => {
          const next = { ...parts, [key]: Number(e.target.value) };
          setParts(next);
          if (next.y && next.m && next.d) onChange(birthdayIso(next));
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
      ...options.map((o) => createElement('option', { key: o.n, value: o.n, disabled: !birthdayFits({ ...parts, [key]: o.n }, latest) }, o.text)),
    );

  return (
    <View role="group" accessibilityLabel="Your birthday" style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
      {list('d', 'Day', Array.from({ length: 31 }, (_, i) => ({ n: i + 1, text: String(i + 1) })), 3)}
      {list('m', 'Month', MONTHS.map((text, i) => ({ n: i + 1, text })), 5)}
      {list('y', 'Year', years.map((n) => ({ n, text: String(n) })), 4)}
    </View>
  );
}
