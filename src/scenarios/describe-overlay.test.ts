import { describe, expect, it } from 'vitest';
import { describeOverlay } from './describe-overlay';
import { ScenarioOverlaySchema, type ScenarioOverlay } from './overlay-schema';
import type { PlanData } from '../schemas/plan-file';
import type { Assumptions, Settings } from '../schemas';

const A = '11111111-1111-4111-8111-111111111111';
const P = '33333333-3333-4333-8333-333333333333';
const L = '66666666-6666-4666-8666-666666666666';

const baseline = {
  persons: [{ id: P, name: 'Matt', birthYear: 1975, retirementYear: 2035 }],
  accounts: [
    { id: A, name: 'Growth Fund', type: 'asset', growthProfile: { type: 'fixed', rate: 0.07 } },
    { id: L, name: 'Reverse Mortgage', type: 'liability', growthProfile: { type: 'fixed', rate: 0 }, interestRate: 0.055, creditLimit: 700000 },
  ],
  events: [{ id: '55555555-5555-4555-8555-555555555555', year: 2027, type: 'expense', description: 'Car repair', amount: 2000 }],
  epochs: [{ id: '44444444-4444-4444-8444-444444444444', name: 'Base', startYear: 2020, endYear: 2060 }],
  assumptions: { cpi: { baseValue: 0.025 } } as Assumptions,
  settings: {} as Settings,
} as unknown as PlanData;

function parse(overlay: unknown): ScenarioOverlay {
  const r = ScenarioOverlaySchema.safeParse(overlay);
  if (!r.success) throw new Error(`fixture overlay invalid: ${r.error.message}`);
  return r.data;
}

describe('describeOverlay', () => {
  it('describes an added epoch with resolved account names and percentages', () => {
    const lines = describeOverlay(
      parse({
        name: 'Downturn',
        epochs: { add: [{ name: 'Market Downturn', startYear: 2027, endYear: 2028, accountAssumptions: { [A]: { returnRate: 0.02 } } }] },
      }),
      baseline,
    );
    expect(lines[0]).toContain('Add epoch "Market Downturn"');
    expect(lines[0]).toContain('Growth Fund');
    expect(lines[0]).toContain('return 2%');
  });

  it('describes added events with amount, year and tag', () => {
    const lines = describeOverlay(
      parse({ name: 'Expense', events: { add: [{ year: 2028, type: 'expense', description: 'Roof repair', amount: 15000, tag: 'home' }] } }),
      baseline,
    );
    expect(lines[0]).toContain('Roof repair');
    expect(lines[0]).toContain('2028');
    expect(lines[0]).toContain('[home]');
  });

  it('describes a liability creditLimit change in dollars', () => {
    const lines = describeOverlay(
      parse({
        name: 'Reverse mortgage unavailable',
        accounts: [{ accountId: L, changes: { creditLimit: 0 } }],
      }),
      baseline,
    );
    expect(lines[0]).toContain('Reverse Mortgage');
    expect(lines[0]).toContain('creditLimit');
    expect(lines[0]).toContain('$0');
  });

  it('describes an initialValue change in dollars', () => {
    const lines = describeOverlay(
      parse({
        name: 'Bigger savings',
        accounts: [{ accountId: A, changes: { initialValue: 150000 } }],
      }),
      baseline,
    );
    expect(lines[0]).toContain('Growth Fund');
    expect(lines[0]).toContain('initialValue');
    expect(lines[0]).toContain('150,000');
  });

  it('describes person and CPI changes', () => {
    const lines = describeOverlay(
      parse({ name: 'Mix', persons: [{ personId: P, retirementYear: 2030 }], assumptions: { cpi: { baseValue: 0.03 } } }),
      baseline,
    );
    expect(lines).toContain("Set Matt's retirement year to 2030");
    expect(lines.some((l) => l.includes('2.5%') && l.includes('3%'))).toBe(true);
  });
});
