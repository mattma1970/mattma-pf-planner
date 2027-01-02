import { describe, it, expect, vi, beforeEach } from 'vitest';
import { nextScenarioColor, saveScenario } from './scenarios';
import { repository } from '../data';
import type { SavedScenario } from '../scenarios';
import type { PlanData } from '../schemas/plan-file';

vi.mock('../data', () => ({
  repository: {
    saveScenario: vi.fn(),
    getScenarios: vi.fn(),
    getScenario: vi.fn(),
    deleteScenario: vi.fn(),
  },
}));

const mockRepository = vi.mocked(repository);

const scenario = (id: string, color?: string): SavedScenario =>
  ({
    id,
    name: `Scenario ${id}`,
    overlay: { name: 's', assumptions: { changes: {} } },
    basePlanHash: 'h',
    color,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }) as unknown as SavedScenario;

describe('nextScenarioColor', () => {
  it('assigns the first palette colour when none are used', () => {
    expect(nextScenarioColor([])).toBe('#2563eb');
  });

  it('skips colours already in use', () => {
    const existing = [scenario('a', '#2563eb'), scenario('b', '#d97706')];
    expect(nextScenarioColor(existing)).toBe('#059669');
  });

  it('avoids a colour whose previous owner was deleted by count alone', () => {
    // The old length-based assignment reused '#dc2626' here (3 existing → index 3),
    // colliding with the scenario that still holds red.
    const existing = [scenario('a', '#2563eb'), scenario('b', '#059669'), scenario('c', '#dc2626')];
    expect(nextScenarioColor(existing)).toBe('#d97706');
    expect(existing.map((s) => s.color)).not.toContain(nextScenarioColor(existing));
  });

  it('ignores scenarios without a colour when checking usage', () => {
    const existing = [scenario('a'), scenario('b', '#2563eb')];
    expect(nextScenarioColor(existing)).toBe('#d97706');
  });

  it('falls back to cycling once every palette colour is used', () => {
    const palette = ['#2563eb', '#d97706', '#059669', '#dc2626', '#7c3aed', '#0891b2', '#c026d3', '#65a30d'];
    const existing = palette.map((c, i) => scenario(`s${i}`, c));
    const next = nextScenarioColor(existing);
    expect(palette).toContain(next);
  });
});

describe('saveScenario colour assignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRepository.saveScenario.mockResolvedValue(undefined as never);
  });

  it('assigns a colour not already used by existing scenarios', async () => {
    mockRepository.getScenarios.mockResolvedValue([
      scenario('a', '#2563eb'),
      scenario('b', '#d97706'),
      scenario('c', '#059669'),
    ] as never);
    const saved = await saveScenario(
      { name: 'New', assumptions: { changes: {} } } as never,
      {} as PlanData,
    );
    expect(saved.color).toBe('#dc2626');
    expect(mockRepository.saveScenario).toHaveBeenCalledTimes(1);
  });
});
