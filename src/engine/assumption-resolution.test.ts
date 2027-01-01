import { describe, it, expect } from 'vitest';
import {
  findAccountAssumptionOverride,
  resolveAccountAssumption,
  assumptionCoverage,
  listEpochOverrides,
} from './assumption-resolution';
import type { Epoch } from '../schemas/epoch';

const ACC = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function makeEpoch(opts: {
  id: string;
  name?: string;
  startYear: number;
  endYear: number;
  order: number;
  growthRate?: number;
  returnRate?: number;
  accountId?: string;
}): Epoch {
  const accountId = opts.accountId ?? ACC;
  const hasAssumptions = opts.growthRate !== undefined || opts.returnRate !== undefined;
  return {
    id: opts.id,
    name: opts.name ?? opts.id,
    startYear: opts.startYear,
    endYear: opts.endYear,
    order: opts.order,
    accountAssumptions: hasAssumptions
      ? { [accountId]: { growthRate: opts.growthRate, returnRate: opts.returnRate } }
      : undefined,
  };
}

/** The engine's original getAccountAssumptionForEpoch, kept here as a parity oracle. */
function legacyResolve(
  accountId: string,
  year: number,
  epochs: Epoch[],
  field: 'growthRate' | 'returnRate'
): number | undefined {
  const sortedEpochs = [...epochs].sort((a, b) => a.startYear - b.startYear || a.order - b.order);
  for (let i = sortedEpochs.length - 1; i >= 0; i--) {
    const epoch = sortedEpochs[i];
    if (year >= epoch.startYear && year <= epoch.endYear) {
      const override = epoch.accountAssumptions?.[accountId]?.[field];
      if (override !== undefined) return override;
      for (let j = i - 1; j >= 0; j--) {
        const prevOverride = sortedEpochs[j].accountAssumptions?.[accountId]?.[field];
        if (prevOverride !== undefined) return prevOverride;
      }
      break;
    }
  }
  return undefined;
}

describe('findAccountAssumptionOverride', () => {
  it('returns undefined when there are no epochs (account value applies)', () => {
    expect(findAccountAssumptionOverride(ACC, 2027, [], 'growthRate')).toBeUndefined();
  });

  it('sequences carry-forward chronologically when declaration order diverges from the timeline', () => {
    // 'late' is declared first (order 0) but starts later; 'early' (order 1) governs
    // 2026-2029 and defines the override. In 2031 'late' covers the year without its
    // own override, so carry-forward must find 'early' — the most recent
    // chronologically-earlier epoch that defines one — regardless of declaration order.
    const epochs = [
      makeEpoch({ id: 'late', startYear: 2030, endYear: 2035, order: 0 }),
      makeEpoch({ id: 'early', startYear: 2026, endYear: 2029, order: 1, growthRate: 0.05 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2031, epochs, 'growthRate');
    expect(result?.value).toBe(0.05);
    expect(result?.epoch.id).toBe('early');
  });

  it('returns the override when the year falls inside an epoch that defines one', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2027, endYear: 2029, order: 1, growthRate: 0.05 })];
    const result = findAccountAssumptionOverride(ACC, 2028, epochs, 'growthRate');
    expect(result?.value).toBe(0.05);
    expect(result?.epoch.id).toBe('e1');
  });

  it('carries the override forward from an earlier epoch when the governing epoch has none', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2029, order: 1, growthRate: 0.05 }),
      makeEpoch({ id: 'e2', startYear: 2030, endYear: 2035, order: 2 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2032, epochs, 'growthRate');
    expect(result?.value).toBe(0.05);
    expect(result?.epoch.id).toBe('e1');
  });

  it('returns undefined for a year not covered by any epoch', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2027, endYear: 2029, order: 1, growthRate: 0.05 })];
    expect(findAccountAssumptionOverride(ACC, 2031, epochs, 'growthRate')).toBeUndefined();
    expect(findAccountAssumptionOverride(ACC, 2025, epochs, 'growthRate')).toBeUndefined();
  });

  it('prefers the latest-ordered epoch when two epochs cover the same year', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, order: 1, growthRate: 0.05 }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2032, order: 2, growthRate: 0.07 }),
    ];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthRate')?.value).toBe(0.05);
    expect(findAccountAssumptionOverride(ACC, 2029, epochs, 'growthRate')?.value).toBe(0.07);
  });

  it('falls back to the earlier epoch when the later covering epoch defines no override', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, order: 1, growthRate: 0.05 }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2032, order: 2 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2029, epochs, 'growthRate');
    expect(result?.value).toBe(0.05);
    expect(result?.epoch.id).toBe('e1');
  });

  it('treats overrides as field-specific', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, order: 1, returnRate: 0.06 })];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'returnRate')?.value).toBe(0.06);
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthRate')).toBeUndefined();
  });

  it('treats overrides as account-specific', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, order: 1, growthRate: 0.05, accountId: OTHER })];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthRate')).toBeUndefined();
    expect(findAccountAssumptionOverride(OTHER, 2027, epochs, 'growthRate')?.value).toBe(0.05);
  });

  it('matches the engine legacy logic across a matrix of configurations', () => {
    const epochSets: Epoch[][] = [
      [],
      [makeEpoch({ id: 'a', startYear: 2026, endYear: 2030, order: 1, growthRate: 0.04 })],
      [
        makeEpoch({ id: 'a', startYear: 2026, endYear: 2029, order: 1, growthRate: 0.04 }),
        makeEpoch({ id: 'b', startYear: 2030, endYear: 2035, order: 2, growthRate: 0.06 }),
        makeEpoch({ id: 'c', startYear: 2033, endYear: 2040, order: 3 }),
      ],
      [
        makeEpoch({ id: 'a', startYear: 2025, endYear: 2035, order: 2, returnRate: 0.05 }),
        makeEpoch({ id: 'b', startYear: 2028, endYear: 2032, order: 1, returnRate: 0.07 }),
      ],
      [
        makeEpoch({ id: 'a', startYear: 2026, endYear: 2028, order: 1, growthRate: 0.03, accountId: OTHER }),
        makeEpoch({ id: 'b', startYear: 2027, endYear: 2031, order: 2, growthRate: 0.08 }),
      ],
    ];
    for (const epochs of epochSets) {
      for (const accountId of [ACC, OTHER]) {
        for (const field of ['growthRate', 'returnRate'] as const) {
          for (let year = 2024; year <= 2042; year++) {
            expect(findAccountAssumptionOverride(accountId, year, epochs, field)?.value)
              .toBe(legacyResolve(accountId, year, epochs, field));
          }
        }
      }
    }
  });
});

describe('resolveAccountAssumption', () => {
  it('reports the account source when no override applies', () => {
    const result = resolveAccountAssumption(ACC, 2027, [], 'growthRate');
    expect(result.source).toBe('account');
    expect(result.value).toBeUndefined();
    expect(result.epoch).toBeUndefined();
  });

  it('reports the epoch source with value and epoch when an override applies', () => {
    const epochs = [makeEpoch({ id: 'e1', name: 'Retirement', startYear: 2030, endYear: 2040, order: 1, growthRate: 0.03 })];
    const result = resolveAccountAssumption(ACC, 2032, epochs, 'growthRate');
    expect(result.source).toBe('epoch');
    expect(result.value).toBe(0.03);
    expect(result.epoch?.name).toBe('Retirement');
  });
});

describe('assumptionCoverage', () => {
  it('segments years by which layer governs them', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2027, endYear: 2028, order: 1, growthRate: 0.05 })];
    const segments = assumptionCoverage(ACC, 'growthRate', epochs, 2026, 2030);
    expect(segments).toEqual([
      { startYear: 2026, endYear: 2026, source: 'account' },
      { startYear: 2027, endYear: 2028, source: 'epoch', epoch: epochs[0] },
      { startYear: 2029, endYear: 2030, source: 'account' },
    ]);
  });

  it('reflects carry-forward: a later epoch without an override keeps the earlier epoch in charge', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2027, order: 1, growthRate: 0.05 }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2030, order: 2 }),
    ];
    const segments = assumptionCoverage(ACC, 'growthRate', epochs, 2026, 2030);
    expect(segments).toEqual([
      { startYear: 2026, endYear: 2030, source: 'epoch', epoch: epochs[0] },
    ]);
  });

  it('returns a single account segment when no epochs exist', () => {
    const segments = assumptionCoverage(ACC, 'growthRate', [], 2026, 2030);
    expect(segments).toEqual([{ startYear: 2026, endYear: 2030, source: 'account' }]);
  });
});

describe('listEpochOverrides', () => {
  it('lists epochs defining an override for the field, in order sequence', () => {
    const epochs = [
      makeEpoch({ id: 'b', startYear: 2030, endYear: 2035, order: 2, growthRate: 0.06 }),
      makeEpoch({ id: 'a', startYear: 2026, endYear: 2029, order: 1, growthRate: 0.04 }),
      makeEpoch({ id: 'c', startYear: 2036, endYear: 2040, order: 3, returnRate: 0.05 }),
    ];
    const result = listEpochOverrides(ACC, 'growthRate', epochs);
    expect(result.map((r) => r.epoch.id)).toEqual(['a', 'b']);
    expect(result.map((r) => r.value)).toEqual([0.04, 0.06]);
  });

  it('returns an empty list when nothing overrides the field', () => {
    const epochs = [makeEpoch({ id: 'a', startYear: 2026, endYear: 2030, order: 1, returnRate: 0.05 })];
    expect(listEpochOverrides(ACC, 'growthRate', epochs)).toEqual([]);
  });
});
