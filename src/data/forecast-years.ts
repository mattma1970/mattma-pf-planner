import type { Assumptions, ForecastResult } from '../schemas';

export interface ForecastYearRange {
  startYear: number;
  endYear: number;
}

/**
 * Resolve the forecast year range for a plan.
 *
 * Account opening balances (`initialValue`) are anchored to `assumptions.startYear`
 * — the "Opening Balance Year" — not the system clock. A plan set up in 2026 with
 * $100 in the bank still has $100 + growth + transactions rolled forward when it is
 * viewed in 2027, instead of re-anchoring the same $100 to 2027.
 *
 * Falls back to the current system year for plans without pinned years, preserving
 * the legacy behaviour.
 */
export function resolveForecastYears(
  assumptions: Assumptions | null | undefined,
  currentYear: number = new Date().getFullYear(),
): ForecastYearRange {
  const startYear = assumptions?.startYear ?? currentYear;
  const endYear = assumptions?.endYear ?? startYear + 40;
  // Sanity clamp: the end year must be after the start year.
  return { startYear, endYear: Math.max(endYear, startYear + 1) };
}

/**
 * Hide years before `displayYear` from the UI.
 *
 * The engine still calculates (and the forecast result still stores) every year;
 * this only trims the `years` array handed to the display components. Returns the
 * original object untouched when there is nothing to trim, and never blanks the UI
 * (a displayYear beyond the horizon leaves the full forecast in place).
 */
export function filterForecastYears(
  forecast: ForecastResult | null,
  displayYear: number | null | undefined,
): ForecastResult | null {
  if (!forecast || displayYear == null) return forecast;
  const years = forecast.years.filter((y) => y.year >= displayYear);
  if (years.length === 0 || years.length === forecast.years.length) return forecast;
  return { ...forecast, years };
}
