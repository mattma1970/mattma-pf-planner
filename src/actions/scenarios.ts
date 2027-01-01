import { repository } from '../data';
import type { PlanData } from '../schemas/plan-file';
import { hashPlan } from '../scenarios/plan-hash';
import type { SavedScenario, ScenarioOverlay } from '../scenarios';

const CHART_COLORS = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2', '#c026d3', '#65a30d'];

export async function getScenarios(): Promise<SavedScenario[]> {
  return repository.getScenarios();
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
    color: CHART_COLORS[existing.length % CHART_COLORS.length],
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
