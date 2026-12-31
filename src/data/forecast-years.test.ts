import { describe, it, expect } from 'vitest';
import { resolveForecastYears } from './forecast-years';
import type { Assumptions } from '../schemas';

const cpiAssumptions: Assumptions = { cpi: { baseValue: 0.03 } };

describe('resolveForecastYears', () => {
  it('uses pinned start/end years regardless of the system clock', () => {
    const assumptions: Assumptions = { ...cpiAssumptions, startYear: 2026, endYear: 2066 };
    expect(resolveForecastYears(assumptions, 2027)).toEqual({ startYear: 2026, endYear: 2066 });
    expect(resolveForecastYears(assumptions, 2031)).toEqual({ startYear: 2026, endYear: 2066 });
  });

  it('falls back to the system clock when no years are pinned', () => {
    expect(resolveForecastYears(cpiAssumptions, 2027)).toEqual({ startYear: 2027, endYear: 2067 });
  });

  it('defaults the end year to start + 40 when only the start is pinned', () => {
    const assumptions: Assumptions = { ...cpiAssumptions, startYear: 2026 };
    expect(resolveForecastYears(assumptions, 2027)).toEqual({ startYear: 2026, endYear: 2066 });
  });

  it('clamps an end year that is not after the start year', () => {
    const assumptions: Assumptions = { ...cpiAssumptions, startYear: 2026, endYear: 2026 };
    expect(resolveForecastYears(assumptions, 2026)).toEqual({ startYear: 2026, endYear: 2027 });
  });

  it('handles null/undefined assumptions with the clock fallback', () => {
    expect(resolveForecastYears(null, 2027)).toEqual({ startYear: 2027, endYear: 2067 });
    expect(resolveForecastYears(undefined, 2027)).toEqual({ startYear: 2027, endYear: 2067 });
  });
});


import { filterForecastYears } from './forecast-years';
import type { ForecastResult } from '../schemas';

describe('filterForecastYears', () => {
  const makeForecast = (start: number, end: number) => ({
    years: Array.from({ length: end - start + 1 }, (_, i) => ({ year: start + i })),
    summary: { startYear: start, endYear: end, peakAssets: 0, peakAssetsYear: start, finalAssets: 0 },
  }) as unknown as ForecastResult;

  it('returns null forecasts unchanged', () => {
    expect(filterForecastYears(null, 2027)).toBeNull();
  });

  it('returns the same object when no display year is set', () => {
    const f = makeForecast(2026, 2028);
    expect(filterForecastYears(f, undefined)).toBe(f);
    expect(filterForecastYears(f, null)).toBe(f);
  });

  it('hides years before the display year but keeps the rest', () => {
    const f = makeForecast(2026, 2028);
    const filtered = filterForecastYears(f, 2027)!;
    expect(filtered.years.map((y) => y.year)).toEqual([2027, 2028]);
    expect(filtered.summary).toBe(f.summary);
  });

  it('returns the same object when nothing is hidden', () => {
    const f = makeForecast(2026, 2028);
    expect(filterForecastYears(f, 2026)).toBe(f);
    expect(filterForecastYears(f, 2020)).toBe(f);
  });

  it('never blanks the UI when the display year is beyond the horizon', () => {
    const f = makeForecast(2026, 2028);
    expect(filterForecastYears(f, 2099)).toBe(f);
  });
});
