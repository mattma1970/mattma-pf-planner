import { describe, expect, it } from 'vitest';
import { estimateMessagesTokens, estimateTokens, extractScenarioJson, extractScenariosJson, parseTokenUsage } from './llm-client';

describe('parseTokenUsage', () => {
  it('returns usage when both counts are numeric', () => {
    expect(parseTokenUsage({ prompt_tokens: 1200, completion_tokens: 350 })).toEqual({
      promptTokens: 1200,
      completionTokens: 350,
    });
  });

  it('returns null when usage is missing', () => {
    expect(parseTokenUsage(undefined)).toBeNull();
  });

  it('returns null when either count is not a number', () => {
    expect(parseTokenUsage({ prompt_tokens: '1200', completion_tokens: 350 })).toBeNull();
    expect(parseTokenUsage({ prompt_tokens: 1200 })).toBeNull();
  });
});

describe('token estimation', () => {
  it('estimates ~4 characters per token', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
  });

  it('never throws on missing content (regression: blank chat on send)', () => {
    expect(estimateTokens(undefined)).toBe(0);
    expect(estimateTokens(null)).toBe(0);
  });

  it('adds per-message overhead when summing a request', () => {
    // Two empty messages: 0 content tokens + 4 framing tokens each.
    expect(estimateMessagesTokens([{ role: 'system', content: '' }, { role: 'user', content: '' }])).toBe(8);
    // One 400-char message: 100 content tokens + 4 overhead.
    expect(estimateMessagesTokens([{ role: 'user', content: 'x'.repeat(400) }])).toBe(104);
  });
});

describe('extractScenarioJson', () => {
  it('parses a fenced scenario block', () => {
    const r = extractScenarioJson('Sure!\n\n```scenario\n{"name":"Downturn","events":{"remove":[]}}\n```');
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect((r.value as { name: string }).name).toBe('Downturn');
  });

  it('parses a fenced json block', () => {
    const r = extractScenarioJson('```json\n{"name":"X"}\n```');
    expect(r.kind).toBe('parsed');
  });

  it('parses a bare JSON object without fences', () => {
    const r = extractScenarioJson('Here is the overlay: {"name":"Bare","description":"no fence"}');
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect((r.value as { name: string }).name).toBe('Bare');
  });

  it('returns none for plain conversational text', () => {
    expect(extractScenarioJson('Which accounts count as market-exposed?').kind).toBe('none');
  });

  it('returns invalid when a fence exists but cannot be parsed', () => {
    const r = extractScenarioJson('```scenario\n{"name": broken,,}\n```');
    expect(r.kind).toBe('invalid');
  });

  it('prefers a later valid fence over an earlier broken one', () => {
    const r = extractScenarioJson('```scenario\n{broken\n```\nthen ```scenario\n{"name":"Fixed"}\n```');
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect((r.value as { name: string }).name).toBe('Fixed');
  });

  it('treats a fenced array as invalid, not parsed', () => {
    expect(extractScenarioJson('```json\n[1,2,3]\n```').kind).toBe('invalid');
  });
});

describe('extractScenariosJson', () => {
  it('collects multiple fenced overlays', () => {
    const text = [
      'Here are three variants:',
      '```scenario\n{"name":"A","events":{"remove":[]}}\n```',
      '```scenario\n{"name":"B","events":{"remove":[]}}\n```',
      '```scenario\n{"name":"C","events":{"remove":[]}}\n```',
    ].join('\n');
    const r = extractScenariosJson(text);
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect(r.values.map((v) => (v as { name: string }).name)).toEqual(['A', 'B', 'C']);
  });

  it('expands a fenced array of overlays', () => {
    const r = extractScenariosJson('```scenario\n[{"name":"A"},{"name":"B"}]\n```');
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect(r.values).toHaveLength(2);
  });

  it('keeps the valid ones when one fence is broken', () => {
    const r = extractScenariosJson('```scenario\n{"name":"A"}\n```\n```scenario\n{broken\n```');
    expect(r.kind).toBe('parsed');
    if (r.kind === 'parsed') expect(r.values).toHaveLength(1);
  });

  it('reports none for plain chat', () => {
    expect(extractScenariosJson('Which accounts count as market-exposed?').kind).toBe('none');
  });

  it('reports invalid when fences exist but nothing parses', () => {
    expect(extractScenariosJson('```scenario\n{broken,,\n```').kind).toBe('invalid');
  });
});
