import { describe, it, expect } from 'vitest';
import { parsePlanFile } from './plan-file';
import { CURRENT_PLAN_VERSION } from '../schemas/plan-file';

describe('parsePlanFile', () => {
  const validPlanData = {
    persons: [],
    accounts: [],
    events: [],
    epochs: [],
    assumptions: {
      cpi: { baseValue: 0.025 },
    },
    settings: {
      eventHighlightColor: '#bfdbfe',
      growthCalculationMethod: 'openingBalance',
      super: {
        preservationAge: 67,
        concessionalCap: 30000,
        nonConcessionalCap: 120000,
        carryForwardYears: 5,
        contributionsTaxRate: 0.15,
        div293Threshold: 250000,
        div293Rate: 0.15,
        minimumDrawdownRates: {
          under65: 0.04,
          '65-74': 0.05,
          '75-79': 0.06,
          '80-84': 0.07,
          '85-89': 0.09,
          '90-94': 0.11,
          '95plus': 0.14,
        },
      },
      companyTaxRate: 0.30,
    },
  };

  it('should parse a valid plan file', () => {
    const planFile = {
      metadata: {
        version: CURRENT_PLAN_VERSION,
        exportedAt: new Date().toISOString(),
      },
      data: validPlanData,
    };

    const result = parsePlanFile(JSON.stringify(planFile));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.persons).toEqual([]);
      expect(result.data.accounts).toEqual([]);
    }
  });

  it('should reject invalid JSON', () => {
    const result = parsePlanFile('not json');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe('Invalid JSON format');
    }
  });

  it('should reject files without version', () => {
    const result = parsePlanFile(JSON.stringify({ data: validPlanData }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('missing metadata or version');
    }
  });

  it('should reject files with newer version than supported', () => {
    const planFile = {
      metadata: {
        version: CURRENT_PLAN_VERSION + 1,
        exportedAt: new Date().toISOString(),
      },
      data: validPlanData,
    };

    const result = parsePlanFile(JSON.stringify(planFile));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toContain('newer than supported');
    }
  });

  it('should apply defaults for missing optional fields', () => {
    const planFile = {
      metadata: {
        version: CURRENT_PLAN_VERSION,
        exportedAt: new Date().toISOString(),
      },
      data: {
        persons: [],
        accounts: [],
        events: [],
        epochs: [],
        assumptions: {
          cpi: { baseValue: 0.025 },
        },
        settings: {},
      },
    };

    const result = parsePlanFile(JSON.stringify(planFile));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.settings.eventHighlightColor).toBe('#bfdbfe');
      expect(result.data.settings.growthCalculationMethod).toBe('averageBalance');
    }
  });
});

describe('v1 → v2 migration', () => {
  const ACC = '11111111-1111-4111-8111-111111111111';

  /** Wrap plan data in a plan file envelope at the given version. */
  function planFileAt(version: number, data: Record<string, unknown>) {
    return JSON.stringify({
      metadata: { version, exportedAt: new Date().toISOString() },
      data: { ...validMigrationPlanData, ...data },
    });
  }

  const validMigrationPlanData = {
    persons: [],
    accounts: [],
    events: [],
    epochs: [],
    assumptions: { cpi: { baseValue: 0.025 } },
    settings: {},
  };

  it('converts a legacy scalar growthRate into a fixed-rate growthProfile', () => {
    const planFile = planFileAt(1, {
      epochs: [
        {
          id: '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: 'Phase A',
          startYear: 2026,
          endYear: 2030,
          accountAssumptions: {
            [ACC]: { growthRate: 0.05, returnRate: 0.07 },
          },
        },
      ],
    });

    const result = parsePlanFile(planFile);
    expect(result.success).toBe(true);
    if (result.success) {
      const assumption = result.data.epochs[0].accountAssumptions?.[ACC];
      // The scalar becomes an absolute fixed-rate profile... 
      expect(assumption?.growthProfile).toEqual({ type: 'fixed', rate: 0.05 });
      // ...the legacy key is gone... 
      expect(assumption?.growthRate).toBeUndefined();
      // ...and unrelated fields survive untouched.
      expect(assumption?.returnRate).toBe(0.07);
    }
  });

  it('leaves epochs without growth overrides (and other fields) untouched', () => {
    const planFile = planFileAt(1, {
      epochs: [
        {
          id: '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: 'No overrides',
          startYear: 2026,
          endYear: 2030,
        },
        {
          id: '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          name: 'Return only',
          startYear: 2031,
          endYear: 2035,
          accountAssumptions: {
            [ACC]: { returnRate: 0.06 },
          },
        },
      ],
    });

    const result = parsePlanFile(planFile);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.epochs[0].accountAssumptions).toBeUndefined();
      const assumption = result.data.epochs[1].accountAssumptions?.[ACC];
      expect(assumption?.returnRate).toBe(0.06);
      expect(assumption?.growthProfile).toBeUndefined();
    }
  });

  it('parses a v2 file with explicit profiles unchanged', () => {
    const planFile = planFileAt(CURRENT_PLAN_VERSION, {
      epochs: [
        {
          id: '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          name: 'Phase A',
          startYear: 2026,
          endYear: 2030,
          accountAssumptions: {
            [ACC]: { growthProfile: { type: 'cpiLinked', operation: 'add', value: 0.002 } },
          },
        },
      ],
    });

    const result = parsePlanFile(planFile);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.epochs[0].accountAssumptions?.[ACC]?.growthProfile).toEqual({
        type: 'cpiLinked',
        operation: 'add',
        value: 0.002,
      });
    }
  });
});
