import Dexie, { type Table } from 'dexie';
import type { Account, Assumptions, Event, Person, Epoch, Settings } from '../schemas';

export class RetirementPlannerDB extends Dexie {
  accounts!: Table<Account>;
  events!: Table<Event>;
  persons!: Table<Person>;
  epochs!: Table<Epoch>;
  assumptions!: Table<Assumptions>;
  settings!: Table<Settings & { id: string }>;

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
  }
}

export const db = new RetirementPlannerDB();
