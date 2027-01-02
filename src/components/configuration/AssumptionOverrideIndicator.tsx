import { useRef, useState } from 'react';
import type { Account } from '../../schemas/account';
import type { Epoch } from '../../schemas/epoch';
import {
  assumptionCoverage,
  listEpochOverrides,
  type AssumptionField,
  type AssumptionValue,
} from '../../engine/assumption-resolution';
import { describeGrowthProfile } from '../../lib/format-growth';

/** Format a decimal rate as a percentage, e.g. 0.03 -> "3%", 0.0314 -> "3.14%". */
export function formatPercent(value: number): string {
  return `${Number((value * 100).toFixed(2))}%`;
}

export function formatYearRange(startYear: number, endYear: number): string {
  return startYear === endYear ? `${startYear}` : `${startYear}\u2013${endYear}`;
}

interface AssumptionOverrideIndicatorProps {
  account: Account;
  /** Which assumption field to inspect for epoch overrides. */
  field: AssumptionField;
  /** Short human name for the field, e.g. "Growth rate". Used in the popover title. */
  title: string;
  epochs: Epoch[];
  /** Human-readable description of the account's own value, e.g. "3.0%" or "CPI + 1.0%". */
  accountValueLabel: string;
  /** Plan horizon, used to describe which years the account value still governs. */
  planYears?: { startYear: number; endYear: number };
  /**
   * Formatter for override values. Growth overrides carry a full GrowthProfile
   * (basis included); return-rate overrides are plain decimals. The default
   * formatter dispatches on the value's shape.
   */
  formatValue?: (value: AssumptionValue) => string;
  /** Called when the user clicks "Edit epochs". */
  onViewEpoch?: (epochId: string) => void;
}

/**
 * A small amber icon shown next to an assumption input when one or more epochs
 * override that field. Clicking it opens a popover listing the overriding epochs
 * in time order, plus a note on which years the account's own value still applies.
 *
 * Renders nothing when no epoch overrides the field, so plans without epochs
 * (or accounts untouched by them) see no chrome at all.
 */
export function AssumptionOverrideIndicator({
  account,
  field,
  title,
  epochs,
  accountValueLabel,
  planYears,
  formatValue = (value) =>
    typeof value === 'number' ? formatPercent(value) : describeGrowthProfile(value),
  onViewEpoch,
}: AssumptionOverrideIndicatorProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The popover is 320px wide; anchor it to extend rightward from the icon by
  // default, flipping to right-anchored when the right side has no room.
  const [alignRight, setAlignRight] = useState(false);

  // listEpochOverrides already returns chronological order.
  const overrides = listEpochOverrides(account.id, field, epochs);
  if (overrides.length === 0) return null;

  const segments = planYears
    ? assumptionCoverage(account.id, field, epochs, planYears.startYear, planYears.endYear)
    : [];
  const fullyOverridden = segments.length > 0 && segments.every((s) => s.source === 'epoch');
  const accountYears = segments
    .filter((s) => s.source === 'account')
    .map((s) => formatYearRange(s.startYear, s.endYear))
    .join(', ');

  const coverageNote = fullyOverridden
    ? `Overridden in every year of the plan \u2014 the account value (${accountValueLabel}) is never used.`
    : segments.length > 0
      ? `The account value (${accountValueLabel}) still applies in: ${accountYears || 'no years in this plan'}.`
      : 'Overrides exist, but none fall within the plan years shown here.';

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={`Epoch overrides for ${title.toLowerCase()}`}
        title={
          fullyOverridden
            ? 'Overridden by epochs in every year \u2014 the account value is not used'
            : 'Partially overridden by epochs \u2014 click for details'
        }
        ref={buttonRef}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          setAlignRight(!!rect && window.innerWidth - rect.right < 344);
          setOpen((v) => !v);
        }}
        className={`inline-flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${
          fullyOverridden
            ? 'border-amber-500 bg-amber-500 text-white hover:bg-amber-600'
            : 'border-amber-400 bg-amber-50 text-amber-600 hover:bg-amber-100'
        }`}
      >
        {/* clock icon: these overrides are time-scoped */}
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="8" cy="8" r="5.75" />
          <path d="M8 4.75V8l2.4 1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <>
          {/* click-away backdrop */}
          <span className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <span
            className={`absolute top-full z-50 mt-1.5 w-80 max-w-[calc(100vw-1.5rem)] rounded-lg border border-gray-200 bg-white p-3 text-left shadow-lg ${
              alignRight ? 'right-0' : 'left-0'
            }`}
          >
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
              Epoch overrides \u00b7 {title}
            </span>
            <ul className="space-y-1">
              {overrides.map(({ epoch, value }) => (
                <li
                  key={epoch.id}
                  className="flex items-center justify-between gap-2 rounded bg-amber-50 px-2 py-1.5"
                >
                  <span className="truncate text-sm text-gray-800">{epoch.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-gray-500">
                    {formatYearRange(epoch.startYear, epoch.endYear)}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-amber-800">
                    {formatValue(value)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-snug text-gray-600">{coverageNote}</p>
            {onViewEpoch && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onViewEpoch(overrides[0].epoch.id);
                }}
                className="mt-2 text-xs font-medium text-blue-600 hover:underline"
              >
                Edit epochs
              </button>
            )}
          </span>
        </>
      )}
    </span>
  );
}
