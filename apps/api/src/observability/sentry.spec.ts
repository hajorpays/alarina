import { scrubText, startSentry } from './sentry';

describe('Sentry (ADR 0075)', () => {
  it('stays off without SENTRY_DSN', () => {
    delete process.env.SENTRY_DSN;
    expect(startSentry()).toBe(false);
  });

  it('scrubs email addresses, bearer tokens and long tokens from text', () => {
    expect(scrubText('No account for tolu@example.com')).toBe('No account for [email]');
    expect(scrubText('Authorization: Bearer abc.def-123')).toBe('Authorization: Bearer [redacted]');
    expect(scrubText('link 9f8e7d6c5b4a39281706f5e4d3c2b1a0ffeeddcc expired')).toBe('link [token] expired');
    expect(scrubText('Cannot read properties of undefined')).toBe('Cannot read properties of undefined');
  });
});
