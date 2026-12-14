import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarClock,
  Download,
  ExternalLink,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Palette,
  Search,
  Stethoscope,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { useTheme } from '../../context/ThemeContext';
import type {
  AppointmentRecord,
  DoctorRecord,
  HospitalModule,
  HospitalNotice,
  PatientRecord,
} from '../../types/hospital';
import { fetchAppointments } from '../../utils/appointmentsService';
import { fetchDoctors } from '../../utils/doctorsService';
import { downloadDataUrl, formatIsoDateToDDMMYYYY, isNoticeNew, sanitizeExternalUrl } from '../../utils/mediaHelpers';
import { fetchPublicNotices } from '../../utils/noticesService';
import { fetchPatients } from '../../utils/patientsService';
import { getDashboardPermissionsForRole } from '../../utils/rbac';
import { LanguageSelector } from '../i18n/LanguageSelector';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { getModuleIcon } from './ModuleIcons';

interface TopBarProps {
  activeModule: HospitalModule;
  accessibleModules: HospitalModule[];
  onNavigateModule: (moduleId: string) => void;
  onOpenMobileMenu: () => void;
  onOpenThemeDrawer: () => void;
  onOpenChangePassword: () => void;
}

function getInitials(fullName: string | undefined, username: string | undefined): string {
  const source = (fullName || username || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const TopBar: React.FC<TopBarProps> = ({
  activeModule,
  accessibleModules,
  onNavigateModule,
  onOpenMobileMenu,
  onOpenThemeDrawer,
  onOpenChangePassword,
}) => {
  const { profile, logout } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();
  const { theme, toggleMode, savingTheme } = useTheme();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notices, setNotices] = useState<HospitalNotice[]>([]);
  const [loadingNotices, setLoadingNotices] = useState(false);

  const [patientsCache, setPatientsCache] = useState<PatientRecord[]>([]);
  const [doctorsCache, setDoctorsCache] = useState<DoctorRecord[]>([]);
  const [appointmentsCache, setAppointmentsCache] = useState<AppointmentRecord[]>([]);
  const [loadingSearchData, setLoadingSearchData] = useState(false);
  const loadedUidRef = useRef<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoadingNotices(true);
    fetchPublicNotices(20)
      .then((items) => {
        if (active) setNotices(items);
      })
      .catch(() => {
        // Silently degrade if transient offline
      })
      .finally(() => {
        if (active) setLoadingNotices(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadedUidRef.current = null;
    setPatientsCache([]);
    setDoctorsCache([]);
    setAppointmentsCache([]);
  }, [profile?.uid]);

  const ensureSearchDataLoaded = useCallback(async () => {
    if (!profile) return;
    if (loadedUidRef.current === profile.uid) return;
    loadedUidRef.current = profile.uid;
    setLoadingSearchData(true);

    const perms = getDashboardPermissionsForRole(profile.role);
    const actor = { uid: profile.uid, username: profile.username, role: profile.role };

    try {
      const tasks: Promise<void>[] = [];
      if (perms.canReadPatients) {
        tasks.push(
          fetchPatients(120)
            .then((rows) => setPatientsCache(rows))
            .catch(() => {}),
        );
      }
      if (perms.canReadDoctors) {
        tasks.push(
          fetchDoctors(100)
            .then((rows) => setDoctorsCache(rows))
            .catch(() => {}),
        );
      }
      if (perms.canReadAppointments) {
        tasks.push(
          fetchAppointments(actor, 120)
            .then((rows) => setAppointmentsCache(rows))
            .catch(() => {}),
        );
      }
      await Promise.all(tasks);
    } finally {
      setLoadingSearchData(false);
    }
  }, [profile]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchFocused(false);
      }
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const getModuleTitle = (mod: HospitalModule) =>
    dict.modules[mod.id as keyof typeof dict.modules] ?? mod.label;

  const newNoticesCount = useMemo(
    () => notices.filter((n) => isNoticeNew(n.publishedIsoDate)).length,
    [notices],
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        patients: [] as PatientRecord[],
        doctors: [] as DoctorRecord[],
        appointments: [] as AppointmentRecord[],
        modules: [] as HospitalModule[],
        notices: [] as HospitalNotice[],
      };
    }

    const matchedPatients = patientsCache
      .filter(
        (p) =>
          p.fullName.toLowerCase().includes(q) ||
          p.uhid.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q),
      )
      .slice(0, 5);

    const matchedDoctors = doctorsCache
      .filter(
        (d) =>
          d.fullName.toLowerCase().includes(q) ||
          d.department.toLowerCase().includes(q) ||
          d.specialization.toLowerCase().includes(q),
      )
      .slice(0, 5);

    const matchedAppointments = appointmentsCache
      .filter(
        (a) =>
          a.patientName.toLowerCase().includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.appointmentNumber.toLowerCase().includes(q) ||
          a.doctorDepartment.toLowerCase().includes(q),
      )
      .slice(0, 5);

    const matchedModules = accessibleModules
      .filter((m) => {
        const translated = getModuleTitle(m).toLowerCase();
        return (
          translated.includes(q) ||
          m.label.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);

    const matchedNotices = notices
      .filter((n) => n.title.toLowerCase().includes(q))
      .slice(0, 4);

    return {
      patients: matchedPatients,
      doctors: matchedDoctors,
      appointments: matchedAppointments,
      modules: matchedModules,
      notices: matchedNotices,
    };
  }, [
    accessibleModules,
    appointmentsCache,
    dict.modules,
    doctorsCache,
    notices,
    patientsCache,
    searchQuery,
  ]);

  const openNotice = (notice: HospitalNotice) => {
    if (notice.fileDataUrl?.startsWith('data:')) {
      downloadDataUrl(notice.fileDataUrl, notice.fileName || `${notice.title}.pdf`);
      return;
    }
    const safe = notice.linkUrl ? sanitizeExternalUrl(notice.linkUrl) : null;
    if (safe) {
      const link = document.createElement('a');
      link.href = safe;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const ActiveIcon = getModuleIcon(activeModule.id);
  const initials = getInitials(profile?.fullName, profile?.username);

  const hasAnySearchResults =
    searchResults.patients.length > 0 ||
    searchResults.doctors.length > 0 ||
    searchResults.appointments.length > 0 ||
    searchResults.modules.length > 0 ||
    searchResults.notices.length > 0;

  return (
    <header
      data-testid="floating-topbar"
      className="sticky top-3 z-30 mx-3 sm:mx-4 lg:mx-5 mt-3 rounded-[20px] border glass-panel transition-all duration-200"
    >
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5">
        {/* Left: Mobile drawer button + Hospital/Module breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={onOpenMobileMenu}
            className="lg:hidden inline-flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 p-2 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shrink-0 soft-btn"
          >
            <Menu className="w-4 h-4" />
          </button>

          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              {branding.hospitalName}
            </p>
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              <ActiveIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">{getModuleTitle(activeModule)}</span>
            </div>
          </div>
        </div>

        {/* Center: Global Search Box */}
        <div
          ref={searchContainerRef}
          className="hidden md:block relative flex-1 max-w-md mx-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="topbar-global-search"
              aria-label={dict.common.search}
              placeholder={dict.topbar.searchPlaceholder}
              value={searchQuery}
              onFocus={() => {
                setSearchFocused(true);
                void ensureSearchDataLoaded();
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
                void ensureSearchDataLoaded();
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 ps-10 pe-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white dark:focus:bg-slate-900 transition shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={dict.common.close}
                onClick={() => setSearchQuery('')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchFocused && searchQuery.trim().length > 0 && (
            <div className="absolute top-full mt-2 w-full rounded-[20px] border glass-panel z-40 overflow-hidden max-h-96 overflow-y-auto">
              {loadingSearchData && !hasAnySearchResults ? (
                <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                  {dict.common.loading}
                </p>
              ) : !hasAnySearchResults ? (
                <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                  {dict.topbar.searchNoResults}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResults.patients.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Patients
                      </p>
                      {searchResults.patients.map((pat) => (
                        <button
                          key={pat.id}
                          type="button"
                          onClick={() => {
                            onNavigateModule('patients');
                            setSearchFocused(false);
                            setSearchQuery('');
                          }}
                          className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {pat.fullName}
                            </span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {pat.uhid}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.doctors.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Doctors
                      </p>
                      {searchResults.doctors.map((docItem) => (
                        <button
                          key={docItem.id}
                          type="button"
                          onClick={() => {
                            onNavigateModule('doctors');
                            setSearchFocused(false);
                            setSearchQuery('');
                          }}
                          className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Stethoscope className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {docItem.fullName}
                            </span>
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                            {docItem.department}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.appointments.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Appointments
                      </p>
                      {searchResults.appointments.map((appt) => (
                        <button
                          key={appt.id}
                          type="button"
                          onClick={() => {
                            onNavigateModule('appointments');
                            setSearchFocused(false);
                            setSearchQuery('');
                          }}
                          className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <CalendarClock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {appt.patientName} &middot; {appt.doctorName}
                            </span>
                          </span>
                          <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                            {formatIsoDateToDDMMYYYY(appt.appointmentIsoDate)} {appt.timeSlot}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.modules.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {dict.topbar.searchModulesHeading}
                      </p>
                      {searchResults.modules.map((mod) => {
                        const ModIcon = getModuleIcon(mod.id);
                        return (
                          <button
                            key={mod.id}
                            type="button"
                            onClick={() => {
                              onNavigateModule(mod.id);
                              setSearchFocused(false);
                              setSearchQuery('');
                            }}
                            className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <ModIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {getModuleTitle(mod)}
                              </span>
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {mod.group}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {searchResults.notices.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {dict.topbar.searchNoticesHeading}
                      </p>
                      {searchResults.notices.map((notice) => (
                        <button
                          key={notice.id}
                          type="button"
                          onClick={() => {
                            openNotice(notice);
                            setSearchFocused(false);
                          }}
                          className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition flex items-center justify-between gap-2"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Bell className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
                              {notice.title}
                            </span>
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {formatIsoDateToDDMMYYYY(notice.publishedIsoDate)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Notifications + Language + Theme + Password + User Avatar + Sign Out */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <LanguageSelector compact testId="topbar-language-selector" />

          {/* Notification Bell */}
          <div ref={notifContainerRef} className="relative">
            <button
              type="button"
              data-testid="topbar-notifications-bell"
              aria-label={dict.topbar.notificationsTitle}
              title={dict.topbar.notificationsTitle}
              onClick={() => setNotificationsOpen((prev) => !prev)}
              className="relative inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0 soft-btn"
            >
              <Bell className="w-4 h-4" />
              {newNoticesCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums shadow-xs">
                  {newNoticesCount > 9 ? '9+' : newNoticesCount}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute end-0 mt-2 w-80 max-w-[90vw] rounded-[20px] border glass-panel z-40 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {dict.topbar.notificationsTitle}
                  </span>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {notices.length}
                  </span>
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {loadingNotices ? (
                    <div className="p-4 text-xs text-slate-500 text-center">
                      {dict.common.loading}
                    </div>
                  ) : notices.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500 dark:text-slate-400 text-center">
                      {dict.topbar.notificationsEmpty}
                    </div>
                  ) : (
                    notices.slice(0, 8).map((n) => {
                      const hasFile = Boolean(n.fileDataUrl?.startsWith('data:'));
                      const safe = n.linkUrl ? sanitizeExternalUrl(n.linkUrl) : null;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => openNotice(n)}
                          className="w-full text-start px-4 py-2.5 hover:bg-blue-50/70 dark:hover:bg-slate-800 transition flex items-start justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                                {n.title}
                              </span>
                              {isNoticeNew(n.publishedIsoDate) && (
                                <span className="rounded bg-rose-600 px-1 py-0.5 text-[9px] font-bold text-white uppercase shrink-0">
                                  {dict.publicHome.newBadge}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                              {formatIsoDateToDDMMYYYY(n.publishedIsoDate)}
                            </p>
                          </div>
                          {hasFile ? (
                            <Download className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400 shrink-0 mt-0.5" />
                          ) : safe ? (
                            <ExternalLink className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400 shrink-0 mt-0.5" />
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <PWAInstallButton />

          <button
            type="button"
            disabled={savingTheme}
            aria-label={theme.mode === 'dark' ? dict.topbar.lightMode : dict.topbar.darkMode}
            title={theme.mode === 'dark' ? dict.topbar.lightMode : dict.topbar.darkMode}
            onClick={() => void toggleMode(true)}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0 soft-btn"
          >
            {theme.mode === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            aria-label={dict.topbar.themeButton}
            title={dict.topbar.themeButton}
            onClick={onOpenThemeDrawer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0 soft-btn"
          >
            <Palette className="w-4 h-4" />
            <span className="hidden sm:inline">{dict.topbar.themeButton}</span>
          </button>

          <button
            type="button"
            aria-label={dict.topbar.changePasswordTitle}
            title={dict.topbar.changePasswordTitle}
            onClick={onOpenChangePassword}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0 soft-btn"
          >
            <KeyRound className="w-4 h-4" />
          </button>

          {/* User Avatar + Name & Role */}
          <div
            data-testid="topbar-user-avatar"
            title={`${profile?.fullName ?? ''} (${profile?.role ?? ''})`}
            className="flex items-center gap-2 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 px-2 py-1 shrink-0"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center icon-tile-3d shrink-0">
              {initials}
            </div>
            <div className="hidden xl:flex flex-col text-start pe-1">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight whitespace-nowrap">
                {profile?.fullName}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight whitespace-nowrap">
                {profile?.role}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap shrink-0 soft-btn"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">{dict.auth.signOut}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
