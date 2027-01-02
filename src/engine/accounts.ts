import type { Account, Person, ResolvedAssumptions, GrowthProfile, AccountCondition } from '../schemas';

export function isAccountActive(
  account: Account,
  year: number,
  persons: Person[]
): boolean {
  const owner = persons.find((p) => p.id === account.owner);

  if (account.startCondition) {
    const startYear = conditionToYear(account.startCondition, owner);
    if (year < startYear) {
      return false;
    }
  }

  if (account.endCondition) {
    const endYear = conditionToYear(account.endCondition, owner);
    if (year > endYear) {
      return false;
    }
  }

  return true;
}

function conditionToYear(
  condition: AccountCondition,
  owner?: Person
): number {
  if (condition.type === 'year') {
    return condition.year;
  }

  if (condition.type === 'age' && owner) {
    return owner.birthYear + condition.age;
  }

  return 0;
}

export function projectAccountValue(
  account: Account,
  _year: number,
  previousValue: number,
  assumptions: ResolvedAssumptions,
  yearsSinceStart: number = 1,
  profileOverride?: GrowthProfile
): number {
  const growthRate = calculateGrowthRate(
    account.growthProfile,
    assumptions,
    yearsSinceStart,
    profileOverride
  );

  return previousValue * (1 + growthRate);
}

/**
 * Compute the growth rate for one year.
 *
 * `profileOverride` (from an epoch or scenario) REPLACES the account's profile
 * wholesale, calculation basis included: every parameter is read from the override
 * itself and the account's own profile plays no part in interpreting it. This is
 * what makes overrides durable - switching the account's basis later can never
 * silently redefine what an override means.
 */
export function calculateGrowthRate(
  profile: GrowthProfile,
  assumptions: ResolvedAssumptions,
  yearsSinceStart: number,
  profileOverride?: GrowthProfile
): number {
  const effective = profileOverride ?? profile;

  switch (effective.type) {
    case 'fixed':
      return effective.rate;

    case 'cpiLinked': {
      // CPI itself is a plan-level assumption and still resolves live; only the
      // operation and spread come from the effective profile.
      const value = effective.value ?? 0;
      switch (effective.operation) {
        case 'subtract':
          return assumptions.cpi - value;
        case 'multiply':
          return assumptions.cpi * value;
        default:
          return assumptions.cpi + value;
      }
    }

    case 'increasing':
      return effective.rate + (effective.changePerYear ?? 0.005) * (yearsSinceStart - 1);

    case 'decreasing':
      return Math.max(0, effective.rate - (effective.changePerYear ?? 0.005) * (yearsSinceStart - 1));

    default:
      return 0;
  }
}

export interface TransferResult {
  isTransferYear: boolean;
  amount: number;
  destinationId?: string;
  endBehavior?: 'transfer' | 'sell' | 'sellNoCgt';
}

export function handleAccountTransfer(
  account: Account,
  year: number,
  persons: Person[],
  currentValue: number
): TransferResult {
  if (!account.endCondition || !account.transferToAccountId) {
    return { isTransferYear: false, amount: 0 };
  }

  if (account.endBehavior !== 'transfer' && account.endBehavior !== 'sell' && account.endBehavior !== 'sellNoCgt') {
    return { isTransferYear: false, amount: 0 };
  }

  const owner = persons.find((p) => p.id === account.owner);
  const endYear = conditionToYear(account.endCondition, owner);

  if (year !== endYear) {
    return { isTransferYear: false, amount: 0 };
  }

  return {
    isTransferYear: true,
    amount: currentValue,
    destinationId: account.transferToAccountId,
    endBehavior: account.endBehavior,
  };
}

export function getAccountEndYear(account: Account, persons: Person[]): number | undefined {
  if (!account.endCondition) {
    return undefined;
  }
  const owner = persons.find((p) => p.id === account.owner);
  return conditionToYear(account.endCondition, owner);
}

export function getAccountAcquisitionYear(account: Account, persons: Person[]): number {
  if (account.acquisitionYear) {
    return account.acquisitionYear;
  }
  if (account.startCondition) {
    const owner = persons.find((p) => p.id === account.owner);
    return conditionToYear(account.startCondition, owner);
  }
  return new Date().getFullYear();
}
