import { describe, expect, it } from 'vitest';
import { LOVE_WORDS, WORD_THEMES, wordDayNumber, wordDeck, wordForDay, wordRef, wordsFor } from './companion';

describe('words for the day', () => {
  it('every word has its own chapter and its own verse', () => {
    const chapters = LOVE_WORDS.map((w) => w.chapter);
    const verses = LOVE_WORDS.map((w) => w.verse);
    expect(new Set(chapters).size).toBe(LOVE_WORDS.length);
    expect(new Set(verses).size).toBe(LOVE_WORDS.length);
    expect(new Set(LOVE_WORDS.map(wordRef)).size).toBe(LOVE_WORDS.length);
  });

  it('every word has a theme with a name', () => {
    for (const w of LOVE_WORDS) expect(WORD_THEMES[w.theme]).toBeTruthy();
  });

  it('women and men each get everyone’s words plus their own', () => {
    expect(wordsFor('WOMAN').some((w) => w.audience === 'MEN')).toBe(false);
    expect(wordsFor('MAN').some((w) => w.audience === 'WOMEN')).toBe(false);
    expect(wordsFor(null).every((w) => w.audience === 'ALL')).toBe(true);
  });
});

describe('the word for a day', () => {
  it('is the same all day and changes at midnight on the clock it is given', () => {
    // 23:30 and 00:30 in Lagos (UTC+1) fall on different days; 00:30 and 23:30 the same day don't.
    const lateLagos = new Date('2026-12-24T22:30:00Z');
    const earlyNext = new Date('2026-12-24T23:30:00Z');
    expect(wordDayNumber(earlyNext, 60)).toBe(wordDayNumber(lateLagos, 60) + 1);
    expect(wordDayNumber(new Date('2026-12-24T00:30:00Z'), 0)).toBe(wordDayNumber(new Date('2026-12-24T23:30:00Z'), 0));
  });

  it('picks from one fixed order, so neighbouring days differ and each companion gets their own words', () => {
    const day = wordDayNumber(new Date('2026-12-24T12:00:00Z'), 60);
    expect(wordForDay('WOMAN', day)).toEqual(wordDeck('WOMAN')[day % wordDeck('WOMAN').length]);
    expect(wordForDay('WOMAN', day).text).not.toBe(wordForDay('WOMAN', day + 1).text);
    for (const g of ['WOMAN', 'MAN'] as const) {
      expect(new Set(wordDeck(g).map((w) => w.text))).toEqual(new Set(wordsFor(g).map((w) => w.text)));
    }
  });
});
