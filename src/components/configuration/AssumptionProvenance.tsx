import { useState } from 'react';
import type { Account } from '../../schemas/account';
import type { Epoch } from '../../schemas/epoch';
import {
  assumptionCoverage,
  listEpochOverrides,
  resolveAccountAssumption,
  type AssumptionField,
} from '../../engine/assumption-resolution';

/** Format a decimal rate as a percentage, e.g. 0.03 -> "3%", 0.0314 -> "3.14%". */
export function formatPercent(value: number): string {
  return `${Number((value * 100).toFixed(2))}%`;
}

export function formatYearRange(start: number, end: number): string {
  return start === end ? `${start}` : `${start}\u2013${end}`;
}

interface AssumptionProvenanceProps {
  account: Account;
  field: AssumptionField;
  epochs: Epoch[];
  /** Human-readable label for the account's own (saved) value, e.g. "3%" or "CPI + 0.5%". */
  accountValueLabel: string;
  /** Plan year range, used for the coverage summary. Omit to hide it. */
  planYears?: { startYear: number; endYear: number };
  /** Initial year for the "effective in" selector (e.g. the Display Year setting). */
  defaultYear?: number;
  /** Formats an epoch override value for display (defaults to a percentage). */
  formatValue?: (value: number) => string;
  /** Called when a user clicks an epoch chip (e.g. to open the epoch editor). */
  onViewEpoch?: (epochId: string) => void;
}

/**
 * Shows which layer of the assumption cascade is in effect for an account field:
 * the account's own value, or an epoch override that makes the account value ignored.
 *
 * Renders nothing when no epoch defines an override for this account+field, so forms
 * stay clean for plans that don't use epochs.
 */
export function AssumptionProvenance({
  account,
  field,
  epochs,
  accountValueLabel,
  planYears,
  defaultYear,
  formatValue = formatPercent,
  onViewEpoch,
}: AssumptionProvenanceProps) {
  const overrides = listEpochOverrides(account.id, field, epochs);
  const hasOverrides = overrides.length > 0;

  const minYear = planYears?.startYear ?? (epochs.length ? Math.min(...epochs.map((e) => e.startYear)) : 0);
  const maxYear = planYears?.endYear ?? (epochs.length ? Math.max(...epochs.map((e) => e.endYear)) : 0);
  const clamp = (y: number) => Math.min(Math.max(y, minYear), maxYear);

  // Hooks must run unconditionally, so the early return happens after them.
  const [year, setYear] = useState(() => clamp(defaultYear ?? minYear));
  const resolved = resolveAccountAssumption(account.id, year, epochs, field);
  const coverage = planYears ? assumptionCoverage(account.id, field, epochs, minYear, maxYear) : null;
  const accountSegments = coverage?.filter((s) => s.source === 'account') ?? [];
  const fullyOverridden = coverage !== null && accountSegments.length === 0;

  if (!hasOverrides) return null;

  return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-amber-800">
          Epoch override
        </span>
        <label className="flex items-center gap-1.5 text-xs text-amber-700">
          Effective in
          <input
            type="number"
            min={minYear}
            max={maxYear}
            value={year}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) setYear(clamp(v));
            }}
            className="w-20 rounded border border-amber-300 bg-white px-2 py-1 text-xs text-gray-900"
          />
        </label>
      </div>

      <p className="mt-2 text-sm text-amber-900">
        {resolved.source === 'epoch' && resolved.epoch ? (
          <>
            <span className="font-semibold">{formatValue(resolved.value ?? 0)}</span> applies in{' '}
            {year} — from epoch <span className="font-medium">“{resolved.epoch.name}”</span> ({formatYearRange(resolved.epoch.startYear, resolved.epoch.endYear)}). The account value is{' '}
            <span className="font-semibold">ignored</span> for this year.
          </>
        ) : (
          <>
            The account value ({accountValueLabel}) applies in {year} — no epoch override is in
            effect.
          </>
        )}
      </p>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {overrides.map(({ epoch, value }) => (
          <button
            key={epoch.id}
            type="button"
            onClick={() => onViewEpoch?.(epoch.id)}
            title={`Override defined in \u201c${epoch.name}\u201d (${formatYearRange(epoch.startYear, epoch.endYear)}): ${formatValue(value)}`}
            className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-xs text-amber-800 hover:bg-amber-100"
          >
            {epoch.name} · {formatYearRange(epoch.startYear, epoch.endYear)} · {formatValue(value)}
          </button>
        ))}
      </div>

      {coverage && (
        <p className="mt-2 text-xs text-amber-700">
          {fullyOverridden
            ? 'Overridden in every year of the plan \u2014 the account value is never used.'
            : `Account value applies in: ${accountSegments
                .map((s) => formatYearRange(s.startYear, s.endYear))
                .join(', ')}.`}
        </p>
      )}
    </div>
  );
}
