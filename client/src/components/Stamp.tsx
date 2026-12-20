import type { ReactNode } from 'react';
import clsx from 'clsx';

interface StampProps {
  children: ReactNode;
  color?: 'amber' | 'alert' | 'paper';
  /** Thump onto the page when it appears (a plain fade with reduced motion). */
  animate?: boolean;
  className?: string;
}

/** A rotated, outlined dossier stamp (平民 / 结案 / 平票 · 进入 PK). */
export default function Stamp({ children, color = 'amber', animate = true, className }: StampProps) {
  const tone = { amber: 'text-amber', alert: 'text-alert', paper: 'text-paper-dim' }[color];
  return (
    <span
      className={clsx(
        'inline-block -rotate-6 border-2 border-current px-3 py-1 font-mono text-sm font-bold uppercase tracking-[0.18em]',
        animate && 'motion-safe:animate-stamp-in motion-reduce:animate-fade-in',
        tone,
        className,
      )}
    >
      {children}
    </span>
  );
}
