import type { Epoch } from '../schemas/epoch';
import { resolveGrowthOverride, type ResolvedGrowthOverride } from '../schemas/epoch';
import type { GrowthProfile } from '../schemas/account';

/**
 * Assumption fields that can be overridden per-epoch for a specific account.
 *
 * 'growthProfile' resolves to a full GrowthProfile (self-contained, basis pinned);
 * a legacy scalar `growthRate` in the stored assumption is normalised to a fixed-rate
 * profile and flagged. 'returnRate' remains a plain scalar.
 */
export type AssumptionField = 'growthProfile' | 'returnRate';

/** The resolved value of an override: a growth profile or a plain rate. */
export type AssumptionValue = GrowthProfile | number;

/**
 * Canonical epoch sequence: ascending by start year. Start years are the truth of
 * "what came first" — the engine and UI must agree on epoch sequence, and carry-forward,
 * column order, and coverage all follow this comparator. Ties (two epochs starting the
 * same year — a modelling error) keep their relative array order, which is stable.
 */
export function compareEpochsChronologically(a: Epoch, b: Epoch): number {
  return a.startYear - b.startYear;
}

export interface AccountAssumptionOverride {
  value: AssumptionValue;
  /** Growth overrides only: true when the value came from a legacy scalar growthRate. */
  legacy?: boolean;
  /** The epoch that provided the override (for provenance display). */
  epoch: Epoch;
}

/** Read the raw stored override for one field of one account's epoch assumption. */
function rawAssumptionOverride(
  epoch: Epoch,
  accountId: string,
  field: AssumptionField,
): ResolvedGrowthOverride | number | undefined {
  const assumption = epoch.accountAssumptions?.[accountId];
  if (!assumption) return undefined;
  if (field === 'growthProfile') return resolveGrowthOverride(assumption);
  return assumption.returnRate;
}

function toAccountAssumptionOverride(
  raw: ResolvedGrowthOverride | number,
  epoch: Epoch,
): AccountAssumptionOverride {
  if (typeof raw === 'object') {
    return { value: raw.profile, legacy: raw.legacy, epoch };
  }
  return { value: raw, epoch };
}

/**
 * Resolve which epoch override (if any) applies to an account's assumption for a year.
 *
 * This is the single source of truth shared by the forecast engine and the UI, so the
 * "effective value" shown to a user can never disagree with what the engine computes.
 *
 * Cascade semantics (mirrors the engine's historical behaviour exactly):
 * - Epochs are considered in chronological sequence; the latest epoch whose
 *   [startYear, endYear] contains `year` is the governing epoch for that year.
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
      const own = rawAssumptionOverride(epoch, accountId, field);
      if (own !== undefined) return toAccountAssumptionOverride(own, epoch);

      // Carry-forward: a covering epoch without its own override inherits from the
      // most recent earlier epoch that defines one.
      for (let j = i - 1; j >= 0; j--) {
        const prev = rawAssumptionOverride(sortedEpochs[j], accountId, field);
        if (prev !== undefined) return toAccountAssumptionOverride(prev, sortedEpochs[j]);
      }
      break;
    }
  }
  return undefined;
}

/**
 * Growth-specific convenience wrapper: the resolved override as a full GrowthProfile
 * (plus the legacy flag and provenance epoch), or undefined when the account's own
 * profile governs.
 */
export function findGrowthProfileOverride(
  accountId: string,
  year: number,
  epochs: Epoch[],
): (ResolvedGrowthOverride & { epoch: Epoch }) | undefined {
  const override = findAccountAssumptionOverride(accountId, year, epochs, 'growthProfile');
  if (!override) return undefined;
  return { profile: override.value as GrowthProfile, legacy: override.legacy ?? false, epoch: override.epoch };
}

export type AssumptionSource = 'account' | 'epoch';

export interface ResolvedAssumption {
  /** Which layer of the cascade wins for this year. */
  source: AssumptionSource;
  /** The epoch-provided value when source === 'epoch'; undefined when the account default applies. */
  value: AssumptionValue | undefined;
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
  value: AssumptionValue;
  /** Growth overrides only: true when the value came from a legacy scalar growthRate. */
  legacy?: boolean;
}

/**
 * Every epoch that defines an override for (accountId, field), in chronological sequence.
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
      const raw = rawAssumptionOverride(epoch, accountId, field);
      if (raw === undefined) return [];
      const override = toAccountAssumptionOverride(raw, epoch);
      return [{ epoch, value: override.value, legacy: override.legacy }];
    });
}
