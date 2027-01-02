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
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { Modal } from '../ui';
import type { AccountMonitor } from '../../schemas/monitor';
import type { AccountMonitorOutcome } from '../../scenarios/monitoring';

const currency = (n: number): string =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);

const compact = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
};

/** Merge consecutive breach years into spans for shading (±0.5y padding). */
function breachSpans(points: { year: number; breached: 'red' | 'amber' | null }[]) {
  const spans: { start: number; end: number; severity: 'red' | 'amber' }[] = [];
  for (const p of points) {
    if (!p.breached) continue;
    const last = spans[spans.length - 1];
    if (last && last.severity === p.breached && p.year - last.end <= 1) {
      last.end = p.year;
    } else {
      spans.push({ start: p.year, end: p.year, severity: p.breached });
    }
  }
  return spans;
}

/**
 * Drill-down for one monitored account inside one scenario: scenario balance
 * (solid) vs baseline (dashed grey), threshold lines, and breach-year shading.
 */
export function MonitorDrilldown({
  isOpen,
  onClose,
  scenarioName,
  outcome,
  monitor,
  color = '#2563eb',
}: {
  isOpen: boolean;
  onClose: () => void;
  scenarioName: string;
  outcome: AccountMonitorOutcome;
  monitor: AccountMonitor;
  /** Scenario line colour (matches the compare chart swatch). */
  color?: string;
}) {
  const data = useMemo(
    () => outcome.series.map((p) => ({ year: p.year, balance: p.balance, baseline: p.baselineBalance })),
    [outcome],
  );
  const spans = useMemo(() => breachSpans(outcome.series), [outcome]);
  const hasBaseline = data.some((d) => d.baseline !== null && d.baseline !== undefined);
  const redBelow = monitor.balance?.redBelow;
  const amberBelow = monitor.balance?.amberBelow;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${outcome.accountName} — ${scenarioName}`} size="lg">
      <div className="space-y-3">
        {/* Verdict lines */}
        <div className="space-y-1">
          {outcome.breaches.length === 0 ? (
            <p className="text-xs font-medium text-emerald-700">✓ No breaches against your monitor rules.</p>
          ) : (
            outcome.breaches.map((b, i) => (
              <p
                key={i}
                className={`text-xs font-medium ${b.severity === 'red' ? 'text-red-700' : 'text-amber-700'}`}
              >
                {b.severity === 'red' ? '🔴' : '🟠'} {b.label}
                <span className="ml-1 font-normal text-gray-500">— {b.detail}</span>
              </p>
            ))
          )}
          {outcome.scenarioFirstDrawYear !== undefined && outcome.breaches.every((b) => b.kind !== 'draw') && (
            <p className="text-[11px] text-gray-500">
              First draw: {outcome.scenarioFirstDrawYear}
              {outcome.baselineFirstDrawYear !== undefined && ` (baseline: ${outcome.baselineFirstDrawYear})`}
            </p>
          )}
        </div>

        {data.length === 0 ? (
          <p className="text-xs text-gray-400">This account has no results in the forecast.</p>
        ) : (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis
                  dataKey="year"
                  type="number"
                  domain={['dataMin - 0.5', 'dataMax + 0.5']}
                  tickFormatter={(v: number) => String(Math.round(v))}
                  tick={{ fontSize: 11 }}
                />
                <YAxis tickFormatter={compact} tick={{ fontSize: 11 }} width={56} />
                <Tooltip
                  formatter={(value: number | string, name: string) =>
                    typeof value === 'number' ? [currency(value), name] : [value, name]
                  }
                  labelFormatter={(v) => String(v)}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {spans.map((s, i) => (
                  <ReferenceArea
                    key={i}
                    x1={s.start - 0.5}
                    x2={s.end + 0.5}
                    fill={s.severity === 'red' ? '#fee2e2' : '#fef3c7'}
                    fillOpacity={0.7}
                    strokeOpacity={0}
                  />
                ))}
                {redBelow !== undefined && (
                  <ReferenceLine
                    y={redBelow}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    label={{ value: 'red', position: 'insideBottomRight', fontSize: 10, fill: '#dc2626' }}
                  />
                )}
                {amberBelow !== undefined && (
                  <ReferenceLine
                    y={amberBelow}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                    label={{ value: 'amber', position: 'insideBottomRight', fontSize: 10, fill: '#d97706' }}
                  />
                )}
                {hasBaseline && (
                  <Line
                    type="monotone"
                    dataKey="baseline"
                    name="Current plan"
                    stroke="#9ca3af"
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                    dot={false}
                    connectNulls
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="balance"
                  name={scenarioName}
                  stroke={color}
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Modal>
  );
}
