import { useState } from 'react';
import { describeOverlay } from '../../scenarios';
import type { PlanData } from '../../schemas/plan-file';
import type { SavedScenario } from '../../scenarios';

/**
 * Plain-language summary of what a scenario changes relative to the live plan
 * ("Growth Fund: growth 7.0%", "Add epoch …", etc.). Shown above the spreadsheet
 * while previewing so the driving assumptions are visible, not just the numbers.
 */
export function ScenarioDiffPanel({ scenario, baseline }: { scenario: SavedScenario; baseline: PlanData }) {
  const [open, setOpen] = useState(true);
  const lines = describeOverlay(scenario.overlay, baseline);

  return (
    <div className="mb-3 rounded border border-amber-200 bg-amber-50/60">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-amber-800"
        aria-expanded={open}
      >
        <span className="w-3 text-center">{open ? '▾' : '▸'}</span>
        What “{scenario.name}” changes vs the live plan
        <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium">{lines.length}</span>
      </button>
      {open && (
        <div className="px-3 pb-2">
          {lines.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-8 text-[11px] leading-relaxed text-amber-900">
              {lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="pl-3 text-[11px] italic text-amber-700">
              No differences detected — this scenario matches the live plan.
            </p>
          )}
          <p className="mt-1.5 pl-3 text-[10px] text-amber-600">
            The spreadsheet below shows this scenario’s full assumptions (hover a rate cell to see what drives it).
          </p>
        </div>
      )}
    </div>
  );
}
