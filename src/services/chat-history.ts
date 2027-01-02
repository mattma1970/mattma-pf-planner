import type { ScenarioOverlay } from '../scenarios';

/**
 * Persistence for the AI scenario chat.
 *
 * The chat is docked inside the Scenarios tab, so navigating away unmounts it
 * and its in-memory state is lost. Everything worth keeping (the conversation
 * and the context-window setting) is mirrored into localStorage here.
 */

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  overlay?: ScenarioOverlay;
  preview?: { baselineFinal: number; scenarioFinal: number } | null;
  applied?: boolean;
  discarded?: boolean;
  failed?: boolean;
  saved?: boolean;
}

const HISTORY_KEY = 'scenario-chat-history';
const TURNS_KEY = 'scenario-chat-history-turns';

/** Default number of user turns (user message + assistant reply) kept in the LLM context. */
export const DEFAULT_TURNS_TO_RETAIN = 2;

/** Hard cap on persisted entries so localStorage cannot grow without bound. */
const MAX_PERSISTED_ENTRIES = 200;

export function loadChatHistory(): ChatEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ChatEntry =>
        e && typeof e.id === 'string' && (e.role === 'user' || e.role === 'assistant') && typeof e.content === 'string',
    );
  } catch {
    return [];
  }
}

export function saveChatHistory(entries: ChatEntry[]): void {
  try {
    const capped = entries.length > MAX_PERSISTED_ENTRIES ? entries.slice(-MAX_PERSISTED_ENTRIES) : entries;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(capped));
  } catch {
    // Storage full or unavailable: history just won't persist across reloads.
  }
}

export function clearChatHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore.
  }
}

export function loadTurnsToRetain(): number {
  try {
    const raw = localStorage.getItem(TURNS_KEY);
    if (raw === null) return DEFAULT_TURNS_TO_RETAIN;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 1 ? n : DEFAULT_TURNS_TO_RETAIN;
  } catch {
    return DEFAULT_TURNS_TO_RETAIN;
  }
}

export function saveTurnsToRetain(turns: number): void {
  try {
    localStorage.setItem(TURNS_KEY, String(Math.max(1, Math.floor(turns))));
  } catch {
    // Ignore.
  }
}

/**
 * Index of the first entry that is inside the context window.
 *
 * A "turn" is one user message plus everything the assistant replied to it
 * (text and/or overlay cards). The most recent `turnsToRetain` user turns are
 * kept; earlier entries are dropped from the LLM payload (but remain visible,
 * greyed out, in the transcript).
 */
export function computeContextStart(entries: ChatEntry[], turnsToRetain: number): number {
  const userIdx: number[] = [];
  entries.forEach((e, i) => {
    if (e.role === 'user') userIdx.push(i);
  });
  if (userIdx.length <= turnsToRetain) return 0;
  return userIdx[userIdx.length - turnsToRetain];
}

/** Highest numeric suffix among entry ids, so new ids never collide after a reload. */
export function maxEntryIdNumber(entries: ChatEntry[]): number {
  return entries.reduce((max, e) => {
    const n = parseInt(e.id.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, 0);
}
