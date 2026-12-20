import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import clsx from 'clsx';
import LangToggle from './LangToggle';
import ThemeToggle from './ThemeToggle';
import { Dots } from './Screen';
import { useStore } from '@/store';

/** Wait this long before saying "reconnecting", so short blips stay silent. */
const OFFLINE_NOTICE_DELAY_MS = 1200;

export function Mark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <circle cx="12" cy="12" r="7" />
      <path d="M12 1.8v4.4M12 17.8v4.4M1.8 12h4.4M17.8 12h4.4" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Top bar. In a room: app mark + title, the room code (outside the lobby,
 * which shows it large), a leave button, and the theme and language switches.
 * On Home only the two switches: the page's own masthead carries the title.
 */
export default function Header() {
  const { t } = useTranslation();
  const roomState = useStore((s) => s.roomState);
  const connected = useStore((s) => s.connected);
  const leaveRoom = useStore((s) => s.leaveRoom);

  const offline = !connected && !!roomState;
  const [showOffline, setShowOffline] = useState(false);
  useEffect(() => {
    if (!offline) {
      setShowOffline(false);
      return;
    }
    const id = setTimeout(() => setShowOffline(true), OFFLINE_NOTICE_DELAY_MS);
    return () => clearTimeout(id);
  }, [offline]);

  const handleLeave = () => {
    // Leaving mid-game frees the seat for good — confirm before pulling out.
    if (window.confirm(t('common.leaveConfirm'))) leaveRoom();
  };

  return (
    <header
      className={clsx(
        'app-header safe-top safe-x sticky top-0 z-20 border-b bg-noir-950',
        roomState ? 'border-noir-800' : 'border-transparent',
      )}
    >
      <div className="mx-auto flex h-12 w-full max-w-md items-center justify-between gap-3">
        {roomState ? (
          <div className="brand flex min-w-0 flex-1 items-center gap-2">
            <Mark className="h-5 w-5 shrink-0 text-amber" />
            <h1 className="brand-title truncate text-base font-bold text-paper">{t('app.title')}</h1>
          </div>
        ) : (
          <span />
        )}

        <div className="flex shrink-0 items-center gap-2">
          {roomState && roomState.phase !== 'lobby' && (
            <span
              className="flex h-9 items-center rounded-sm border border-noir-700 pl-2.5 pr-1.5"
              title={t('common.roomCode')}
            >
              <span className="sr-only">{t('common.roomCode')} </span>
              <span className="code text-sm font-bold tracking-[0.2em]">{roomState.code}</span>
            </span>
          )}
          {roomState && (
            <button
              type="button"
              onClick={handleLeave}
              aria-label={t('common.leave')}
              title={t('common.leave')}
              className="no-select hit-44 grid h-9 w-9 place-items-center rounded-sm border border-noir-700 text-paper-dim transition-colors duration-150 hover:border-alert hover:text-alert active:bg-noir-850"
            >
              <svg
                viewBox="0 0 16 16"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden
              >
                <path d="M6 3H3v10h3M10.5 5.5L13 8l-2.5 2.5M13 8H6.5" />
              </svg>
            </button>
          )}
          <ThemeToggle />
          <LangToggle />
        </div>
      </div>

      {/* Overlays the page instead of pushing it down. */}
      {showOffline && (
        <div className="pointer-events-none absolute inset-x-0 top-full flex justify-center pt-2">
          <p
            role="status"
            className="flex items-center gap-2 rounded-full border border-amber/40 bg-noir-900 px-3.5 py-1.5 text-sm text-amber-300 motion-safe:animate-rise-in motion-reduce:animate-fade-in"
          >
            <Dots />
            {t('common.offline')}
          </p>
        </div>
      )}
    </header>
  );
}
