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
  onUpdateDescription,
  onReorder,
}: {
  plan: PlanData | null;
  scenarios: SavedScenario[];
  startYear: number;
  endYear: number;
  onDeleteScenario: (id: string) => void;
  onUpdateColor: (id: string, color: string) => void;
  onUpdateDescription?: (id: string, description: string) => void;
  /** Persist a new full display order (first id = top of the list). */
  onReorder?: (orderedIds: string[]) => void;
}) {
  const [metric, setMetric] = useState<CompareMetric>('totalLiquidAssets');
  // All scenarios are selected by default; newly saved ones appear selected.
  const [deselected, setDeselected] = useState<Set<string>>(new Set());
  // Hovering a scenario thickens its line in the comparison chart.
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // Inline description editing: which scenario is being edited, and its draft.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [descDraft, setDescDraft] = useState('');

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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[420px_1fr]">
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
              {scenarios.map((s, index) => {
                const issues = plan ? validateOverlayReferences(s.overlay, plan) : [];
                const stale = issues.length > 0;
                const isEditing = editingId === s.id;
                const move = (direction: -1 | 1) => {
                  const target = index + direction;
                  if (target < 0 || target >= scenarios.length || !onReorder) return;
                  const ids = scenarios.map((x) => x.id);
                  [ids[index], ids[target]] = [ids[target], ids[index]];
                  onReorder(ids);
                };
                return (
                  <li
                    key={s.id}
                    className="flex items-start gap-2 rounded px-1 py-0.5 hover:bg-gray-50"
                    onMouseEnter={() => setHoveredId(s.id)}
                    onMouseLeave={() => setHoveredId((h) => (h === s.id ? null : h))}
                  >
                    <input
                      type="checkbox"
                      checked={!deselected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                      title="Include in comparison"
                    />
                    {/* Clicking the swatch opens the native colour picker. */}
                    <label
                      className="relative mt-0.5 h-3 w-3 shrink-0 cursor-pointer rounded-full ring-offset-1 hover:ring-2 hover:ring-gray-400"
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
                      <div className="flex items-center gap-1">
                        <p className="min-w-0 flex-1 truncate text-xs font-medium text-gray-800" title={s.name}>
                          {s.name}
                        </p>
                        {onReorder && (
                          <span className="flex shrink-0 flex-col" title="Reorder — matches the chart legend order">
                            <button
                              onClick={() => move(-1)}
                              disabled={index === 0}
                              aria-label={`Move ${s.name} up`}
                              className="-mb-1 rounded px-1 text-[9px] leading-tight text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:opacity-25 disabled:hover:bg-transparent"
                            >
                              ▲
                            </button>
                            <button
                              onClick={() => move(1)}
                              disabled={index === scenarios.length - 1}
                              aria-label={`Move ${s.name} down`}
                              className="-mt-1 rounded px-1 text-[9px] leading-tight text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:opacity-25 disabled:hover:bg-transparent"
                            >
                              ▼
                            </button>
                          </span>
                        )}
                      </div>
                      {stale && (
                        <p
                          className="truncate text-[10px] text-amber-600"
                          title={issues.join('\n')}
                        >
                          ⚠ Stale — plan changed since saving
                        </p>
                      )}
                      {isEditing ? (
                        <textarea
                          autoFocus
                          value={descDraft}
                          onChange={(e) => setDescDraft(e.target.value)}
                          onBlur={() => {
                            onUpdateDescription?.(s.id, descDraft);
                            setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingId(null);
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                              onUpdateDescription?.(s.id, descDraft);
                              setEditingId(null);
                            }
                          }}
                          rows={3}
                          aria-label={`Description for ${s.name}`}
                          placeholder="Describe this scenario… (Esc to cancel, ⌘/Ctrl+Enter or click away to save)"
                          className="mt-0.5 w-full resize-y rounded border border-blue-300 px-1.5 py-1 text-[11px] leading-snug focus:outline-none focus:ring-1 focus:ring-blue-400"
                        />
                      ) : (
                        <p
                          onClick={() => {
                            if (!onUpdateDescription) return;
                            setDescDraft(s.description ?? '');
                            setEditingId(s.id);
                          }}
                          title={onUpdateDescription ? 'Click to edit description' : undefined}
                          className={`mt-0.5 break-words whitespace-pre-wrap text-[11px] leading-snug ${
                            s.description
                              ? 'text-gray-500'
                              : 'italic text-gray-300 ' + (onUpdateDescription ? 'cursor-text hover:text-gray-400' : '')
                          }`}
                        >
                          {s.description || (onUpdateDescription ? 'Add description…' : 'No description')}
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
            hoveredScenarioId={hoveredId}
          />
        </div>
      </div>
    </div>
  );
}
