import { cleanMessage, conversationState } from './conversations.service';

describe('cleanMessage', () => {
  it('trims and normalises line endings', () => {
    expect(cleanMessage('  hello\r\nthere\r  ')).toBe('hello\nthere');
  });

  it('removes control, invisible and direction-changing characters but keeps tabs', () => {
    expect(cleanMessage('a\u0000b\u0007c​d‮e⁦f﻿g\th')).toBe('abcdefg\th');
  });

  it('collapses long runs of blank lines', () => {
    expect(cleanMessage('a\n\n\n\n\n\nb')).toBe('a\n\n\nb');
  });

  it('keeps emoji and Yoruba diacritics intact', () => {
    expect(cleanMessage('Ẹ káàárọ̀ 👋🏾')).toBe('Ẹ káàárọ̀ 👋🏾');
  });

  it('returns an empty string for whitespace or invisible-only input', () => {
    expect(cleanMessage(' ​‌\n ')).toBe('');
  });
});

describe('conversationState', () => {
  it('hides blocked and safety-closed conversations, and ends the rest', () => {
    expect(conversationState({ status: 'OPEN', closeReason: null })).toBe('OPEN');
    expect(conversationState({ status: 'CLOSED', closeReason: 'BLOCKED' })).toBe('UNAVAILABLE');
    expect(conversationState({ status: 'CLOSED', closeReason: 'SAFETY_ACTION' })).toBe(
      'UNAVAILABLE',
    );
    expect(conversationState({ status: 'CLOSED', closeReason: 'ENDED' })).toBe('ENDED');
    expect(conversationState({ status: 'CLOSED', closeReason: 'ACCOUNT_DELETED' })).toBe('ENDED');
  });
});
