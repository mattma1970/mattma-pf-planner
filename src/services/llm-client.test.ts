import { describe, expect, it } from 'vitest';
import { extractScenarioJson } from './llm-client';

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
