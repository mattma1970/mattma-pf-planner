import { describe, expect, it } from 'vitest';
import { extractScenarioJson, extractScenariosJson } from './llm-client';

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
