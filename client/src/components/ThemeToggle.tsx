import { useTranslation } from 'react-i18next';
import { toggleScheme, useScheme } from '@/lib/theme';

/**
 * One compact button that switches to the other theme, showing the theme it
 * switches to (sun while dark, moon while light), like LangToggle shows the
 * other language. Tapping again returns to following the phone.
 */
export default function ThemeToggle() {
  const { t } = useTranslation();
  const toLight = useScheme() === 'dark';
  const label = t(toLight ? 'common.themeToLight' : 'common.themeToDark');

  return (
    <button
      type="button"
      onClick={toggleScheme}
      aria-label={label}
      title={label}
      className="no-select hit-44 grid h-9 w-9 place-items-center rounded-sm border border-noir-700 text-paper-dim transition-colors duration-150 hover:border-noir-500 hover:text-paper active:bg-noir-850"
    >
      {toLight ? (
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
          <path d="M13.6 10.1A6 6 0 0 1 5.9 2.4a6 6 0 1 0 7.7 7.7z" />
        </svg>
      )}
    </button>
  );
}
