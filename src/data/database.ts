import Dexie, { type Table } from 'dexie';
import type { Account, Assumptions, Event, Person, Epoch, Settings } from '../schemas';
import type { SavedScenario } from '../scenarios/saved-scenario';

export class RetirementPlannerDB extends Dexie {
  accounts!: Table<Account>;
  events!: Table<Event>;
  persons!: Table<Person>;
  epochs!: Table<Epoch>;
  assumptions!: Table<Assumptions>;
  settings!: Table<Settings & { id: string }>;
  scenarios!: Table<SavedScenario>;

  constructor() {
    super('RetirementPlannerDB');
    this.version(1).stores({
      accounts: 'id, type, owner',
      events: 'id, year, affectedAccountId',
      persons: 'id',
      epochs: 'id, order',
      assumptions: 'id',
    });
    this.version(2).stores({
      accounts: 'id, type, owner',
      events: 'id, year, affectedAccountId',
      persons: 'id',
      epochs: 'id, order',
      assumptions: 'id',
      settings: 'id',
    });
    // Epoch sequence is derived from startYear, not a hand-maintained `order`
    // field (a leftover from the pre-year-range, condition-based model). The
    // index is dropped here; rows keep any stale `order` property harmlessly
    // and zod strips it on parse.
    this.version(3).stores({
      accounts: 'id, type, owner',
      events: 'id, year, affectedAccountId',
      persons: 'id',
      epochs: 'id',
      assumptions: 'id',
      settings: 'id',
    });
    // User-saved scenarios (overlay + base-plan hash). Kept separate from the
    // live plan: scenarios are applied in memory when previewing/comparing.
    this.version(4).stores({
      accounts: 'id, type, owner',
      events: 'id, year, affectedAccountId',
      persons: 'id',
      epochs: 'id',
      assumptions: 'id',
      settings: 'id',
      scenarios: 'id, updatedAt',
    });
  }
}

export const db = new RetirementPlannerDB();
