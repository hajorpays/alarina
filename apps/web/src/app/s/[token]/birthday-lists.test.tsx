import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BirthdayLists } from './birthday-lists';

const pick = (label: string, value: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });
const off = (label: string, value: number) => screen.getByLabelText(label).querySelector<HTMLOptionElement>(`option[value="${value}"]`)!.disabled;

describe('BirthdayLists', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 5, 15, 12));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('offers no year under 18 and greys out a birthday still to come', () => {
    render(<BirthdayLists onChange={() => undefined} />);
    expect(screen.getByLabelText('Birthday year').querySelector('option[value="2010"]')).toBeNull();
    pick('Birthday year', 2009);
    expect(off('Birthday month', 7)).toBe(true);
    pick('Birthday month', 6);
    expect(off('Birthday day', 15)).toBe(false);
    expect(off('Birthday day', 16)).toBe(true);
  });

  it('answers only once all three are chosen', () => {
    const onChange = vi.fn();
    render(<BirthdayLists onChange={onChange} />);
    pick('Birthday day', 4);
    pick('Birthday month', 5);
    expect(onChange).not.toHaveBeenCalled();
    pick('Birthday year', 1996);
    expect(onChange).toHaveBeenCalledWith('1996-05-04');
  });
});
