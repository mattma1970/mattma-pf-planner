import { useState } from 'react';

interface NotesFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
}

/**
 * Free-form notes for accounts and events. Documentation only - never read by the engine.
 * Collapsed to a single line when there is nothing to read, so it does not crowd the form.
 */
export function NotesField({
  label = 'Notes',
  value,
  onChange,
  placeholder = 'Optional - explain what this is for, or where the amount came from',
  rows = 3,
}: NotesFieldProps) {
  const [expanded, setExpanded] = useState(value.length > 0);

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="text-sm text-blue-600 hover:text-blue-800 hover:underline text-left"
      >
        + Add {label.toLowerCase()}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-gray-700">{label}</label>
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="text-xs text-gray-500 hover:text-gray-700"
          >
            Hide
          </button>
        )}
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          if (value.trim().length === 0) setExpanded(false);
        }}
        rows={rows}
        placeholder={placeholder}
        className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm resize-y"
      />
    </div>
  );
}
