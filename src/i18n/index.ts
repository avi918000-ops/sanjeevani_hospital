import type { LanguageCode } from '../types/hospital';
import { getLanguageMeta, isRtlLanguage, SUPPORTED_LANGUAGES } from './languages';
import type { DeepPartial, TranslationDictionary } from './types';
import { ar } from './locales/ar';
import { asLocale } from './locales/as';
import { bn } from './locales/bn';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { gu } from './locales/gu';
import { hi } from './locales/hi';
import { kn } from './locales/kn';
import { ml } from './locales/ml';
import { mr } from './locales/mr';
import { ne } from './locales/ne';
import { or } from './locales/or';
import { pa } from './locales/pa';
import { sa } from './locales/sa';
import { ta } from './locales/ta';
import { te } from './locales/te';
import { ur } from './locales/ur';
import { zh } from './locales/zh';

export const LOCALE_DICTIONARIES: Record<
  LanguageCode,
  DeepPartial<TranslationDictionary>
> = {
  en,
  hi,
  bn,
  mr,
  te,
  ta,
  gu,
  ur,
  kn,
  or,
  ml,
  pa,
  as: asLocale,
  ne,
  sa,
  ar,
  fr,
  es,
  de,
  zh,
};

function mergeDictionarySection<T extends Record<string, string>>(
  base: T,
  override?: Partial<T>,
): T {
  if (!override) return { ...base };
  const result = { ...base };
  for (const key of Object.keys(base) as Array<keyof T>) {
    const val = override[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key] = val as T[keyof T];
    }
  }
  return result;
}

export function resolveTranslationDictionary(
  code: LanguageCode,
): TranslationDictionary {
  if (code === 'en') return en;
  const override = LOCALE_DICTIONARIES[code];
  if (!override) return en;

  return {
    common: mergeDictionarySection(en.common, override.common),
    publicHome: mergeDictionarySection(en.publicHome, override.publicHome),
    auth: mergeDictionarySection(en.auth, override.auth),
    topbar: mergeDictionarySection(en.topbar, override.topbar),
    ribbon: mergeDictionarySection(en.ribbon, override.ribbon),
    dashboard: mergeDictionarySection(en.dashboard, override.dashboard),
    admin: mergeDictionarySection(en.admin, override.admin),
    comingSoon: mergeDictionarySection(en.comingSoon, override.comingSoon),
    moduleGroups: mergeDictionarySection(en.moduleGroups, override.moduleGroups),
    modules: mergeDictionarySection(en.modules, override.modules),
    aiAssistant: mergeDictionarySection(en.aiAssistant, override.aiAssistant),
  };
}

export function translateKey(
  dict: TranslationDictionary,
  dotPath: string,
): string {
  const parts = dotPath.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (
      typeof current === 'object' &&
      current !== null &&
      part in (current as Record<string, unknown>)
    ) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }
  if (typeof current === 'string' && current.length > 0) {
    return current;
  }

  // Fallback explicitly to English master file
  let fallback: unknown = en;
  for (const part of parts) {
    if (
      typeof fallback === 'object' &&
      fallback !== null &&
      part in (fallback as Record<string, unknown>)
    ) {
      fallback = (fallback as Record<string, unknown>)[part];
    } else {
      return dotPath;
    }
  }
  return typeof fallback === 'string' ? fallback : dotPath;
}

export { getLanguageMeta, isRtlLanguage, SUPPORTED_LANGUAGES };
