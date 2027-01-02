import type { Account } from '../../schemas/account';
import { AccountMonitorSchema, type AccountMonitor } from '../../schemas/monitor';

/**
 * Configuration for plan-level account monitors: which accounts to watch, and
 * the rules to judge them by (balance thresholds and/or draw guards). Edits
 * are written through to Settings immediately (valid monitors only).
 */
export function MonitorPanel({
  accounts,
  monitors,
  onUpdateMonitors,
}: {
  accounts: Account[];
  monitors: AccountMonitor[];
  onUpdateMonitors: (monitors: AccountMonitor[]) => void;
}) {
  const commit = (next: (AccountMonitor | undefined)[]) => {
    // Drop entries that no longer satisfy the schema (e.g. both rules empty);
    // invalid monitors would fail Settings validation on save.
    const valid = next.filter((m): m is AccountMonitor => m !== undefined && AccountMonitorSchema.safeParse(m).success);
    onUpdateMonitors(valid);
  };

  const update = (index: number, patch: Partial<AccountMonitor>) => {
    commit(monitors.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  };

  const addMonitor = () => {
    const unmonitored = accounts.find((a) => !monitors.some((m) => m.accountId === a.id));
    if (!unmonitored) return;
    commit([...monitors, { accountId: unmonitored.id, balance: { redBelow: 0 } }]);
  };

  const numOrUndefined = (v: string): number | undefined => {
    if (v.trim() === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-relaxed text-gray-500">
        Monitored accounts are checked in every scenario against these rules. A scenario that breaches a rule
        shows a chip in the scenario list — click it for the detail chart.
      </p>

      {monitors.length === 0 && (
        <p className="text-[11px] text-gray-400">No accounts monitored yet.</p>
      )}

      <ul className="space-y-2">
        {monitors.map((m, i) => {
          const name = accounts.find((a) => a.id === m.accountId)?.name ?? `Account ${m.accountId.slice(0, 8)}`;
          return (
            <li key={m.accountId} className="rounded border border-gray-200 p-2">
              <div className="flex items-center gap-2">
                <select
                  value={m.accountId}
                  onChange={(e) => commit(monitors.map((x, j) => (j === i ? { ...x, accountId: e.target.value } : x)))}
                  className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-1.5 py-1 text-xs"
                  aria-label="Monitored account"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id} disabled={monitors.some((x, j) => x.accountId === a.id && j !== i)}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => commit(monitors.filter((_, j) => j !== i))}
                  title={`Remove monitor for ${name}`}
                  className="rounded p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                    <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                  </svg>
                </button>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-gray-600">
                  <span className="inline-block h-2 w-2 rounded-full bg-red-500" aria-hidden />
                  Red below
                  <input
                    type="number"
                    value={m.balance?.redBelow ?? ''}
                    onChange={(e) => {
                      const v = numOrUndefined(e.target.value);
                      update(i, { balance: { ...m.balance, redBelow: v } });
                    }}
                    placeholder="0"
                    className="w-24 rounded border border-gray-300 px-1.5 py-1 text-[11px]"
                    aria-label={`Red balance threshold for ${name}`}
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-gray-600">
                  <span className="inline-block h-2 w-2 rounded-full bg-amber-500" aria-hidden />
                  Amber below
                  <input
                    type="number"
                    value={m.balance?.amberBelow ?? ''}
                    onChange={(e) => {
                      const v = numOrUndefined(e.target.value);
                      update(i, { balance: { ...m.balance, amberBelow: v } });
                    }}
                    placeholder="e.g. 5000"
                    className="w-24 rounded border border-gray-300 px-1.5 py-1 text-[11px]"
                    aria-label={`Amber balance threshold for ${name}`}
                  />
                </label>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-gray-600">
                  <input
                    type="checkbox"
                    checked={m.draw !== undefined}
                    onChange={(e) =>
                      update(i, { draw: e.target.checked ? {} : undefined })
                    }
                    className="h-3.5 w-3.5 accent-blue-600"
                    aria-label={`Watch for draws on ${name}`}
                  />
                  Watch draws
                </label>
                {m.draw && (
                  <label className="flex items-center gap-1.5 text-[11px] text-gray-600">
                    not before
                    <input
                      type="number"
                      value={m.draw.notBeforeYear ?? ''}
                      onChange={(e) => {
                        const v = numOrUndefined(e.target.value);
                        update(i, { draw: { ...m.draw, notBeforeYear: v } });
                      }}
                      placeholder="year (optional)"
                      className="w-28 rounded border border-gray-300 px-1.5 py-1 text-[11px]"
                      aria-label={`Draw guard year for ${name}`}
                    />
                    <span className="text-gray-400">(blank = earlier than current plan)</span>
                  </label>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <button
        onClick={addMonitor}
        disabled={accounts.length === 0 || accounts.every((a) => monitors.some((m) => m.accountId === a.id))}
        className="rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
      >
        + Add monitored account
      </button>
    </div>
  );
}
