import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlanData } from '../../schemas/plan-file';
import { calculateForecast } from '../../engine/forecast';
import {
  applyOverlay,
  applyOverlayToDb,
  buildSystemPrompt,
  describeOverlay,
  ScenarioOverlaySchema,
  validateOverlayReferences,
  type ScenarioOverlay,
} from '../../scenarios';
import {
  chatComplete,
  estimateMessagesTokens,
  extractScenariosJson,
  loadLlmConfig,
  saveLlmConfig,
  type ChatMessage,
  type LlmConfig,
  type TokenUsage,
} from '../../services/llm-client';
import {
  clearChatHistory,
  computeContextStart,
  loadChatHistory,
  loadTurnsToRetain,
  maxEntryIdNumber,
  saveChatHistory,
  saveTurnsToRetain,
  type ChatEntry,
} from '../../services/chat-history';

interface ScenarioChatProps {
  isOpen: boolean;
  onClose: () => void;
  /** Null while the plan is still loading from IndexedDB. */
  plan: PlanData | null;
  startYear: number;
  endYear: number;
  /** Called after a scenario is applied so the app can refresh its hooks. */
  onApplied: () => void;
  /** 'overlay' (default): fixed slide-over with backdrop. 'docked': static panel, no backdrop/close. */
  variant?: 'overlay' | 'docked';
  /** When provided, proposal cards get a "Save as scenario" action. */
  onSaveScenario?: (overlay: ScenarioOverlay) => Promise<unknown> | void;
}

const money = (n: number): string =>
  new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 }).format(n);

const formatTokens = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Colour for the context-usage bar: green while comfortable, amber when tight, red when nearly full. */
const usageBarColour = (pct: number): string =>
  pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-green-500';

const FENCE_RE = /```(?:scenario|json)\s*\n[\s\S]*?```/g;

function ProposalCard({
  entry,
  plan,
  applying,
  onApply,
  onDiscard,
  onSave,
  saving,
}: {
  entry: ChatEntry;
  plan: PlanData;
  applying: boolean;
  onApply: () => void;
  onDiscard: () => void;
  onSave?: () => void;
  saving?: boolean;
}) {
  const overlay = entry.overlay as ScenarioOverlay;
  const lines = useMemo(() => describeOverlay(overlay, plan), [overlay, plan]);
  const delta = entry.preview ? entry.preview.scenarioFinal - entry.preview.baselineFinal : null;
  const deltaPct = entry.preview && entry.preview.baselineFinal !== 0 ? (delta! / entry.preview.baselineFinal) * 100 : null;

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-2">
      <div>
        <p className="text-xs font-semibold text-gray-900">{overlay.name}</p>
        {overlay.description && <p className="text-[11px] text-gray-500">{overlay.description}</p>}
      </div>
      <ul className="text-[11px] text-gray-700 list-disc pl-4 space-y-0.5">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {entry.preview && (
        <p className="text-[11px] text-gray-600">
          Final assets: {money(entry.preview.baselineFinal)} →{' '}
          <span className={delta! >= 0 ? 'text-green-700 font-medium' : 'text-red-700 font-medium'}>
            {money(entry.preview.scenarioFinal)}
            {deltaPct !== null && ` (${delta! >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%)`}
          </span>
        </p>
      )}
      {entry.applied ? (
        <p className="text-[11px] font-medium text-green-700">✓ Applied to plan</p>
      ) : entry.discarded ? (
        <p className="text-[11px] text-gray-400">Discarded</p>
      ) : (
        <div className="flex gap-2 pt-1">
          <button
            onClick={onApply}
            disabled={applying}
            className="rounded bg-blue-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {applying ? 'Applying…' : 'Apply to plan'}
          </button>
          <button
            onClick={onDiscard}
            disabled={applying}
            className="rounded border border-gray-300 px-3 py-1 text-[11px] text-gray-600 hover:bg-gray-100 disabled:opacity-50"
          >
            Discard
          </button>
          {onSave && (
            <button
              onClick={onSave}
              disabled={saving}
              className="rounded border border-emerald-300 px-3 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save as scenario'}
            </button>
          )}
        </div>
      )}
      {entry.saved && <p className="text-[11px] font-medium text-emerald-700">✓ Saved to scenario library</p>}
    </div>
  );
}

function Message({
  entry,
  plan,
  applyingId,
  onApply,
  onDiscard,
  onSave,
  saving,
  dimmed,
}: {
  entry: ChatEntry;
  plan: PlanData | null;
  applyingId: string | null;
  onApply: (entry: ChatEntry) => void;
  onDiscard: (entry: ChatEntry) => void;
  onSave?: (entry: ChatEntry) => void;
  saving?: boolean;
  /** True when this entry falls outside the LLM context window (kept for display only). */
  dimmed?: boolean;
}) {
  if (entry.role === 'user') {
    return (
      <div className={`flex justify-end ${dimmed ? 'opacity-40' : ''}`} title={dimmed ? 'Not included in the AI context' : undefined}>
        <div className="max-w-[85%] rounded-lg bg-blue-600 px-3 py-2 text-xs text-white whitespace-pre-wrap">
          {entry.content}
        </div>
      </div>
    );
  }
  return (
    <div className={`space-y-2 ${dimmed ? 'opacity-40' : ''}`} title={dimmed ? 'Not included in the AI context' : undefined}>
      {entry.content && (
        <div
          className={`max-w-[95%] rounded-lg px-3 py-2 text-xs whitespace-pre-wrap ${
            entry.failed ? 'bg-red-50 text-red-800' : 'bg-gray-100 text-gray-800'
          }`}
        >
          {entry.content}
        </div>
      )}
      {entry.overlay && plan && (
        <ProposalCard
          entry={entry}
          plan={plan}
          applying={applyingId === entry.id}
          onApply={() => onApply(entry)}
          onDiscard={() => onDiscard(entry)}
          onSave={onSave ? () => onSave(entry) : undefined}
          saving={saving}
        />
      )}
    </div>
  );
}

export function ScenarioChat({ isOpen, onClose, plan, startYear, endYear, onApplied, variant = 'overlay', onSaveScenario }: ScenarioChatProps) {
  // Restore the conversation from localStorage so navigating away from the
  // Scenarios tab (which unmounts this docked chat) doesn't lose history.
  const [entries, setEntries] = useState<ChatEntry[]>(() => loadChatHistory());
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [config, setConfig] = useState<LlmConfig>(() => loadLlmConfig());
  const [showConfig, setShowConfig] = useState(false);
  const [configDraft, setConfigDraft] = useState<LlmConfig | null>(null);
  const [turnsToRetain, setTurnsToRetain] = useState<number>(() => loadTurnsToRetain());
  const [turnsDraft, setTurnsDraft] = useState<string>('');
  /** Token usage from the most recent LLM reply, for the context-usage indicator. */
  const [usage, setUsage] = useState<TokenUsage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const counter = useRef(0);
  const nextId = () => `entry-${++counter.current}`;

  // Resume id numbering above any restored entries so new ids never collide.
  useEffect(() => {
    counter.current = Math.max(counter.current, maxEntryIdNumber(loadChatHistory()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mirror the conversation into localStorage on every change.
  useEffect(() => {
    saveChatHistory(entries);
  }, [entries]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries, busy]);

  /** Index of the first entry inside the context window; earlier entries are display-only. */
  const contextStart = useMemo(
    () => computeContextStart(entries, turnsToRetain),
    [entries, turnsToRetain],
  );

  const computePreview = (overlay: ScenarioOverlay) => {
    if (!plan) return null;
    try {
      const base = calculateForecast({ ...plan, startYear, endYear });
      const scen = calculateForecast({ ...applyOverlay(plan, overlay), startYear, endYear });
      return { baselineFinal: base.summary.finalAssets, scenarioFinal: scen.summary.finalAssets };
    } catch {
      return null;
    }
  };

  /** Prior conversation as LLM messages. Only the most recent `turnsToRetain`
   *  user turns are included (the context window); older entries stay visible in
   *  the transcript but greyed out. Overlay proposals are re-serialised so the
   *  model can see exactly what it proposed on earlier turns. */
  const historyMessages = (): ChatMessage[] => {
    const msgs: ChatMessage[] = [];
    for (let i = contextStart; i < entries.length; i++) {
      const e = entries[i];
      if (e.failed) continue;
      let content = e.content;
      if (e.overlay) {
        content += `\n\nProposed overlay:\n\`\`\`scenario\n${JSON.stringify(e.overlay, null, 2)}\n\`\`\``;
      }
      msgs.push({ role: e.role, content });
    }
    return msgs;
  };

  /** Context pressure for the indicator: exact prompt-token count once the server
   *  has reported usage, otherwise a rough estimate of system prompt + history. */
  const contextUsage = useMemo(() => {
    const windowTokens = config.contextWindowTokens;
    if (!Number.isFinite(windowTokens) || windowTokens <= 0) return null;
    if (usage) {
      const pct = Math.min(100, Math.round((usage.promptTokens / windowTokens) * 100));
      return { used: usage.promptTokens, windowTokens, pct, exact: true };
    }
    if (!plan || entries.length === 0) return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const est = estimateMessagesTokens([{ role: 'system', content: buildSystemPrompt(plan) }, ...historyMessages()]);
    return { used: est, windowTokens, pct: Math.min(100, Math.round((est / windowTokens) * 100)), exact: false };
  }, [usage, plan, entries, contextStart, config]);

  const pushEntries = (...newEntries: ChatEntry[]) => setEntries((prev) => [...prev, ...newEntries]);

  const formatZodIssues = (error: { issues: Array<{ path: Array<PropertyKey>; message: string }> }) =>
    error.issues.map((i) => `- ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');

  /**
   * One user turn: send history, and if the reply contains an overlay, validate it
   * (schema, then referential sanity) with up to two automatic retries that feed the
   * errors back to the model. Plain-text replies are just shown.
   */
  const runTurn = async (userText: string) => {
    if (!plan) return;
    setBusy(true);
    let messages: ChatMessage[] = [
      { role: 'system', content: buildSystemPrompt(plan) },
      ...historyMessages(),
      { role: 'user', content: userText },
    ];
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const completion = await chatComplete(config, messages);
        const reply = completion.content;
        if (completion.usage) setUsage(completion.usage);
        const extraction = extractScenariosJson(reply);

        if (extraction.kind === 'none') {
          pushEntries({ id: nextId(), role: 'assistant', content: reply });
          return;
        }

        const displayContent = reply.replace(FENCE_RE, '').trim() || reply.trim();

        if (extraction.kind === 'invalid') {
          if (attempt === 2) {
            pushEntries({ id: nextId(), role: 'assistant', content: `${displayContent}\n\n⚠️ Could not parse the scenario JSON: ${extraction.reason}.`, failed: true });
            return;
          }
          messages = [
            ...messages,
            { role: 'assistant', content: reply },
            { role: 'user', content: `Your scenario block could not be parsed: ${extraction.reason || 'invalid JSON'}. Re-emit the corrected overlay(s) in \`\`\`scenario blocks, changing nothing else.` },
          ];
          continue;
        }

        // Validate every proposed overlay; a reply may contain several variants
        // for comparison. All must pass before anything is shown as actionable.
        const overlays: ScenarioOverlay[] = [];
        const problems: string[] = [];
        extraction.values.forEach((value, i) => {
          const parsed = ScenarioOverlaySchema.safeParse(value);
          if (!parsed.success) {
            problems.push(`Overlay ${i + 1}: ${formatZodIssues(parsed.error)}`);
            return;
          }
          const refProblems = validateOverlayReferences(parsed.data, plan);
          if (refProblems.length > 0) {
            problems.push(`Overlay ${i + 1} ("${parsed.data.name}"): ${refProblems.join('; ')}`);
          } else {
            overlays.push(parsed.data);
          }
        });

        if (overlays.length > 0 && problems.length === 0) {
          // One text entry followed by one card entry per overlay, so each card
          // keeps its own apply/discard/save state.
          pushEntries(
            { id: nextId(), role: 'assistant', content: displayContent },
            ...overlays.map((overlay) => ({
              id: nextId(),
              role: 'assistant' as const,
              content: '',
              overlay,
              preview: computePreview(overlay),
            })),
          );
          return;
        }

        const issues = problems.length > 0 ? problems.join('\n') : 'No valid overlay could be extracted.';
        if (attempt === 2) {
          pushEntries({ id: nextId(), role: 'assistant', content: `${displayContent}\n\n⚠️ The overlay(s) failed validation:\n${issues}`, failed: true });
          return;
        }
        messages = [
          ...messages,
          { role: 'assistant', content: reply },
          { role: 'user', content: `The scenario overlay(s) failed validation:\n${issues}\n\nFix the problems and re-emit the full corrected overlay(s) in \`\`\`scenario blocks.` },
        ];
      }
    } catch (err) {
      pushEntries({ id: nextId(), role: 'assistant', content: `Error: ${(err as Error).message}`, failed: true });
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const text = input.trim();
    if (!text || busy || !plan) return;
    setInput('');
    pushEntries({ id: nextId(), role: 'user', content: text });
    void runTurn(text);
  };

  const handleApply = async (entry: ChatEntry) => {
    if (!entry.overlay) return;
    setApplyingId(entry.id);
    try {
      await applyOverlayToDb(entry.overlay);
      setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, applied: true } : e)));
      onApplied();
    } catch (err) {
      pushEntries({ id: nextId(), role: 'assistant', content: `Failed to apply the scenario: ${(err as Error).message}`, failed: true });
    } finally {
      setApplyingId(null);
    }
  };

  const handleDiscard = (entry: ChatEntry) =>
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, discarded: true } : e)));

  if (!isOpen) return null;

  const handleSave = async (entry: ChatEntry) => {
    if (!entry.overlay || !onSaveScenario) return;
    setSavingId(entry.id);
    try {
      await onSaveScenario(entry.overlay);
      setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, saved: true } : e)));
    } catch (e) {
      alert(`Could not save scenario: ${(e as Error).message}`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <>
      {variant === 'overlay' && <div className="fixed inset-0 z-40 bg-black/30" onClick={onClose} aria-hidden />}
      <aside
        className={
          variant === 'docked'
            ? 'flex w-[480px] shrink-0 flex-col border-l border-gray-200 bg-white'
            : 'fixed inset-y-0 right-0 z-50 flex w-full max-w-[560px] flex-col bg-white shadow-2xl'
        }
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">AI Scenario Chat</h2>
            <p className="text-[11px] text-gray-500">Experimental — proposes overlays for your review before anything is applied</p>
          </div>
          <div className="flex items-center gap-1">
            {entries.length > 0 && (
              <button
                onClick={() => {
                  setEntries([]);
                  setUsage(null);
                  clearChatHistory();
                }}
                title="Clear conversation"
                className="rounded p-1.5 text-gray-500 hover:bg-gray-100"
              >
                🗑
              </button>
            )}
            <button
              onClick={() => {
                setConfigDraft(config);
                setTurnsDraft(String(turnsToRetain));
                setShowConfig((v) => !v);
              }}
              title="LLM settings"
              className="rounded p-1.5 text-gray-500 hover:bg-gray-100"
            >
              ⚙️
            </button>
            {variant === 'overlay' && (
              <button onClick={onClose} title="Close" className="rounded p-1.5 text-gray-500 hover:bg-gray-100">
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Context usage indicator */}
        {contextUsage && (
          <div
            className="border-b border-gray-200 px-4 py-1.5"
            title={
              contextUsage.exact
                ? `Prompt tokens reported by the model server for the last request: ${contextUsage.used.toLocaleString()} of ${contextUsage.windowTokens.toLocaleString()}`
                : `Rough estimate (≈4 chars/token) of system prompt + retained history. Exact counts appear after the first reply.`
            }
          >
            <div className="flex items-center justify-between text-[10px] text-gray-500">
              <span>Context used{contextUsage.exact ? '' : ' (est.)'}</span>
              <span>
                {formatTokens(contextUsage.used)} / {formatTokens(contextUsage.windowTokens)} tokens · {contextUsage.pct}%
              </span>
            </div>
            <div className="mt-0.5 h-1 w-full overflow-hidden rounded bg-gray-100">
              <div
                className={`h-1 rounded transition-all ${usageBarColour(contextUsage.pct)}`}
                style={{ width: `${contextUsage.pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Config panel */}
        {showConfig && configDraft && (
          <div className="space-y-2 border-b border-gray-200 bg-gray-50 px-4 py-3">
            <label className="block text-[11px] font-medium text-gray-600">
              API endpoint (OpenAI-compatible)
              <input
                value={configDraft.baseUrl}
                onChange={(e) => setConfigDraft({ ...configDraft, baseUrl: e.target.value })}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                placeholder="http://localhost:11434/v1"
              />
            </label>
            <label className="block text-[11px] font-medium text-gray-600">
              Model
              <input
                value={configDraft.model}
                onChange={(e) => setConfigDraft({ ...configDraft, model: e.target.value })}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                placeholder="e.g. llama3.1, qwen2.5:14b"
              />
            </label>
            <label className="block text-[11px] font-medium text-gray-600">
              Model context window (tokens)
              <input
                type="number"
                min={512}
                step={512}
                value={configDraft.contextWindowTokens}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  setConfigDraft({ ...configDraft, contextWindowTokens: Number.isFinite(parsed) && parsed > 0 ? parsed : 0 });
                }}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                placeholder="8192"
              />
            </label>
            <label className="block text-[11px] font-medium text-gray-600">
              Conversation turns retained in context
              <input
                type="number"
                min={1}
                max={20}
                value={turnsDraft}
                onChange={(e) => setTurnsDraft(e.target.value)}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                placeholder="2"
              />
            </label>
            <p className="text-[10px] text-gray-400">
              Only the last N user turns (message + reply) are sent to the model; older messages stay visible but
              greyed out. For Ollama, start the server with OLLAMA_ORIGINS=* so the browser can reach it. Larger
              instruct models follow the overlay schema far better than small ones.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  saveLlmConfig(configDraft);
                  setConfig(configDraft);
                  const parsed = parseInt(turnsDraft, 10);
                  const turns = Number.isFinite(parsed) && parsed >= 1 ? parsed : 2;
                  saveTurnsToRetain(turns);
                  setTurnsToRetain(turns);
                  setShowConfig(false);
                }}
                className="rounded bg-blue-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
              >
                Save
              </button>
              <button
                onClick={() => setShowConfig(false)}
                className="rounded border border-gray-300 px-3 py-1 text-[11px] text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {entries.length === 0 && (
            <div className="space-y-1.5 text-xs text-gray-500">
              <p className="font-medium text-gray-700">
                Describe a scenario and the assistant will propose an overlay you can preview and apply.
              </p>
              <p>
                Try: "Model a two-year market downturn starting {new Date().getFullYear() + 1} with returns down 5%." or
                "We're retiring in 2030 instead of 2032 — what changes?"
              </p>
            </div>
          )}
          {contextStart > 0 && (
            <p className="text-center text-[10px] text-gray-400 italic">
              Earlier messages are outside the context window (last {turnsToRetain}{' '}
              {turnsToRetain === 1 ? 'turn' : 'turns'} sent to the AI) and are no longer seen by the model.
            </p>
          )}
          {entries.map((e, i) => (
            <Message
              key={e.id}
              entry={e}
              plan={plan}
              applyingId={applyingId}
              onApply={handleApply}
              onDiscard={handleDiscard}
              onSave={onSaveScenario ? handleSave : undefined}
              saving={savingId === e.id}
              dimmed={i < contextStart}
            />
          ))}
          {busy && <div className="animate-pulse text-xs text-gray-400">Assistant is thinking…</div>}
        </div>

        {/* Input */}
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            disabled={busy || !plan}
            placeholder={plan ? 'Describe a scenario… (Enter to send, Shift+Enter for a new line)' : 'Loading plan…'}
            className="flex-1 resize-none rounded border border-gray-300 px-2 py-1.5 text-xs"
          />
          <button
            onClick={send}
            disabled={busy || !plan || !input.trim()}
            className="self-end rounded bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </aside>
    </>
  );
}
