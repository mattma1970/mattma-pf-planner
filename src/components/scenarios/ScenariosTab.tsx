import { useMemo, useState } from 'react';
import type { PlanData } from '../../schemas/plan-file';
import { validateOverlayReferences, type SavedScenario } from '../../scenarios';
import { ScenarioCompareChart, COMPARE_METRICS, type CompareMetric } from './ScenarioCompareChart';

/**
 * The Scenarios tab: a comparison chart of the live plan vs selected saved
 * scenarios, with a scenario library sidebar. The AI chat is docked beside
 * this tab by the app shell (see App.tsx).
 */
export function ScenariosTab({
  plan,
  scenarios,
  startYear,
  endYear,
  onDeleteScenario,
  onUpdateColor,
}: {
  plan: PlanData | null;
  scenarios: SavedScenario[];
  startYear: number;
  endYear: number;
  onDeleteScenario: (id: string) => void;
  onUpdateColor: (id: string, color: string) => void;
}) {
  const [metric, setMetric] = useState<CompareMetric>('totalLiquidAssets');
  // All scenarios are selected by default; newly saved ones appear selected.
  const [deselected, setDeselected] = useState<Set<string>>(new Set());

  const selected = useMemo(
    () => scenarios.filter((s) => !deselected.has(s.id)),
    [scenarios, deselected],
  );

  const toggle = (id: string) =>
    setDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Scenario comparison</h2>
          <p className="text-[11px] text-gray-500">
            Compare saved scenarios against your current plan. Select scenarios below or save new ones from the AI chat.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
          Show metric:
          <select
            value={metric}
            onChange={(e) => setMetric(e.target.value as CompareMetric)}
            className="rounded border border-gray-300 bg-white px-2 py-1.5 text-xs"
          >
            {COMPARE_METRICS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_1fr]">
        <aside className="rounded-lg border border-gray-200 bg-white p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Saved scenarios
          </h3>
          {scenarios.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-gray-400">
              No saved scenarios yet. Describe a what-if in the AI chat, then click
              <span className="font-medium text-emerald-700"> Save as scenario</span> on the proposal card.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {scenarios.map((s) => {
                const issues = plan ? validateOverlayReferences(s.overlay, plan) : [];
                const stale = issues.length > 0;
                return (
                  <li key={s.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!deselected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      className="h-3.5 w-3.5 accent-blue-600"
                      title="Include in comparison"
                    />
                    {/* Clicking the swatch opens the native colour picker. */}
                    <label
                      className="relative h-3 w-3 shrink-0 cursor-pointer rounded-full ring-offset-1 hover:ring-2 hover:ring-gray-400"
                      style={{ backgroundColor: s.color ?? '#2563eb' }}
                      title={`Change colour for ${s.name}`}
                    >
                      <input
                        type="color"
                        value={s.color ?? '#2563eb'}
                        onChange={(e) => onUpdateColor(s.id, e.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        aria-label={`Change colour for ${s.name}`}
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-gray-800" title={s.name}>
                        {s.name}
                      </p>
                      {stale && (
                        <p
                          className="truncate text-[10px] text-amber-600"
                          title={issues.join('\n')}
                        >
                          ⚠ Stale — plan changed since saving
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => onDeleteScenario(s.id)}
                      title="Delete scenario"
                      className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                        <path fillRule="evenodd" d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.176-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193V3.75A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075V3.75c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="rounded-lg border border-gray-200 bg-white p-3">
          <ScenarioCompareChart
            plan={plan}
            scenarios={selected}
            metric={metric}
            startYear={startYear}
            endYear={endYear}
          />
        </div>
      </div>
    </div>
  );
}
