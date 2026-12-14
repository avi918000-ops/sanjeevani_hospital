import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { firebaseProjectId } from '../../firebase/config';
import { LanguageSelector } from '../i18n/LanguageSelector';
import { HospitalLogo } from '../layout/HospitalLogo';

interface LoginScreenProps {
  onBackToHome?: () => void;
  onOpenAdminSetup?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onBackToHome,
  onOpenAdminSetup,
}) => {
  const { loginWithUsername, authError, providerDisabledError, clearAuthError } =
    useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setSubmitting(true);
    try {
      await loginWithUsername(username, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 px-4 py-8">
      <div className="w-full max-w-md flex items-center justify-between gap-3 mb-4">
        {onBackToHome ? (
          <button
            type="button"
            data-testid="back-to-home-button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {dict.auth.backToHome}
          </button>
        ) : (
          <div />
        )}

        <LanguageSelector compact testId="login-language-selector" />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-md">
        <div className="flex items-center gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <HospitalLogo size="md" />
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#0B1F3A] dark:text-slate-100 leading-snug">
              {branding.hospitalName}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
              {branding.tagline}
            </p>
          </div>
        </div>

        <div className="mt-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {dict.auth.staffSignInTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {dict.auth.staffSignInSubtitle}
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p>{authError}</p>
                {providerDisabledError && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-300">
                    Open Firebase Console for project <strong>{firebaseProjectId}</strong> &rarr;{' '}
                    <strong>Authentication &rarr; Sign-in method</strong> &rarr; enable{' '}
                    <strong>Email/Password</strong>.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              {dict.auth.usernameLabel}
            </label>
            <input
              id="login-username"
              type="text"
              required
              autoComplete="username"
              placeholder={dict.auth.usernamePlaceholder}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B] dark:focus:ring-slate-300"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              {dict.auth.passwordLabel}
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder={dict.auth.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pe-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B] dark:focus:ring-slate-300"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-4 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {submitting ? dict.auth.signingIn : dict.auth.signInButton}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{dict.auth.authorizedOnlyNotice}</span>
          </div>
          {onOpenAdminSetup && (
            <button
              type="button"
              data-testid="open-admin-setup-button"
              onClick={onOpenAdminSetup}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B4A8B] dark:text-blue-400 hover:underline"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{dict.auth.setupTitle} &rarr;</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
