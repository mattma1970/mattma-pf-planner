import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { ScenariosTab } from './ScenariosTab';
import type { SavedScenario } from '../../scenarios';
import type { PlanData } from '../../schemas/plan-file';

/**
 * The scenario swatch must open the native colour picker and propagate the
 * chosen colour, and saved scenarios must never silently share a colour.
 */

const scenario = (id: string, name: string, color?: string): SavedScenario =>
  ({
    id,
    name,
    overlay: { name, assumptions: { changes: {} } },
    basePlanHash: 'h',
    color,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }) as unknown as SavedScenario;

const scenarios: SavedScenario[] = [
  scenario('s1', 'Red scenario', '#dc2626'),
  scenario('s2', 'Blue scenario'),
];

function renderTab(onUpdateColor = vi.fn()) {
  render(
    <ScenariosTab
      plan={null}
      scenarios={scenarios}
      startYear={2026}
      endYear={2060}
      onDeleteScenario={vi.fn()}
      onUpdateColor={onUpdateColor}
    />,
  );
  return { onUpdateColor };
}

describe('ScenariosTab colour picker', () => {
  it('renders a colour input per scenario, seeded with the scenario colour', () => {
    renderTab();
    // jsdom does not expose input[type=color] as a distinct role; query by type.
    const colorInputs = document.querySelectorAll('input[type="color"]');
    expect(colorInputs).toHaveLength(2);
    expect((colorInputs[0] as HTMLInputElement).value).toBe('#dc2626');
    // Scenario without a stored colour falls back to the default blue.
    expect((colorInputs[1] as HTMLInputElement).value).toBe('#2563eb');
  });

  it('propagates a newly picked colour with the scenario id', () => {
    const { onUpdateColor } = renderTab();
    const colorInputs = document.querySelectorAll('input[type="color"]');
    fireEvent.change(colorInputs[0], { target: { value: '#123456' } });
    expect(onUpdateColor).toHaveBeenCalledWith('s1', '#123456');
  });
});
