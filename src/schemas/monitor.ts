import { z } from 'zod';

/**
 * A rule set for a single monitored account. Monitoring is a *plan-level*
 * configuration (stored in Settings, not on scenarios) so that the live plan
 * and every saved scenario are judged against the same thresholds.
 *
 * Two kinds of rule:
 *  - balance: red/amber thresholds on the account's closing balance each year
 *    (e.g. bank account red below $0, amber below a $5,000 buffer).
 *  - draw: guards against a liability being drawn on too early (e.g. a
 *    reverse mortgage accessed before the intended retirement year).
 */
export const MonitorBalanceRuleSchema = z.object({
  /** Red breach when the closing balance falls below this (e.g. 0 = overdrawn). */
  redBelow: z.number().optional(),
  /** Amber warning when the closing balance falls below this (e.g. a buffer). */
  amberBelow: z.number().optional(),
});
export type MonitorBalanceRule = z.infer<typeof MonitorBalanceRuleSchema>;

export const MonitorDrawRuleSchema = z.object({
  /** Hard guard: a first draw before this year is a red breach ("accessed too soon"). */
  notBeforeYear: z.number().int().optional(),
});
export type MonitorDrawRule = z.infer<typeof MonitorDrawRuleSchema>;

export const AccountMonitorSchema = z
  .object({
    accountId: z.string().uuid(),
    balance: MonitorBalanceRuleSchema.optional(),
    draw: MonitorDrawRuleSchema.optional(),
  })
  .refine(
    (m) => m.balance !== undefined || m.draw !== undefined,
    { message: 'Monitor must define at least one rule (balance and/or draw)' },
  );
export type AccountMonitor = z.infer<typeof AccountMonitorSchema>;
