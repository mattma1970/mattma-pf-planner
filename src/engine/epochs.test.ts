import { describe, it, expect } from 'vitest';
import { calculateForecast } from './forecast';
import type { Assumptions, Epoch, Settings } from '../schemas';
import { defaultSettings } from '../schemas';
import { createTestAccount } from '../test/fixtures';

/**
 * Epoch-scoped assumption overrides.
 *
 * These lock in the contract the assumptions matrix depends on: the engine, not the UI,
 * decides which override wins. The matrix only has to render and edit the same values.
 */

const INCOME_ID = 'income-1111-1111-1111-111111111111';

const assumptions: Assumptions = { cpi: { baseValue: 0.03 } };
const settings: Settings = { ...defaultSettings };

const baseEpoch: Epoch = {
  id: 'epoch-1111-1111-1111-111111111111',
  name: 'Default',
  startYear: 2020,
  endYear: 2100,
  order: 0,
};

function incomeAccount() {
  return createTestAccount({
    id: INCOME_ID,
    name: 'Salary',
    type: 'income',
    initialValue: 100000,
    growthProfile: { type: 'fixed', rate: 0.03 },
  });
}

function endValue(result: ReturnType<typeof calculateForecast>, year: number): number {
  const row = result.years
    .find((y) => y.year === year)
    ?.accounts.find((a) => a.accountId === INCOME_ID);
  return row?.endValue ?? NaN;
}

function run(epochs: Epoch[], startYear = 2025, endYear = 2032) {
  return calculateForecast({
    accounts: [incomeAccount()],
    assumptions,
    epochs,
    events: [],
    persons: [],
    settings,
    startYear,
    endYear,
  });
}

describe('epoch assumption overrides', () => {
  it('applies a per-epoch growthRate override instead of the account default', () => {
    const baseline = run([baseEpoch]);
    const overridden = run([
      { ...baseEpoch, accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } } },
    ]);

    // 100k at 3% vs 10% must not be within rounding of each other.
    expect(endValue(overridden, 2032)).not.toBeCloseTo(endValue(baseline, 2032), 0);
    expect(endValue(overridden, 2032)).toBeGreaterThan(endValue(baseline, 2032));
  });

  it('inherits an earlier epoch override when a later epoch sets none', () => {
    const epochA: Epoch = { ...baseEpoch, id: 'epoch-aaaa-1111-1111-1111-111111111111', name: 'A', startYear: 2020, endYear: 2029, order: 0 };
    const epochB: Epoch = { ...baseEpoch, id: 'epoch-bbbb-1111-1111-1111-111111111111', name: 'B', startYear: 2030, endYear: 2100, order: 1 };

    const withA = run([
      { ...epochA, accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } } },
      epochB,
    ]);
    const withoutA = run([epochA, epochB]);

    // Epoch B has no override of its own, so it must fall back to epoch A's.
    expect(endValue(withA, 2032)).not.toBeCloseTo(endValue(withoutA, 2032), 0);
  });

  it('a later epoch override wins over an earlier one', () => {
    const epochA: Epoch = { ...baseEpoch, id: 'epoch-aaaa-1111-1111-1111-111111111111', name: 'A', startYear: 2020, endYear: 2029, order: 0 };
    const epochB: Epoch = { ...baseEpoch, id: 'epoch-bbbb-1111-1111-1111-111111111111', name: 'B', startYear: 2030, endYear: 2100, order: 1 };

    const onlyA = run([
      { ...epochA, accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } } },
      epochB,
    ]);
    const both = run([
      { ...epochA, accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } } },
      { ...epochB, accountAssumptions: { [INCOME_ID]: { growthRate: 0.02 } } },
    ]);

    expect(endValue(both, 2032)).not.toBeCloseTo(endValue(onlyA, 2032), 0);
  });

  it('applies a global CPI override for the years the epoch covers', () => {
    const baseline = run([baseEpoch]);
    const inflated = run([{ ...baseEpoch, globalAssumptions: { cpi: 0.09 } }]);

    expect(inflated.years[0].resolvedAssumptions.cpi).toBe(0.09);
    expect(baseline.years[0].resolvedAssumptions.cpi).toBe(0.03);
  });

  it('leaves accounts untouched when no epoch overrides them', () => {
    const result = run([baseEpoch]);
    // Fixed 3% on 100k: 2026 is one year of growth.
    expect(endValue(result, 2026)).toBeCloseTo(103000, 0);
  });
});
