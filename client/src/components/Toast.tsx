import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import { useStore } from '@/store';

const VISIBLE_MS = 3200;

/**
 * Error toast at the top of the screen (the bottom holds the action bar),
 * surfacing `lastError` via i18n, then auto-dismissing. Tap to dismiss early.
 */
export default function Toast() {
  const { t } = useTranslation();
  const lastError = useStore((s) => s.lastError);
  const clearError = useStore((s) => s.clearError);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!lastError) return;
    setShown(true);
    const hideTimer = setTimeout(() => setShown(false), VISIBLE_MS);
    const clearTimer = setTimeout(() => clearError(), VISIBLE_MS + 250);
    return () => {
      clearTimeout(hideTimer);
      clearTimeout(clearTimer);
    };
  }, [lastError, clearError]);

  if (!lastError) return null;

  // Map known error keys to errors.<key>, else generic fallback.
  const message = t([`errors.${lastError}`, 'errors.generic']);

  return (
    <div
      className="safe-x safe-top pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      role="alert"
      aria-live="assertive"
    >
      <div
        className={clsx(
          'pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-sm border border-alert/70 bg-noir-900 px-4 py-3 text-base text-paper',
          'transition-[opacity,transform] duration-200 ease-out',
          shown ? 'translate-y-0 opacity-100' : 'opacity-0 motion-safe:-translate-y-2',
        )}
        onClick={() => setShown(false)}
      >
        <svg viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-alert" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="10" cy="10" r="8" />
          <path d="M10 5.5v5.5M10 13.6v.4" strokeLinecap="round" />
        </svg>
        <span className="flex-1">{message}</span>
      </div>
    </div>
  );
}
