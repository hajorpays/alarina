import { describe, expect, it } from 'vitest';
import {
  invitationLink,
  invitationSmsText,
  nominatorVisibleStatus,
  whatsappShareText,
  whatsappUrl,
} from './nominations';

describe('nominatorVisibleStatus', () => {
  it('makes accept and decline indistinguishable unless the nominee opted to share', () => {
    expect(nominatorVisibleStatus('ACCEPTED', false)).toBe('RESPONDED');
    expect(nominatorVisibleStatus('DECLINED', false)).toBe('RESPONDED');
    expect(nominatorVisibleStatus('DECLINED', true)).toBe('RESPONDED');
    expect(nominatorVisibleStatus('ACCEPTED', true)).toBe('JOINED');
  });

  it('maps other states', () => {
    expect(nominatorVisibleStatus('PENDING', false)).toBe('SENT');
    expect(nominatorVisibleStatus('EXPIRED', false)).toBe('EXPIRED');
    expect(nominatorVisibleStatus('WITHDRAWN', false)).toBe('WITHDRAWN');
  });
});

describe('invitation wording is discreet', () => {
  const link = invitationLink('https://alarina.example', 'tok');
  const texts = [invitationSmsText('Adaeze', link), whatsappShareText('Tolu', link)];
  it.each(['date', 'dating', 'match', 'love', 'romance', 'relationship', 'single', 'partner'])(
    'never mentions "%s"',
    (word) => {
      for (const t of texts) expect(t.toLowerCase()).not.toMatch(new RegExp(`\\b${word}`));
    },
  );

  it('builds links and WhatsApp URLs', () => {
    expect(link).toBe('https://alarina.example/i/tok');
    const url = whatsappUrl('+2348031234567', 'Hi & bye');
    expect(url).toBe('https://wa.me/2348031234567?text=Hi%20%26%20bye');
  });
});
