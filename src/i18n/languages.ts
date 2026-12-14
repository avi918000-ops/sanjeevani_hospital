import type { LanguageCode } from '../types/hospital';

export interface LanguageMetadata {
  code: LanguageCode;
  englishName: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  fontFamily: string;
}

export const SUPPORTED_LANGUAGES: LanguageMetadata[] = [
  {
    code: 'en',
    englishName: 'English',
    nativeName: 'English',
    dir: 'ltr',
    fontFamily: "'Inter', 'Noto Sans', system-ui, sans-serif",
  },
  {
    code: 'hi',
    englishName: 'Hindi',
    nativeName: 'हिन्दी',
    dir: 'ltr',
    fontFamily: "'Noto Sans Devanagari', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'bn',
    englishName: 'Bengali',
    nativeName: 'বাংলা',
    dir: 'ltr',
    fontFamily: "'Noto Sans Bengali', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'mr',
    englishName: 'Marathi',
    nativeName: 'मराठी',
    dir: 'ltr',
    fontFamily: "'Noto Sans Devanagari', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'te',
    englishName: 'Telugu',
    nativeName: 'తెలుగు',
    dir: 'ltr',
    fontFamily: "'Noto Sans Telugu', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'ta',
    englishName: 'Tamil',
    nativeName: 'தமிழ்',
    dir: 'ltr',
    fontFamily: "'Noto Sans Tamil', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'gu',
    englishName: 'Gujarati',
    nativeName: 'ગુજરાતી',
    dir: 'ltr',
    fontFamily: "'Noto Sans Gujarati', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'ur',
    englishName: 'Urdu',
    nativeName: 'اردو',
    dir: 'rtl',
    fontFamily: "'Noto Nastaliq Urdu', 'Noto Sans Arabic', system-ui, sans-serif",
  },
  {
    code: 'kn',
    englishName: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    dir: 'ltr',
    fontFamily: "'Noto Sans Kannada', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'or',
    englishName: 'Odia',
    nativeName: 'ଓଡ଼ିଆ',
    dir: 'ltr',
    fontFamily: "'Noto Sans Oriya', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'ml',
    englishName: 'Malayalam',
    nativeName: 'മലയാളം',
    dir: 'ltr',
    fontFamily: "'Noto Sans Malayalam', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'pa',
    englishName: 'Punjabi',
    nativeName: 'ਪੰਜਾਬੀ',
    dir: 'ltr',
    fontFamily: "'Noto Sans Gurmukhi', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'as',
    englishName: 'Assamese',
    nativeName: 'অসমীয়া',
    dir: 'ltr',
    fontFamily: "'Noto Sans Bengali', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'ne',
    englishName: 'Nepali',
    nativeName: 'नेपाली',
    dir: 'ltr',
    fontFamily: "'Noto Sans Devanagari', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'sa',
    englishName: 'Sanskrit',
    nativeName: 'संस्कृतम्',
    dir: 'ltr',
    fontFamily: "'Noto Sans Devanagari', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'ar',
    englishName: 'Arabic',
    nativeName: 'العربية',
    dir: 'rtl',
    fontFamily: "'Noto Sans Arabic', 'Inter', system-ui, sans-serif",
  },
  {
    code: 'fr',
    englishName: 'French',
    nativeName: 'Français',
    dir: 'ltr',
    fontFamily: "'Inter', 'Noto Sans', system-ui, sans-serif",
  },
  {
    code: 'es',
    englishName: 'Spanish',
    nativeName: 'Español',
    dir: 'ltr',
    fontFamily: "'Inter', 'Noto Sans', system-ui, sans-serif",
  },
  {
    code: 'de',
    englishName: 'German',
    nativeName: 'Deutsch',
    dir: 'ltr',
    fontFamily: "'Inter', 'Noto Sans', system-ui, sans-serif",
  },
  {
    code: 'zh',
    englishName: 'Chinese (Simplified)',
    nativeName: '简体中文',
    dir: 'ltr',
    fontFamily: "'Noto Sans SC', 'Inter', system-ui, sans-serif",
  },
];

export function getLanguageMeta(code: string | undefined | null): LanguageMetadata {
  return (
    SUPPORTED_LANGUAGES.find((l) => l.code === code) ?? SUPPORTED_LANGUAGES[0]
  );
}

export function isRtlLanguage(code: string | undefined | null): boolean {
  return code === 'ur' || code === 'ar';
}
