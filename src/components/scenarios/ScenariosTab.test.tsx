import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { ScenariosTab } from './ScenariosTab';
import { sortScenariosByOrder } from '../../actions/scenarios';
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

describe('ScenariosTab description editing', () => {
  it('edits the description inline and saves on blur', () => {
    const onUpdateDescription = vi.fn();
    render(
      <ScenariosTab
        plan={null}
        scenarios={scenarios}
        startYear={2026}
        endYear={2060}
        onDeleteScenario={vi.fn()}
        onUpdateColor={vi.fn()}
        onUpdateDescription={onUpdateDescription}
      />,
    );
    const addButtons = screen.queryAllByText('Add description…');
    expect(addButtons).toHaveLength(2);
    fireEvent.click(addButtons[0]);
    const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();
    fireEvent.change(textarea, { target: { value: 'A long wrapped description' } });
    fireEvent.blur(textarea);
    expect(onUpdateDescription).toHaveBeenCalledWith('s1', 'A long wrapped description');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('Escape cancels editing without saving', () => {
    const onUpdateDescription = vi.fn();
    render(
      <ScenariosTab
        plan={null}
        scenarios={scenarios}
        startYear={2026}
        endYear={2060}
        onDeleteScenario={vi.fn()}
        onUpdateColor={vi.fn()}
        onUpdateDescription={onUpdateDescription}
      />,
    );
    fireEvent.click(screen.queryAllByText('Add description…')[0]);
    const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'discarded' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });
    expect(document.querySelector('textarea')).toBeNull();
    expect(onUpdateDescription).not.toHaveBeenCalled();
  });
});

describe('ScenariosTab reordering', () => {
  it('moves a scenario down and reports the new full order', () => {
    const onReorder = vi.fn();
    render(
      <ScenariosTab
        plan={null}
        scenarios={scenarios}
        startYear={2026}
        endYear={2060}
        onDeleteScenario={vi.fn()}
        onUpdateColor={vi.fn()}
        onReorder={onReorder}
      />,
    );
    fireEvent.click(screen.getByLabelText('Move Red scenario down'));
    expect(onReorder).toHaveBeenCalledWith(['s2', 's1']);
    // First item cannot move up; last cannot move down.
    expect((screen.getByLabelText('Move Red scenario up') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Move Blue scenario down') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('sortScenariosByOrder', () => {
  const s = (id: string, extra: Partial<SavedScenario> = {}): SavedScenario =>
    ({ id, updatedAt: '2026-01-01T00:00:00.000Z', ...extra }) as SavedScenario;

  it('orders explicitly ordered scenarios ascending, unordered (new) ones first newest-first', () => {
    const sorted = sortScenariosByOrder([
      s('a', { order: 1 }),
      s('b'),
      s('c', { order: 0 }),
      s('d', { updatedAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    // Unordered newest-first, then ordered ascending.
    expect(sorted.map((x) => x.id)).toEqual(['d', 'b', 'c', 'a']);
  });

  it('does not mutate the input array', () => {
    const input = [s('a', { order: 1 }), s('b', { order: 0 })];
    sortScenariosByOrder(input);
    expect(input.map((x) => x.id)).toEqual(['a', 'b']);
  });
});
