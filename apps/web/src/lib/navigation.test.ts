import { describe, expect, it } from 'vitest';
import { safeNext } from './navigation';

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/t/abc')).toBe('/t/abc');
    expect(safeNext('/onboarding?step=3')).toBe('/onboarding?step=3');
  });
  it('rejects anything that could leave the site', () => {
    for (const bad of [
      '//evil.example',
      'https://evil.example',
      '/\\evil.example',
      'home',
      '',
      undefined,
      ['/x'],
    ]) {
      expect(safeNext(bad)).toBe('/home');
    }
  });
});
