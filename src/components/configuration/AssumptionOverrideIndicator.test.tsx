import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AssumptionOverrideIndicator } from './AssumptionOverrideIndicator';
import type { Account } from '../../schemas/account';
import type { Epoch } from '../../schemas/epoch';


/**
 * The override indicator replaces the old year-picker panel: a small icon next to the
 * field label that opens a popover listing epoch overrides in time order. It must stay
 * completely silent for accounts no epoch touches.
 */

const ACCOUNT_ID = 'acct-1111-1111-1111-111111111111';
const PLAN_YEARS = { startYear: 2026, endYear: 2030 };

// The indicator only reads account.id, so a minimal stand-in is enough.
const account = { id: ACCOUNT_ID, name: 'LL Super', type: 'asset' } as unknown as Account;

function epoch(
  id: string,
  name: string,
  startYear: number,
  endYear: number,
  order: number,
  growthRate?: number,
): Epoch {
  return {
    id,
    name,
    startYear,
    endYear,
    order,
    accountAssumptions:
      growthRate === undefined
        ? undefined
        : { [ACCOUNT_ID]: { growthRate } },
  } as Epoch;
}

function renderIndicator(epochs: Epoch[]) {
  return render(
    <AssumptionOverrideIndicator
      account={account}
      field="growthRate"
      title="Growth rate"
      epochs={epochs}
      accountValueLabel="3.0%"
      planYears={PLAN_YEARS}
    />,
  );
}

describe('AssumptionOverrideIndicator', () => {
  it('renders nothing when no epoch overrides the field', () => {
    const { container } = renderIndicator([epoch('e1', 'Phase A', 2026, 2030, 0)]);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing when epochs exist but none define an override for this account', () => {
    const { container } = renderIndicator([epoch('e1', 'Phase A', 2026, 2030, 0)]);
    expect(container.innerHTML).toBe('');
  });

  it('lists overrides in time order regardless of declaration order', () => {
    const { container } = renderIndicator([
      epoch('e-b', 'Step-down', 2029, 2030, 1, 0.06),
      epoch('e-a', 'Early bump', 2027, 2028, 0, 0.05),
    ]);
    const button = screen.getByRole('button', { name: /epoch overrides for growth rate/i });
    expect(screen.queryByText(/Epoch overrides/)).toBeNull(); // popover closed initially

    fireEvent.click(button);

    const rows = Array.from(container.querySelectorAll('li'));
    const names = rows.map((row) => row.textContent ?? '');
    expect(names).toHaveLength(2);
    expect(names[0]).toContain('Early bump'); // 2027-2028 first...
    expect(names[0]).toContain('5%');
    expect(names[1]).toContain('Step-down'); // ...even though declared second
    expect(names[1]).toContain('6%');
    expect(names[1]).toContain('2029–2030');
  });

  it('reports which years the account value still governs (partial coverage)', () => {
    const { container } = renderIndicator([
      epoch('e-a', 'Early bump', 2027, 2028, 0, 0.05),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /epoch overrides/i }));
    expect(container.textContent).toContain(
      'The account value (3.0%) still applies in: 2026, 2029–2030.',
    );
  });

  it('flags the dead-field state when epochs cover every plan year', () => {
    renderIndicator([epoch('e-a', 'Full cover', 2026, 2030, 0, 0.05)]);
    const button = screen.getByRole('button', { name: /epoch overrides/i });
    expect(button.getAttribute('title')).toContain('is not used');
    fireEvent.click(button);
    expect(document.body.textContent).toContain(
      'Overridden in every year of the plan — the account value (3.0%) is never used.',
    );
  });
});
