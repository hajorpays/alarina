import { describe, expect, it } from 'vitest';
import { LOVE_WORDS, WORD_THEMES, wordRef, wordsFor } from './companion';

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
