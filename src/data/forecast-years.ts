import type { Assumptions } from '../schemas';

export interface ForecastYearRange {
  startYear: number;
  endYear: number;
}

/**
 * Resolve the forecast year range for a plan.
 *
 * Account opening balances (`initialValue`) are anchored to `assumptions.startYear`
 * the "Opening Balance Year", not the system clock. A plan set up in 2026 with
 * $100 in the bank rolls forward to $100 + growth + transactions when viewed in
 * 2027, instead of having the $100 silently re-anchored to 2027.
 *
 * Plans without pinned years fall back to the current system year, preserving
 * the legacy behaviour.
 */
export function resolveForecastYears(
  assumptions: Assumptions | null | undefined,
  currentYear: number = new Date().getFullYear(),
): ForecastYearRange {
  const startYear = assumptions?.startYear ?? currentYear;
  const endYear = assumptions?.endYear ?? startYear + 40;
  // Sanity clamp: the forecast must span at least one year.
  return { startYear, endYear: Math.max(endYear, startYear + 1) };
}
