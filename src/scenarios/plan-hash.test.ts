import { describe, it, expect } from 'vitest';
import { hashPlan } from './plan-hash';
import type { PlanData } from '../schemas/plan-file';

const plan = (overrides: Partial<PlanData> = {}): PlanData => ({
  persons: [],
  accounts: [],
  events: [],
  epochs: [],
  assumptions: { startYear: 2025, endYear: 2060 } as PlanData['assumptions'],
  settings: {} as PlanData['settings'],
  ...overrides,
});

describe('hashPlan', () => {
  it('is stable for identical plans', () => {
    expect(hashPlan(plan())).toBe(hashPlan(plan()));
  });

  it('ignores key insertion order', () => {
    const a = { x: 1, y: { p: 2, q: 3 } };
    const b = { y: { q: 3, p: 2 }, x: 1 };
    // Compare canonical JSON of differently-ordered equivalents via the plan wrapper
    const pa = plan({ accounts: [{ id: 'a', name: 'Acc', type: 'investment' } as never] });
    const pb = plan({ accounts: [{ type: 'investment', name: 'Acc', id: 'a' } as never] });
    expect(hashPlan(pa)).toBe(hashPlan(pb));
    void a; void b;
  });

  it('changes when the plan changes', () => {
    const a = plan();
    const b = plan({ accounts: [{ id: 'a', name: 'Acc', type: 'investment' } as never] });
    expect(hashPlan(a)).not.toBe(hashPlan(b));
  });
});
