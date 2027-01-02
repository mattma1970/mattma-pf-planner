import type { ForecastResult, AccountYearResult } from '../schemas';
import type { AccountMonitor } from '../schemas/monitor';

/**
 * Pure breach detection for plan-level account monitors. Walks an already
 * computed forecast — no engine changes, no stored state — so it can judge the
 * live plan and every scenario against the same rules consistently.
 */

export type BreachSeverity = 'red' | 'amber';

export interface AccountBreach {
  accountId: string;
  accountName: string;
  kind: 'balance' | 'draw';
  severity: BreachSeverity;
  /** Years in breach, ascending. For a draw rule this is the first-draw year. */
  breachYears: number[];
  firstYear: number;
  lastYear: number;
  /** Compact chip label, e.g. "Cash overdrawn 2031–34" or "RM drawn 2029 (2y earlier than baseline)". */
  label: string;
  /** One-line verdict for the drill-down, e.g. "Worst depth −$12,400 in 2033". */
  detail: string;
}

export interface MonitorSeriesPoint {
  year: number;
  /** Closing balance in the forecast being judged. */
  balance: number;
  /** Closing balance in the baseline forecast (null when no baseline given or year absent). */
  baselineBalance: number | null;
  /** Per-year breach severity from the balance rule (draw breaches are reported separately). */
  breached: BreachSeverity | null;
}

export interface AccountMonitorOutcome {
  accountId: string;
  accountName: string;
  breaches: AccountBreach[];
  /** Yearly balances for the drill-down sparkline. Empty if the account has no results. */
  series: MonitorSeriesPoint[];
  /** First year the account was drawn on in the judged forecast (draw rule). */
  scenarioFirstDrawYear?: number;
  /** First draw year in the baseline forecast, when a baseline was provided. */
  baselineFirstDrawYear?: number;
}

const currency = (n: number): string =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);

/** Dollar tolerance: interest-only growth must never be mistaken for a draw. */
const DRAW_EPSILON = 1;

/**
 * A draw year is one where the balance grows beyond what growth alone explains
 * (endValue > startValue + growth). This is representation-agnostic: it does
 * not matter whether the engine books draws as withdrawals, transfers or
 * direct entries — extra borrowing always shows up as unexplained growth.
 */
function firstDrawYear(years: { year: number; accounts: AccountYearResult[] }[], accountId: string): number | undefined {
  for (const y of years) {
    const r = y.accounts.find((a) => a.accountId === accountId);
    if (!r) continue;
    if (r.endValue > r.startValue + r.growth + DRAW_EPSILON) return y.year;
  }
  return undefined;
}

function yearRange(first: number, last: number): string {
  return first === last ? `${first}` : `${first}–${last}`;
}

function detectBalanceBreach(
  accountId: string,
  accountName: string,
  rows: { year: number; endValue: number }[],
  rule: { redBelow?: number; amberBelow?: number },
): { breaches: AccountBreach[]; perYear: Map<number, BreachSeverity> } {
  const perYear = new Map<number, BreachSeverity>();
  const redYears: number[] = [];
  const amberYears: number[] = [];

  for (const { year, endValue } of rows) {
    if (rule.redBelow !== undefined && endValue < rule.redBelow) {
      perYear.set(year, 'red');
      redYears.push(year);
    } else if (rule.amberBelow !== undefined && endValue < rule.amberBelow) {
      perYear.set(year, 'amber');
      amberYears.push(year);
    }
  }

  const breaches: AccountBreach[] = [];
  const thresholdYears = redYears.length > 0 ? redYears : amberYears;
  if (thresholdYears.length === 0) return { breaches, perYear };

  const severity: BreachSeverity = redYears.length > 0 ? 'red' : 'amber';
  const first = thresholdYears[0];
  const last = thresholdYears[thresholdYears.length - 1];
  const worst = Math.min(...thresholdYears.map((yr) => rows.find((r) => r.year === yr)!.endValue));

  const threshold = severity === 'red' ? rule.redBelow! : rule.amberBelow!;
  const word = severity === 'red' && rule.redBelow === 0 ? 'overdrawn' : 'below';
  const label =
    severity === 'red' && rule.redBelow === 0
      ? `${accountName} overdrawn ${yearRange(first, last)}`
      : `${accountName} below ${currency(threshold)} ${yearRange(first, last)}`;

  breaches.push({
    accountId,
    accountName,
    kind: 'balance',
    severity,
    breachYears: thresholdYears,
    firstYear: first,
    lastYear: last,
    label,
    detail: `First breach ${first}, last ${last}; worst depth ${currency(worst)} (threshold ${currency(threshold)})`,
  });
  return { breaches, perYear };
}

function detectDrawBreach(
  accountId: string,
  accountName: string,
  scenarioFirst: number | undefined,
  baselineFirst: number | undefined,
  rule: { notBeforeYear?: number },
): AccountBreach[] {
  if (scenarioFirst === undefined) return [];

  // Hard guard: drawn before the intended year.
  if (rule.notBeforeYear !== undefined && scenarioFirst < rule.notBeforeYear) {
    const baselineNote =
      baselineFirst === undefined ? '' : baselineFirst !== undefined && baselineFirst >= rule.notBeforeYear
        ? ` (baseline: ${baselineFirst})`
        : '';
    return [
      {
        accountId,
        accountName,
        kind: 'draw',
        severity: 'red',
        breachYears: [scenarioFirst],
        firstYear: scenarioFirst,
        lastYear: scenarioFirst,
        label: `${accountName} drawn ${scenarioFirst} — before ${rule.notBeforeYear} guard`,
        detail: `First draw ${scenarioFirst}, guard says no earlier than ${rule.notBeforeYear}${baselineNote}`,
      },
    ];
  }

  // With an explicit guard year the guard is the whole story: draws on/after
  // it are intentional, so the relative baseline comparison is noise and is
  // skipped. The relative rule only applies when no guard is configured.
  if (rule.notBeforeYear !== undefined) return [];

  // Relative rule: drawn earlier than the baseline does.
  if (baselineFirst !== undefined && scenarioFirst < baselineFirst) {
    const delta = baselineFirst - scenarioFirst;
    return [
      {
        accountId,
        accountName,
        kind: 'draw',
        severity: 'amber',
        breachYears: [scenarioFirst],
        firstYear: scenarioFirst,
        lastYear: scenarioFirst,
        label: `${accountName} drawn ${scenarioFirst} (${delta}y earlier than baseline)`,
        detail: `First draw ${scenarioFirst} vs baseline ${baselineFirst}`,
      },
    ];
  }

  return [];
}

/**
 * Judge one forecast against the plan's monitors, optionally against a
 * baseline forecast (the live plan) for relative draw rules.
 */
export function analyzeMonitoredAccounts(opts: {
  forecast: ForecastResult;
  baselineForecast?: ForecastResult;
  monitors: AccountMonitor[];
  /** accountId → display name; falls back to "Account <id prefix>". */
  accountNames?: Map<string, string> | Record<string, string>;
}): AccountMonitorOutcome[] {
  const { forecast, baselineForecast, monitors } = opts;
  const names = opts.accountNames;
  const nameOf = (id: string): string => {
    const n = names instanceof Map ? names.get(id) : names?.[id];
    return n ?? `Account ${id.slice(0, 8)}`;
  };

  return monitors.map((monitor) => {
    const accountId = monitor.accountId;
    const accountName = nameOf(accountId);

    const rows = forecast.years
      .map((y) => ({ year: y.year, r: y.accounts.find((a) => a.accountId === accountId) }))
      .filter((x): x is { year: number; r: AccountYearResult } => x.r !== undefined)
      .map(({ year, r }) => ({ year, endValue: r.endValue }));

    const breaches: AccountBreach[] = [];
    const perYear = new Map<number, BreachSeverity>();

    if (monitor.balance && rows.length > 0) {
      const result = detectBalanceBreach(accountId, accountName, rows, monitor.balance);
      breaches.push(...result.breaches);
      for (const [y, s] of result.perYear) perYear.set(y, s);
    }

    const scenarioFirstDrawYear = monitor.draw ? firstDrawYear(forecast.years, accountId) : undefined;
    const baselineFirstDrawYear =
      monitor.draw && baselineForecast ? firstDrawYear(baselineForecast.years, accountId) : undefined;

    if (monitor.draw) {
      breaches.push(...detectDrawBreach(accountId, accountName, scenarioFirstDrawYear, baselineFirstDrawYear, monitor.draw));
    }

    const baselineRows = new Map<number, number>();
    if (baselineForecast) {
      for (const y of baselineForecast.years) {
        const r = y.accounts.find((a) => a.accountId === accountId);
        if (r) baselineRows.set(y.year, r.endValue);
      }
    }

    const series: MonitorSeriesPoint[] = rows.map(({ year, endValue }) => ({
      year,
      balance: endValue,
      baselineBalance: baselineRows.has(year) ? baselineRows.get(year)! : null,
      breached: perYear.get(year) ?? null,
    }));

    return {
      accountId,
      accountName,
      breaches,
      series,
      scenarioFirstDrawYear,
      baselineFirstDrawYear,
    };
  });
}
