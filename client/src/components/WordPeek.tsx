import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import type { SecretAssignment } from '@spy/shared';

/** The word covers itself again after this long, in case the phone is left face-up. */
const AUTO_HIDE_MS = 6000;

interface Props {
  secret: SecretAssignment | null;
  className?: string;
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.5 6.6C3.9 8.2 2.4 10.6 2 12c1 2.5 5 7 10 7a9.6 9.6 0 004.1-.9" />
      <path d="M9.9 9.9a3 3 0 004.2 4.2" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  );
}

/** A full-width row to privately re-check your own word mid-game. */
export default function WordPeek({ secret, className }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const isBlank = secret !== null && secret.word === null;

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setOpen(false), AUTO_HIDE_MS);
    return () => clearTimeout(id);
  }, [open]);

  return (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      aria-expanded={open}
      className={clsx(
        'no-select flex min-h-[52px] w-full items-center gap-3 rounded-sm border px-4 text-left transition-colors duration-150',
        open
          ? 'border-amber/50 bg-noir-850'
          : 'border-noir-700 bg-noir-900 hover:border-noir-500 active:bg-noir-850',
        className,
      )}
    >
      <span className={open ? 'text-amber' : 'text-paper-dim'}>
        <EyeIcon open={open} />
      </span>
      <span className="text-sm text-paper-dim">
        {open ? t('reveal.yourWord') : t('describe.peekWord')}
      </span>
      {open && (
        <span className="ml-auto min-w-0 truncate text-lg font-bold text-amber">
          {isBlank ? t('describe.blankPeek') : secret?.word}
        </span>
      )}
    </button>
  );
}
