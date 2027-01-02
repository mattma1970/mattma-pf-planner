export { calculateIncomeTax } from './tax';
export {
  findAccountAssumptionOverride,
  resolveAccountAssumption,
  assumptionCoverage,
  listEpochOverrides,
} from './assumption-resolution';
export type {
  AssumptionField,
  AssumptionSource,
  AccountAssumptionOverride,
  ResolvedAssumption,
  CoverageSegment,
  EpochOverrideInfo,
} from './assumption-resolution';
export { resolveAssumptionForYear } from './assumptions';
export { isAccountActive, projectAccountValue, calculateGrowthRate, handleAccountTransfer } from './accounts';
export { calculateForecast } from './forecast';
export type { ForecastInput } from './forecast';
