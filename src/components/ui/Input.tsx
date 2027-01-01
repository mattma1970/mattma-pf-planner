import type { InputHTMLAttributes, ReactNode } from 'react';
import { HintIcon } from './Tooltip';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  /** Extra content rendered inline after the label, e.g. an epoch-override indicator. */
  labelAddon?: ReactNode;
}

export function Input({ label, hint, labelAddon, id, className = '', ...props }: InputProps) {
  const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="text-sm font-medium text-gray-700 flex items-center">
          {label}
          {hint && <HintIcon hint={hint} />}
          {labelAddon && <span className="ml-1.5 inline-flex items-center">{labelAddon}</span>}
        </label>
      )}
      <input
        id={inputId}
        className={`px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent ${className}`}
        {...props}
      />
    </div>
  );
}
