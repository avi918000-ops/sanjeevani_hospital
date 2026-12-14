import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, CheckSquare, Globe, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { SUPPORTED_LANGUAGES } from '../../i18n/languages';
import type { LanguageCode } from '../../types/hospital';

export const AdminLanguagesPanel: React.FC = () => {
  const { profile } = useAuth();
  const {
    branding,
    savingBranding,
    brandingError,
    brandingSuccess,
    clearBrandingFeedback,
    saveBranding,
  } = useBranding();
  const { dict } = useI18n();

  const [enabled, setEnabled] = useState<LanguageCode[]>(branding.enabledLanguages);

  useEffect(() => {
    setEnabled(branding.enabledLanguages);
  }, [branding.enabledLanguages]);

  const toggleLanguage = (code: LanguageCode) => {
    if (code === 'en') return; // English is always the master fallback language
    setEnabled((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const handleEnableAll = () => {
    setEnabled(SUPPORTED_LANGUAGES.map((l) => l.code));
  };

  const handleSave = async () => {
    if (!profile) return;
    clearBrandingFeedback();
    const ensured: LanguageCode[] = enabled.includes('en')
      ? enabled
      : ['en', ...enabled];
    await saveBranding(
      {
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
        enabledLanguages: ensured,
      },
      profile.uid,
      profile.username,
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0B4A8B]" />
            Multi-Language Portal Configuration ({enabled.length} / {SUPPORTED_LANGUAGES.length} enabled)
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enable or disable languages in the public header, login screen, and staff top bar. English remains enabled as the master fallback dictionary. Urdu &amp; Arabic automatically switch the layout to right-to-left (RTL).
          </p>
        </div>

        <button
          type="button"
          onClick={handleEnableAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <CheckSquare className="w-3.5 h-3.5 shrink-0" />
          <span>Enable All 20 Languages</span>
        </button>
      </div>

      {brandingError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{brandingError}</span>
        </div>
      )}

      {brandingSuccess && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{brandingSuccess}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {SUPPORTED_LANGUAGES.map((lang) => {
          const isChecked = enabled.includes(lang.code);
          const isEnglish = lang.code === 'en';
          return (
            <label
              key={lang.code}
              className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition cursor-pointer ${
                isChecked
                  ? 'border-[#0B4A8B]/40 bg-blue-50/50 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 opacity-75'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate"
                    style={{ fontFamily: lang.fontFamily }}
                  >
                    {lang.nativeName}
                  </span>
                  {lang.dir === 'rtl' && (
                    <span className="rounded bg-amber-100 dark:bg-amber-900/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      RTL
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {lang.englishName} ({lang.code})
                </p>
              </div>

              <input
                type="checkbox"
                checked={isChecked}
                disabled={isEnglish}
                onChange={() => toggleLanguage(lang.code)}
                className="h-4 w-4 rounded border-slate-300 text-[#0B4A8B] focus:ring-[#0B4A8B]"
              />
            </label>
          );
        })}
      </div>

      <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          disabled={savingBranding}
          onClick={() => void handleSave()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-5 py-2.5 text-xs font-semibold text-white transition disabled:opacity-60 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5 shrink-0" />
          <span>{savingBranding ? dict.common.saving : dict.admin.saveLanguages}</span>
        </button>
      </div>
    </div>
  );
};
