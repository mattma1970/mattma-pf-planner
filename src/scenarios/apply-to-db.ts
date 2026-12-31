import type { Table } from 'dexie';
import { db } from '../data/database';
import type { PlanData } from '../schemas/plan-file';
import type { Assumptions } from '../schemas/assumption';
import type { ScenarioOverlay } from './overlay-schema';
import { applyOverlay } from './merge-scenario';

async function loadPlanData(): Promise<PlanData> {
  const [accounts, events, persons, epochs, assumptions, settings] = await Promise.all([
    db.accounts.toArray(),
    db.events.toArray(),
    db.persons.toArray(),
    db.epochs.toArray(),
    db.assumptions.toArray(),
    db.settings.toArray(),
  ]);
  if (!assumptions[0]) throw new Error('No assumptions record found in the plan database.');
  if (!settings[0]) throw new Error('No settings record found in the plan database.');
  return { persons, accounts, events, epochs, assumptions: assumptions[0], settings: settings[0] };
}

async function diffAndWrite<T extends { id: string }>(table: Table<T>, before: T[], after: T[]): Promise<void> {
  const beforeById = new Map(before.map((x) => [x.id, x]));
  const afterById = new Map(after.map((x) => [x.id, x]));
  const toPut: T[] = [];
  const toDelete: string[] = [];
  for (const [id, item] of afterById) {
    const prev = beforeById.get(id);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(item)) toPut.push(item);
  }
  for (const id of beforeById.keys()) if (!afterById.has(id)) toDelete.push(id);
  if (toPut.length > 0) await table.bulkPut(toPut);
  if (toDelete.length > 0) await table.bulkDelete(toDelete);
}

/**
 * Apply an overlay to the live plan in a single Dexie multi-table transaction: either
 * every change lands or none does. The merge is computed in memory first, then only the
 * diff (added/modified/removed entities) is written.
 */
export async function applyOverlayToDb(overlay: ScenarioOverlay): Promise<void> {
  const before = await loadPlanData();
  const after = applyOverlay(before, overlay);
  await db.transaction(
    'rw',
    db.accounts,
    db.events,
    db.persons,
    db.epochs,
    db.assumptions,
    async () => {
      await diffAndWrite(db.accounts, before.accounts, after.accounts);
      await diffAndWrite(db.events, before.events, after.events);
      await diffAndWrite(db.persons, before.persons, after.persons);
      await diffAndWrite(db.epochs, before.epochs, after.epochs);
      if (JSON.stringify(before.assumptions) !== JSON.stringify(after.assumptions)) {
        await db.assumptions.put(after.assumptions as Assumptions);
      }
    },
  );
}
