import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Moon, Palette, Save, Sun } from 'lucide-react';
import {
  buildThemeFromPreset,
  THEME_FONT_OPTIONS,
  THEME_PRESETS,
} from '../../config/themes';
import { useTheme } from '../../context/ThemeContext';
import type { ThemePreference } from '../../types/hospital';

export const ThemeStudioPanel: React.FC = () => {
  const {
    theme,
    savingTheme,
    themeError,
    themeSuccess,
    clearThemeFeedback,
    previewTheme,
    selectPreset,
    toggleMode,
    saveThemePreference,
  } = useTheme();

  const [customDraft, setCustomDraft] = useState<ThemePreference>(theme);

  useEffect(() => {
    setCustomDraft(theme);
  }, [theme]);

  const handleCustomField = <K extends keyof ThemePreference>(
    key: K,
    value: ThemePreference[K],
  ) => {
    clearThemeFeedback();
    const updated: ThemePreference = {
      ...customDraft,
      preset: 'custom',
      [key]: value,
    };
    setCustomDraft(updated);
    previewTheme(updated);
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveThemePreference({
      ...customDraft,
      preset: 'custom',
    });
  };

  const selectPresetWithMode = async (
    presetId: Exclude<typeof theme.preset, 'custom'>,
    mode: 'light' | 'dark',
  ) => {
    clearThemeFeedback();
    const next = buildThemeFromPreset(presetId, mode);
    setCustomDraft(next);
    await saveThemePreference(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Appearance &amp; Theme System
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Switch presets (including Soft Blue &amp; Soft Mint in Light or Dark) or craft a custom theme.
          </p>
        </div>

        <button
          type="button"
          disabled={savingTheme}
          onClick={() => void toggleMode(true)}
          className="inline-flex items-center gap-2 rounded-[14px] border border-slate-200/80 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 soft-btn transition whitespace-nowrap shrink-0"
        >
          {theme.mode === 'dark' ? (
            <>
              <Sun className="w-4 h-4 text-amber-400" />
              Switch to Light Mode
            </>
          ) : (
            <>
              <Moon className="w-4 h-4" />
              Switch to Dark Mode
            </>
          )}
        </button>
      </div>

      {themeError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[16px] border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{themeError}</span>
        </div>
      )}

      {themeSuccess && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[16px] border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{themeSuccess}</span>
        </div>
      )}

      {/* Curated Presets */}
      <div>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
          Hospital Theme Presets
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {THEME_PRESETS.map((preset) => {
            const isSelected = theme.preset === preset.id;
            return (
              <div
                key={preset.id}
                data-testid={`theme-preset-${preset.id}`}
                className={`rounded-[20px] border p-4 transition-all duration-200 card-3d flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-blue-500/70 dark:border-blue-400/70 ring-2 ring-blue-500/30 bg-blue-50/40 dark:bg-slate-800/80'
                    : 'border-white/70 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 hover:-translate-y-0.5'
                }`}
              >
                <button
                  type="button"
                  disabled={savingTheme}
                  onClick={() => {
                    clearThemeFeedback();
                    const next = buildThemeFromPreset(preset.id);
                    setCustomDraft(next);
                    void selectPreset(preset.id, true);
                  }}
                  className="text-start w-full"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded-md border border-black/10 shadow-2xs"
                        style={{ backgroundColor: preset.sidebarColor }}
                      />
                      <span
                        className="w-4 h-4 rounded-md border border-black/10 shadow-2xs"
                        style={{ backgroundColor: preset.primaryColor }}
                      />
                      <span
                        className="w-4 h-4 rounded-md border border-black/10 shadow-2xs"
                        style={{ backgroundColor: preset.accentColor }}
                      />
                    </div>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="w-3.5 h-3.5" />
                        Active ({theme.mode === 'dark' ? 'Dark' : 'Light'})
                      </span>
                    )}
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>{preset.name}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {preset.description}
                  </p>
                </button>

                <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={savingTheme}
                    data-testid={`theme-preset-${preset.id}-light`}
                    onClick={() => void selectPresetWithMode(preset.id, 'light')}
                    className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition whitespace-nowrap ${
                      isSelected && theme.mode === 'light'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Sun className="w-3 h-3 shrink-0" />
                    Light
                  </button>
                  <button
                    type="button"
                    disabled={savingTheme}
                    data-testid={`theme-preset-${preset.id}-dark`}
                    onClick={() => void selectPresetWithMode(preset.id, 'dark')}
                    className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition whitespace-nowrap ${
                      isSelected && theme.mode === 'dark'
                        ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                        : 'bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Moon className="w-3 h-3 shrink-0" />
                    Dark
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom Theme Builder */}
      <form
        onSubmit={(e) => void handleSaveCustom(e)}
        className="rounded-[20px] border border-white/70 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 space-y-4 card-3d"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Custom Theme Builder
            </h4>
          </div>
          {theme.preset === 'custom' && (
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Custom Active
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label
              htmlFor="custom-primary-color"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Primary / Action Color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-primary-color"
                type="color"
                value={customDraft.primaryColor}
                onChange={(e) => handleCustomField('primaryColor', e.target.value)}
                className="h-9 w-11 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                aria-label="Primary color hex"
                value={customDraft.primaryColor}
                onChange={(e) => handleCustomField('primaryColor', e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-sidebar-color"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Sidebar Color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-sidebar-color"
                type="color"
                value={customDraft.sidebarColor}
                onChange={(e) => handleCustomField('sidebarColor', e.target.value)}
                className="h-9 w-11 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                aria-label="Sidebar color hex"
                value={customDraft.sidebarColor}
                onChange={(e) => handleCustomField('sidebarColor', e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-bg-color"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Workspace Background
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-bg-color"
                type="color"
                value={customDraft.backgroundColor}
                onChange={(e) => handleCustomField('backgroundColor', e.target.value)}
                className="h-9 w-11 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
              />
              <input
                type="text"
                aria-label="Background color hex"
                value={customDraft.backgroundColor}
                onChange={(e) => handleCustomField('backgroundColor', e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-font-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Typography Font
            </label>
            <select
              id="custom-font-select"
              value={customDraft.fontFamily}
              onChange={(e) => handleCustomField('fontFamily', e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {THEME_FONT_OPTIONS.map((font) => (
                <option key={font.label} value={font.value}>
                  {font.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={savingTheme}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-60 whitespace-nowrap soft-btn"
            style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>{savingTheme ? 'Saving Theme...' : 'Save Custom Theme to Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
