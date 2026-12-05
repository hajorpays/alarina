import { describe, expect, it } from 'vitest';
import { passwordProblem } from './password';

describe('passwordProblem', () => {
  it('accepts a long, uncommon password', () => {
    expect(passwordProblem('lagoon-mango-73')).toBeNull();
  });
  it('rejects short, common, repetitive and email-based passwords', () => {
    expect(passwordProblem('short1')).toMatch(/at least 10/);
    expect(passwordProblem('Password123')).toMatch(/too easy/);
    expect(passwordProblem('aaaaabbbbbb')).toMatch(/too easy/);
    expect(passwordProblem('tolu.ade-2026!', 'tolu.ade@example.com')).toMatch(/email/);
  });
});
