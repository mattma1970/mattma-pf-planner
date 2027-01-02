import type { PlanData } from '../schemas/plan-file';

/**
 * Compact snapshot of the plan injected into the system prompt. Everything the model
 * needs to reference entities correctly (ids, names, rates, epochs, persons) and nothing
 * it should have to guess (full journals, tax tables, settings internals).
 */
export function buildPlanContext(plan: PlanData): unknown {
  return {
    accounts: plan.accounts.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      growthProfile: a.growthProfile,
      // Always shown: the model needs the current opening balance to translate
      // relative asks ("double the savings") into an absolute accounts.changes.initialValue.
      initialValue: a.initialValue,
      ...(a.returnRate !== undefined ? { returnRate: a.returnRate } : {}),
      ...(a.interestRate !== undefined ? { interestRate: a.interestRate } : {}),
      ...(a.creditLimit !== undefined ? { creditLimit: a.creditLimit } : {}),
      ...(a.paymentType !== undefined ? { paymentType: a.paymentType } : {}),
    })),
    epochs: plan.epochs.map((e) => ({
      id: e.id,
      name: e.name,
      startYear: e.startYear,
      endYear: e.endYear,
      globalAssumptions: e.globalAssumptions,
      accountAssumptions: e.accountAssumptions,
    })),
    persons: plan.persons.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: p.birthYear,
      retirementYear: p.retirementYear,
    })),
    assumptions: plan.assumptions,
    events: plan.events.map((e) => ({
      id: e.id,
      year: e.year,
      type: e.type,
      description: e.description,
      amount: e.amount,
      ...(e.tag ? { tag: e.tag } : {}),
      ...(e.affectedAccountId ? { affectedAccountId: e.affectedAccountId } : {}),
    })),
  };
}
