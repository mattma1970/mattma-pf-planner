export interface LlmConfig {
  /** OpenAI-compatible base URL, e.g. http://localhost:11434/v1 for Ollama. */
  baseUrl: string;
  model: string;
  /** Model context window size in tokens, used by the chat's context-usage indicator. */
  contextWindowTokens: number;
}

/** Token counts reported by the server for one completion (OpenAI-compatible `usage`). */
export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface LlmCompletion {
  content: string;
  /** Actual token usage when the server reports it; null for servers that omit `usage`. */
  usage: TokenUsage | null;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export const DEFAULT_LLM_CONFIG: LlmConfig = { baseUrl: 'http://localhost:11434/v1', model: '', contextWindowTokens: 8192 };
const STORAGE_KEY = 'scenario-chat-llm-config';

export function loadLlmConfig(): LlmConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LLM_CONFIG;
    return { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_LLM_CONFIG;
  }
}

export function saveLlmConfig(config: LlmConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage full or unavailable: config just won't persist.
  }
}

/**
 * One chat-completions call against any OpenAI-compatible server (Ollama's /v1,
 * llama.cpp server, LM Studio, vLLM...). No streaming and no native tool calling:
 * small local models are far more reliable emitting a JSON block than tool calls.
 */
export async function chatComplete(
  config: LlmConfig,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<LlmCompletion> {
  const model = config.model.trim();
  if (!model) {
    throw new Error('No model configured. Open the chat settings (gear icon) and set a model name.');
  }
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.2 }),
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new Error(
      `Could not reach the LLM server at ${url}. Check that it is running, and that it allows browser origins (for Ollama: start it with OLLAMA_ORIGINS=*).`,
    );
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`LLM server returned HTTP ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.length === 0) {
    throw new Error('LLM response contained no message content.');
  }
  return { content, usage: parseTokenUsage(json.usage) };
}

/** Extract token usage from an OpenAI-compatible `usage` object, if present and numeric.
 *  Ollama's /v1 endpoint maps its native counts onto prompt_tokens/completion_tokens. */
export function parseTokenUsage(usage: { prompt_tokens?: unknown; completion_tokens?: unknown } | undefined): TokenUsage | null {
  if (!usage) return null;
  const p = usage.prompt_tokens;
  const c = usage.completion_tokens;
  if (typeof p !== 'number' || typeof c !== 'number') return null;
  return { promptTokens: p, completionTokens: c };
}

/** Rough token estimate (~4 characters per token) — used only when the server does
 *  not report real usage, e.g. to preview context pressure before the first reply. */
export function estimateTokens(text: string | undefined | null): number {
  return Math.ceil((text?.length ?? 0) / 4);
}

/** Estimated tokens for a full request: message contents plus ~4 tokens of
 *  per-message framing overhead (role markers, separators). */
export function estimateMessagesTokens(messages: ChatMessage[]): number {
  return messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);
}

export type ScenarioExtraction =
  | { kind: 'none' }
  | { kind: 'invalid'; reason: string; raw: string }
  | { kind: 'parsed'; value: unknown; raw: string };

/**
 * Pull a scenario overlay out of a model reply. Distinguishing "none" (plain chat, no
 * retry) from "invalid" (a block was attempted but is broken \u2014 worth an auto-retry
 * with the parse error fed back) is what makes the retry loop behave sensibly.
 */
export function extractScenarioJson(text: string): ScenarioExtraction {
  const fenceRe = /```(scenario|json)\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let sawFence = false;
  let firstFenceRaw = '';
  while ((match = fenceRe.exec(text)) !== null) {
    sawFence = true;
    const raw = match[2].trim();
    if (!firstFenceRaw) firstFenceRaw = raw;
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return { kind: 'parsed', value, raw };
      }
    } catch {
      // Try the next fence; if none parse, we report invalid.
    }
  }
  if (sawFence) {
    return { kind: 'invalid', reason: 'no fenced scenario/json block parsed as a JSON object', raw: firstFenceRaw };
  }

  // Fallback: whole text, or first { to last }, for models that forget the fence.
  const trimmed = text.trim();
  const attempts: string[] = [trimmed];
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) attempts.push(trimmed.slice(start, end + 1));
  for (const raw of attempts) {
    if (!raw) continue;
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return { kind: 'parsed', value, raw };
      }
    } catch {
      // Keep trying.
    }
  }
  return { kind: 'none' };
}

export type ScenarioExtractions =
  | { kind: 'none' }
  | { kind: 'invalid'; reason: string; raw: string }
  | { kind: 'parsed'; values: unknown[] };

/**
 * Like extractScenarioJson, but collects EVERY parseable overlay block so a single
 * reply can propose several variants for comparison. A fenced array is expanded
 * into its items; unfenced fallback behaviour matches the singular version.
 */
export function extractScenariosJson(text: string): ScenarioExtractions {
  const fenceRe = /```(scenario|json)\s*\n([\s\S]*?)```/g;
  const values: unknown[] = [];
  let sawFence = false;
  let firstRaw = '';
  let match: RegExpExecArray | null;
  while ((match = fenceRe.exec(text)) !== null) {
    sawFence = true;
    const raw = match[2].trim();
    if (!firstRaw) firstRaw = raw;
    try {
      const value = JSON.parse(raw);
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item && typeof item === 'object') values.push(item);
        }
      } else if (value && typeof value === 'object') {
        values.push(value);
      }
    } catch {
      // Skip unparseable fences; if none parse we report invalid below.
    }
  }
  if (sawFence) {
    if (values.length > 0) return { kind: 'parsed', values };
    return { kind: 'invalid', reason: 'no fenced scenario/json block parsed as a JSON object', raw: firstRaw };
  }

  const trimmed = text.trim();
  const attempts: string[] = [trimmed];
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end > start) attempts.push(trimmed.slice(start, end + 1));
  for (const raw of attempts) {
    if (!raw) continue;
    try {
      const value = JSON.parse(raw);
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return { kind: 'parsed', values: [value] };
      }
    } catch {
      // Keep trying.
    }
  }
  return { kind: 'none' };
}
