import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '../../context/I18nContext';
import type { LanguageCode } from '../../types/hospital';

interface LanguageSelectorProps {
  compact?: boolean;
  variant?: 'light' | 'dark';
  testId?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  compact = false,
  variant = 'light',
  testId = 'language-selector',
}) => {
  const { language, availableLanguages, setLanguage, dict } = useI18n();

  const wrapperClasses =
    variant === 'dark'
      ? 'border-white/25 bg-white/10 text-white hover:bg-white/15'
      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';

  const optionClasses = 'text-slate-900 bg-white dark:text-slate-100 dark:bg-slate-900';

  return (
    <div
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition shrink-0 ${wrapperClasses}`}
    >
      <Globe className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <label className="sr-only" htmlFor={testId}>
        {dict.common.language}
      </label>
      <select
        id={testId}
        data-testid={testId}
        aria-label={dict.common.language}
        value={language}
        onChange={(e) => void setLanguage(e.target.value as LanguageCode, true)}
        className="bg-transparent focus:outline-none cursor-pointer pe-1 text-xs font-medium max-w-[130px] sm:max-w-[160px]"
      >
        {availableLanguages.map((lang) => (
          <option key={lang.code} value={lang.code} className={optionClasses}>
            {compact ? lang.nativeName : `${lang.nativeName} (${lang.englishName})`}
          </option>
        ))}
      </select>
    </div>
  );
};
