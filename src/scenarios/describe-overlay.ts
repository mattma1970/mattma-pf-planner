import type { PlanData } from '../schemas/plan-file';
import type { ScenarioOverlay } from './overlay-schema';
import { describeGrowthProfile } from '../lib/format-growth';
import { resolveGrowthOverride } from '../schemas/epoch';

/** Rates are stored as decimals (0.065 = 6.5%); render them as percentages for humans. */
const pct = (rate: number): string => `${+(rate * 100).toFixed(2)}%`;

/**
 * Human-readable summary lines for a proposal card. Names are resolved from the baseline
 * plan so the user sees "Growth Fund", not uuids.
 */
export function describeOverlay(overlay: ScenarioOverlay, baseline: PlanData): string[] {
  const lines: string[] = [];
  const accountName = (id?: string) => baseline.accounts.find((a) => a.id === id)?.name ?? 'unknown account';
  const epochName = (id: string) => baseline.epochs.find((e) => e.id === id)?.name ?? 'unknown epoch';
  const eventDesc = (id: string) => {
    const ev = baseline.events.find((e) => e.id === id);
    return ev ? `${ev.description} (${ev.year})` : 'unknown event';
  };
  const personName = (id: string) => baseline.persons.find((p) => p.id === id)?.name ?? 'unknown person';

  for (const ep of overlay.epochs?.add ?? []) {
    const parts: string[] = [];
    if (ep.globalAssumptions?.cpi !== undefined) parts.push('CPI change');
    for (const [accId, ch] of Object.entries(ep.accountAssumptions ?? {})) {
      const growth = resolveGrowthOverride(ch);
      const bits = [
        growth
          ? `growth \u2192 ${describeGrowthProfile(growth.profile)}${growth.legacy ? ' (legacy, assumed fixed)' : ''}`
          : null,
        ch.returnRate !== undefined ? `return ${pct(ch.returnRate)}` : null,
      ].filter(Boolean);
      if (bits.length) parts.push(`${accountName(accId)}: ${bits.join(', ')}`);
    }
    lines.push(`Add epoch "${ep.name}" (${ep.startYear}\u2013${ep.endYear})${parts.length ? ': ' + parts.join('; ') : ''}`);
  }
  for (const ch of overlay.epochs?.modify ?? []) {
    const parts: string[] = [];
    for (const [accId, asOf] of Object.entries(ch.changes.accountAssumptions ?? {})) {
      const growth = resolveGrowthOverride(asOf);
      const bits = [
        growth
          ? `growth \u2192 ${describeGrowthProfile(growth.profile)}${growth.legacy ? ' (legacy, assumed fixed)' : ''}`
          : null,
        asOf.returnRate !== undefined ? `return ${pct(asOf.returnRate)}` : null,
      ].filter(Boolean);
      if (bits.length) parts.push(`${accountName(accId)}: ${bits.join(', ')}`);
    }
    const otherKeys = Object.keys(ch.changes).filter((k) => k !== 'accountAssumptions');
    lines.push(
      `Modify epoch "${epochName(ch.epochId)}": ${[...parts, ...otherKeys.map((k) => `${k} updated`)].join('; ') || 'no changes'}`,
    );
  }
  for (const id of overlay.epochs?.remove ?? []) lines.push(`Remove epoch "${epochName(id)}"`);

  for (const ev of overlay.events?.add ?? []) {
    lines.push(
      `Add ${ev.type} event: $${ev.amount.toLocaleString()} "${ev.description}" in ${ev.year}` +
        `${ev.tag ? ` [${ev.tag}]` : ''}${ev.affectedAccountId ? ` (\u2192 ${accountName(ev.affectedAccountId)})` : ''}`,
    );
  }
  for (const ch of overlay.events?.modify ?? []) {
    lines.push(`Modify event "${eventDesc(ch.eventId)}": ${Object.keys(ch.changes).join(', ')} updated`);
  }
  for (const id of overlay.events?.remove ?? []) lines.push(`Remove event "${eventDesc(id)}"`);

  for (const ch of overlay.accounts ?? []) {
    const bits = [
      ch.changes.returnRate !== undefined ? `returnRate \u2192 ${pct(ch.changes.returnRate)}` : null,
      ch.changes.interestRate !== undefined ? `interestRate \u2192 ${pct(ch.changes.interestRate)}` : null,
      ch.changes.creditLimit !== undefined
        ? `creditLimit \u2192 $${ch.changes.creditLimit.toLocaleString()}`
        : null,
      ch.changes.initialValue !== undefined
        ? `initialValue \u2192 $${ch.changes.initialValue.toLocaleString()}`
        : null,
      ch.changes.growthProfile
        ? `growthProfile \u2192 ${ch.changes.growthProfile.type}${'rate' in ch.changes.growthProfile ? ` @ ${pct(ch.changes.growthProfile.rate)}` : ''}`
        : null,
    ].filter(Boolean);
    lines.push(`Update account "${accountName(ch.accountId)}" (permanent): ${bits.join(', ')}`);
  }

  for (const ch of overlay.persons ?? []) {
    lines.push(`Set ${personName(ch.personId)}'s retirement year to ${ch.retirementYear}`);
  }

  if (overlay.assumptions) {
    if (overlay.assumptions.cpi?.baseValue !== undefined) {
      lines.push(`CPI base value: ${pct(baseline.assumptions.cpi.baseValue)} \u2192 ${pct(overlay.assumptions.cpi.baseValue)}`);
    }
    if (overlay.assumptions.startYear !== undefined) lines.push(`Assumptions start year \u2192 ${overlay.assumptions.startYear}`);
    if (overlay.assumptions.endYear !== undefined) lines.push(`Assumptions end year \u2192 ${overlay.assumptions.endYear}`);
  }

  return lines;
}
