import type { PlanData } from '../schemas/plan-file';
import type { ScenarioOverlay } from './overlay-schema';

const defaultUuid = (): string => crypto.randomUUID();

/**
 * Pure merge of an overlay onto a baseline plan. Never mutates `baseline`; returns a new
 * PlanData. Ids (and epoch order) for added entities come from the uuid factory so the
 * function stays deterministic under test.
 */
export function applyOverlay(
  baseline: PlanData,
  overlay: ScenarioOverlay,
  uuid: () => string = defaultUuid,
): PlanData {
  let { epochs, events, accounts, persons, assumptions } = baseline;

  if (overlay.epochs?.add?.length) {
    let order = epochs.reduce((m, e) => Math.max(m, e.order), -1);
    epochs = [
      ...epochs,
      ...overlay.epochs.add.map((draft) => ({ ...draft, id: uuid(), order: ++order })),
    ];
  }

  if (overlay.epochs?.modify?.length) {
    const byId = new Map(overlay.epochs.modify.map((c) => [c.epochId, c.changes]));
    epochs = epochs.map((e) => {
      const changes = byId.get(e.id);
      if (!changes) return e;
      const { accountAssumptions, ...rest } = changes;
      const merged = { ...e, ...rest };
      if (accountAssumptions) {
        // Two-level merge: per account, then per field, so modifying one rate on an
        // existing epoch assumption does not clobber the account's other fields.
        const next = { ...(e.accountAssumptions ?? {}) };
        for (const [accId, ch] of Object.entries(accountAssumptions)) {
          next[accId] = { ...next[accId], ...ch };
        }
        merged.accountAssumptions = next;
      }
      return merged;
    });
  }

  if (overlay.epochs?.remove?.length) {
    const rm = new Set(overlay.epochs.remove);
    epochs = epochs.filter((e) => !rm.has(e.id));
  }

  if (overlay.events?.add?.length) {
    events = [...events, ...overlay.events.add.map((draft) => ({ ...draft, id: uuid() }))];
  }

  if (overlay.events?.modify?.length) {
    const byId = new Map(overlay.events.modify.map((c) => [c.eventId, c.changes]));
    events = events.map((ev) => (byId.has(ev.id) ? { ...ev, ...byId.get(ev.id) } : ev));
  }

  if (overlay.events?.remove?.length) {
    const rm = new Set(overlay.events.remove);
    events = events.filter((ev) => !rm.has(ev.id));
  }

  if (overlay.accounts?.length) {
    const byId = new Map(overlay.accounts.map((c) => [c.accountId, c.changes]));
    accounts = accounts.map((a) => (byId.has(a.id) ? { ...a, ...byId.get(a.id) } : a));
  }

  if (overlay.persons?.length) {
    const byId = new Map(overlay.persons.map((c) => [c.personId, c.retirementYear]));
    persons = persons.map((p) => (byId.has(p.id) ? { ...p, retirementYear: byId.get(p.id) } : p));
  }

  if (overlay.assumptions) {
    const { cpi, ...rest } = overlay.assumptions;
    assumptions = {
      ...assumptions,
      ...rest,
      ...(cpi ? { cpi: { ...assumptions.cpi, ...cpi } } : {}),
    };
  }

  return { ...baseline, epochs, events, accounts, persons, assumptions };
}

/**
 * Referential sanity check run after schema validation: every id the overlay references
 * must exist in the baseline plan. Catches the classic LLM failure of inventing or
 * mangling uuids, and feeds the errors back for a retry instead of silently no-opping.
 */
export function validateOverlayReferences(overlay: ScenarioOverlay, baseline: PlanData): string[] {
  const problems: string[] = [];
  const has = {
    epoch: new Set(baseline.epochs.map((e) => e.id)),
    event: new Set(baseline.events.map((e) => e.id)),
    account: new Set(baseline.accounts.map((a) => a.id)),
    person: new Set(baseline.persons.map((p) => p.id)),
  };
  const where = (kind: keyof typeof has, id: string) => {
    if (!has[kind].has(id)) problems.push(`${kind} id ${id} does not exist in the current plan`);
  };

  for (const c of overlay.epochs?.modify ?? []) where('epoch', c.epochId);
  for (const id of overlay.epochs?.remove ?? []) where('epoch', id);
  for (const c of overlay.events?.modify ?? []) where('event', c.eventId);
  for (const id of overlay.events?.remove ?? []) where('event', id);
  for (const c of overlay.accounts ?? []) where('account', c.accountId);
  for (const c of overlay.persons ?? []) where('person', c.personId);
  for (const ev of overlay.events?.add ?? []) {
    for (const [field, id] of [
      ['affectedAccountId', ev.affectedAccountId],
      ['sourceAccountId', ev.sourceAccountId],
      ['targetAccountId', ev.targetAccountId],
    ] as const) {
      if (id) where('account', id);
    }
  }
  return problems;
}
