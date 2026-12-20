import { useTranslation } from 'react-i18next';
import type { Lang } from '@spy/shared';

/**
 * One compact button that switches to the other language (shows "EN" while
 * the UI is in Chinese, "中" while it is in English), so the in-game header
 * still fits on a 360px phone. Persists via i18next LanguageDetector.
 */
export default function LangToggle() {
  const { i18n } = useTranslation();
  const current: Lang = i18n.language?.startsWith('en') ? 'en' : 'zh';
  const next: Lang = current === 'en' ? 'zh' : 'en';

  return (
    <button
      type="button"
      lang={next}
      onClick={() => void i18n.changeLanguage(next)}
      aria-label={next === 'en' ? 'Switch to English' : '切换到中文'}
      title={next === 'en' ? 'English' : '中文'}
      className="no-select hit-44 grid h-9 min-w-[2.25rem] place-items-center rounded-sm border border-noir-700 px-2 text-xs font-bold text-paper-dim transition-colors duration-150 hover:border-noir-500 hover:text-paper active:bg-noir-850"
    >
      {next === 'en' ? 'EN' : '中'}
    </button>
  );
}
