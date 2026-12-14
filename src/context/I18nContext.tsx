import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  getLanguageMeta,
  isRtlLanguage,
  resolveTranslationDictionary,
  SUPPORTED_LANGUAGES,
  translateKey,
} from '../i18n';
import type { LanguageMetadata } from '../i18n/languages';
import type { TranslationDictionary } from '../i18n/types';
import type { LanguageCode } from '../types/hospital';
import { useBranding } from './BrandingContext';

const LOCAL_LANG_KEY = 'nimact_selected_lang_v1';

interface I18nContextValue {
  language: LanguageCode;
  languageMeta: LanguageMetadata;
  isRtl: boolean;
  availableLanguages: LanguageMetadata[];
  dict: TranslationDictionary;
  t: (path: string) => string;
  setLanguage: (code: LanguageCode, persistToProfile?: boolean) => Promise<void>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  children: React.ReactNode;
  activeUserId: string | null;
  initialUserLanguage?: LanguageCode;
}

function getInitialLocalLanguage(): LanguageCode {
  try {
    if (typeof window === 'undefined') return 'en';
    const stored = window.localStorage.getItem(LOCAL_LANG_KEY);
    if (stored && SUPPORTED_LANGUAGES.some((l) => l.code === stored)) {
      return stored as LanguageCode;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  children,
  activeUserId,
  initialUserLanguage,
}) => {
  const { branding } = useBranding();
  const [language, setLanguageState] = useState<LanguageCode>(() =>
    getInitialLocalLanguage(),
  );

  const availableLanguages = useMemo(() => {
    const enabledSet = new Set<LanguageCode>(
      branding.enabledLanguages && branding.enabledLanguages.length > 0
        ? branding.enabledLanguages
        : ['en'],
    );
    enabledSet.add('en');
    return SUPPORTED_LANGUAGES.filter((l) => enabledSet.has(l.code));
  }, [branding.enabledLanguages]);

  // Sync user's saved language from Firestore when signed in
  useEffect(() => {
    if (
      initialUserLanguage &&
      SUPPORTED_LANGUAGES.some((l) => l.code === initialUserLanguage)
    ) {
      setLanguageState(initialUserLanguage);
      try {
        window.localStorage.setItem(LOCAL_LANG_KEY, initialUserLanguage);
      } catch {
        // Ignore
      }
    }
  }, [initialUserLanguage]);

  // Ensure active language remains among Admin-enabled languages
  useEffect(() => {
    if (!availableLanguages.some((l) => l.code === language)) {
      setLanguageState('en');
    }
  }, [availableLanguages, language]);

  const languageMeta = useMemo(() => getLanguageMeta(language), [language]);
  const isRtl = isRtlLanguage(language);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dir = isRtl ? 'rtl' : 'ltr';
    root.lang = language;
    const latinLanguages = new Set(['en', 'fr', 'es', 'de']);
    if (latinLanguages.has(language)) {
      root.style.removeProperty('--lang-font');
    } else {
      root.style.setProperty('--lang-font', languageMeta.fontFamily);
    }
  }, [isRtl, language, languageMeta.fontFamily]);

  const dict = useMemo(() => resolveTranslationDictionary(language), [language]);

  const t = useCallback((path: string) => translateKey(dict, path), [dict]);

  const setLanguage = useCallback(
    async (code: LanguageCode, persistToProfile = true) => {
      const targetMeta = getLanguageMeta(code);
      setLanguageState(targetMeta.code);
      try {
        window.localStorage.setItem(LOCAL_LANG_KEY, targetMeta.code);
      } catch {
        // Ignore storage errors
      }

      if (persistToProfile && activeUserId) {
        try {
          await updateDoc(doc(db, 'users', activeUserId), {
            language: targetMeta.code,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if offline or transient error; local selection remains active
        }
      }
    },
    [activeUserId],
  );

  return (
    <I18nContext.Provider
      value={{
        language,
        languageMeta,
        isRtl,
        availableLanguages,
        dict,
        t,
        setLanguage,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
