import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_BRANDING, setCachedBranding } from '../config/branding';
import { DEFAULT_THEME_PREFERENCE } from '../config/themes';
import { auth, db } from '../firebase/config';
import {
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../firebase/errors';
import type { UserProfile } from '../types/hospital';
import { logAuditEvent } from '../utils/auditLog';
import {
  mapFirebaseAuthError,
  normalizeUsername,
  usernameToInternalEmail,
  validatePassword,
  validateUsername,
} from '../utils/authHelpers';

export type AuthBootstrapStatus =
  | 'loading'
  | 'needs_admin_setup'
  | 'unauthenticated'
  | 'must_change_password'
  | 'authenticated'
  | 'error';

interface AuthContextValue {
  status: AuthBootstrapStatus;
  firebaseUser: User | null;
  profile: UserProfile | null;
  authError: string | null;
  providerDisabledError: boolean;
  setupError: string | null;
  clearAuthError: () => void;
  recheckSetup: () => Promise<void>;
  createInitialAdmin: (params: {
    username: string;
    fullName: string;
    password: string;
  }) => Promise<boolean>;
  loginWithUsername: (username: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  completeForcedPasswordChange: (newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthBootstrapStatus>('loading');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [providerDisabledError, setProviderDisabledError] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [adminInitialized, setAdminInitialized] = useState<boolean | null>(null);
  const isBootstrappingRef = useRef(false);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setProviderDisabledError(false);
  }, []);

  const checkSetupSentinel = useCallback(async (): Promise<boolean | null> => {
    const setupPath = 'system/setup';
    try {
      const snap = await getDoc(doc(db, 'system', 'setup'));
      const initialized = snap.exists() && snap.data()?.adminInitialized === true;
      setAdminInitialized(initialized);
      setSetupError(null);
      return initialized;
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, setupPath);
      } catch (wrapped) {
        setSetupError(
          formatReadableFirestoreError(wrapped, 'Unable to verify hospital initialization state.'),
        );
      }
      return null;
    }
  }, []);

  const recheckSetup = useCallback(async () => {
    setStatus('loading');
    const initialized = await checkSetupSentinel();
    if (initialized === null) {
      setStatus('error');
      return;
    }
    if (!initialized && !auth.currentUser) {
      setStatus('needs_admin_setup');
    } else if (!auth.currentUser) {
      setStatus('unauthenticated');
    }
  }, [checkSetupSentinel]);

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null;
    let active = true;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      if (!active) return;

      setFirebaseUser(user);

      if (!user) {
        setProfile(null);
        setSetupError(null);
        setStatus('unauthenticated');
        return;
      }

      const initialized = await checkSetupSentinel();
      if (!active) return;

      if (initialized === null) {
        setStatus('error');
        return;
      }

      const userPath = `users/${user.uid}`;
      unsubscribeProfile = onSnapshot(
        doc(db, 'users', user.uid),
        { includeMetadataChanges: true },
        async (snap) => {
          if (!active) return;

          if (isBootstrappingRef.current || snap.metadata.hasPendingWrites) {
            return;
          }

          if (!snap.exists()) {
            // If setup is not initialized yet, user might be mid-bootstrap
            if (!initialized) {
              setStatus('needs_admin_setup');
              return;
            }
            setProfile(null);
            setAuthError(
              'Your staff profile record could not be found. Contact your system Administrator.',
            );
            await signOut(auth);
            setStatus('unauthenticated');
            return;
          }

          const data = snap.data() as UserProfile;
          if (!data.active) {
            setProfile(null);
            setAuthError(
              'This account has been deactivated by an Administrator. Sign-in is blocked.',
            );
            await signOut(auth);
            setStatus('unauthenticated');
            return;
          }

          setProfile(data);
          setAdminInitialized(true);
          setStatus(data.mustChangePassword ? 'must_change_password' : 'authenticated');
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.GET, userPath);
          } catch (wrapped) {
            setAuthError(
              formatReadableFirestoreError(wrapped, 'Unable to read your staff profile.'),
            );
          }
          setStatus('unauthenticated');
        },
      );
    });

    return () => {
      active = false;
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, [checkSetupSentinel]);

  const createInitialAdmin = useCallback(
    async ({
      username,
      fullName,
      password,
    }: {
      username: string;
      fullName: string;
      password: string;
    }): Promise<boolean> => {
      setAuthError(null);
      setProviderDisabledError(false);

      const usernameErr = validateUsername(username);
      if (usernameErr) {
        setAuthError(usernameErr);
        return false;
      }
      if (fullName.trim().length < 2) {
        setAuthError('Administrator full name must be at least 2 characters.');
        return false;
      }
      const passwordErr = validatePassword(password);
      if (passwordErr) {
        setAuthError(passwordErr);
        return false;
      }

      const normalizedUsername = normalizeUsername(username);
      const email = usernameToInternalEmail(normalizedUsername);

      let activeUid = auth.currentUser?.uid ?? null;
      let createdTempAuthUser = false;
      isBootstrappingRef.current = true;
      try {
        if (!activeUid) {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          activeUid = cred.user.uid;
          createdTempAuthUser = true;
        }

        const alreadyInitialized = await checkSetupSentinel();
        if (alreadyInitialized) {
          if (createdTempAuthUser && auth.currentUser) {
            try {
              await auth.currentUser.delete();
            } catch {
              await signOut(auth);
            }
          }
          isBootstrappingRef.current = false;
          setAuthError(
            'An Administrator account already exists. Please sign in with your credentials.',
          );
          setStatus('unauthenticated');
          return false;
        }

        const batch = writeBatch(db);
        const userRef = doc(db, 'users', activeUid);
        const setupRef = doc(db, 'system', 'setup');
        const brandingRef = doc(db, 'settings', 'branding');
        const auditRef = doc(collection(db, 'auditLogs'));

        batch.set(userRef, {
          uid: activeUid,
          username: normalizedUsername,
          fullName: fullName.trim(),
          role: 'Admin',
          active: true,
          mustChangePassword: false,
          themePreference: DEFAULT_THEME_PREFERENCE,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(setupRef, {
          adminInitialized: true,
          initializedAt: serverTimestamp(),
        });

        batch.set(brandingRef, {
          hospitalName: DEFAULT_BRANDING.hospitalName,
          appName: DEFAULT_BRANDING.appName,
          tagline: DEFAULT_BRANDING.tagline,
          aboutText: DEFAULT_BRANDING.aboutText,
          address: DEFAULT_BRANDING.address,
          phone: DEFAULT_BRANDING.phone,
          email: DEFAULT_BRANDING.email,
          gstNumber: DEFAULT_BRANDING.gstNumber,
          logoDataUrl: '',
          bannerDataUrl: '',
          developerName: DEFAULT_BRANDING.developerName,
          developerEmail: DEFAULT_BRANDING.developerEmail,
          developerPhone: DEFAULT_BRANDING.developerPhone,
          socialLinks: DEFAULT_BRANDING.socialLinks,
          enabledLanguages: DEFAULT_BRANDING.enabledLanguages,
          updatedAt: serverTimestamp(),
          updatedBy: activeUid,
        });

        batch.set(auditRef, {
          userId: activeUid,
          username: normalizedUsername,
          action: 'INITIAL_ADMIN_CREATED',
          module: 'Admin Setup',
          details: 'One-time system setup completed by primary Administrator.',
          timestamp: serverTimestamp(),
        });

        await batch.commit();
        setCachedBranding(DEFAULT_BRANDING);
        setAdminInitialized(true);

        // Fetch confirmed server profile directly so state transitions cleanly after batch commit
        const confirmedSnap = await getDoc(doc(db, 'users', activeUid));
        isBootstrappingRef.current = false;
        if (confirmedSnap.exists()) {
          const confirmedProfile = confirmedSnap.data() as UserProfile;
          setProfile(confirmedProfile);
          setStatus(
            confirmedProfile.mustChangePassword ? 'must_change_password' : 'authenticated',
          );
        }
        return true;
      } catch (err) {
        isBootstrappingRef.current = false;
        const mapped = mapFirebaseAuthError(err);
        if (mapped.isProviderDisabled) {
          setProviderDisabledError(true);
        }
        const isAuthErr =
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          String((err as { code: unknown }).code).startsWith('auth/');
        setAuthError(
          isAuthErr ? mapped.message : formatReadableFirestoreError(err, mapped.message),
        );
        return false;
      }
    },
    [checkSetupSentinel],
  );

  const loginWithUsername = useCallback(
    async (username: string, password: string): Promise<boolean> => {
      setAuthError(null);
      setProviderDisabledError(false);

      const usernameErr = validateUsername(username);
      if (usernameErr) {
        setAuthError(usernameErr);
        return false;
      }
      if (!password) {
        setAuthError('Please enter your password.');
        return false;
      }

      const normalizedUsername = normalizeUsername(username);
      const email = usernameToInternalEmail(normalizedUsername);

      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const snap = await getDoc(doc(db, 'users', cred.user.uid));

        if (!snap.exists()) {
          await signOut(auth);
          setAuthError('User profile not found in hospital directory. Contact Admin.');
          return false;
        }

        const userDoc = snap.data() as UserProfile;
        if (!userDoc.active) {
          await signOut(auth);
          setAuthError('This account is deactivated. Contact your hospital Administrator.');
          return false;
        }

        try {
          await logAuditEvent({
            userId: cred.user.uid,
            username: userDoc.username,
            action: 'USER_LOGIN',
            module: 'Authentication',
            details: `Role: ${userDoc.role}`,
          });
        } catch {
          // Do not block login if audit write hits transient error
        }

        return true;
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        if (mapped.isProviderDisabled) {
          setProviderDisabledError(true);
        }
        setAuthError(mapped.message);
        return false;
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    const currentUid = firebaseUser?.uid;
    const currentUsername = profile?.username;
    if (currentUid && currentUsername) {
      try {
        await logAuditEvent({
          userId: currentUid,
          username: currentUsername,
          action: 'USER_LOGOUT',
          module: 'Authentication',
        });
      } catch {
        // Proceed with signOut cleanly
      }
    }
    await signOut(auth);
    setProfile(null);
    setStatus('unauthenticated');
  }, [firebaseUser?.uid, profile?.username]);

  const completeForcedPasswordChange = useCallback(
    async (newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      const passErr = validatePassword(newPassword);
      if (passErr) return { ok: false, error: passErr };
      if (!auth.currentUser || !profile) {
        return { ok: false, error: 'No active authenticated session.' };
      }

      try {
        await updatePassword(auth.currentUser, newPassword);
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          mustChangePassword: false,
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          userId: auth.currentUser.uid,
          username: profile.username,
          action: 'FORCED_PASSWORD_UPDATED',
          module: 'Authentication',
        });
        return { ok: true };
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        return { ok: false, error: mapped.message };
      }
    },
    [profile],
  );

  const changeOwnPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      const passErr = validatePassword(newPassword);
      if (passErr) return { ok: false, error: passErr };
      if (!auth.currentUser || !auth.currentUser.email || !profile) {
        return { ok: false, error: 'No active authenticated session.' };
      }

      try {
        const credential = EmailAuthProvider.credential(
          auth.currentUser.email,
          currentPassword,
        );
        await reauthenticateWithCredential(auth.currentUser, credential);
        await updatePassword(auth.currentUser, newPassword);
        await logAuditEvent({
          userId: auth.currentUser.uid,
          username: profile.username,
          action: 'OWN_PASSWORD_CHANGED',
          module: 'Authentication',
        });
        return { ok: true };
      } catch (err) {
        const mapped = mapFirebaseAuthError(err);
        return { ok: false, error: mapped.message };
      }
    },
    [profile],
  );

  return (
    <AuthContext.Provider
      value={{
        status,
        firebaseUser,
        profile,
        authError,
        providerDisabledError,
        setupError,
        clearAuthError,
        recheckSetup,
        createInitialAdmin,
        loginWithUsername,
        logout,
        completeForcedPasswordChange,
        changeOwnPassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
