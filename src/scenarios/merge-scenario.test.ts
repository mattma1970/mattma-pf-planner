import { describe, expect, it } from 'vitest';
import { applyOverlay, validateOverlayReferences } from './merge-scenario';
import { ScenarioOverlaySchema, type ScenarioOverlay } from './overlay-schema';
import type { PlanData } from '../schemas/plan-file';
import type { Account, Assumptions, Epoch, Event, Person, Settings } from '../schemas';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const P = '33333333-3333-4333-8333-333333333333';
const E1 = '44444444-4444-4444-8444-444444444444';
const V1 = '55555555-5555-4555-8555-555555555555';
const L = '66666666-6666-4666-8666-666666666666';

const NEW_IDS = ['99999999-9999-4999-8999-999999999991', '99999999-9999-4999-8999-999999999992'];
/** Fresh counter per test so ids don't leak across cases. */
function uuidFactory() {
  let i = 0;
  return () => NEW_IDS[i++];
}

function fixture(): PlanData {
  const accounts = [
    { id: A, name: 'Growth Fund', type: 'asset', growthProfile: { type: 'fixed', rate: 0.07 }, returnRate: 0.07 },
    { id: B, name: 'Cash', type: 'asset', growthProfile: { type: 'none' } },
    { id: L, name: 'Reverse Mortgage', type: 'liability', growthProfile: { type: 'fixed', rate: 0 }, interestRate: 0.055, creditLimit: 700000 },
  ] as unknown as Account[];
  const epochs = [
    {
      id: E1,
      name: 'Base',
      startYear: 2020,
      endYear: 2060,
      accountAssumptions: { [A]: { returnRate: 0.07 } },
    },
  ] as unknown as Epoch[];
  const events = [
    { id: V1, year: 2027, type: 'expense', description: 'Car repair', amount: 2000, affectedAccountId: B },
  ] as unknown as Event[];
  const persons = [{ id: P, name: 'Matt', birthYear: 1975, retirementYear: 2035 }] as unknown as Person[];
  const assumptions = { cpi: { baseValue: 0.025, overrides: { 2030: 0.03 } }, startYear: 2020 } as Assumptions;
  const settings = {} as Settings;
  return { persons, accounts, events, epochs, assumptions, settings };
}

function parse(overlay: unknown): ScenarioOverlay {
  const r = ScenarioOverlaySchema.safeParse(overlay);
  if (!r.success) throw new Error(`fixture overlay invalid: ${r.error.message}`);
  return r.data;
}

describe('applyOverlay', () => {
  it('adds an epoch with an assigned id', () => {
    const baseline = fixture();
    const result = applyOverlay(
      baseline,
      parse({
        name: 'Downturn',
        epochs: {
          add: [{ name: 'Market Downturn', startYear: 2027, endYear: 2028, accountAssumptions: { [A]: { returnRate: 0.02 } } }],
        },
      }),
      uuidFactory(),
    );
    expect(result.epochs).toHaveLength(2);
    const added = result.epochs[1];
    expect(added.id).toBe(NEW_IDS[0]);
    expect(added.name).toBe('Market Downturn');
    expect(added.accountAssumptions?.[A]).toEqual({ returnRate: 0.02 });
  });

  it('merges epoch modifications at account and field level', () => {
    const result = applyOverlay(
      fixture(),
      parse({
        name: 'Tweak base',
        epochs: { modify: [{ epochId: E1, changes: { accountAssumptions: { [A]: { growthRate: 0.5 } } } }] },
      }),
    );
    // returnRate on the same account must survive the field-level merge
    expect(result.epochs[0].accountAssumptions?.[A]).toEqual({ returnRate: 0.07, growthRate: 0.5 });
  });

  it('removes epochs and events by id', () => {
    const result = applyOverlay(
      fixture(),
      parse({ name: 'Clean up', epochs: { remove: [E1] }, events: { remove: [V1] } }),
    );
    expect(result.epochs).toHaveLength(0);
    expect(result.events).toHaveLength(0);
  });

  it('adds events with assigned ids and modifies events shallowly', () => {
    const result = applyOverlay(
      fixture(),
      parse({
        name: 'Spend changes',
        events: {
          add: [{ year: 2028, type: 'expense', description: 'Travel', amount: 12000, tag: 'lifestyle' }],
          modify: [{ eventId: V1, changes: { amount: 3500 } }],
        },
      }),
      uuidFactory(),
    );
    expect(result.events).toHaveLength(2);
    const added = result.events.find((e) => e.description === 'Travel');
    expect(added?.id).toBe(NEW_IDS[0]);
    expect(result.events.find((e) => e.id === V1)?.amount).toBe(3500);
  });

  it('applies account and person changes', () => {
    const result = applyOverlay(
      fixture(),
      parse({
        name: 'Rates and retirement',
        accounts: [{ accountId: A, changes: { returnRate: 0.05 } }],
        persons: [{ personId: P, retirementYear: 2030 }],
      }),
    );
    const acct = result.accounts.find((a) => a.id === A);
    expect(acct?.returnRate).toBe(0.05);
    expect(acct?.growthProfile).toEqual({ type: 'fixed', rate: 0.07 }); // untouched
    expect(result.persons[0].retirementYear).toBe(2030);
  });

  it('applies a liability creditLimit change (product unavailable)', () => {
    const result = applyOverlay(
      fixture(),
      parse({
        name: 'Reverse mortgage unavailable',
        accounts: [{ accountId: L, changes: { creditLimit: 0 } }],
      }),
    );
    const liability = result.accounts.find((a) => a.id === L);
    expect(liability?.creditLimit).toBe(0);
    expect(liability?.interestRate).toBe(0.055); // untouched
  });

  it('applies an initialValue change without touching other fields', () => {
    const result = applyOverlay(
      fixture(),
      parse({
        name: 'Bigger opening balance',
        accounts: [{ accountId: A, changes: { initialValue: 250000 } }],
      }),
    );
    const acct = result.accounts.find((a) => a.id === A);
    expect(acct?.initialValue).toBe(250000);
    expect(acct?.returnRate).toBe(0.07); // untouched
    expect(acct?.growthProfile).toEqual({ type: 'fixed', rate: 0.07 }); // untouched
  });

  it('merges CPI assumptions without clobbering overrides', () => {
    const result = applyOverlay(
      fixture(),
      parse({ name: 'Inflation up', assumptions: { cpi: { baseValue: 0.03 } } }),
    );
    expect(result.assumptions.cpi.baseValue).toBe(0.03);
    expect(result.assumptions.cpi.overrides).toEqual({ 2030: 0.03 });
    expect(result.assumptions.startYear).toBe(2020);
  });

  it('does not mutate the baseline', () => {
    const baseline = fixture();
    const before = JSON.stringify(baseline);
    applyOverlay(baseline, parse({ name: 'X', persons: [{ personId: P, retirementYear: 2029 }] }));
    expect(JSON.stringify(baseline)).toBe(before);
  });
});

describe('validateOverlayReferences', () => {
  it('flags unknown ids and passes valid ones', () => {
    const baseline = fixture();
    const problems = validateOverlayReferences(
      parse({
        name: 'Bad refs',
        epochs: { modify: [{ epochId: '66666666-6666-4666-8666-666666666666', changes: { name: 'x' } }] },
        events: { add: [{ year: 2027, type: 'expense', description: 'd', amount: 1, affectedAccountId: '77777777-7777-4777-8777-777777777777' }] },
      }),
      baseline,
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('epoch id');
    expect(problems[1]).toContain('account id');

    const ok = validateOverlayReferences(parse({ name: 'Ok', persons: [{ personId: P, retirementYear: 2030 }] }), baseline);
    expect(ok).toEqual([]);
  });
});
