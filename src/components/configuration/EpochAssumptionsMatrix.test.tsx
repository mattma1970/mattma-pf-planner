import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EpochAssumptionsMatrix } from './EpochAssumptionsMatrix';
import type { Account, Assumptions, Epoch, GrowthProfile } from '../../schemas';
import { createTestAccount } from '../../test/fixtures';

/**
 * The assumptions matrix must let you set per-epoch growth/return values and show the
 * same values the engine would use. Since v2 a growth override is a self-contained
 * GrowthProfile (basis included), so cells render a profile description ("fixed 3.0%")
 * and editing opens a profile editor whose rows match the selected basis only.
 */

const INCOME_ID = 'income-1111-1111-1111-111111111111';

const assumptions: Assumptions = { cpi: { baseValue: 0.02 } };

const epochA: Epoch = {
  id: 'epoch-aaaa-1111-1111-1111-111111111111',
  name: 'Phase A',
  startYear: 2020,
  endYear: 2029,
};
const epochB: Epoch = {
  id: 'epoch-bbbb-1111-1111-1111-111111111111',
  name: 'Phase B',
  startYear: 2030,
  endYear: 2100,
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

const fixed = (rate: number): GrowthProfile => ({ type: 'fixed', rate });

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
  it('renders one growth cell per epoch showing the account profile with its basis', () => {
    renderMatrix([epochA, epochB]);
    // The account's own fixed 3% profile, described with its basis, in both columns.
    expect(screen.getAllByText('fixed 3%')).toHaveLength(2);
  });

  it('lets an account growth cell be edited via the profile editor (previously readonly)', () => {
    renderMatrix([epochA, epochB]);
    fireEvent.click(screen.getAllByText('fixed 3%')[0]);

    const basis = screen.getByRole('combobox', { name: 'Growth basis' });
    expect(basis).toHaveValue('fixed');
    const rateInput = screen.getByRole('spinbutton', { name: 'Rate percent' });
    expect(rateInput).toBeInTheDocument();
    expect(rateInput).toHaveValue(3);
  });

  it('saves a self-contained growthProfile override scoped to the clicked epoch', async () => {
    const { onSaveEpoch } = renderMatrix([epochA, epochB]);
    fireEvent.click(screen.getAllByText('fixed 3%')[1]); // Phase B column

    const input = screen.getByRole('spinbutton', { name: 'Rate percent' });
    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [id, updates] = onSaveEpoch.mock.calls[0];
    expect(id).toBe(epochB.id);
    expect(updates.accountAssumptions[INCOME_ID].growthProfile).toEqual({ type: 'fixed', rate: 0.1 });
    // No legacy scalar is written alongside the profile.
    expect(updates.accountAssumptions[INCOME_ID].growthRate).toBeUndefined();
  });

  it('saves a CPI-linked override with its basis pinned', async () => {
    const { onSaveEpoch } = renderMatrix([epochA]);
    fireEvent.click(screen.getByText('fixed 3%'));

    // Switch the basis and enter a CPI + 0.2% spread.
    fireEvent.change(screen.getByRole('combobox', { name: 'Growth basis' }), {
      target: { value: 'cpiLinked' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'CPI adjustment value' }), {
      target: { value: '0.2' },
    });
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [, updates] = onSaveEpoch.mock.calls[0];
    expect(updates.accountAssumptions[INCOME_ID].growthProfile).toEqual({
      type: 'cpiLinked',
      operation: 'add',
      value: 0.002,
    });
    // The rate row for the fixed basis must not leak into the saved profile.
    expect(updates.accountAssumptions[INCOME_ID].growthProfile).not.toHaveProperty('rate');
  });

  it('shows an inherited override in later epochs that set none of their own', () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthProfile: fixed(0.1) } },
    };
    renderMatrix([epochAWithOverride, epochB]);

    // Phase B has no override, so it inherits the 10% profile - matching the engine's fallback.
    expect(screen.getAllByText('fixed 10%')).toHaveLength(2);
    expect(screen.queryByText('fixed 3%')).not.toBeInTheDocument();
  });

  it('marks only the epoch with its own override as overridden', () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthProfile: fixed(0.1) } },
    };
    renderMatrix([epochAWithOverride, epochB]);

    const overridden = screen.getAllByText('fixed 10%').filter((el) =>
      el.className.includes('text-blue-700')
    );
    expect(overridden).toHaveLength(1);
  });

  it('flags a legacy scalar override and converts it on save', async () => {
    // A v1 plan stores a bare growthRate; the cell must render it as a fixed-rate
    // profile (never through the account's current basis) and mark it as legacy.
    const epochAWithLegacy: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthRate: 0.05 } },
    };
    const { onSaveEpoch } = renderMatrix([epochAWithLegacy, epochB]);

    // Both columns show the legacy-flagged description: Phase A's own override,
    // and the same value inherited into Phase B.
    const cells = screen.getAllByText('fixed 5% *');
    expect(cells).toHaveLength(2);
    const cell = cells[0];
    expect(cell.title).toContain('Legacy');

    // Opening the editor seeds from the normalised profile; saving rewrites it as a
    // growthProfile and drops the legacy scalar.
    fireEvent.click(cell);
    expect(screen.getByRole('spinbutton', { name: 'Rate percent' })).toHaveValue(5);
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [id, updates] = onSaveEpoch.mock.calls[0];
    expect(id).toBe(epochA.id);
    expect(updates.accountAssumptions[INCOME_ID].growthProfile).toEqual(fixed(0.05));
    expect(updates.accountAssumptions[INCOME_ID].growthRate).toBeUndefined();
  });

  it('clears an override when reset to the account value', async () => {
    const epochAWithOverride: Epoch = {
      ...epochA,
      accountAssumptions: { [INCOME_ID]: { growthProfile: fixed(0.1) } },
    };
    const { onSaveEpoch } = renderMatrix([epochAWithOverride, epochB]);

    fireEvent.click(screen.getAllByText('fixed 10%')[0]);
    fireEvent.click(screen.getByText('Reset to account'));

    await waitFor(() => expect(onSaveEpoch).toHaveBeenCalledTimes(1));
    const [id, updates] = onSaveEpoch.mock.calls[0];
    expect(id).toBe(epochA.id);
    // Emptied entry must remove the key rather than store undefined.
    expect(updates.accountAssumptions[INCOME_ID]).toBeUndefined();
    expect(Object.keys(updates.accountAssumptions)).toHaveLength(0);
  });
});
