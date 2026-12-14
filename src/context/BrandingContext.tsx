import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  DEFAULT_BRANDING,
  getCachedBranding,
  normalizeBranding,
  setCachedBranding,
} from '../config/branding';
import { db } from '../firebase/config';
import {
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../firebase/errors';
import type { BrandingSettings } from '../types/hospital';
import { logAuditEvent } from '../utils/auditLog';

interface BrandingContextValue {
  branding: BrandingSettings;
  loadingBranding: boolean;
  savingBranding: boolean;
  brandingError: string | null;
  brandingSuccess: string | null;
  clearBrandingFeedback: () => void;
  refreshBranding: () => Promise<void>;
  saveBranding: (
    next: Omit<BrandingSettings, 'updatedAt' | 'updatedBy'>,
    actorUid: string,
    actorUsername: string,
  ) => Promise<boolean>;
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

interface BrandingProviderProps {
  children: React.ReactNode;
  isAuthenticatedStaff: boolean;
}

export function BrandingProvider({
  children,
  isAuthenticatedStaff,
}: BrandingProviderProps) {
  const [branding, setBranding] = useState<BrandingSettings>(() => getCachedBranding());
  const [loadingBranding, setLoadingBranding] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [brandingSuccess, setBrandingSuccess] = useState<string | null>(null);

  useEffect(() => {
    document.title = branding.appName || DEFAULT_BRANDING.appName;
  }, [branding.appName]);

  const clearBrandingFeedback = useCallback(() => {
    setBrandingError(null);
    setBrandingSuccess(null);
  }, []);

  const refreshBranding = useCallback(async () => {
    setLoadingBranding(true);
    setBrandingError(null);
    const path = 'settings/branding';
    try {
      let snap;
      try {
        snap = await getDoc(doc(db, 'settings', 'branding'));
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          snap = await getDoc(doc(db, 'settings', 'branding'));
        } else {
          throw firstErr;
        }
      }

      if (snap.exists()) {
        const resolved = normalizeBranding(snap.data() as Partial<BrandingSettings>);
        setBranding(resolved);
        setCachedBranding(resolved);
      } else {
        const fallback = normalizeBranding(DEFAULT_BRANDING);
        setBranding(fallback);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        setBrandingError(
          formatReadableFirestoreError(wrapped, 'Unable to load hospital branding settings.'),
        );
      }
    } finally {
      setLoadingBranding(false);
    }
  }, []);

  useEffect(() => {
    void refreshBranding();
  }, [isAuthenticatedStaff, refreshBranding]);

  const saveBranding = useCallback(
    async (
      next: Omit<BrandingSettings, 'updatedAt' | 'updatedBy'>,
      actorUid: string,
      actorUsername: string,
    ): Promise<boolean> => {
      setSavingBranding(true);
      setBrandingError(null);
      setBrandingSuccess(null);
      const path = 'settings/branding';

      try {
        const normalized = normalizeBranding(next);
        const payload = {
          hospitalName: normalized.hospitalName.trim(),
          appName: normalized.appName.trim(),
          tagline: normalized.tagline.trim(),
          aboutText: normalized.aboutText.trim(),
          address: normalized.address.trim(),
          phone: normalized.phone.trim(),
          email: normalized.email.trim(),
          gstNumber: normalized.gstNumber.trim(),
          logoDataUrl: normalized.logoDataUrl,
          bannerDataUrl: normalized.bannerDataUrl,
          developerName: normalized.developerName.trim(),
          developerEmail: normalized.developerEmail.trim(),
          developerPhone: normalized.developerPhone.trim(),
          socialLinks: normalized.socialLinks,
          enabledLanguages: normalized.enabledLanguages,
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        };

        const approxBytes = JSON.stringify({
          ...payload,
          updatedAt: '',
        }).length;
        if (approxBytes > 940_000) {
          setBrandingError(
            'Combined logo, banner, and branding text exceeds Firestore 1 MB document limit. Please upload a smaller image.',
          );
          return false;
        }

        await setDoc(doc(db, 'settings', 'branding'), payload, { merge: false });
        const saved: BrandingSettings = {
          ...normalized,
          updatedBy: actorUid,
        };
        setBranding(saved);
        setCachedBranding(saved);

        await logAuditEvent({
          userId: actorUid,
          username: actorUsername,
          action: 'BRANDING_UPDATED',
          module: 'Admin Settings',
          details: `Hospital: ${payload.hospitalName} | Languages: ${payload.enabledLanguages.length}`,
        });

        setBrandingSuccess('Hospital branding and public site settings saved to Firestore.');
        return true;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch (wrapped) {
          setBrandingError(
            formatReadableFirestoreError(wrapped, 'Failed to save branding settings.'),
          );
        }
        return false;
      } finally {
        setSavingBranding(false);
      }
    },
    [],
  );

  return (
    <BrandingContext.Provider
      value={{
        branding,
        loadingBranding,
        savingBranding,
        brandingError,
        brandingSuccess,
        clearBrandingFeedback,
        refreshBranding,
        saveBranding,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding(): BrandingContextValue {
  const ctx = useContext(BrandingContext);
  if (!ctx) {
    throw new Error('useBranding must be used within a BrandingProvider');
  }
  return ctx;
}
