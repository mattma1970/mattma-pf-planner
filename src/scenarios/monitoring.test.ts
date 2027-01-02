import { describe, it, expect } from 'vitest';
import type { ForecastResult, YearResult, AccountYearResult } from '../schemas';
import { AccountMonitorSchema } from '../schemas/monitor';
import { analyzeMonitoredAccounts } from './monitoring';

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

interface YearSpec {
  year: number;
  /** accountId → closing balance. */
  balances: Record<string, number>;
}

/**
 * Build a minimal ForecastResult from compact year specs. Growth is modelled
 * as 2% interest on the opening balance — years whose closing balance equals
 * opening + interest are "interest-only"; anything above that reads as a draw.
 */
function mkForecast(specs: YearSpec[]): ForecastResult {
  const years: YearResult[] = [];
  let prev: Record<string, number> = {};
  specs.forEach(({ year, balances }, i) => {
    const accounts: AccountYearResult[] = Object.entries(balances).map(([accountId, endValue]) => {
      // First year opens at its closing value (the plan's opening balance);
      // later years open at the previous closing.
      const startValue = i === 0 ? endValue : (prev[accountId] ?? 0);
      return {
        accountId,
        year,
        startValue,
        growth: Math.round(startValue * 0.02),
        contributions: 0,
        withdrawals: 0,
        transfers: 0,
        endValue,
      };
    });
    prev = { ...balances };
    years.push({
      year,
      accounts,
      totalAssets: 0,
      totalLiabilities: 0,
      totalLiquidAssets: 0,
      totalIncome: 0,
      totalExpenses: 0,
      taxPayable: 0,
      taxEvents: [],
      taxAggregations: [],
      netPosition: 0,
      resolvedAssumptions: { cpi: 0 },
    });
  });
  return {
    years,
    summary: {
      startYear: specs[0].year,
      endYear: specs[specs.length - 1].year,
      peakAssets: 0,
      peakAssetsYear: specs[0].year,
      finalAssets: 0,
    },
  } as ForecastResult;
}

describe('AccountMonitorSchema', () => {
  it('requires at least one rule', () => {
    expect(AccountMonitorSchema.safeParse({ accountId: ACCOUNT_ID }).success).toBe(false);
  });
  it('accepts a balance rule and a draw rule', () => {
    expect(AccountMonitorSchema.safeParse({ accountId: ACCOUNT_ID, balance: { redBelow: 0 } }).success).toBe(true);
    expect(AccountMonitorSchema.safeParse({ accountId: ACCOUNT_ID, draw: { notBeforeYear: 2030 } }).success).toBe(true);
  });
});

describe('analyzeMonitoredAccounts — balance rules', () => {
  const forecast = mkForecast([
    { year: 2030, balances: { [ACCOUNT_ID]: 10000 } },
    { year: 2031, balances: { [ACCOUNT_ID]: -2000 } },
    { year: 2032, balances: { [ACCOUNT_ID]: 3000 } },
    { year: 2033, balances: { [ACCOUNT_ID]: -12400 } },
    { year: 2034, balances: { [ACCOUNT_ID]: 8000 } },
  ]);

  it('detects a red overdrawn range with worst depth', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast,
      monitors: [{ accountId: ACCOUNT_ID, balance: { redBelow: 0 } }],
      accountNames: new Map([[ACCOUNT_ID, 'Cash']]),
    });
    expect(outcome.breaches).toHaveLength(1);
    const b = outcome.breaches[0];
    expect(b.severity).toBe('red');
    expect(b.kind).toBe('balance');
    expect(b.label).toBe('Cash overdrawn 2031–2033');
    expect(b.breachYears).toEqual([2031, 2033]);
    expect(b.detail).toContain('worst depth');
    expect(b.detail).toContain('12,400');
  });

  it('amber-only breaches stay amber', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast,
      monitors: [{ accountId: ACCOUNT_ID, balance: { amberBelow: 5000 } }],
      accountNames: { [ACCOUNT_ID]: 'Cash' },
    });
    const b = outcome.breaches[0];
    expect(b.severity).toBe('amber');
    expect(b.breachYears).toEqual([2031, 2032, 2033]);
  });

  it('red wins over amber when both thresholds breached', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast,
      monitors: [{ accountId: ACCOUNT_ID, balance: { redBelow: 0, amberBelow: 5000 } }],
    });
    const b = outcome.breaches[0];
    expect(b.severity).toBe('red');
    expect(b.label).toContain('overdrawn');
    // amber years (2032) are still marked in the series for shading
    expect(outcome.series.find((p) => p.year === 2032)?.breached).toBe('amber');
    expect(outcome.series.find((p) => p.year === 2031)?.breached).toBe('red');
    expect(outcome.series.find((p) => p.year === 2034)?.breached).toBeNull();
  });

  it('no breaches when balances stay above thresholds', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: mkForecast([{ year: 2030, balances: { [ACCOUNT_ID]: 50000 } }]),
      monitors: [{ accountId: ACCOUNT_ID, balance: { redBelow: 0, amberBelow: 5000 } }],
      accountNames: new Map([[ACCOUNT_ID, 'Cash']]),
    });
    expect(outcome.breaches).toHaveLength(0);
  });
});

describe('analyzeMonitoredAccounts — draw rules', () => {
  // Balances grow by interest (+2%/yr) except draw years where they jump.
  const rmDrawn2032 = mkForecast([
    { year: 2030, balances: { [ACCOUNT_ID]: 100000 } },
    { year: 2031, balances: { [ACCOUNT_ID]: 102000 } },
    { year: 2032, balances: { [ACCOUNT_ID]: 130000 } }, // draw of ~28k beyond growth
    { year: 2033, balances: { [ACCOUNT_ID]: 132600 } },
  ]);
  const rmDrawn2034 = mkForecast([
    { year: 2030, balances: { [ACCOUNT_ID]: 100000 } },
    { year: 2031, balances: { [ACCOUNT_ID]: 102000 } },
    { year: 2032, balances: { [ACCOUNT_ID]: 104040 } },
    { year: 2033, balances: { [ACCOUNT_ID]: 106121 } },
    { year: 2034, balances: { [ACCOUNT_ID]: 140000 } }, // draw
  ]);

  it('interest-only growth is never a draw', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2034,
      monitors: [{ accountId: ACCOUNT_ID, draw: {} }],
      accountNames: new Map([[ACCOUNT_ID, 'Reverse mortgage']]),
    });
    expect(outcome.scenarioFirstDrawYear).toBe(2034);
    expect(outcome.breaches).toHaveLength(0);
  });

  it('flags a draw earlier than the baseline (amber, relative rule)', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2032,
      baselineForecast: rmDrawn2034,
      monitors: [{ accountId: ACCOUNT_ID, draw: {} }],
      accountNames: new Map([[ACCOUNT_ID, 'RM']]),
    });
    expect(outcome.baselineFirstDrawYear).toBe(2034);
    expect(outcome.breaches).toHaveLength(1);
    const b = outcome.breaches[0];
    expect(b.severity).toBe('amber');
    expect(b.kind).toBe('draw');
    expect(b.label).toBe('RM drawn 2032 (2y earlier than baseline)');
  });

  it('notBeforeYear guard produces a red breach', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2032,
      baselineForecast: rmDrawn2034,
      monitors: [{ accountId: ACCOUNT_ID, draw: { notBeforeYear: 2033 } }],
      accountNames: new Map([[ACCOUNT_ID, 'RM']]),
    });
    const b = outcome.breaches[0];
    expect(b.severity).toBe('red');
    expect(b.label).toContain('before 2033 guard');
    expect(b.detail).toContain('baseline: 2034');
  });

  it('a guard year suppresses the relative baseline chip (guard is the whole story)', () => {
    // Scenario draws in 2032 (earlier than the baseline's 2034) but on/after
    // the 2030 guard — with a guard configured this must be clean, no amber chip.
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2032,
      baselineForecast: rmDrawn2034,
      monitors: [{ accountId: ACCOUNT_ID, draw: { notBeforeYear: 2030 } }],
      accountNames: new Map([[ACCOUNT_ID, 'RM']]),
    });
    expect(outcome.breaches).toHaveLength(0);
    expect(outcome.scenarioFirstDrawYear).toBe(2032);
    expect(outcome.baselineFirstDrawYear).toBe(2034);
  });

  it('a draw on/after the guard year with no baseline breach is clean', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2032,
      monitors: [{ accountId: ACCOUNT_ID, draw: { notBeforeYear: 2032 } }],
      accountNames: new Map([[ACCOUNT_ID, 'RM']]),
    });
    expect(outcome.breaches).toHaveLength(0);
    expect(outcome.scenarioFirstDrawYear).toBe(2032);
  });

  it('series carries baseline balances for the drill-down', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: rmDrawn2032,
      baselineForecast: rmDrawn2034,
      monitors: [{ accountId: ACCOUNT_ID, draw: {} }],
      accountNames: new Map([[ACCOUNT_ID, 'RM']]),
    });
    expect(outcome.series.map((p) => p.baselineBalance)).toEqual([100000, 102000, 104040, 106121]);
  });
});

describe('analyzeMonitoredAccounts — edge cases', () => {
  it('falls back to a truncated-id name when unknown', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: mkForecast([{ year: 2030, balances: { [ACCOUNT_ID]: 0 } }]),
      monitors: [{ accountId: ACCOUNT_ID, balance: { redBelow: 0 } }],
    });
    expect(outcome.accountName).toBe(`Account ${ACCOUNT_ID.slice(0, 8)}`);
  });

  it('monitors an account absent from the forecast yields an empty series and no breaches', () => {
    const [outcome] = analyzeMonitoredAccounts({
      forecast: mkForecast([{ year: 2030, balances: { [OTHER_ID]: 5 } }]),
      monitors: [{ accountId: ACCOUNT_ID, balance: { redBelow: 0 } }],
    });
    expect(outcome.series).toHaveLength(0);
    expect(outcome.breaches).toHaveLength(0);
  });
});
