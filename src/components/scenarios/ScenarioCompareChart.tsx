import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { PlanData } from '../../schemas/plan-file';
import type { ForecastResult } from '../../schemas';
import { applyOverlay, type SavedScenario, type ScenarioOverlay } from '../../scenarios';
import { calculateForecast } from '../../engine';

/**
 * Comparison metrics. 'netWorth' is derived (totalAssets - totalLiabilities) to
 * match the NetWorthChart definition; the rest are YearResult fields directly.
 * Note: YearResult.netPosition is ANNUAL NET CASH FLOW (income - expenses - tax),
 * not net worth — exposed separately as 'netCashFlow'.
 */
export type CompareMetric = 'netWorth' | 'totalLiquidAssets' | 'totalAssets' | 'totalIncome' | 'totalExpenses' | 'netCashFlow';

export const COMPARE_METRICS: { value: CompareMetric; label: string }[] = [
  { value: 'totalLiquidAssets', label: 'Liquid assets' },
  { value: 'netWorth', label: 'Net worth' },
  { value: 'totalAssets', label: 'Total assets' },
  { value: 'totalIncome', label: 'Income' },
  { value: 'totalExpenses', label: 'Expenses' },
  { value: 'netCashFlow', label: 'Net cash flow (income − expenses − tax)' },
];

/** Forecast for a plan, optionally with an overlay applied in memory (non-destructive). */
export function forecastWithOverlay(
  plan: PlanData,
  startYear: number,
  endYear: number,
  overlay?: ScenarioOverlay,
): ForecastResult {
  const merged = overlay ? applyOverlay(plan, overlay) : plan;
  return calculateForecast({ ...merged, startYear, endYear });
}

const currency = (n: number): string =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);

const compact = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
};

const BASELINE_KEY = '__baseline__';
const FALLBACK_COLORS = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2', '#c026d3', '#65a30d'];

interface Series {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

/**
 * Comparison chart: the live plan (baseline, dashed grey) plus each selected
 * scenario, for one metric. All forecasts are computed in memory; the stored
 * plan is never modified.
 */
export function ScenarioCompareChart({
  plan,
  scenarios,
  metric,
  startYear,
  endYear,
  hoveredScenarioId,
}: {
  plan: PlanData | null;
  scenarios: SavedScenario[];
  metric: CompareMetric;
  startYear: number;
  endYear: number;
  /** Scenario whose line should be emphasised (hovered in the scenario list). */
  hoveredScenarioId?: string | null;
}) {
  const { data, series } = useMemo(() => {
    if (!plan) return { data: [], series: [] as Series[] };

    const seriesList: Series[] = [{ key: BASELINE_KEY, label: 'Current plan', color: '#9ca3af', dashed: true }];
    const usedNames = new Set<string>([seriesList[0].label]);
    scenarios.forEach((s, i) => {
      // Recharts keys off the label, so dedupe names that collide.
      let label = s.name;
      let n = 2;
      while (usedNames.has(label)) label = `${s.name} (${n++})`;
      usedNames.add(label);
      seriesList.push({ key: s.id, label, color: s.color ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length] });
    });

    const rows = new Map<number, Record<string, number | string>>();
    const valueOf = (y: ForecastResult['years'][number]): number => {
      if (metric === 'netWorth') return y.totalAssets - y.totalLiabilities;
      if (metric === 'netCashFlow') return y.netPosition;
      return y[metric];
    };
    const absorb = (key: string, forecast: ForecastResult) => {
      for (const y of forecast.years) {
        const row = rows.get(y.year) ?? { year: y.year };
        row[key] = valueOf(y);
        rows.set(y.year, row);
      }
    };
    absorb(BASELINE_KEY, forecastWithOverlay(plan, startYear, endYear));
    for (const s of scenarios) {
      absorb(s.id, forecastWithOverlay(plan, startYear, endYear, s.overlay));
    }

    const data = Array.from(rows.values()).sort(
      (a, b) => (a.year as number) - (b.year as number),
    );
    return { data, series: seriesList };
  }, [plan, scenarios, metric, startYear, endYear]);

  if (!plan) {
    return <div className="flex h-64 items-center justify-center text-sm text-gray-400">Loading plan…</div>;
  }

  return (
    <div className="h-[420px] w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 24, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
          <XAxis dataKey="year" tick={{ fontSize: 11 }} />
          <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={56} />
          <Tooltip
            formatter={(value) => currency(Number(value))}
            labelFormatter={(label) => `Year ${label}`}
            contentStyle={{ fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={s.dashed ? 1.5 : s.key === hoveredScenarioId ? 4 : 2}
              strokeDasharray={s.dashed ? '6 3' : undefined}
              dot={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
