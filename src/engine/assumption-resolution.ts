import type { Epoch } from '../schemas/epoch';

/** Assumption fields that can be overridden per-epoch for a specific account. */
export type AssumptionField = 'growthRate' | 'returnRate';

/**
 * Canonical epoch sequence: ascending by start year, with `order` as tie-break.
 * `order` is a hand-maintained sequence that can diverge from the timeline (epochs
 * may be created out of chronological order), while start years are the truth of
 * "what came first". Engine and UI must agree on epoch sequence — carry-forward,
 * column order, and coverage all follow this comparator.
 */
export function compareEpochsChronologically(a: Epoch, b: Epoch): number {
  return a.startYear - b.startYear || a.order - b.order;
}

export interface AccountAssumptionOverride {
  value: number;
  /** The epoch that provided the override (for provenance display). */
  epoch: Epoch;
}

/**
 * Resolve which epoch override (if any) applies to an account's assumption for a year.
 *
 * This is the single source of truth shared by the forecast engine and the UI, so the
 * "effective value" shown to a user can never disagree with what the engine computes.
 *
 * Cascade semantics (mirrors the engine's historical behaviour exactly):
 * - Epochs are considered in `order` sequence; the latest epoch whose [startYear, endYear]
 *   contains `year` is the governing epoch for that year.
 * - If the governing epoch defines an override for (accountId, field), it wins.
 * - Otherwise the override is carried forward from the most recent earlier epoch that
 *   defines one — even if that epoch does not itself cover `year`.
 * - If no epoch covers `year` at all, the account's own value applies (no override).
 */
export function findAccountAssumptionOverride(
  accountId: string,
  year: number,
  epochs: Epoch[],
  field: AssumptionField
): AccountAssumptionOverride | undefined {
  const sortedEpochs = [...epochs].sort(compareEpochsChronologically);

  for (let i = sortedEpochs.length - 1; i >= 0; i--) {
    const epoch = sortedEpochs[i];
    if (year >= epoch.startYear && year <= epoch.endYear) {
      const override = epoch.accountAssumptions?.[accountId]?.[field];
      if (override !== undefined) return { value: override, epoch };

      // Carry-forward: a covering epoch without its own override inherits from the
      // most recent earlier epoch that defines one.
      for (let j = i - 1; j >= 0; j--) {
        const prev = sortedEpochs[j].accountAssumptions?.[accountId]?.[field];
        if (prev !== undefined) return { value: prev, epoch: sortedEpochs[j] };
      }
      break;
    }
  }
  return undefined;
}

export type AssumptionSource = 'account' | 'epoch';

export interface ResolvedAssumption {
  /** Which layer of the cascade wins for this year. */
  source: AssumptionSource;
  /** The epoch-provided value when source === 'epoch'; undefined when the account default applies. */
  value: number | undefined;
  /** The epoch that provided the override, when source === 'epoch'. */
  epoch?: Epoch;
}

/**
 * Resolve the effective assumption for an account+year: either the account's own value
 * (source 'account') or an epoch override (source 'epoch', with the value and epoch).
 */
export function resolveAccountAssumption(
  accountId: string,
  year: number,
  epochs: Epoch[],
  field: AssumptionField
): ResolvedAssumption {
  const override = findAccountAssumptionOverride(accountId, year, epochs, field);
  if (override) {
    return { source: 'epoch', value: override.value, epoch: override.epoch };
  }
  return { source: 'account', value: undefined };
}

export interface CoverageSegment {
  startYear: number;
  endYear: number;
  source: AssumptionSource;
  epoch?: Epoch;
}

/**
 * Per-year ownership of an assumption field across [fromYear, toYear]. Consecutive years
 * resolved to the same source (and same epoch) are merged into one segment. Used to show
 * which years the account's own value actually governs.
 */
export function assumptionCoverage(
  accountId: string,
  field: AssumptionField,
  epochs: Epoch[],
  fromYear: number,
  toYear: number
): CoverageSegment[] {
  const segments: CoverageSegment[] = [];
  for (let year = fromYear; year <= toYear; year++) {
    const override = findAccountAssumptionOverride(accountId, year, epochs, field);
    const last = segments[segments.length - 1];
    if (last && last.source === (override ? 'epoch' : 'account') && last.epoch?.id === override?.epoch.id) {
      last.endYear = year;
    } else if (override) {
      segments.push({ startYear: year, endYear: year, source: 'epoch', epoch: override.epoch });
    } else {
      segments.push({ startYear: year, endYear: year, source: 'account' });
    }
  }
  return segments;
}

export interface EpochOverrideInfo {
  epoch: Epoch;
  value: number;
}

/**
 * Every epoch that defines an override for (accountId, field), in `order` sequence.
 * Used for provenance chips. Note: an override's effective year range can be wider than
 * the epoch's declared range due to carry-forward — see assumptionCoverage for the truth.
 */
export function listEpochOverrides(
  accountId: string,
  field: AssumptionField,
  epochs: Epoch[]
): EpochOverrideInfo[] {
  return [...epochs]
    .sort(compareEpochsChronologically)
    .flatMap((epoch) => {
      const value = epoch.accountAssumptions?.[accountId]?.[field];
      return value !== undefined ? [{ epoch, value }] : [];
    });
}
