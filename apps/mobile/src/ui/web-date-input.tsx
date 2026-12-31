import { createElement } from 'react';
import { useColors, useIsDark } from '@/theme/use-theme';

/** The app's own font: the page body has none, so a plain input would fall back to Times. */
const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

const toIsoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The browser's own date picker (web build only; the phone uses the system picker). Values are
 * "YYYY-MM-DD", the same as the API.
 */
export function WebDateInput({
  value,
  onChange,
  minimumDate,
  maximumDate,
  label,
  wide,
}: {
  value: string | null;
  onChange: (iso: string) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  label: string;
  /** Fill the row (birthday step) rather than sit at the end of it. */
  wide?: boolean;
}) {
  const c = useColors();
  const dark = useIsDark();
  return createElement('input', {
    type: 'date',
    'aria-label': label,
    value: value ?? '',
    min: minimumDate ? toIsoDate(minimumDate) : undefined,
    max: maximumDate ? toIsoDate(maximumDate) : undefined,
    onChange: (e: { target: { value: string } }) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onChange(e.target.value);
    },
    style: {
      appearance: 'none',
      border: 'none',
      outline: 'none',
      colorScheme: dark ? 'dark' : 'light',
      background: c.fill,
      color: c.label,
      fontFamily: SYSTEM_FONT,
      fontSize: 17,
      fontWeight: 700,
      height: wide ? 52 : 40,
      padding: '0 16px',
      borderRadius: 999,
      alignSelf: wide ? 'stretch' : undefined,
      width: wide ? '100%' : undefined,
      boxSizing: 'border-box',
      textAlign: 'center',
      cursor: 'pointer',
      accentColor: c.tint,
    },
  });
}
