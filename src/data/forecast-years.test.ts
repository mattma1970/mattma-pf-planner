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
