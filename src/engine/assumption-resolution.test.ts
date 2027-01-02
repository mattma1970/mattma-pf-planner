import { describe, it, expect } from 'vitest';
import {
  findAccountAssumptionOverride,
  findGrowthProfileOverride,
  resolveAccountAssumption,
  assumptionCoverage,
  listEpochOverrides,
} from './assumption-resolution';
import { resolveGrowthOverride, type Epoch } from '../schemas/epoch';
import type { GrowthProfile } from '../schemas/account';

const ACC = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const fixed = (rate: number): GrowthProfile => ({ type: 'fixed', rate });

function makeEpoch(opts: {
  id: string;
  name?: string;
  startYear: number;
  endYear: number;
  /** v2 self-contained profile override. */
  growthProfile?: GrowthProfile;
  /** v1 legacy scalar override (normalised to a fixed-rate profile on resolution). */
  growthRate?: number;
  returnRate?: number;
  accountId?: string;
}): Epoch {
  const accountId = opts.accountId ?? ACC;
  const hasAssumptions =
    opts.growthProfile !== undefined || opts.growthRate !== undefined || opts.returnRate !== undefined;
  return {
    id: opts.id,
    name: opts.name ?? opts.id,
    startYear: opts.startYear,
    endYear: opts.endYear,
    accountAssumptions: hasAssumptions
      ? {
          [accountId]: {
            growthProfile: opts.growthProfile,
            growthRate: opts.growthRate,
            returnRate: opts.returnRate,
          },
        }
      : undefined,
  };
}

/**
 * The engine's original cascade, kept here as a parity oracle. It walks the same
 * chronological carry-forward rules and returns the winning epoch plus its stored
 * raw value; the field name no longer matters because both stored shapes
 * (growthProfile / legacy growthRate) are growth overrides resolved by
 * resolveGrowthOverride().
 */
function legacyResolve(
  accountId: string,
  year: number,
  epochs: Epoch[],
  field: 'growthProfile' | 'returnRate',
): { epoch: Epoch; raw: GrowthProfile | number } | undefined {
  const sortedEpochs = [...epochs].sort((a, b) => a.startYear - b.startYear);
  const readRaw = (epoch: Epoch): GrowthProfile | number | undefined => {
    const assumption = epoch.accountAssumptions?.[accountId];
    if (!assumption) return undefined;
    if (field === 'returnRate') return assumption.returnRate;
    return resolveGrowthOverride(assumption)?.profile;
  };
  for (let i = sortedEpochs.length - 1; i >= 0; i--) {
    const epoch = sortedEpochs[i];
    if (year >= epoch.startYear && year <= epoch.endYear) {
      const own = readRaw(epoch);
      if (own !== undefined) return { epoch, raw: own };
      for (let j = i - 1; j >= 0; j--) {
        const prev = readRaw(sortedEpochs[j]);
        if (prev !== undefined) return { epoch: sortedEpochs[j], raw: prev };
      }
      break;
    }
  }
  return undefined;
}

describe('findAccountAssumptionOverride', () => {
  it('returns undefined when there are no epochs (account value applies)', () => {
    expect(findAccountAssumptionOverride(ACC, 2027, [], 'growthProfile')).toBeUndefined();
  });

  it('sequences carry-forward chronologically when declaration order diverges from the timeline', () => {
    // 'late' is declared first but starts later; 'early' governs 2026-2029 and
    // defines the override. In 2031 'late' covers the year without its own
    // override, so carry-forward must find 'early' — the most recent
    // chronologically-earlier epoch that defines one — regardless of declaration order.
    const epochs = [
      makeEpoch({ id: 'late', startYear: 2030, endYear: 2035 }),
      makeEpoch({ id: 'early', startYear: 2026, endYear: 2029, growthProfile: fixed(0.05) }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2031, epochs, 'growthProfile');
    expect(result?.value).toEqual(fixed(0.05));
    expect(result?.legacy).toBe(false);
    expect(result?.epoch.id).toBe('early');
  });

  it('returns the override when the year falls inside an epoch that defines one', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2027, endYear: 2029, growthProfile: fixed(0.05) }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2028, epochs, 'growthProfile');
    expect(result?.value).toEqual(fixed(0.05));
    expect(result?.epoch.id).toBe('e1');
  });

  it('carries the override forward from an earlier epoch when the governing epoch has none', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2029, growthProfile: fixed(0.05) }),
      makeEpoch({ id: 'e2', startYear: 2030, endYear: 2035 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2032, epochs, 'growthProfile');
    expect(result?.value).toEqual(fixed(0.05));
    expect(result?.epoch.id).toBe('e1');
  });

  it('returns undefined for a year not covered by any epoch', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2027, endYear: 2029, growthProfile: fixed(0.05) }),
    ];
    expect(findAccountAssumptionOverride(ACC, 2031, epochs, 'growthProfile')).toBeUndefined();
    expect(findAccountAssumptionOverride(ACC, 2025, epochs, 'growthProfile')).toBeUndefined();
  });

  it('prefers the later-starting epoch when two epochs cover the same year', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthProfile: fixed(0.05) }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2032, growthProfile: fixed(0.07) }),
    ];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile')?.value).toEqual(fixed(0.05));
    expect(findAccountAssumptionOverride(ACC, 2029, epochs, 'growthProfile')?.value).toEqual(fixed(0.07));
  });

  it('falls back to the earlier epoch when the later covering epoch defines no override', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthProfile: fixed(0.05) }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2032 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2029, epochs, 'growthProfile');
    expect(result?.value).toEqual(fixed(0.05));
    expect(result?.epoch.id).toBe('e1');
  });

  it('treats overrides as field-specific', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, returnRate: 0.06 })];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'returnRate')?.value).toBe(0.06);
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile')).toBeUndefined();
  });

  it('treats overrides as account-specific', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthProfile: fixed(0.05), accountId: OTHER }),
    ];
    expect(findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile')).toBeUndefined();
    expect(findAccountAssumptionOverride(OTHER, 2027, epochs, 'growthProfile')?.value).toEqual(fixed(0.05));
  });
});

describe('growth profile overrides (v2 self-contained values)', () => {
  it('normalises a legacy scalar growthRate to an absolute fixed-rate profile and flags it', () => {
    // The whole point of v2: a v1 scalar is no longer reinterpreted through the
    // account's *current* basis. It is read as a fixed rate, once, forever.
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthRate: 0.05 })];
    const result = findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile');
    expect(result?.value).toEqual({ type: 'fixed', rate: 0.05 });
    expect(result?.legacy).toBe(true);
  });

  it('keeps an explicit growthProfile as-is and does not flag it as legacy', () => {
    const profile: GrowthProfile = { type: 'cpiLinked', operation: 'add', value: 0.002 };
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthProfile: profile })];
    const result = findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile');
    expect(result?.value).toEqual(profile);
    expect(result?.legacy).toBe(false);
  });

  it('prefers growthProfile over a co-existing legacy growthRate', () => {
    const epochs = [
      makeEpoch({
        id: 'e1',
        startYear: 2026,
        endYear: 2030,
        growthProfile: fixed(0.07),
        growthRate: 0.05,
      }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2027, epochs, 'growthProfile');
    expect(result?.value).toEqual(fixed(0.07));
    expect(result?.legacy).toBe(false);
  });

  it('carries a non-fixed profile forward with its basis intact', () => {
    // A CPI-linked override must not silently become a fixed rate when carried
    // forward into a later epoch that defines nothing of its own.
    const profile: GrowthProfile = { type: 'cpiLinked', operation: 'add', value: 0.002 };
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2029, growthProfile: profile }),
      makeEpoch({ id: 'e2', startYear: 2030, endYear: 2035 }),
    ];
    const result = findAccountAssumptionOverride(ACC, 2032, epochs, 'growthProfile');
    expect(result?.value).toEqual(profile);
    expect(result?.epoch.id).toBe('e1');
  });

  it('exposes the resolved profile through findGrowthProfileOverride', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2026, endYear: 2030, growthRate: 0.04 })];
    const result = findGrowthProfileOverride(ACC, 2027, epochs);
    expect(result?.profile).toEqual(fixed(0.04));
    expect(result?.legacy).toBe(true);
    expect(result?.epoch.id).toBe('e1');
    expect(findGrowthProfileOverride(ACC, 2035, epochs)).toBeUndefined();
  });
});

describe('findAccountAssumptionOverride cascade parity with the engine legacy logic', () => {
  it('matches the engine legacy cascade across a matrix of configurations', () => {
    const epochSets: Epoch[][] = [
      [],
      [makeEpoch({ id: 'a', startYear: 2026, endYear: 2030, growthProfile: fixed(0.04) })],
      [
        makeEpoch({ id: 'a', startYear: 2026, endYear: 2029, growthRate: 0.04 }),
        makeEpoch({ id: 'b', startYear: 2030, endYear: 2035, growthProfile: fixed(0.06) }),
        makeEpoch({ id: 'c', startYear: 2033, endYear: 2040 }),
      ],
      [
        makeEpoch({ id: 'a', startYear: 2025, endYear: 2035, returnRate: 0.05 }),
        makeEpoch({ id: 'b', startYear: 2028, endYear: 2032, returnRate: 0.07 }),
      ],
      [
        makeEpoch({ id: 'a', startYear: 2026, endYear: 2028, growthRate: 0.03, accountId: OTHER }),
        makeEpoch({ id: 'b', startYear: 2027, endYear: 2031, growthProfile: fixed(0.08) }),
      ],
    ];
    for (const epochs of epochSets) {
      for (const accountId of [ACC, OTHER]) {
        for (const field of ['growthProfile', 'returnRate'] as const) {
          for (let year = 2024; year <= 2042; year++) {
            const oracle = legacyResolve(accountId, year, epochs, field);
            const actual = findAccountAssumptionOverride(accountId, year, epochs, field);
            if (oracle === undefined) {
              expect(actual).toBeUndefined();
            } else {
              expect(actual?.epoch.id).toBe(oracle.epoch.id);
              expect(actual?.value).toEqual(oracle.raw);
            }
          }
        }
      }
    }
  });
});

describe('resolveAccountAssumption', () => {
  it('reports the account source when no override applies', () => {
    const result = resolveAccountAssumption(ACC, 2027, [], 'growthProfile');
    expect(result.source).toBe('account');
    expect(result.value).toBeUndefined();
    expect(result.epoch).toBeUndefined();
  });

  it('reports the epoch source with value and epoch when an override applies', () => {
    const epochs = [
      makeEpoch({ id: 'e1', name: 'Retirement', startYear: 2030, endYear: 2040, growthProfile: fixed(0.03) }),
    ];
    const result = resolveAccountAssumption(ACC, 2032, epochs, 'growthProfile');
    expect(result.source).toBe('epoch');
    expect(result.value).toEqual(fixed(0.03));
    expect(result.epoch?.name).toBe('Retirement');
  });
});

describe('assumptionCoverage', () => {
  it('segments years by which layer governs them', () => {
    const epochs = [makeEpoch({ id: 'e1', startYear: 2027, endYear: 2028, growthProfile: fixed(0.05) })];
    const segments = assumptionCoverage(ACC, 'growthProfile', epochs, 2026, 2030);
    expect(segments).toEqual([
      { startYear: 2026, endYear: 2026, source: 'account' },
      { startYear: 2027, endYear: 2028, source: 'epoch', epoch: epochs[0] },
      { startYear: 2029, endYear: 2030, source: 'account' },
    ]);
  });

  it('reflects carry-forward: a later epoch without an override keeps the earlier epoch in charge', () => {
    const epochs = [
      makeEpoch({ id: 'e1', startYear: 2026, endYear: 2027, growthProfile: fixed(0.05) }),
      makeEpoch({ id: 'e2', startYear: 2028, endYear: 2030 }),
    ];
    const segments = assumptionCoverage(ACC, 'growthProfile', epochs, 2026, 2030);
    expect(segments).toEqual([
      { startYear: 2026, endYear: 2030, source: 'epoch', epoch: epochs[0] },
    ]);
  });

  it('returns a single account segment when no epochs exist', () => {
    const segments = assumptionCoverage(ACC, 'growthProfile', [], 2026, 2030);
    expect(segments).toEqual([{ startYear: 2026, endYear: 2030, source: 'account' }]);
  });
});

describe('listEpochOverrides', () => {
  it('lists epochs defining an override for the field, in chronological sequence', () => {
    const epochs = [
      makeEpoch({ id: 'b', startYear: 2030, endYear: 2035, growthProfile: fixed(0.06) }),
      makeEpoch({ id: 'a', startYear: 2026, endYear: 2029, growthRate: 0.04 }),
      makeEpoch({ id: 'c', startYear: 2036, endYear: 2040, returnRate: 0.05 }),
    ];
    const result = listEpochOverrides(ACC, 'growthProfile', epochs);
    expect(result.map((r) => r.epoch.id)).toEqual(['a', 'b']);
    expect(result.map((r) => r.value)).toEqual([fixed(0.04), fixed(0.06)]);
    // The legacy scalar (epoch 'a') is flagged; the explicit profile (epoch 'b') is not.
    expect(result.map((r) => r.legacy)).toEqual([true, false]);
  });

  it('returns an empty list when nothing overrides the field', () => {
    const epochs = [makeEpoch({ id: 'a', startYear: 2026, endYear: 2030, returnRate: 0.05 })];
    expect(listEpochOverrides(ACC, 'growthProfile', epochs)).toEqual([]);
  });
});
