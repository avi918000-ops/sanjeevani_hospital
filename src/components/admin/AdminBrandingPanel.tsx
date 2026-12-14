import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { DEFAULT_BRANDING, DEFAULT_SOCIAL_LINKS } from '../../config/branding';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import type { SocialLinkItem, SocialPlatform } from '../../types/hospital';
import {
  MAX_BANNER_BYTES,
  MAX_LOGO_BYTES,
  resizeImageToDataUrl,
} from '../../utils/mediaHelpers';
import { SOCIAL_PLATFORM_LABELS, SocialIconSvg } from '../public/SocialIconSvg';

const EXTRA_PLATFORMS: SocialPlatform[] = [
  'instagram',
  'facebook',
  'telegram',
  'google',
  'youtube',
  'whatsapp',
  'x',
  'linkedin',
];

export const AdminBrandingPanel: React.FC = () => {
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

  const [hospitalName, setHospitalName] = useState(branding.hospitalName);
  const [appName, setAppName] = useState(branding.appName);
  const [tagline, setTagline] = useState(branding.tagline);
  const [aboutText, setAboutText] = useState(branding.aboutText);
  const [address, setAddress] = useState(branding.address);
  const [phone, setPhone] = useState(branding.phone);
  const [email, setEmail] = useState(branding.email);
  const [gstNumber, setGstNumber] = useState(branding.gstNumber);
  const [logoDataUrl, setLogoDataUrl] = useState(branding.logoDataUrl);
  const [bannerDataUrl, setBannerDataUrl] = useState(branding.bannerDataUrl);
  const [developerName, setDeveloperName] = useState(branding.developerName);
  const [developerEmail, setDeveloperEmail] = useState(branding.developerEmail);
  const [developerPhone, setDeveloperPhone] = useState(branding.developerPhone);
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>(branding.socialLinks);
  const [newPlatform, setNewPlatform] = useState<SocialPlatform>('youtube');
  const [newSocialUrl, setNewSocialUrl] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [processingLogo, setProcessingLogo] = useState(false);
  const [processingBanner, setProcessingBanner] = useState(false);

  useEffect(() => {
    setHospitalName(branding.hospitalName);
    setAppName(branding.appName);
    setTagline(branding.tagline);
    setAboutText(branding.aboutText);
    setAddress(branding.address);
    setPhone(branding.phone);
    setEmail(branding.email);
    setGstNumber(branding.gstNumber);
    setLogoDataUrl(branding.logoDataUrl);
    setBannerDataUrl(branding.bannerDataUrl);
    setDeveloperName(branding.developerName);
    setDeveloperEmail(branding.developerEmail);
    setDeveloperPhone(branding.developerPhone);
    setSocialLinks(branding.socialLinks);
  }, [branding]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    setProcessingLogo(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, {
        maxWidth: 320,
        maxHeight: 320,
        maxBytes: MAX_LOGO_BYTES,
        preserveAlpha: true,
      });
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to process logo image.');
    } finally {
      setProcessingLogo(false);
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);
    setProcessingBanner(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, {
        maxWidth: 1440,
        maxHeight: 810,
        maxBytes: MAX_BANNER_BYTES,
        preserveAlpha: false,
      });
      setBannerDataUrl(dataUrl);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to process banner image.');
    } finally {
      setProcessingBanner(false);
    }
  };

  const handleAddSocialLink = () => {
    const id = `social-${newPlatform}-${Date.now()}`;
    setSocialLinks((prev) => [
      ...prev,
      {
        id,
        platform: newPlatform,
        label: SOCIAL_PLATFORM_LABELS[newPlatform],
        url: newSocialUrl.trim(),
      },
    ]);
    setNewSocialUrl('');
  };

  const moveSocialLink = (index: number, direction: -1 | 1) => {
    setSocialLinks((prev) => {
      const nextIdx = index + direction;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    clearBrandingFeedback();
    setMediaError(null);
    if (hospitalName.trim().length < 2 || appName.trim().length < 2) {
      setMediaError('Hospital name and application title must be at least 2 characters.');
      return;
    }

    await saveBranding(
      {
        hospitalName,
        appName,
        tagline,
        aboutText,
        address,
        phone,
        email,
        gstNumber,
        logoDataUrl,
        bannerDataUrl,
        developerName,
        developerEmail,
        developerPhone,
        socialLinks,
        enabledLanguages: branding.enabledLanguages,
      },
      profile.uid,
      profile.username,
    );
  };

  const handleRestoreDefaults = () => {
    setHospitalName(DEFAULT_BRANDING.hospitalName);
    setAppName(DEFAULT_BRANDING.appName);
    setTagline(DEFAULT_BRANDING.tagline);
    setAboutText(DEFAULT_BRANDING.aboutText);
    setAddress(DEFAULT_BRANDING.address);
    setPhone(DEFAULT_BRANDING.phone);
    setEmail(DEFAULT_BRANDING.email);
    setGstNumber(DEFAULT_BRANDING.gstNumber);
    setLogoDataUrl('');
    setBannerDataUrl('');
    setDeveloperName(DEFAULT_BRANDING.developerName);
    setDeveloperEmail(DEFAULT_BRANDING.developerEmail);
    setDeveloperPhone(DEFAULT_BRANDING.developerPhone);
    setSocialLinks([...DEFAULT_SOCIAL_LINKS]);
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-6"
      data-testid="admin-branding-form"
    >
      {(brandingError || mediaError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{mediaError || brandingError}</span>
        </div>
      )}

      {brandingSuccess && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{brandingSuccess}</span>
        </div>
      )}

      {/* Section 1: Hospital Identity & Contact */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Hospital Identity &amp; Contact Information
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Updates the hospital name, logo, hero banner, and contact details across the public home portal, login screen, header, and footer.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="branding-hospital-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Hospital Name
            </label>
            <input
              id="branding-hospital-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="branding-app-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Application Title
            </label>
            <input
              id="branding-app-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="branding-tagline"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Tagline / Subtitle
            </label>
            <input
              id="branding-tagline"
              type="text"
              maxLength={160}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="branding-about"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              About Hospital (shown on Home About section &amp; Footer)
            </label>
            <textarea
              id="branding-about"
              rows={3}
              maxLength={1200}
              value={aboutText}
              onChange={(e) => setAboutText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="branding-address"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Hospital Address
            </label>
            <input
              id="branding-address"
              type="text"
              maxLength={300}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="branding-phone"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Phone Number
            </label>
            <input
              id="branding-phone"
              type="text"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="branding-email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Official Email
            </label>
            <input
              id="branding-email"
              type="email"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="branding-gst"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              GST Number
            </label>
            <input
              id="branding-gst"
              type="text"
              maxLength={32}
              value={gstNumber}
              onChange={(e) => setGstNumber(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Logo & Hero Banner Uploads (resized <= 500 KB stored in Firestore) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Hospital Logo &amp; Hero Banner Photo
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Images are automatically resized in your browser (under 500 KB) and persisted securely in Firestore.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Logo Upload */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Hospital Logo (auto-resized &le; 180 KB)
              </span>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl('')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-4">
              {logoDataUrl ? (
                <img
                  src={logoDataUrl}
                  alt="Uploaded hospital logo preview"
                  className="h-16 w-16 rounded-xl object-contain border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="h-16 w-16 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                  Default
                </div>
              )}

              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>{processingLogo ? 'Resizing...' : 'Upload Logo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleLogoUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* Banner Upload */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Hero Building Banner (auto-resized &le; 420 KB)
              </span>
              {bannerDataUrl && (
                <button
                  type="button"
                  onClick={() => setBannerDataUrl('')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-4">
              {bannerDataUrl ? (
                <img
                  src={bannerDataUrl}
                  alt="Uploaded banner preview"
                  className="h-16 w-28 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <div className="h-16 w-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-400">
                  Default Photo
                </div>
              )}

              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>{processingBanner ? 'Resizing...' : 'Upload Banner'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleBannerUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Developer & Designer + Follow Us Social Links */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-6">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Footer: Developer &amp; Designer Details
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="dev-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Developer Name
            </label>
            <input
              id="dev-name"
              type="text"
              maxLength={100}
              value={developerName}
              onChange={(e) => setDeveloperName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="dev-email"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Developer Email
            </label>
            <input
              id="dev-email"
              type="email"
              maxLength={120}
              value={developerEmail}
              onChange={(e) => setDeveloperEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="dev-phone"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Developer Contact Number
            </label>
            <input
              id="dev-phone"
              type="text"
              maxLength={40}
              value={developerPhone}
              onChange={(e) => setDeveloperPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Footer: &ldquo;Follow us here&rdquo; Social Links
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add, remove, or reorder social links. Any platform with an empty link is automatically hidden on the public home footer.
            </p>
          </div>

          <div className="space-y-2.5">
            {socialLinks.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5"
              >
                <div className="flex items-center gap-2 min-w-[130px] shrink-0">
                  <span className="h-7 w-7 rounded-full bg-[#0B1F3A] text-white flex items-center justify-center">
                    <SocialIconSvg platform={item.platform} className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {item.label}
                  </span>
                </div>

                <input
                  type="url"
                  placeholder={`https://... (${item.label} URL, leave empty to hide)`}
                  value={item.url}
                  onChange={(e) =>
                    setSocialLinks((prev) =>
                      prev.map((s) =>
                        s.id === item.id ? { ...s, url: e.target.value } : s,
                      ),
                    )
                  }
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Move ${item.label} up`}
                    disabled={idx === 0}
                    onClick={() => moveSocialLink(idx, -1)}
                    className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${item.label} down`}
                    disabled={idx === socialLinks.length - 1}
                    onClick={() => moveSocialLink(idx, 1)}
                    className="p-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.label}`}
                    onClick={() =>
                      setSocialLinks((prev) => prev.filter((s) => s.id !== item.id))
                    }
                    className="p-1.5 rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <select
              aria-label="Add social platform"
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as SocialPlatform)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              {EXTRA_PLATFORMS.map((plat) => (
                <option key={plat} value={plat}>
                  {SOCIAL_PLATFORM_LABELS[plat]}
                </option>
              ))}
            </select>

            <input
              type="url"
              placeholder="https://..."
              value={newSocialUrl}
              onChange={(e) => setNewSocialUrl(e.target.value)}
              className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />

            <button
              type="button"
              onClick={handleAddSocialLink}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Social Link
            </button>
          </div>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleRestoreDefaults}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>{dict.common.restoreDefaults}</span>
        </button>

        <button
          type="submit"
          disabled={savingBranding}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-5 py-2.5 text-xs font-semibold text-white transition disabled:opacity-60 whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5 shrink-0" />
          <span>{savingBranding ? dict.common.saving : dict.admin.saveBranding}</span>
        </button>
      </div>
    </form>
  );
};
