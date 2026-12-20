import type { ButtonHTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
  children: ReactNode;
}

// Sharp, solid action keys. Sentence case in the UI font: wide tracking and
// caps pull Chinese labels apart. Depth via borders, not glow. Only color,
// opacity and a 1px press move are animated.
const base =
  'no-select inline-flex items-center justify-center gap-2 rounded-sm border font-semibold ' +
  'transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out ' +
  'active:translate-y-px disabled:pointer-events-none ' +
  'aria-disabled:cursor-default';

const sizes: Record<Size, string> = {
  md: 'min-h-[44px] px-4 text-sm',
  lg: 'min-h-[52px] px-5 text-base',
};

const variants: Record<Variant, string> = {
  // Disabled primary turns neutral: dimmed amber reads as muddy brown.
  primary:
    'border-amber-fill-press bg-amber-fill text-on-amber hover:bg-amber-fill-hover active:bg-amber-fill-press ' +
    'disabled:border-noir-700 disabled:bg-noir-850 disabled:text-paper-faint',
  secondary:
    'border-noir-600 bg-noir-900 text-paper hover:border-noir-500 hover:bg-noir-850 active:bg-noir-800 ' +
    'disabled:opacity-40',
  ghost:
    'border-transparent bg-transparent text-paper-dim hover:text-paper active:bg-noir-850 ' +
    'disabled:opacity-40',
};

export default function Button({
  variant = 'primary',
  size = 'lg',
  fullWidth = true,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(base, sizes[size], variants[variant], fullWidth && 'w-full', className)}
      {...rest}
    >
      {children}
    </button>
  );
}
