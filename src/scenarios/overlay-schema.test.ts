import { describe, expect, it } from 'vitest';
import { ScenarioOverlaySchema } from './overlay-schema';

const A = '11111111-1111-4111-8111-111111111111';

describe('ScenarioOverlaySchema', () => {
  it('accepts a minimal event-add overlay', () => {
    const r = ScenarioOverlaySchema.safeParse({
      name: 'Car repair',
      events: { add: [{ year: 2027, type: 'expense', description: 'Transmission', amount: 4500, tag: 'unexpected' }] },
    });
    expect(r.success).toBe(true);
  });

  it('rejects an overlay with no operations', () => {
    expect(ScenarioOverlaySchema.safeParse({ name: 'Empty' }).success).toBe(false);
    expect(ScenarioOverlaySchema.safeParse({ name: 'Empty', events: { add: [] } }).success).toBe(false);
  });

  it('rejects non-uuid ids', () => {
    const r = ScenarioOverlaySchema.safeParse({ name: 'Bad', epochs: { remove: ['not-a-uuid'] } });
    expect(r.success).toBe(false);
  });

  it('rejects empty change sets', () => {
    const r = ScenarioOverlaySchema.safeParse({ name: 'Bad', accounts: [{ accountId: A, changes: {} }] });
    expect(r.success).toBe(false);
  });

  it('accepts liability creditLimit and interestRate account changes', () => {
    const r = ScenarioOverlaySchema.safeParse({
      name: 'Reverse mortgage unavailable',
      accounts: [{ accountId: A, changes: { creditLimit: 0 } }],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.accounts?.[0].changes.creditLimit).toBe(0);
    }

    const r2 = ScenarioOverlaySchema.safeParse({
      name: 'Rates up',
      accounts: [{ accountId: A, changes: { interestRate: 0.07, creditLimit: 500000 } }],
    });
    expect(r2.success).toBe(true);
  });

  it('accepts initialValue account changes (any account type)', () => {
    const r = ScenarioOverlaySchema.safeParse({
      name: 'More savings',
      accounts: [{ accountId: A, changes: { initialValue: 150000 } }],
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.accounts?.[0].changes.initialValue).toBe(150000);
    }
  });

  it('rejects unknown event types', () => {
    const r = ScenarioOverlaySchema.safeParse({
      name: 'Bad',
      events: { add: [{ year: 2027, type: 'windfall', description: 'd', amount: 1 }] },
    });
    expect(r.success).toBe(false);
  });

  it('requires a name', () => {
    expect(ScenarioOverlaySchema.safeParse({ events: { remove: [A] } }).success).toBe(false);
  });
});
