import { repository } from '../data';
import type { PlanData } from '../schemas/plan-file';
import { hashPlan } from '../scenarios/plan-hash';
import type { SavedScenario, ScenarioOverlay } from '../scenarios';

const CHART_COLORS = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2', '#c026d3', '#65a30d'];

/**
 * Pick a colour for a new scenario: the first palette colour not already used by an
 * existing scenario. Index-based assignment (length % palette) collides whenever a
 * scenario is deleted and re-added, so prefer uniqueness; fall back to cycling only
 * when the palette is exhausted.
 */
export function nextScenarioColor(existing: Pick<SavedScenario, 'color'>[]): string {
  const used = new Set(existing.map((s) => s.color).filter((c): c is string => Boolean(c)));
  const unused = CHART_COLORS.find((c) => !used.has(c));
  return unused ?? CHART_COLORS[existing.length % CHART_COLORS.length];
}

export async function getScenarios(): Promise<SavedScenario[]> {
  return repository.getScenarios();
}

/**
 * Display order: manually ordered scenarios first (ascending `order`), then
 * never-ordered ones (e.g. freshly saved) newest first. Sorting is stable so
 * scenarios sharing an order keep their relative order.
 */
export function sortScenariosByOrder(data: SavedScenario[]): SavedScenario[] {
  return [...data].sort((a, b) => {
    if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
    if (a.order !== undefined) return 1;
    if (b.order !== undefined) return -1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/** Save an overlay as a named scenario against the current plan. */
export async function saveScenario(overlay: ScenarioOverlay, basePlan: PlanData, name?: string, description?: string): Promise<SavedScenario> {
  const existing = await repository.getScenarios();
  const now = new Date().toISOString();
  const scenario: SavedScenario = {
    id: crypto.randomUUID(),
    name: (name ?? overlay.name).trim() || overlay.name,
    description: description ?? overlay.description,
    overlay,
    basePlanHash: hashPlan(basePlan),
    color: nextScenarioColor(existing),
    createdAt: now,
    updatedAt: now,
  };
  await repository.saveScenario(scenario);
  return scenario;
}

export async function updateScenario(id: string, updates: Partial<Omit<SavedScenario, 'id' | 'createdAt'>>): Promise<SavedScenario | undefined> {
  const existing = await repository.getScenario(id);
  if (!existing) return undefined;
  const updated: SavedScenario = { ...existing, ...updates, id, updatedAt: new Date().toISOString() };
  await repository.saveScenario(updated);
  return updated;
}

export async function deleteScenario(id: string): Promise<boolean> {
  await repository.deleteScenario(id);
  return true;
}
