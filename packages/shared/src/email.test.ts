import { describe, expect, it } from 'vitest';
import { invitationEmail } from './nominations';
import { isEmailContact, maskEmail, normalizeEmail } from './email';

describe('normalizeEmail', () => {
  it('maps every alias of one inbox to the same address', () => {
    for (const v of ['saliu+admin@gmail.com', 's.a.liu@gmail.com', 'Saliu+x.y@GoogleMail.com', 'saliu@gmail.com']) {
      expect(normalizeEmail(v)).toBe('saliu@gmail.com');
    }
    expect(normalizeEmail('tolu+work@outlook.com')).toBe('tolu@outlook.com');
    expect(normalizeEmail('tolu+a@icloud.com')).toBe('tolu@icloud.com');
    // Dots only matter at Gmail.
    expect(normalizeEmail('tolu.ade@outlook.com')).toBe('tolu.ade@outlook.com');
    // Unknown domains keep their "+": it may be a different mailbox there.
    expect(normalizeEmail('tolu+ops@aysynclabs.com')).toBe('tolu+ops@aysynclabs.com');
    // Nothing left before the "+" is not an address.
    expect(normalizeEmail('+x@gmail.com')).toBeNull();
  });
  it('trims and lower-cases valid addresses', () => {
    expect(normalizeEmail('  Tolu.Ade@Gmail.COM ')).toBe('toluade@gmail.com');
    expect(normalizeEmail('a@b.co')).toBe('a@b.co');
  });
  it('rejects things that are not addresses', () => {
    for (const v of [
      '',
      'tolu',
      'tolu@',
      '@gmail.com',
      'tolu@gmail',
      'to lu@gmail.com',
      'a@b..com',
    ])
      expect(normalizeEmail(v)).toBeNull();
  });
});

describe('maskEmail', () => {
  it('keeps only the first two characters and the domain', () => {
    expect(maskEmail('tolu.ade@gmail.com')).toBe('to•••@gmail.com');
    expect(maskEmail('a@b.co')).toBe('a•••@b.co');
  });
});

describe('isEmailContact', () => {
  it('tells an address from an E.164 number', () => {
    expect(isEmailContact('tolu@gmail.com')).toBe(true);
    expect(isEmailContact('+2348031234567')).toBe(false);
  });
});

describe('invitationEmail', () => {
  const m = invitationEmail('Adaeze', 'Tolu', 'https://app.alarina.test/i/abc', 14);
  it('is discreet in the subject and preview', () => {
    expect(m.subject).toBe('Adaeze sent you a private invitation');
    const preview = (m.subject + m.text.slice(0, 120)).toLowerCase();
    expect(preview).not.toMatch(/dating|match|love|relationship|romance/);
  });
  it('carries the link in both parts', () => {
    expect(m.text).toContain('https://app.alarina.test/i/abc');
    expect(m.html).toContain('href="https://app.alarina.test/i/abc"');
  });
  it('escapes names in the HTML', () => {
    const x = invitationEmail('<b>A</b>', 'T', 'https://x.test/i/a', 14);
    expect(x.html).not.toContain('<b>A</b>');
  });
  it('can leave the nominator unnamed, saying only how they know the person', async () => {
    const { ANONYMOUS_SENDER, senderLabel } = await import('./nominations');
    expect(senderLabel(null, 'FAMILY')).toBe('A family member');
    expect(senderLabel('Adaeze', 'FAMILY')).toBe('Adaeze');
    const x = invitationEmail(ANONYMOUS_SENDER.FRIEND, 'Tolu', 'https://x.test/i/a', 14, true);
    expect(x.subject).toBe('A friend sent you a private invitation');
    expect(x.text).toContain('They chose not to share their name.');
    expect(x.text).toContain('without them being told');
    expect(x.html.toLowerCase()).toContain('they chose not to share their name');
  });
});

describe('sign-in code and nudge emails', () => {
  it('puts the code in the subject and body, and nothing personal', async () => {
    const { signInCodeEmail, notificationEmail } = await import('./notifications');
    const m = signInCodeEmail('123456', 5);
    expect(m.subject).toBe('123456 is your MyAlárinà code');
    expect(m.text).toContain('expires in 5 minutes');
    const n = notificationEmail('https://app.alarina.test/');
    expect(n.text).toContain('https://app.alarina.test/home');
    expect(`${n.subject} ${n.text}`.toLowerCase()).not.toMatch(
      /dating|match|love|relationship|introduc|message from/,
    );
  });
});
