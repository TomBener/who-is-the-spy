import { useId } from 'react';
import clsx from 'clsx';

interface NumberStepperProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

const btn =
  'no-select grid h-11 w-11 place-items-center rounded-sm border border-noir-600 bg-noir-950 text-xl ' +
  'text-paper transition-colors duration-150 hover:border-noir-500 active:bg-noir-800 ' +
  'disabled:pointer-events-none disabled:opacity-30';

/** Label on top, then a − value + control for an integer count, clamped. */
export default function NumberStepper({
  label,
  value,
  min = 0,
  max,
  onChange,
  disabled = false,
}: NumberStepperProps) {
  const labelId = useId();
  const clamp = (n: number) => Math.max(min, Math.min(max, n));

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-2">
      <span id={labelId} className="text-sm text-paper-dim">
        {label}
      </span>
      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          aria-label={`${label} −1`}
          className={btn}
          onClick={() => onChange(clamp(value - 1))}
          disabled={disabled || value <= min}
        >
          −
        </button>
        <span
          aria-live="polite"
          className={clsx(
            'min-w-[2.5rem] text-center font-mono text-xl font-bold tabular-nums',
            value > 0 ? 'text-amber' : 'text-paper-faint',
          )}
        >
          {value}
        </span>
        <button
          type="button"
          aria-label={`${label} +1`}
          className={btn}
          onClick={() => onChange(clamp(value + 1))}
          disabled={disabled || value >= max}
        >
          +
        </button>
      </div>
    </div>
  );
}
