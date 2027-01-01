import type { PlanData } from '../schemas/plan-file';

/**
 * Recursively sort object keys so two structurally equal plans produce the same
 * string, regardless of key insertion order (which varies between IndexedDB
 * loads and freshly-built objects).
 */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** FNV-1a 32-bit, returned as unsigned hex. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** djb2 32-bit, returned as unsigned hex. Combined with FNV-1a for a 64-bit fingerprint. */
function djb2(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = (Math.imul(hash, 33) + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Stable fingerprint of a plan, used to detect when a saved scenario's base plan
 * has changed materially. Not cryptographic — two different plans *could*
 * collide, but the hash only gates a soft "stale" warning, not correctness.
 */
export function hashPlan(plan: PlanData): string {
  const canonical = JSON.stringify(canonicalize(plan));
  return fnv1a(canonical) + djb2(canonical);
}
