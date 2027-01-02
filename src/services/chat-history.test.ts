import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TURNS_TO_RETAIN,
  clearChatHistory,
  computeContextStart,
  loadChatHistory,
  loadTurnsToRetain,
  maxEntryIdNumber,
  saveChatHistory,
  saveTurnsToRetain,
  type ChatEntry,
} from './chat-history';

const entry = (id: string, role: 'user' | 'assistant', content = 'x'): ChatEntry => ({ id, role, content });

describe('chat-history persistence', () => {
  beforeEach(() => localStorage.clear());

  it('defaults turns to retain to 2', () => {
    expect(DEFAULT_TURNS_TO_RETAIN).toBe(2);
    expect(loadTurnsToRetain()).toBe(2);
  });

  it('round-trips the conversation through localStorage', () => {
    const entries = [entry('entry-1', 'user', 'hi'), entry('entry-2', 'assistant', 'hello')];
    saveChatHistory(entries);
    expect(loadChatHistory()).toEqual(entries);
  });

  it('drops malformed entries when loading', () => {
    localStorage.setItem('scenario-chat-history', JSON.stringify([entry('a', 'user'), { nonsense: true }, null]));
    const loaded = loadChatHistory();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('a');
  });

  it('survives corrupted JSON', () => {
    localStorage.setItem('scenario-chat-history', '{not json');
    expect(loadChatHistory()).toEqual([]);
  });

  it('clears the conversation', () => {
    saveChatHistory([entry('a', 'user')]);
    clearChatHistory();
    expect(loadChatHistory()).toEqual([]);
  });

  it('persists and validates turns to retain', () => {
    saveTurnsToRetain(5);
    expect(loadTurnsToRetain()).toBe(5);
    saveTurnsToRetain(0);
    expect(loadTurnsToRetain()).toBe(1); // clamped to >= 1
    localStorage.setItem('scenario-chat-history-turns', 'abc');
    expect(loadTurnsToRetain()).toBe(DEFAULT_TURNS_TO_RETAIN);
  });

  it('recovers the highest entry id number after a reload', () => {
    expect(maxEntryIdNumber([entry('entry-3', 'user'), entry('entry-11', 'assistant'), entry('no-digits', 'user')])).toBe(11);
    expect(maxEntryIdNumber([])).toBe(0);
  });
});

describe('computeContextStart', () => {
  it('keeps everything when there are fewer user turns than the window', () => {
    const entries = [entry('1', 'user'), entry('2', 'assistant'), entry('3', 'user')];
    expect(computeContextStart(entries, 2)).toBe(0);
  });

  it('drops older turns, keeping whole turns including overlay cards', () => {
    const entries = [
      entry('1', 'user', 'q1'),
      entry('2', 'assistant', 'a1'),
      entry('3', 'assistant', ''), // overlay card belonging to turn 1
      entry('4', 'user', 'q2'),
      entry('5', 'assistant', 'a2'),
      entry('6', 'user', 'q3'),
      entry('7', 'assistant', 'a3'),
    ];
    // Window of 2 keeps turns starting at entry 4 (q2) and entry 6 (q3).
    expect(computeContextStart(entries, 2)).toBe(3);
    // Window of 1 keeps only the last turn.
    expect(computeContextStart(entries, 1)).toBe(5);
    // Window of 3 keeps everything.
    expect(computeContextStart(entries, 3)).toBe(0);
  });

  it('handles an empty conversation', () => {
    expect(computeContextStart([], 2)).toBe(0);
  });
});
