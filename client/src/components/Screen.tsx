import type { ReactNode } from 'react';
import clsx from 'clsx';
import { cssScreenFade } from '@/lib/screenTransition';

interface ScreenProps {
  /** Screen title (h2). Takes focus after a screen change. */
  title?: ReactNode;
  /** Short line above the title, such as the round number. */
  kicker?: ReactNode;
  /** Right end of the kicker row, such as the vote count. */
  aside?: ReactNode;
  /** One line under the title. */
  subtitle?: ReactNode;
  /**
   * What to do next, pinned to the bottom of the viewport: the host's button,
   * or a waiting note for everyone else.
   */
  actions?: ReactNode;
  /** Vertically center the body (sparse screens). */
  center?: boolean;
  children?: ReactNode;
}

/**
 * The standard mobile page frame: a centered max-w-md column with a title
 * block, the body, and a sticky bottom action bar, so the next step is always
 * in reach without scrolling.
 */
export default function Screen({
  title,
  kicker,
  aside,
  subtitle,
  actions,
  center = false,
  children,
}: ScreenProps) {
  return (
    <main className="safe-x flex flex-1 flex-col">
      <div
        className={clsx(
          'mx-auto flex w-full max-w-md flex-1 flex-col',
          // Without View Transitions, new screens fade in with CSS instead.
          cssScreenFade && 'motion-safe:animate-rise-in motion-reduce:animate-fade-in',
        )}
      >
        {title && (
          <div className="pb-5 pt-5">
            {(kicker || aside) && (
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium">
                <span className="text-amber">{kicker}</span>
                {aside && <span className="tabular-nums text-paper-dim">{aside}</span>}
              </div>
            )}
            <h2
              data-screen-title
              tabIndex={-1}
              className="text-[1.625rem] font-bold leading-tight text-paper"
            >
              {title}
            </h2>
            {subtitle && <p className="mt-2 text-base text-paper-dim">{subtitle}</p>}
          </div>
        )}

        <div className={clsx('flex flex-1 flex-col gap-5 pb-6', !title && 'pt-5', center && 'justify-center')}>
          {children}
        </div>

        {actions && (
          <div className="action-bar sticky bottom-0 z-10 -mx-4 bg-noir-950 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
            <div className="flex flex-col gap-2.5">{actions}</div>
          </div>
        )}
      </div>
    </main>
  );
}

/** Three pulsing dots: "something is happening, wait". */
export function Dots({ className }: { className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1', className)} aria-hidden>
      {[0, 160, 320].map((delay) => (
        <span
          key={delay}
          className="h-1.5 w-1.5 rounded-full bg-amber motion-safe:animate-dots motion-reduce:opacity-70"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

/** Fills the action bar for players who have nothing to press right now. */
export function WaitingNote({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="flex min-h-[52px] items-center justify-center gap-2.5 text-center text-base text-paper-dim"
    >
      <Dots />
      <span>{children}</span>
    </p>
  );
}

/** Small section heading inside a screen body. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <h3 className="mb-2.5 flex items-baseline justify-between gap-3 text-sm font-semibold text-paper-dim">
      <span>{children}</span>
      {aside && <span className="font-medium tabular-nums">{aside}</span>}
    </h3>
  );
}
