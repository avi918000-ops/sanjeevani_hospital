import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  applyThemeToDocument,
  buildThemeFromPreset,
  DEFAULT_THEME_PREFERENCE,
} from '../config/themes';
import { db } from '../firebase/config';
import {
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../firebase/errors';
import type { ThemeMode, ThemePreference, ThemePresetId } from '../types/hospital';
import { logAuditEvent } from '../utils/auditLog';

interface ThemeContextValue {
  theme: ThemePreference;
  savingTheme: boolean;
  themeError: string | null;
  themeSuccess: string | null;
  clearThemeFeedback: () => void;
  setThemeFromUserProfile: (pref: ThemePreference | undefined) => void;
  previewTheme: (next: ThemePreference) => void;
  selectPreset: (presetId: Exclude<ThemePresetId, 'custom'>, persist?: boolean) => Promise<boolean>;
  toggleMode: (persist?: boolean) => Promise<boolean>;
  saveThemePreference: (pref: ThemePreference) => Promise<boolean>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

interface ThemeProviderProps {
  children: React.ReactNode;
  activeUserId: string | null;
  activeUsername: string | null;
  initialThemePreference?: ThemePreference;
}

export function ThemeProvider({
  children,
  activeUserId,
  activeUsername,
  initialThemePreference,
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<ThemePreference>(
    initialThemePreference ?? DEFAULT_THEME_PREFERENCE,
  );
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);
  const [themeSuccess, setThemeSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!initialThemePreference) {
      setTheme(DEFAULT_THEME_PREFERENCE);
      return;
    }
    setTheme({
      preset: initialThemePreference.preset || DEFAULT_THEME_PREFERENCE.preset,
      mode: initialThemePreference.mode === 'dark' ? 'dark' : 'light',
      primaryColor: initialThemePreference.primaryColor || DEFAULT_THEME_PREFERENCE.primaryColor,
      sidebarColor: initialThemePreference.sidebarColor || DEFAULT_THEME_PREFERENCE.sidebarColor,
      backgroundColor:
        initialThemePreference.backgroundColor || DEFAULT_THEME_PREFERENCE.backgroundColor,
      fontFamily: initialThemePreference.fontFamily || DEFAULT_THEME_PREFERENCE.fontFamily,
    });
  }, [activeUserId, initialThemePreference]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const clearThemeFeedback = useCallback(() => {
    setThemeError(null);
    setThemeSuccess(null);
  }, []);

  const setThemeFromUserProfile = useCallback((pref: ThemePreference | undefined) => {
    if (!pref) {
      setTheme(DEFAULT_THEME_PREFERENCE);
      return;
    }
    const merged: ThemePreference = {
      preset: pref.preset || DEFAULT_THEME_PREFERENCE.preset,
      mode: pref.mode === 'dark' ? 'dark' : 'light',
      primaryColor: pref.primaryColor || DEFAULT_THEME_PREFERENCE.primaryColor,
      sidebarColor: pref.sidebarColor || DEFAULT_THEME_PREFERENCE.sidebarColor,
      backgroundColor: pref.backgroundColor || DEFAULT_THEME_PREFERENCE.backgroundColor,
      fontFamily: pref.fontFamily || DEFAULT_THEME_PREFERENCE.fontFamily,
    };
    setTheme(merged);
  }, []);

  const previewTheme = useCallback((next: ThemePreference) => {
    setTheme(next);
  }, []);

  const saveThemePreference = useCallback(
    async (pref: ThemePreference): Promise<boolean> => {
      setTheme(pref);
      setThemeError(null);
      setThemeSuccess(null);

      if (!activeUserId) {
        return true;
      }

      setSavingTheme(true);
      const userPath = `users/${activeUserId}`;
      try {
        await updateDoc(doc(db, 'users', activeUserId), {
          themePreference: pref,
          updatedAt: serverTimestamp(),
        });

        if (activeUsername) {
          try {
            await logAuditEvent({
              userId: activeUserId,
              username: activeUsername,
              action: 'THEME_PREFERENCE_UPDATED',
              module: 'Theme System',
              details: `Preset: ${pref.preset}, Mode: ${pref.mode}`,
            });
          } catch {
            // Audit log failure should not reverse confirmed theme preference save
          }
        }

        setThemeSuccess('Theme preference saved to your profile.');
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, userPath);
        } catch (wrapped) {
          setThemeError(
            formatReadableFirestoreError(wrapped, 'Failed to save theme preference in Firestore.'),
          );
        }
        return false;
      } finally {
        setSavingTheme(false);
      }
    },
    [activeUserId, activeUsername],
  );

  const selectPreset = useCallback(
    async (
      presetId: Exclude<ThemePresetId, 'custom'>,
      persist = true,
    ): Promise<boolean> => {
      const next = buildThemeFromPreset(presetId);
      if (!persist) {
        setTheme(next);
        return true;
      }
      return saveThemePreference(next);
    },
    [saveThemePreference],
  );

  const toggleMode = useCallback(
    async (persist = true): Promise<boolean> => {
      const nextMode: ThemeMode = theme.mode === 'dark' ? 'light' : 'dark';
      const next: ThemePreference =
        theme.preset === 'custom'
          ? {
              ...theme,
              mode: nextMode,
              backgroundColor: nextMode === 'dark' ? '#0B1120' : '#F8FAFC',
            }
          : buildThemeFromPreset(theme.preset, nextMode);

      if (!persist) {
        setTheme(next);
        return true;
      }
      return saveThemePreference(next);
    },
    [saveThemePreference, theme],
  );

  return (
    <ThemeContext.Provider
      value={{
        theme,
        savingTheme,
        themeError,
        themeSuccess,
        clearThemeFeedback,
        setThemeFromUserProfile,
        previewTheme,
        selectPreset,
        toggleMode,
        saveThemePreference,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
