import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { firebaseProjectId } from '../../firebase/config';
import { LanguageSelector } from '../i18n/LanguageSelector';
import { HospitalLogo } from '../layout/HospitalLogo';

interface SetupAdminScreenProps {
  onBackToLogin?: () => void;
}

export const SetupAdminScreen: React.FC<SetupAdminScreenProps> = ({
  onBackToLogin,
}) => {
  const { createInitialAdmin, authError, providerDisabledError, clearAuthError } =
    useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    setLocalError(null);

    if (fullName.trim().length < 2) {
      setLocalError('Please enter the primary Administrator full name.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await createInitialAdmin({ username, fullName, password });
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md flex items-center justify-between gap-3 mb-4">
        {onBackToLogin ? (
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {dict.auth.signInButton}
          </button>
        ) : (
          <div />
        )}
        <LanguageSelector compact testId="setup-language-selector" />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-md">
        <div className="flex items-center gap-3 pb-5 border-b border-slate-200 dark:border-slate-800">
          <HospitalLogo size="md" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 break-words">
              {branding.hospitalName}
            </p>
            <h1 className="text-lg font-bold text-[#0B1F3A] dark:text-slate-100">
              {dict.auth.setupTitle}
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {dict.auth.setupSubtitle}
        </p>

        {activeError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p>{activeError}</p>
                {providerDisabledError && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-300">
                    Open Firebase Console for project <strong>{firebaseProjectId}</strong>, go to{' '}
                    <strong>Authentication &rarr; Sign-in method</strong>, and enable{' '}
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
              htmlFor="setup-fullname"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Administrator Full Name
            </label>
            <input
              id="setup-fullname"
              type="text"
              required
              autoComplete="name"
              placeholder="e.g. Dr. Ananya Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B]"
            />
          </div>

          <div>
            <label
              htmlFor="setup-username"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Admin Username
            </label>
            <input
              id="setup-username"
              type="text"
              required
              autoComplete="username"
              placeholder="e.g. admin_chief"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B]"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              3–32 characters using letters, numbers, dots, underscores, or hyphens.
            </p>
          </div>

          <div>
            <label
              htmlFor="setup-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Password (minimum 8 characters)
            </label>
            <div className="relative">
              <input
                id="setup-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 pe-10 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B]"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="setup-confirm-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Confirm Password
            </label>
            <input
              id="setup-confirm-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-60"
          >
            <UserCheck className="w-4 h-4" />
            {submitting ? 'Creating Administrator...' : dict.auth.createAdminButton}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Protected by Firebase Authentication &amp; role-based Firestore rules.</span>
        </div>
      </div>
    </div>
  );
};
