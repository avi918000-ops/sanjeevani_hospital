import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Home,
  Info,
  LogIn,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Phone,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import defaultHospitalHero from '../../assets/images/hospital_building_hero_1797124257154.jpg';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import type { HospitalNotice } from '../../types/hospital';
import {
  downloadDataUrl,
  formatIsoDateToDDMMYYYY,
  isNoticeNew,
  sanitizeExternalUrl,
} from '../../utils/mediaHelpers';
import { fetchPublicNotices } from '../../utils/noticesService';
import { LanguageSelector } from '../i18n/LanguageSelector';
import { HospitalLogo } from '../layout/HospitalLogo';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { SocialIconSvg } from './SocialIconSvg';

interface PublicHomePageProps {
  onOpenLogin: () => void;
}

export const PublicHomePage: React.FC<PublicHomePageProps> = ({
  onOpenLogin,
}) => {
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [notices, setNotices] = useState<HospitalNotice[]>([]);
  const [loadingNotices, setLoadingNotices] = useState(true);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [resultsPage, setResultsPage] = useState(1);
  const [importantPage, setImportantPage] = useState(1);
  const noticesPerPage = 6;

  const loadNotices = useCallback(async () => {
    setLoadingNotices(true);
    setNoticesError(null);
    try {
      const items = await fetchPublicNotices(60);
      setNotices(items);
    } catch (err) {
      setNoticesError(
        formatReadableFirestoreError(err, 'Unable to load public hospital notices.'),
      );
    } finally {
      setLoadingNotices(false);
    }
  }, []);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const resultsNotices = useMemo(
    () => notices.filter((n) => n.category === 'results_announcements'),
    [notices],
  );
  const importantNotices = useMemo(
    () => notices.filter((n) => n.category === 'important_notices'),
    [notices],
  );

  const totalResultsPages = Math.max(
    1,
    Math.ceil(resultsNotices.length / noticesPerPage),
  );
  const totalImportantPages = Math.max(
    1,
    Math.ceil(importantNotices.length / noticesPerPage),
  );

  const pagedResults = useMemo(() => {
    const safePage = Math.min(resultsPage, totalResultsPages);
    const start = (safePage - 1) * noticesPerPage;
    return resultsNotices.slice(start, start + noticesPerPage);
  }, [resultsNotices, resultsPage, totalResultsPages]);

  const pagedImportant = useMemo(() => {
    const safePage = Math.min(importantPage, totalImportantPages);
    const start = (safePage - 1) * noticesPerPage;
    return importantNotices.slice(start, start + noticesPerPage);
  }, [importantNotices, importantPage, totalImportantPages]);

  const marqueeNotices = useMemo(() => notices.slice(0, 10), [notices]);

  const activeSocialLinks = useMemo(
    () =>
      branding.socialLinks
        .map((item) => ({
          ...item,
          safeUrl: sanitizeExternalUrl(item.url),
        }))
        .filter((item) => item.safeUrl !== null),
    [branding.socialLinks],
  );

  const handleNoticeClick = (notice: HospitalNotice) => {
    if (notice.fileDataUrl && notice.fileDataUrl.startsWith('data:')) {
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

  const scrollToSection = (sectionId: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const heroImageSrc = branding.bannerDataUrl || defaultHospitalHero;

  const renderNoticeCard = (notice: HospitalNotice) => {
    const hasFile = Boolean(notice.fileDataUrl && notice.fileDataUrl.startsWith('data:'));
    const safeLink = notice.linkUrl ? sanitizeExternalUrl(notice.linkUrl) : null;
    const clickable = hasFile || Boolean(safeLink);
    const showNew = isNoticeNew(notice.publishedIsoDate);

    return (
      <article
        key={notice.id}
        className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs hover:shadow-md hover:border-blue-300 dark:hover:border-blue-700 transition-all"
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
              hasFile
                ? 'bg-blue-50 text-[#0B4A8B] dark:bg-blue-950/60 dark:text-blue-300'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
            }`}
          >
            {hasFile ? (
              <Download className="w-4 h-4" />
            ) : (
              <Bell className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {clickable ? (
                <button
                  type="button"
                  onClick={() => handleNoticeClick(notice)}
                  className="text-start text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-[#0B4A8B] dark:hover:text-blue-300 transition inline-flex items-start gap-1.5"
                >
                  <span>{notice.title}</span>
                  {!hasFile && safeLink && (
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" />
                  )}
                </button>
              ) : (
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {notice.title}
                </h4>
              )}

              {showNew && (
                <span className="inline-flex items-center rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase shrink-0">
                  {dict.publicHome.newBadge}
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                {dict.publicHome.publishedOn}: {formatIsoDateToDDMMYYYY(notice.publishedIsoDate)}
              </span>

              {hasFile && (
                <button
                  type="button"
                  onClick={() => handleNoticeClick(notice)}
                  className="inline-flex items-center gap-1 font-medium text-[#0B4A8B] dark:text-blue-400 hover:underline"
                >
                  <Download className="w-3 h-3" />
                  {notice.fileName || dict.common.download}
                </button>
              )}

              {!hasFile && safeLink && (
                <button
                  type="button"
                  onClick={() => handleNoticeClick(notice)}
                  className="inline-flex items-center gap-1 font-medium text-[#0B4A8B] dark:text-blue-400 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  {dict.common.openLink}
                </button>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div id="public-top" className="min-h-screen flex flex-col bg-[#F4F7FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* a) Top scrolling notice bar (marquee) */}
      <div
        className="bg-[#071931] text-white border-b border-white/10"
        data-testid="public-marquee-bar"
      >
        <div className="max-w-7xl mx-auto flex items-center gap-3 px-4 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 text-[#0B1F3A] px-2.5 py-0.5 font-bold uppercase tracking-wide shrink-0">
            <Megaphone className="w-3.5 h-3.5" />
            {dict.publicHome.marqueeLabel}
          </span>

          <div className="notice-marquee flex-1 overflow-hidden whitespace-nowrap">
            {marqueeNotices.length === 0 ? (
              <p className="truncate text-slate-200">
                {dict.publicHome.noMarqueeNotices}
              </p>
            ) : (
              <div className="notice-marquee-track gap-8">
                {[0, 1].map((dupIdx) => (
                  <div key={dupIdx} className="inline-flex items-center gap-8 pe-8">
                    {marqueeNotices.map((item) => {
                      const hasTarget =
                        Boolean(item.fileDataUrl?.startsWith('data:')) ||
                        Boolean(item.linkUrl && sanitizeExternalUrl(item.linkUrl));
                      return (
                        <button
                          key={`${dupIdx}-${item.id}`}
                          type="button"
                          onClick={() =>
                            hasTarget
                              ? handleNoticeClick(item)
                              : scrollToSection('notices-section')
                          }
                          className="inline-flex items-center gap-2 text-slate-100 hover:text-amber-300 transition cursor-pointer"
                        >
                          <Bell className="w-3 h-3 text-amber-300 shrink-0" />
                          {isNoticeNew(item.publishedIsoDate) && (
                            <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                              {dict.publicHome.newBadge}
                            </span>
                          )}
                          <span className="font-medium">{item.title}</span>
                          <span className="text-slate-400 tabular-nums">
                            ({formatIsoDateToDDMMYYYY(item.publishedIsoDate)})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* b) Header: logo + hospital name on left; Language + About + Login buttons on right */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <HospitalLogo size="md" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold tracking-tight text-[#0B1F3A] dark:text-white leading-tight line-clamp-2 sm:truncate">
                {branding.hospitalName}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-1 sm:truncate">
                {branding.tagline}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 max-w-full min-w-0 flex-wrap">
            <LanguageSelector compact testId="public-language-selector" />

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => scrollToSection('about-section')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition whitespace-nowrap"
            >
              <Info className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
              {dict.publicHome.aboutButton}
            </button>

            <button
              type="button"
              data-testid="public-login-button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {dict.publicHome.loginButton}
            </button>
          </div>
        </div>
      </header>

      {/* c) Dark blue navigation bar */}
      <nav
        aria-label="Primary hospital navigation"
        className="bg-[#0B2A53] text-white shadow-sm sticky top-0 z-20"
        data-testid="public-navbar"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between">
          <div className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollToSection('public-top')}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white/10 transition whitespace-nowrap"
            >
              <Home className="w-3.5 h-3.5 shrink-0" />
              {dict.publicHome.navHome}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('about-section')}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white/10 transition whitespace-nowrap"
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              {dict.publicHome.navAbout}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('notices-section')}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white/10 transition whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              {dict.publicHome.navResults}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('notices-section')}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white/10 transition whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              {dict.publicHome.navNotices}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('public-footer')}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-semibold hover:bg-white/10 transition whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              {dict.publicHome.navContact}
            </button>
          </div>

          <div className="flex md:hidden items-center justify-between w-full py-2">
            <span className="text-xs font-semibold tracking-wide text-blue-100 truncate">
              {branding.hospitalName}
            </span>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className="p-1.5 rounded-lg hover:bg-white/10"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenLogin}
            className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 my-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
            {dict.publicHome.navLogin}
          </button>
        </div>

        {mobileNavOpen && (
          <div className="md:hidden border-t border-white/10 px-4 py-2 space-y-1 bg-[#082246]">
            <button
              type="button"
              onClick={() => scrollToSection('public-top')}
              className="flex items-center gap-2 w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-white/10"
            >
              <Home className="w-4 h-4 shrink-0" />
              {dict.publicHome.navHome}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('about-section')}
              className="flex items-center gap-2 w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-white/10"
            >
              <Info className="w-4 h-4 shrink-0" />
              {dict.publicHome.navAbout}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('notices-section')}
              className="flex items-center gap-2 w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-white/10"
            >
              <FileText className="w-4 h-4 shrink-0" />
              {dict.publicHome.navResults}
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('public-footer')}
              className="flex items-center gap-2 w-full text-start px-3 py-2 rounded-lg text-sm font-medium hover:bg-white/10"
            >
              <Phone className="w-4 h-4 shrink-0" />
              {dict.publicHome.navContact}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onOpenLogin();
              }}
              className="flex items-center gap-2 w-full text-start px-3 py-2 rounded-lg text-sm font-semibold text-amber-300 hover:bg-white/10"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {dict.publicHome.navLogin}
            </button>
          </div>
        )}
      </nav>

      {/* d) Hero banner: faded hospital photo background, watermark logo, big title */}
      <section
        className="relative overflow-hidden bg-gradient-to-br from-[#071D3B] via-[#0B3A75] to-[#0E569E] text-white"
        data-testid="public-hero-banner"
      >
        <img
          src={heroImageSrc}
          alt={branding.hospitalName}
          className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#071D3B]/90 via-[#0B2E5E]/65 to-[#0B2E5E]/75"
        />

        {/* Watermark Logo */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
        >
          <HospitalLogo size="xl" variant="watermark" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center flex flex-col items-center">
          <span className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 backdrop-blur-xs px-3.5 py-1.5 text-xs font-semibold tracking-wide text-blue-100">
            <Building2 className="w-3.5 h-3.5 text-amber-300" />
            {dict.publicHome.heroEyebrow}
          </span>

          <h2 className="mt-5 max-w-4xl text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white drop-shadow-xs leading-tight">
            {branding.hospitalName}
          </h2>

          <p className="mt-4 max-w-2xl text-sm sm:text-lg text-blue-100/95 leading-relaxed">
            {branding.tagline}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => scrollToSection('notices-section')}
              className="inline-flex items-center gap-2 rounded-lg bg-white text-[#0B1F3A] hover:bg-blue-50 px-5 py-2.5 text-sm font-bold shadow-md transition active:scale-[0.98]"
            >
              <Bell className="w-4 h-4 text-[#0B4A8B] shrink-0" />
              {dict.publicHome.heroCtaPrimary}
            </button>
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 rounded-lg border border-white/40 bg-white/10 hover:bg-white/20 backdrop-blur-xs px-5 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98]"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              {dict.publicHome.heroCtaSecondary}
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Two-column Public Notices Section */}
        <section id="notices-section" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#0B1F3A] dark:text-white">
                {dict.publicHome.noticesHeading}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {dict.publicHome.noticesSubheading}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadNotices()}
              disabled={loadingNotices}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${loadingNotices ? 'animate-spin' : ''}`} />
              {dict.common.refresh}
            </button>
          </div>

          {noticesError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{noticesError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadNotices()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                {dict.common.retry}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Column 1: Results & Announcements */}
            <div
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col"
              data-testid="results-announcements-column"
            >
              <div className="bg-gradient-to-r from-[#0B4A8B] to-[#1360AE] px-5 py-3.5 text-white flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">
                  {dict.publicHome.resultsColumnTitle}
                </h3>
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-xs font-semibold tabular-nums">
                  {resultsNotices.length}
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-3 flex-1 bg-slate-50/50 dark:bg-slate-950/30">
                {loadingNotices ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-20 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse"
                    />
                  ))
                ) : pagedResults.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    {dict.publicHome.noResultsNotices}
                  </div>
                ) : (
                  pagedResults.map(renderNoticeCard)
                )}
              </div>

              {resultsNotices.length > noticesPerPage && (
                <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="tabular-nums">
                    {dict.common.page} {resultsPage} {dict.common.of} {totalResultsPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={resultsPage <= 1}
                      onClick={() => setResultsPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      {dict.common.prev}
                    </button>
                    <button
                      type="button"
                      disabled={resultsPage >= totalResultsPages}
                      onClick={() => setResultsPage((p) => Math.min(totalResultsPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 disabled:opacity-40"
                    >
                      {dict.common.next}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Column 2: Important Notices */}
            <div
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col"
              data-testid="important-notices-column"
            >
              <div className="bg-gradient-to-r from-[#0B2A53] to-[#0B4A8B] px-5 py-3.5 text-white flex items-center justify-between gap-2">
                <h3 className="text-base font-bold">
                  {dict.publicHome.importantColumnTitle}
                </h3>
                <span className="rounded-md bg-white/15 px-2 py-0.5 text-xs font-semibold tabular-nums">
                  {importantNotices.length}
                </span>
              </div>

              <div className="p-4 sm:p-5 space-y-3 flex-1 bg-slate-50/50 dark:bg-slate-950/30">
                {loadingNotices ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-20 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse"
                    />
                  ))
                ) : pagedImportant.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    {dict.publicHome.noImportantNotices}
                  </div>
                ) : (
                  pagedImportant.map(renderNoticeCard)
                )}
              </div>

              {importantNotices.length > noticesPerPage && (
                <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="tabular-nums">
                    {dict.common.page} {importantPage} {dict.common.of} {totalImportantPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={importantPage <= 1}
                      onClick={() => setImportantPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      {dict.common.prev}
                    </button>
                    <button
                      type="button"
                      disabled={importantPage >= totalImportantPages}
                      onClick={() => setImportantPage((p) => Math.min(totalImportantPages, p + 1))}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 disabled:opacity-40"
                    >
                      {dict.common.next}
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* About Institution Section */}
        <section
          id="about-section"
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-3xl space-y-2.5">
              <h2 className="text-xl font-bold text-[#0B1F3A] dark:text-white">
                {dict.publicHome.aboutSectionTitle}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {branding.aboutText}
              </p>
            </div>

            <div className="rounded-xl border border-blue-100 dark:border-slate-800 bg-blue-50/70 dark:bg-slate-800/60 p-4 text-xs sm:text-sm space-y-2 min-w-[240px]">
              {branding.phone && (
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <Phone className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400 shrink-0" />
                  <span className="tabular-nums">{branding.phone}</span>
                </div>
              )}
              {branding.email && (
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <Mail className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400 shrink-0" />
                  <span className="break-all">{branding.email}</span>
                </div>
              )}
              {branding.gstNumber && (
                <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-blue-200/70 dark:border-slate-700">
                  {dict.publicHome.footerGst}: <span className="font-mono">{branding.gstNumber}</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* f) Footer (dark blue) */}
      <footer
        id="public-footer"
        className="bg-[#0B1F3A] text-slate-200 border-t border-white/10"
        data-testid="public-footer"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
            {/* Block 1: Hospital Logo + Short About */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center gap-3">
                <HospitalLogo size="md" />
                <div>
                  <h3 className="text-base font-bold text-white leading-snug">
                    {branding.hospitalName}
                  </h3>
                  <p className="text-xs text-blue-200">{branding.tagline}</p>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
                {branding.aboutText}
              </p>
            </div>

            {/* Block 2: Quick Links */}
            <div className="lg:col-span-2 space-y-3">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                {dict.publicHome.footerQuickLinks}
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-300">
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection('public-top')}
                    className="inline-flex items-center gap-1.5 hover:text-white hover:underline transition text-start"
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                    {dict.publicHome.navHome}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection('about-section')}
                    className="inline-flex items-center gap-1.5 hover:text-white hover:underline transition text-start"
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                    {dict.publicHome.navAbout}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection('notices-section')}
                    className="inline-flex items-center gap-1.5 hover:text-white hover:underline transition text-start"
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                    {dict.publicHome.resultsColumnTitle}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollToSection('notices-section')}
                    className="inline-flex items-center gap-1.5 hover:text-white hover:underline transition text-start"
                  >
                    <ArrowRight className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                    {dict.publicHome.importantColumnTitle}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center gap-1.5 hover:text-white hover:underline transition font-semibold text-amber-300 text-start"
                  >
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                    {dict.publicHome.loginButton}
                  </button>
                </li>
              </ul>
            </div>

            {/* Block 3: Contact */}
            <div className="lg:col-span-3 space-y-3">
              <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                {dict.publicHome.footerContact}
              </h4>
              <div className="space-y-2.5 text-xs sm:text-sm text-slate-300">
                {branding.address && (
                  <p className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>{branding.address}</span>
                  </p>
                )}
                {branding.phone && (
                  <p className="flex items-center gap-2 tabular-nums">
                    <Phone className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{branding.phone}</span>
                  </p>
                )}
                {branding.email && (
                  <p className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="break-words">{branding.email}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Block 4 & 5: Developer & Designer + Follow us here */}
            <div className="lg:col-span-3 space-y-5">
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                  {dict.publicHome.footerDeveloperTitle}
                </h4>
                <div className="text-xs sm:text-sm text-slate-300 space-y-1">
                  {branding.developerName && (
                    <p className="font-semibold text-white">{branding.developerName}</p>
                  )}
                  {branding.developerEmail && (
                    <p className="break-words text-blue-200">{branding.developerEmail}</p>
                  )}
                  {branding.developerPhone && (
                    <p className="tabular-nums text-slate-300">{branding.developerPhone}</p>
                  )}
                </div>
              </div>

              {activeSocialLinks.length > 0 && (
                <div className="space-y-2.5" data-testid="footer-social-links">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                    {dict.publicHome.footerFollowUs}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeSocialLinks.map((social) => (
                      <a
                        key={social.id}
                        href={social.safeUrl!}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        title={social.label}
                        className="h-9 w-9 rounded-full bg-white/10 hover:bg-amber-400 hover:text-[#0B1F3A] text-white flex items-center justify-center transition-all shadow-xs"
                      >
                        <SocialIconSvg platform={social.platform} className="w-4 h-4" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <span>
              &copy; {new Date().getFullYear()} {branding.hospitalName}. {dict.publicHome.footerRights}
            </span>
            {branding.gstNumber && (
              <span className="font-mono">
                {dict.publicHome.footerGst}: {branding.gstNumber}
              </span>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
