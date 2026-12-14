import type { ThemeMode, ThemePreference, ThemePresetId } from '../types/hospital';

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  description: string;
  defaultMode: ThemeMode;
  primaryColor: string;
  primaryColorDark?: string;
  accentColor: string;
  sidebarColor: string;
  sidebarColorDark?: string;
  backgroundColorLight: string;
  backgroundColorDark: string;
  fontFamily: string;
}

export const THEME_FONT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Inter (Medical Standard)', value: "'Inter', 'Noto Sans', system-ui, sans-serif" },
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { label: 'Manrope', value: "'Manrope', system-ui, sans-serif" },
  { label: 'DM Sans', value: "'DM Sans', system-ui, sans-serif" },
  { label: 'Outfit', value: "'Outfit', system-ui, sans-serif" },
  { label: 'Public Sans', value: "'Public Sans', system-ui, sans-serif" },
];

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'navy-gold',
    name: 'Navy Blue + White + Gold',
    description: 'Executive clinical navy with crisp white surfaces and warm gold accents.',
    defaultMode: 'light',
    primaryColor: '#0B1F3A',
    accentColor: '#C9A227',
    sidebarColor: '#0B1F3A',
    backgroundColorLight: '#EEF3F9',
    backgroundColorDark: '#091324',
    fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
  },
  {
    id: 'royal-blue',
    name: 'Royal Blue',
    description: 'High-clarity medical cobalt blue paired with cool neutral slates.',
    defaultMode: 'light',
    primaryColor: '#1D4ED8',
    accentColor: '#3B82F6',
    sidebarColor: '#172554',
    backgroundColorLight: '#EDF2F9',
    backgroundColorDark: '#0B1120',
    fontFamily: "'Manrope', system-ui, sans-serif",
  },
  {
    id: 'premium-dark',
    name: 'Premium Dark',
    description: 'Low-glare obsidian workspace designed for night shifts and ICU consoles.',
    defaultMode: 'dark',
    primaryColor: '#38BDF8',
    accentColor: '#F59E0B',
    sidebarColor: '#090D16',
    backgroundColorLight: '#EFF3F9',
    backgroundColorDark: '#0F172A',
    fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
  },
  {
    id: 'modern-light',
    name: 'Modern Light',
    description: 'Minimalist snow-white canvas with refined slate typography.',
    defaultMode: 'light',
    primaryColor: '#0F172A',
    accentColor: '#0284C7',
    sidebarColor: '#FFFFFF',
    sidebarColorDark: '#111827',
    backgroundColorLight: '#F1F5FA',
    backgroundColorDark: '#0F172A',
    fontFamily: "'DM Sans', system-ui, sans-serif",
  },
  {
    id: 'classic',
    name: 'Classic',
    description: 'Traditional institutional charcoal and deep crimson-slate authority.',
    defaultMode: 'light',
    primaryColor: '#334155',
    accentColor: '#B45309',
    sidebarColor: '#1E293B',
    backgroundColorLight: '#EFF1F5',
    backgroundColorDark: '#111827',
    fontFamily: "'Public Sans', system-ui, sans-serif",
  },
  {
    id: 'emerald-healthcare',
    name: 'Emerald Healthcare',
    description: 'Clinical surgical emerald and calm botanical neutral surfaces.',
    defaultMode: 'light',
    primaryColor: '#047857',
    accentColor: '#0D9488',
    sidebarColor: '#064E3B',
    backgroundColorLight: '#ECF7F2',
    backgroundColorDark: '#071B16',
    fontFamily: "'Outfit', system-ui, sans-serif",
  },
  {
    id: 'soft-blue',
    name: 'Soft Blue',
    description: 'Neumorphic pastel sky canvas with frosted floating depth (Light & Dark).',
    defaultMode: 'light',
    primaryColor: '#2563EB',
    primaryColorDark: '#2563EB',
    accentColor: '#38BDF8',
    sidebarColor: '#ECF3FC',
    sidebarColorDark: '#121F36',
    backgroundColorLight: '#E7F0FA',
    backgroundColorDark: '#0C1425',
    fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
  },
  {
    id: 'soft-mint',
    name: 'Soft Mint',
    description: 'Calm botanical pastel mint Soft 3D workspace (Light & Dark).',
    defaultMode: 'light',
    primaryColor: '#047857',
    primaryColorDark: '#047857',
    accentColor: '#14B8A6',
    sidebarColor: '#EAF7F2',
    sidebarColorDark: '#0E241E',
    backgroundColorLight: '#E6F4EE',
    backgroundColorDark: '#081915',
    fontFamily: "'Outfit', system-ui, sans-serif",
  },
];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = {
  preset: 'navy-gold',
  mode: 'light',
  primaryColor: '#0B1F3A',
  sidebarColor: '#0B1F3A',
  backgroundColor: '#EEF3F9',
  fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
};

export function buildThemeFromPreset(
  presetId: Exclude<ThemePresetId, 'custom'>,
  overrideMode?: ThemeMode,
): ThemePreference {
  const found = THEME_PRESETS.find((p) => p.id === presetId) ?? THEME_PRESETS[0];
  const mode = overrideMode ?? found.defaultMode;
  return {
    preset: found.id,
    mode,
    primaryColor:
      mode === 'dark' && found.primaryColorDark ? found.primaryColorDark : found.primaryColor,
    sidebarColor:
      mode === 'dark' && found.sidebarColorDark ? found.sidebarColorDark : found.sidebarColor,
    backgroundColor: mode === 'dark' ? found.backgroundColorDark : found.backgroundColorLight,
    fontFamily: found.fontFamily,
  };
}

export function isLightHexColor(hex: string): boolean {
  const normalized = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return false;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

export function applyThemeToDocument(pref: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (pref.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const presetDef = THEME_PRESETS.find((p) => p.id === pref.preset);
  const accentColor = presetDef?.accentColor ?? '#C9A227';
  const sidebarIsLight = isLightHexColor(pref.sidebarColor);
  const primaryIsLight = isLightHexColor(pref.primaryColor);

  root.style.setProperty('--theme-primary', pref.primaryColor);
  root.style.setProperty('--theme-primary-text', primaryIsLight ? '#0F172A' : '#FFFFFF');
  root.style.setProperty('--theme-accent', accentColor);
  root.style.setProperty('--theme-sidebar', pref.sidebarColor);
  root.style.setProperty('--theme-sidebar-text', sidebarIsLight ? '#0F172A' : '#F8FAFC');
  root.style.setProperty(
    '--theme-sidebar-muted',
    sidebarIsLight ? '#475569' : 'rgba(248, 250, 252, 0.72)',
  );
  root.style.setProperty(
    '--theme-sidebar-border',
    sidebarIsLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.12)',
  );
  root.style.setProperty(
    '--theme-sidebar-hover',
    sidebarIsLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.10)',
  );
  root.style.setProperty('--theme-bg', pref.backgroundColor);
  root.style.setProperty('--theme-font', pref.fontFamily);
}
