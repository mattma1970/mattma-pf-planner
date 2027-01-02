import type { GrowthProfile } from '../schemas/account';

/** Format a decimal rate as a percentage, e.g. 0.035 -> "3.5%". */
const pct = (v: number): string => `${Number((v * 100).toFixed(2))}%`;

/**
 * Human-readable, basis-aware description of a growth profile.
 *
 * Single source of truth for how growth assumptions are rendered (matrix cells,
 * provenance indicators, scenario descriptions), so the calculation basis is always
 * visible next to the value - the whole point of the v2 self-contained override design.
 */
export function describeGrowthProfile(profile: GrowthProfile): string {
  switch (profile.type) {
    case 'fixed':
      return `fixed ${pct(profile.rate)}`;
    case 'cpiLinked': {
      const value = profile.value ?? 0;
      if (profile.operation === 'multiply') return `CPI \u00d7 ${value}`;
      const op = profile.operation === 'subtract' ? '\u2212' : '+';
      return `CPI ${op} ${pct(value)}`;
    }
    case 'increasing':
      return `increasing ${pct(profile.rate)} +${pct(profile.changePerYear ?? 0.005)}/yr`;
    case 'decreasing':
      return `decreasing ${pct(profile.rate)} \u2212${pct(profile.changePerYear ?? 0.005)}/yr`;
    case 'none':
      return 'no growth (event-driven)';
    default:
      return 'unknown';
  }
}
