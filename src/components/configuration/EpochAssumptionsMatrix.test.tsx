import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EpochAssumptionsMatrix } from './EpochAssumptionsMatrix';
import type { Account, Assumptions, Epoch } from '../../schemas';
import { createTestAccount } from '../../test/fixtures';

/**
 * The assumptions matrix must let you set per-epoch growth/return values and show the
 * same values the engine would use. Before the fix every account cell was rendered
 * readonly and displayed the account default in every column, so overrides were
 * invisible and uneditable.
 */

const INCOME_ID = 'income-1111-1111-1111-111111111111';

// CPI deliberately differs from the account's 3% growth so cell lookups stay unambiguous.
const assumptions: Assumptions = { cpi: { baseValue: 0.02 } };

const epochA: Epoch = {
  id: 'epoch-aaaa-1111-1111-1111-111111111111',
  name: 'Phase A',
  startYear: 2020,
  endYear: 2029,
  order: 0,
};
const epochB: Epoch = {
  id: 'epoch-bbbb-1111-1111-1111-111111111111',
  name: 'Phase B',
  startYear: 2030,
  endYear: 2100,
  order: 1,
};

const accounts: Account[] = [
  createTestAccount({
    id: INCOME_ID,
    name: 'Salary',
    type: 'income',
    initialValue: 100000,
    growthProfile: { type: 'fixed', rate: 0.03 },
  }),
];

function renderMatrix(epochs: Epoch[], overrides: Record<string, unknown> = {}) {
  const onSaveEpoch = vi.fn().mockResolvedValue(undefined);
  render(
    <EpochAssumptionsMatrix
      epochs={epochs}
      accounts={accounts}
      assumptions={assumptions}
      onSaveEpoch={onSaveEpoch}
      onCreateEpoch={vi.fn().mockResolvedValue(undefined)}
      onDeleteEpoch={vi.fn()}
      onSaveAssumptions={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />
  );
  return { onSaveEpoch };
}

describe('EpochAssumptionsMatrix', () => {
  it('renders one editable cell per epoch for an account growth rate', () => {
    renderMatrix([epochA, epochB]);
    // One per epoch column; CPI is 2.0% so it does not collide.
    expect(screen.getAllByText('3.0%')).toHaveLength(2);
  });

  it('lets an account growth cell be edited (previously readonly)', () => {
    renderMatrix([epochA, epochB]);
    fireEvent.click(screen.getAllByText('3.0%')[0]);

    const input = screen.getByRole('spinbutton');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue(3);
  });

  it('saves an account override scoped to the clicked epoch', async () => {
    const { onSaveEpoch } = renderMatrix([epochA, epochB]);
    fireEvent.click(screen.getAllByText('3.0%')[1]); // Phase B column

    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.click(screen.getByText('✓'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [id, updates] = onSaveEpoch.mock.calls[0];
    expect(id).toBe(epochB.id);
    expect(updates.accountAssumptions[INCOME_ID].growthRate).toBeCloseTo(0.1, 5);
  });

  it('shows an inherited override in later epochs that set none of their own', () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } },
    };
    renderMatrix([epochAWithOverride, epochB]);

    // Phase B has no override, so it inherits 10% - matching the engine's fallback.
    expect(screen.getAllByText('10.0%')).toHaveLength(2);
    expect(screen.queryByText('3.0%')).not.toBeInTheDocument();
  });

  it('marks only the epoch with its own override as overridden', () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } },
    };
    renderMatrix([epochAWithOverride, epochB]);

    const overridden = screen.getAllByText('10.0%').filter((el) =>
      el.className.includes('text-blue-700')
    );
    expect(overridden).toHaveLength(1);
  });

  it('clears an override when the entry is emptied', async () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthRate: 0.1 } },
    };
    const { onSaveEpoch } = renderMatrix([epochAWithOverride, epochB]);

    fireEvent.click(screen.getAllByText('10.0%')[0]);
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByText('✓'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [, updates] = onSaveEpoch.mock.calls[0];
    // Emptied entry must remove the key rather than store undefined.
    expect(updates.accountAssumptions[INCOME_ID]?.growthRate).toBeUndefined();
    expect(Object.keys(updates.accountAssumptions[INCOME_ID] ?? {})).toHaveLength(0);
  });
});
