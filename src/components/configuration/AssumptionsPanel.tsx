import { useState, useEffect } from 'react';
import { Button, Input } from '../ui';
import type { Assumptions } from '../../schemas/assumption';

interface AssumptionsPanelProps {
  assumptions: Assumptions;
  onSave: (assumptions: Assumptions) => void;
}

export function AssumptionsPanel({ assumptions, onSave }: AssumptionsPanelProps) {
  const [cpiBase, setCpiBase] = useState(assumptions.cpi.baseValue.toString());
  const [startYear, setStartYear] = useState(assumptions.startYear?.toString() ?? '');
  const [endYear, setEndYear] = useState(assumptions.endYear?.toString() ?? '');
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    setCpiBase(assumptions.cpi.baseValue.toString());
    setStartYear(assumptions.startYear?.toString() ?? '');
    setEndYear(assumptions.endYear?.toString() ?? '');
    setIsDirty(false);
  }, [assumptions]);

  const handleChange = (setter: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setter(e.target.value);
    setIsDirty(true);
  };

  const handleSave = () => {
    const parsedStart = startYear.trim() === '' ? undefined : parseInt(startYear, 10);
    const parsedEnd = endYear.trim() === '' ? undefined : parseInt(endYear, 10);
    // Spread the existing assumptions so id/startYear/endYear are preserved —
    // building the object from scratch used to silently wipe the pinned years.
    onSave({
      ...assumptions,
      cpi: {
        ...assumptions.cpi,
        baseValue: parseFloat(cpiBase) || 0,
      },
      startYear: parsedStart !== undefined && Number.isFinite(parsedStart) ? parsedStart : undefined,
      endYear: parsedEnd !== undefined && Number.isFinite(parsedEnd) ? parsedEnd : undefined,
    });
    setIsDirty(false);
  };

  const handleReset = () => {
    setCpiBase(assumptions.cpi.baseValue.toString());
    setStartYear(assumptions.startYear?.toString() ?? '');
    setEndYear(assumptions.endYear?.toString() ?? '');
    setIsDirty(false);
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-4">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Assumptions</h2>

      <div className="space-y-4">
        <Input
          label="CPI Base Rate (%)"
          type="number"
          step="0.1"
          value={cpiBase}
          onChange={handleChange(setCpiBase)}
        />

        <Input
          label="Opening Balance Year"
          type="number"
          value={startYear}
          onChange={handleChange(setStartYear)}
          hint="The year account opening balances apply to. The forecast starts here instead of the current system year, so opening balances roll forward with growth and transactions as time passes. Leave blank to anchor to the current year."
        />

        <Input
          label="Forecast End Year"
          type="number"
          value={endYear}
          onChange={handleChange(setEndYear)}
          hint="The final year of the forecast. Defaults to Opening Balance Year + 40."
        />

        <p className="text-xs text-gray-500">
          Year-specific overrides can be configured for advanced scenarios.
        </p>
      </div>

      {isDirty && (
        <div className="flex justify-end gap-2 mt-4 pt-4 border-t">
          <Button type="button" variant="secondary" onClick={handleReset}>
            Reset
          </Button>
          <Button type="button" onClick={handleSave}>
            Save Changes
          </Button>
        </div>
      )}
    </div>
  );
}
