import { z } from 'zod';
import { GrowthProfileSchema, type GrowthProfile } from './account';

export const EpochGlobalAssumptionsSchema = z.object({
  cpi: z.number().optional(),
});
export type EpochGlobalAssumptions = z.infer<typeof EpochGlobalAssumptionsSchema>;

/**
 * Per-epoch, per-account assumption overrides.
 *
 * `growthProfile` is a self-contained growth override: it replaces the account's own
 * growth profile wholesale for this epoch, and — crucially — carries its own
 * calculation basis (fixed / cpiLinked / increasing / decreasing). It therefore means
 * the same thing regardless of what the account's profile becomes later.
 *
 * The legacy scalar `growthRate` below was interpreted through the account's *current*
 * profile at forecast time (a rate for fixed accounts, a spread for CPI-linked ones),
 * which silently redefined scenarios whenever an account's basis was switched. It is
 * kept only so old plan files and saved overlays keep loading; see resolveGrowthOverride().
 */
export const EpochAccountAssumptionSchema = z.object({
  growthProfile: GrowthProfileSchema.optional(),
  /**
   * @deprecated Legacy scalar growth override (plan v1). Interpreted as an absolute
   * fixed rate. Prefer `growthProfile`, which pins the calculation basis explicitly.
   */
  growthRate: z.number().optional(),
  returnRate: z.number().optional(),
});
export type EpochAccountAssumption = z.infer<typeof EpochAccountAssumptionSchema>;

export interface ResolvedGrowthOverride {
  profile: GrowthProfile;
  /** True when the override came from a legacy scalar growthRate (assumed fixed). */
  legacy: boolean;
}

/**
 * Normalise an epoch account assumption's growth override to a full GrowthProfile.
 *
 * - `growthProfile` (v2+) wins as-is: the basis is explicit and travels with the value.
 * - Legacy `growthRate` (v1) is interpreted as an absolute fixed rate — the only reading
 *   that is stable across basis changes — and flagged `legacy` so the UI can mark it.
 */
export function resolveGrowthOverride(
  assumption: EpochAccountAssumption | undefined,
): ResolvedGrowthOverride | undefined {
  if (!assumption) return undefined;
  if (assumption.growthProfile) return { profile: assumption.growthProfile, legacy: false };
  if (assumption.growthRate !== undefined) {
    return { profile: { type: 'fixed', rate: assumption.growthRate }, legacy: true };
  }
  return undefined;
}

export const EpochSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  startYear: z.number().int(),
  endYear: z.number().int(),
  color: z.string().optional(),
  globalAssumptions: EpochGlobalAssumptionsSchema.optional(),
  accountAssumptions: z.record(z.string(), EpochAccountAssumptionSchema).optional(),
});
export type Epoch = z.infer<typeof EpochSchema>;

export const DEFAULT_EPOCH_COLORS = [
  '#3b82f6', // blue
  '#10b981', // green
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#06b6d4', // cyan
];
