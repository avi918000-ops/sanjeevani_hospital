import type { BrandingSettings, LanguageCode, SocialLinkItem } from '../types/hospital';

export const AI_ASSISTANT_NAME = 'YOUR SOUL';

export const ALL_LANGUAGE_CODES: LanguageCode[] = [
  'en',
  'hi',
  'bn',
  'mr',
  'te',
  'ta',
  'gu',
  'ur',
  'kn',
  'or',
  'ml',
  'pa',
  'as',
  'ne',
  'sa',
  'ar',
  'fr',
  'es',
  'de',
  'zh',
];

export const DEFAULT_SOCIAL_LINKS: SocialLinkItem[] = [
  { id: 'social-instagram', platform: 'instagram', label: 'Instagram', url: '' },
  { id: 'social-facebook', platform: 'facebook', label: 'Facebook', url: '' },
  { id: 'social-telegram', platform: 'telegram', label: 'Telegram', url: '' },
  { id: 'social-google', platform: 'google', label: 'Google', url: '' },
];

export const DEFAULT_BRANDING: BrandingSettings = {
  hospitalName: 'NIMACT HOSPITAL MANAGEMENT PRO MAX',
  appName: 'NIMACT HOSPITAL MANAGEMENT PRO MAX',
  tagline: 'Integrated Clinical & Multi-Specialty Healthcare Operations',
  aboutText:
    'Committed to compassionate, evidence-based clinical care, rapid diagnostics, digital patient safety, and transparent multi-specialty healthcare services.',
  address: 'Medical Complex Avenue, Healthcare District, New Delhi - 110001',
  phone: '+91 11 4000 1000',
  email: 'contact@nimact-hospital.example',
  gstNumber: '07AAACN0000A1Z5',
  logoDataUrl: '',
  bannerDataUrl: '',
  developerName: 'NIMACT Systems Engineering',
  developerEmail: 'support@nimact-systems.example',
  developerPhone: '+91 98000 00000',
  socialLinks: DEFAULT_SOCIAL_LINKS,
  enabledLanguages: [...ALL_LANGUAGE_CODES],
};

const BRANDING_CACHE_KEY = 'nimact_cached_branding_v2';

export function normalizeBranding(raw: Partial<BrandingSettings> | null | undefined): BrandingSettings {
  if (!raw) return { ...DEFAULT_BRANDING, socialLinks: [...DEFAULT_SOCIAL_LINKS], enabledLanguages: [...ALL_LANGUAGE_CODES] };
  const socialLinks = Array.isArray(raw.socialLinks)
    ? raw.socialLinks
        .filter((item): item is SocialLinkItem => Boolean(item && item.id && item.platform))
        .map((item) => ({
          id: String(item.id),
          platform: item.platform,
          label: String(item.label || item.platform),
          url: String(item.url || ''),
        }))
    : [...DEFAULT_SOCIAL_LINKS];

  const rawLangs = Array.isArray(raw.enabledLanguages)
    ? raw.enabledLanguages.filter((c): c is LanguageCode =>
        ALL_LANGUAGE_CODES.includes(c as LanguageCode),
      )
    : [...ALL_LANGUAGE_CODES];
  const enabledLanguages: LanguageCode[] = rawLangs.includes('en')
    ? rawLangs
    : ['en', ...rawLangs];

  return {
    hospitalName: raw.hospitalName || DEFAULT_BRANDING.hospitalName,
    appName: raw.appName || DEFAULT_BRANDING.appName,
    tagline: raw.tagline ?? DEFAULT_BRANDING.tagline,
    aboutText: raw.aboutText ?? DEFAULT_BRANDING.aboutText,
    address: raw.address ?? DEFAULT_BRANDING.address,
    phone: raw.phone ?? DEFAULT_BRANDING.phone,
    email: raw.email ?? DEFAULT_BRANDING.email,
    gstNumber: raw.gstNumber ?? DEFAULT_BRANDING.gstNumber,
    logoDataUrl: typeof raw.logoDataUrl === 'string' ? raw.logoDataUrl : '',
    bannerDataUrl: typeof raw.bannerDataUrl === 'string' ? raw.bannerDataUrl : '',
    developerName: raw.developerName ?? DEFAULT_BRANDING.developerName,
    developerEmail: raw.developerEmail ?? DEFAULT_BRANDING.developerEmail,
    developerPhone: raw.developerPhone ?? DEFAULT_BRANDING.developerPhone,
    socialLinks,
    enabledLanguages,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

export function getCachedBranding(): BrandingSettings {
  try {
    if (typeof window === 'undefined') return normalizeBranding(DEFAULT_BRANDING);
    const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return normalizeBranding(DEFAULT_BRANDING);
    const parsed = JSON.parse(raw) as Partial<BrandingSettings>;
    return normalizeBranding(parsed);
  } catch {
    return normalizeBranding(DEFAULT_BRANDING);
  }
}

export function setCachedBranding(branding: BrandingSettings): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      BRANDING_CACHE_KEY,
      JSON.stringify({
        hospitalName: branding.hospitalName,
        appName: branding.appName,
        tagline: branding.tagline,
        aboutText: branding.aboutText,
        address: branding.address,
        phone: branding.phone,
        email: branding.email,
        gstNumber: branding.gstNumber,
        logoDataUrl: branding.logoDataUrl,
        bannerDataUrl: branding.bannerDataUrl,
        developerName: branding.developerName,
        developerEmail: branding.developerEmail,
        developerPhone: branding.developerPhone,
        socialLinks: branding.socialLinks,
        enabledLanguages: branding.enabledLanguages,
      }),
    );
  } catch {
    // Ignore localStorage quota limits gracefully
  }
}
