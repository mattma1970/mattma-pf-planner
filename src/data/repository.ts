import type { Account, Assumptions, Event, Person, Epoch, Settings } from '../schemas';
import type { SavedScenario } from '../scenarios/saved-scenario';
import { SavedScenarioSchema } from '../scenarios/saved-scenario';
import { AccountSchema, defaultSettings } from '../schemas';
import { db } from './database';
import { defaultAssumptions, DEFAULT_ASSUMPTIONS_ID } from './defaults';

/**
 * Apply schema defaults to an account loaded from storage.
 * This ensures old accounts get new fields like 'category' and 'includeInNetWorth'.
 */
function applyAccountDefaults(rawAccount: unknown): Account {
  // Parse through the schema to apply all defaults
  return AccountSchema.parse(rawAccount);
}

const DEFAULT_SETTINGS_ID = 'default-settings';

export interface DataRepository {
  getAccounts(): Promise<Account[]>;
  getAccount(id: string): Promise<Account | undefined>;
  saveAccount(account: Account): Promise<void>;
  deleteAccount(id: string): Promise<void>;

  getEvents(): Promise<Event[]>;
  getEvent(id: string): Promise<Event | undefined>;
  saveEvent(event: Event): Promise<void>;
  deleteEvent(id: string): Promise<void>;

  getPersons(): Promise<Person[]>;
  getPerson(id: string): Promise<Person | undefined>;
  savePerson(person: Person): Promise<void>;
  deletePerson(id: string): Promise<void>;

  getEpochs(): Promise<Epoch[]>;
  getEpoch(id: string): Promise<Epoch | undefined>;
  saveEpoch(epoch: Epoch): Promise<void>;
  deleteEpoch(id: string): Promise<void>;

  getAssumptions(): Promise<Assumptions>;
  saveAssumptions(assumptions: Assumptions): Promise<void>;

  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getScenarios(): Promise<SavedScenario[]>;
  getScenario(id: string): Promise<SavedScenario | undefined>;
  saveScenario(scenario: SavedScenario): Promise<void>;
  deleteScenario(id: string): Promise<void>;

  clearAll(): Promise<void>;
}

export class IndexedDBRepository implements DataRepository {
  async getAccounts(): Promise<Account[]> {
    const rawAccounts = await db.accounts.toArray();
    // Apply schema defaults to ensure new fields are populated
    return rawAccounts.map(applyAccountDefaults);
  }

  async getAccount(id: string): Promise<Account | undefined> {
    const rawAccount = await db.accounts.get(id);
    return rawAccount ? applyAccountDefaults(rawAccount) : undefined;
  }

  async saveAccount(account: Account): Promise<void> {
    await db.accounts.put(account);
  }

  async deleteAccount(id: string): Promise<void> {
    await db.accounts.delete(id);
  }

  async getEvents(): Promise<Event[]> {
    return db.events.toArray();
  }

  async getEvent(id: string): Promise<Event | undefined> {
    return db.events.get(id);
  }

  async saveEvent(event: Event): Promise<void> {
    await db.events.put(event);
  }

  async deleteEvent(id: string): Promise<void> {
    await db.events.delete(id);
  }

  async getPersons(): Promise<Person[]> {
    return db.persons.toArray();
  }

  async getPerson(id: string): Promise<Person | undefined> {
    return db.persons.get(id);
  }

  async savePerson(person: Person): Promise<void> {
    await db.persons.put(person);
  }

  async deletePerson(id: string): Promise<void> {
    await db.persons.delete(id);
  }

  async getEpochs(): Promise<Epoch[]> {
    // Callers sort chronologically (compareEpochsChronologically); ties keep
    // primary-key order, which is stable.
    return db.epochs.toArray();
  }

  async getEpoch(id: string): Promise<Epoch | undefined> {
    return db.epochs.get(id);
  }

  async saveEpoch(epoch: Epoch): Promise<void> {
    await db.epochs.put(epoch);
  }

  async deleteEpoch(id: string): Promise<void> {
    await db.epochs.delete(id);
  }

  async getAssumptions(): Promise<Assumptions> {
    const assumptions = await db.assumptions.get(DEFAULT_ASSUMPTIONS_ID);
    if (!assumptions) {
      return { ...defaultAssumptions };
    }
    return assumptions;
  }

  async saveAssumptions(assumptions: Assumptions): Promise<void> {
    await db.assumptions.put({ ...assumptions, id: DEFAULT_ASSUMPTIONS_ID });
  }

  async getSettings(): Promise<Settings> {
    const settings = await db.settings.get(DEFAULT_SETTINGS_ID);
    if (!settings) {
      return { ...defaultSettings };
    }
    const { id: _id, ...rest } = settings;
    // Merge with defaults to ensure new fields (like super) are present
    return {
      ...defaultSettings,
      ...rest,
      // Deep merge for nested objects (sourceConfigs is optional, use stored or undefined)
      super: { ...defaultSettings.super, ...rest.super },
    };
  }

  async saveSettings(settings: Settings): Promise<void> {
    await db.settings.put({ ...settings, id: DEFAULT_SETTINGS_ID });
  }

  async getScenarios(): Promise<SavedScenario[]> {
    const raw = await db.scenarios.toArray();
    // Scenarios were introduced in Dexie v4 alongside strict validation; rows
    // that fail the schema (e.g. from a bad import) are skipped rather than
    // crashing the whole app.
    const parsed: SavedScenario[] = [];
    for (const row of raw) {
      const result = SavedScenarioSchema.safeParse(row);
      if (result.success) parsed.push(result.data);
    }
    return parsed;
  }

  async getScenario(id: string): Promise<SavedScenario | undefined> {
    const row = await db.scenarios.get(id);
    const result = SavedScenarioSchema.safeParse(row);
    return result.success ? result.data : undefined;
  }

  async saveScenario(scenario: SavedScenario): Promise<void> {
    await db.scenarios.put(scenario);
  }

  async deleteScenario(id: string): Promise<void> {
    await db.scenarios.delete(id);
  }

  async clearAll(): Promise<void> {
    await db.transaction('rw', [db.accounts, db.events, db.persons, db.epochs, db.assumptions], async () => {
      await db.accounts.clear();
      await db.events.clear();
      await db.persons.clear();
      await db.epochs.clear();
      await db.assumptions.clear();
    });
  }
}

export const repository = new IndexedDBRepository();
