import { useState, useEffect, useCallback } from 'react';
import type { SavedScenario, ScenarioOverlay } from '../scenarios';
import * as scenarioActions from '../actions/scenarios';
import { sortScenariosByOrder } from '../actions/scenarios';
import type { PlanData } from '../schemas/plan-file';

export function useScenarios() {
  const [scenarios, setScenarios] = useState<SavedScenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      const data = await scenarioActions.getScenarios();
      // Manual order when set; never-ordered scenarios (e.g. freshly saved)
      // appear first, newest first.
      setScenarios(sortScenariosByOrder(data));
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const save = async (overlay: ScenarioOverlay, basePlan: PlanData, name?: string, description?: string) => {
    const scenario = await scenarioActions.saveScenario(overlay, basePlan, name, description);
    await refresh();
    return scenario;
  };

  const remove = async (id: string) => {
    await scenarioActions.deleteScenario(id);
    await refresh();
  };

  const rename = async (id: string, name: string) => {
    await scenarioActions.updateScenario(id, { name });
    await refresh();
  };

  const setColor = async (id: string, color: string) => {
    await scenarioActions.updateScenario(id, { color });
    await refresh();
  };

  const setDescription = async (id: string, description: string) => {
    await scenarioActions.updateScenario(id, { description: description.trim() });
    await refresh();
  };

  /** Persist a new display order (full list of ids, first = top). */
  const reorder = async (orderedIds: string[]) => {
    const byId = new Map(scenarios.map((s) => [s.id, s]));
    await Promise.all(
      orderedIds.map((id, index) => {
        const s = byId.get(id);
        return s && s.order !== index ? scenarioActions.updateScenario(id, { order: index }) : Promise.resolve(undefined);
      }),
    );
    await refresh();
  };

  return { scenarios, loading, error, refresh, save, remove, rename, setColor, setDescription, reorder };
}
