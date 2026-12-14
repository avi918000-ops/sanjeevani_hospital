import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FilePlus2,
  FileText,
  Globe,
  HardDriveDownload,
  KeyRound,
  Loader2,
  Palette,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { DEFAULT_THEME_PREFERENCE } from '../../config/themes';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import {
  auth,
  createSecondaryAuthHandle,
  db,
  firebaseProjectId,
} from '../../firebase/config';
import {
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../../firebase/errors';
import {
  ALL_STAFF_ROLES,
  type AuditLogEntry,
  type StaffRole,
  type UserProfile,
} from '../../types/hospital';
import { logAuditEvent } from '../../utils/auditLog';
import {
  mapFirebaseAuthError,
  normalizeUsername,
  usernameToInternalEmail,
  validatePassword,
  validateUsername,
} from '../../utils/authHelpers';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } from '../../utils/formatters';
import {
  fetchDemoCountsByCollection,
  loadSyntheticDemoData,
  removeSyntheticDemoData,
  type DemoProgressState,
} from '../../utils/demoDataService';
import { filterAuditLogs } from '../../utils/phase6Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';
import { ThemeStudioPanel } from '../theme/ThemeStudioPanel';
import { AdminBackupPanel } from './AdminBackupPanel';
import { AdminBrandingPanel } from './AdminBrandingPanel';
import { AdminDepartmentsPanel } from './AdminDepartmentsPanel';
import { AdminLanguagesPanel } from './AdminLanguagesPanel';
import { AdminNoticesPanel } from './AdminNoticesPanel';

type AdminTab =
  | 'users'
  | 'branding'
  | 'notices'
  | 'departments'
  | 'languages'
  | 'theme'
  | 'audit'
  | 'backup';

const KNOWN_AUDIT_MODULES = [
  'Admin Settings',
  'Departments',
  'Reports',
  'Patients',
  'Doctors',
  'Appointments',
  'Billing',
  'Pharmacy',
  'Inventory',
  'Laboratory',
  'Wards & Beds',
  'Emergency',
  'Operation Theatre',
  'IPD & Discharge',
  'Ambulance',
  'Staff & HR',
  'Insurance & TPA',
  'Blood Bank',
  'Radiology',
  'Patient Feedback',
  'Authentication',
];

export const AdminSettingsView: React.FC = () => {
  const { profile } = useAuth();
  const { refreshBranding } = useBranding();
  const { dict } = useI18n();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [noticeCreateTrigger, setNoticeCreateTrigger] = useState(0);
  const [deptCreateTrigger, setDeptCreateTrigger] = useState(0);

  // ---------- User Management State ----------
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersSuccess, setUsersSuccess] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | StaffRole>('ALL');
  const [userPage, setUserPage] = useState(1);
  const userPageSize = 8;

  // Create User Form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('Doctor');
  const [creatingUser, setCreatingUser] = useState(false);
  const [providerDisabledWarning, setProviderDisabledWarning] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetMode, setResetMode] = useState<'flag' | 'rotate'>('flag');
  const [rotateCurrentPass, setRotateCurrentPass] = useState('');
  const [rotateNewPass, setRotateNewPass] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  // ---------- Audit Log State (Cursor Paginated + Filtered Window) ----------
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [filteredPoolLogs, setFilteredPoolLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logCursors, setLogCursors] = useState<QueryDocumentSnapshot[]>([]);
  const [lastLogDoc, setLastLogDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasNextLogPage, setHasNextLogPage] = useState(false);
  const [logPageIndex, setLogPageIndex] = useState(0);
  const logPageSize = 15;

  const [auditSearch, setAuditSearch] = useState('');
  const [auditUsernameFilter, setAuditUsernameFilter] = useState('ALL');
  const [auditModuleFilter, setAuditModuleFilter] = useState('ALL');
  const [auditFromIso, setAuditFromIso] = useState('');
  const [auditToIso, setAuditToIso] = useState('');
  const [auditFilteredPage, setAuditFilteredPage] = useState(1);

  const hasActiveAuditFilters = Boolean(
    auditSearch.trim() ||
      auditUsernameFilter !== 'ALL' ||
      auditModuleFilter !== 'ALL' ||
      auditFromIso ||
      auditToIso,
  );

  // ---------- Admin Synthetic Demo Data State ----------
  const [loadingDemoData, setLoadingDemoData] = useState(false);
  const [removingDemoData, setRemovingDemoData] = useState(false);
  const [checkingDemoCounts, setCheckingDemoCounts] = useState(false);
  const [demoProgress, setDemoProgress] = useState<DemoProgressState | null>(null);
  const [confirmRemoveDemoOpen, setConfirmRemoveDemoOpen] = useState(false);
  const [demoCountsSummary, setDemoCountsSummary] = useState<Record<string, number> | null>(null);
  const [demoDataMessage, setDemoDataMessage] = useState<string | null>(null);
  const [demoDataError, setDemoDataError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setUsersError(null);
    const path = 'users';
    try {
      const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
      const snap = await getDocs(q);
      const list: UserProfile[] = snap.docs.map((d) => d.data() as UserProfile);
      setUsers(list);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        setUsersError(
          formatReadableFirestoreError(wrapped, 'Failed to fetch staff accounts.'),
        );
      }
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const loadAuditPage = useCallback(
    async (
      direction: 'first' | 'next' | 'prev',
      currentCursors: QueryDocumentSnapshot[],
      currentLastDoc: QueryDocumentSnapshot | null,
      currentPageIdx: number,
    ) => {
      setLoadingLogs(true);
      setLogsError(null);
      const path = 'auditLogs';
      try {
        let q;
        let nextPageIdx = 0;
        let nextCursors = currentCursors;

        if (direction === 'first') {
          q = query(
            collection(db, path),
            orderBy('timestamp', 'desc'),
            limit(logPageSize + 1),
          );
          nextCursors = [];
          nextPageIdx = 0;
        } else if (direction === 'next' && currentLastDoc) {
          q = query(
            collection(db, path),
            orderBy('timestamp', 'desc'),
            startAfter(currentLastDoc),
            limit(logPageSize + 1),
          );
          nextCursors = [...currentCursors, currentLastDoc];
          nextPageIdx = currentPageIdx + 1;
        } else if (direction === 'prev' && currentPageIdx > 0) {
          const targetIdx = currentPageIdx - 1;
          const cursor = targetIdx > 0 ? currentCursors[targetIdx - 1] : null;
          q = cursor
            ? query(
                collection(db, path),
                orderBy('timestamp', 'desc'),
                startAfter(cursor),
                limit(logPageSize + 1),
              )
            : query(
                collection(db, path),
                orderBy('timestamp', 'desc'),
                limit(logPageSize + 1),
              );
          nextCursors = currentCursors.slice(0, targetIdx);
          nextPageIdx = targetIdx;
        } else {
          q = query(
            collection(db, path),
            orderBy('timestamp', 'desc'),
            limit(logPageSize + 1),
          );
          nextCursors = [];
          nextPageIdx = 0;
        }

        const snap = await getDocs(q);
        const docs = snap.docs;
        const hasMore = docs.length > logPageSize;
        const slice = hasMore ? docs.slice(0, logPageSize) : docs;

        setAuditLogs(
          slice.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AuditLogEntry, 'id'>),
          })),
        );
        setHasNextLogPage(hasMore);
        setLastLogDoc(slice.length > 0 ? slice[slice.length - 1] : null);
        setLogCursors(nextCursors);
        setLogPageIndex(nextPageIdx);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrapped) {
          setLogsError(
            formatReadableFirestoreError(wrapped, 'Failed to load audit logs.'),
          );
        }
      } finally {
        setLoadingLogs(false);
      }
    },
    [],
  );

  const loadFilteredAuditLogs = useCallback(async () => {
    setLoadingLogs(true);
    setLogsError(null);
    const path = 'auditLogs';
    try {
      const q = query(collection(db, path), orderBy('timestamp', 'desc'), limit(300));
      const snap = await getDocs(q);
      setFilteredPoolLogs(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AuditLogEntry, 'id'>),
        })),
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        setLogsError(
          formatReadableFirestoreError(wrapped, 'Failed to filter audit logs.'),
        );
      }
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    if (hasActiveAuditFilters) {
      void loadFilteredAuditLogs();
    } else {
      void loadAuditPage('first', [], null, 0);
    }
  }, [activeTab, hasActiveAuditFilters, loadAuditPage, loadFilteredAuditLogs]);

  const filteredAuditLogs = useMemo(() => {
    if (!hasActiveAuditFilters) return auditLogs;
    return filterAuditLogs(filteredPoolLogs, {
      search: auditSearch,
      username: auditUsernameFilter,
      module: auditModuleFilter,
      fromIso: auditFromIso,
      toIso: auditToIso,
    });
  }, [
    auditFromIso,
    auditLogs,
    auditModuleFilter,
    auditSearch,
    auditToIso,
    auditUsernameFilter,
    filteredPoolLogs,
    hasActiveAuditFilters,
  ]);

  const totalFilteredAuditPages = Math.max(
    1,
    Math.ceil(filteredAuditLogs.length / logPageSize),
  );

  const visibleAuditLogs = useMemo(() => {
    if (!hasActiveAuditFilters) return auditLogs;
    const safePage = Math.min(auditFilteredPage, totalFilteredAuditPages);
    const start = (safePage - 1) * logPageSize;
    return filteredAuditLogs.slice(start, start + logPageSize);
  }, [
    auditFilteredPage,
    auditLogs,
    filteredAuditLogs,
    hasActiveAuditFilters,
    totalFilteredAuditPages,
  ]);

  const auditUsernameOptions = useMemo(() => {
    const names = new Set<string>();
    for (const u of users) {
      if (u.username) names.add(u.username);
    }
    for (const l of auditLogs) {
      if (l.username) names.add(l.username);
    }
    for (const l of filteredPoolLogs) {
      if (l.username) names.add(l.username);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [auditLogs, filteredPoolLogs, users]);

  const auditModuleOptions = useMemo(() => {
    const mods = new Set<string>(KNOWN_AUDIT_MODULES);
    for (const l of auditLogs) {
      if (l.module) mods.add(l.module);
    }
    for (const l of filteredPoolLogs) {
      if (l.module) mods.add(l.module);
    }
    return Array.from(mods).sort((a, b) => a.localeCompare(b));
  }, [auditLogs, filteredPoolLogs]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [roleFilter, userSearch, users]);

  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / userPageSize));
  const paginatedUsers = useMemo(() => {
    const safePage = Math.min(userPage, totalUserPages);
    const start = (safePage - 1) * userPageSize;
    return filteredUsers.slice(start, start + userPageSize);
  }, [filteredUsers, totalUserPages, userPage]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    setUsersError(null);
    setUsersSuccess(null);
    setProviderDisabledWarning(false);

    const usernameErr = validateUsername(newUsername);
    if (usernameErr) {
      setUsersError(usernameErr);
      return;
    }
    if (newFullName.trim().length < 2) {
      setUsersError('Full name must be at least 2 characters.');
      return;
    }
    const passErr = validatePassword(newPassword);
    if (passErr) {
      setUsersError(passErr);
      return;
    }

    const normalizedUsername = normalizeUsername(newUsername);
    const email = usernameToInternalEmail(normalizedUsername);

    setCreatingUser(true);
    const secondary = createSecondaryAuthHandle('create-user');

    try {
      const cred = await createUserWithEmailAndPassword(
        secondary.secondaryAuth,
        email,
        newPassword,
      );
      const newUid = cred.user.uid;

      const userPayload: UserProfile = {
        uid: newUid,
        username: normalizedUsername,
        fullName: newFullName.trim(),
        role: newRole,
        active: true,
        mustChangePassword: false,
        themePreference: DEFAULT_THEME_PREFERENCE,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', newUid), userPayload);

      await logAuditEvent({
        userId: profile.uid,
        username: profile.username,
        action: 'USER_CREATED',
        module: 'Admin Settings',
        details: `Created ${normalizedUsername} (${newRole})`,
      });

      setUsersSuccess(
        `User "${normalizedUsername}" created with role ${newRole}. Your Admin session remained active.`,
      );
      setNewFullName('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('Doctor');
      setShowCreateForm(false);
      await loadUsers();
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      if (mapped.isProviderDisabled) {
        setProviderDisabledWarning(true);
      }
      setUsersError(mapped.message);
    } finally {
      await secondary.dispose();
      setCreatingUser(false);
    }
  };

  const handleToggleUserActive = async (target: UserProfile) => {
    if (!profile) return;
    setUsersError(null);
    setUsersSuccess(null);

    if (target.uid === profile.uid) {
      setUsersError('You cannot deactivate your own active Administrator account.');
      return;
    }

    const nextActive = !target.active;
    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        userId: profile.uid,
        username: profile.username,
        action: nextActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        module: 'Admin Settings',
        details: `Target: ${target.username}`,
      });
      setUsersSuccess(
        `Account "${target.username}" ${nextActive ? 'reactivated' : 'deactivated'}.`,
      );
      await loadUsers();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        setUsersError(
          formatReadableFirestoreError(wrapped, 'Failed to update account status.'),
        );
      }
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: StaffRole) => {
    if (!profile) return;
    setUsersError(null);
    setUsersSuccess(null);

    if (target.uid === profile.uid && nextRole !== 'Admin') {
      setUsersError('You cannot remove your own Admin role while signed in.');
      return;
    }
    if (target.role === nextRole) return;

    const path = `users/${target.uid}`;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        userId: profile.uid,
        username: profile.username,
        action: 'USER_ROLE_UPDATED',
        module: 'Admin Settings',
        details: `${target.username}: ${target.role} -> ${nextRole}`,
      });
      setUsersSuccess(`Updated role for "${target.username}" to ${nextRole}.`);
      await loadUsers();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, path);
      } catch (wrapped) {
        setUsersError(formatReadableFirestoreError(wrapped, 'Failed to update role.'));
      }
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !resetTarget) return;

    setUsersError(null);
    setUsersSuccess(null);
    setResetSubmitting(true);

    try {
      if (resetMode === 'rotate') {
        const passErr = validatePassword(rotateNewPass);
        if (passErr) {
          setUsersError(passErr);
          setResetSubmitting(false);
          return;
        }
        if (!rotateCurrentPass) {
          setUsersError('Current password is required for direct credential rotation.');
          setResetSubmitting(false);
          return;
        }

        const secondary = createSecondaryAuthHandle('reset-pass');
        try {
          const email = usernameToInternalEmail(resetTarget.username);
          const cred = await signInWithEmailAndPassword(
            secondary.secondaryAuth,
            email,
            rotateCurrentPass,
          );
          await updatePassword(cred.user, rotateNewPass);
          await updateDoc(doc(db, 'users', resetTarget.uid), {
            mustChangePassword: false,
            passwordResetRequestedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await logAuditEvent({
            userId: profile.uid,
            username: profile.username,
            action: 'ADMIN_PASSWORD_ROTATED',
            module: 'Admin Settings',
            details: `Password rotated for ${resetTarget.username}`,
          });
          setUsersSuccess(
            `Password for "${resetTarget.username}" was rotated directly using secondary auth.`,
          );
          setResetTarget(null);
          setRotateCurrentPass('');
          setRotateNewPass('');
          await loadUsers();
        } finally {
          await secondary.dispose();
        }
      } else {
        await updateDoc(doc(db, 'users', resetTarget.uid), {
          mustChangePassword: true,
          passwordResetRequestedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        let emailNotice = '';
        try {
          await sendPasswordResetEmail(
            auth,
            usernameToInternalEmail(resetTarget.username),
          );
          emailNotice = ' and Firebase reset trigger dispatched';
        } catch {
          // Synthetic internal domain may not deliver external mail; forced reset flag handles login gate
        }

        await logAuditEvent({
          userId: profile.uid,
          username: profile.username,
          action: 'ADMIN_PASSWORD_RESET_FLAGGED',
          module: 'Admin Settings',
          details: `Forced password update on next login for ${resetTarget.username}`,
        });

        setUsersSuccess(
          `Password reset enforced for "${resetTarget.username}"${emailNotice}. They will be required to set a new password upon next sign-in.`,
        );
        setResetTarget(null);
        await loadUsers();
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setUsersError(mapped.message);
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleExportActiveCsv = () => {
    const isAudit = activeTab === 'audit';
    const exportLogs = hasActiveAuditFilters ? filteredAuditLogs : auditLogs;
    const rows = isAudit
      ? [
          ['Timestamp', 'User', 'Action', 'Module', 'Details'],
          ...exportLogs.map((l) => [
            formatDateTimeDDMMYYYY(l.timestamp),
            l.username,
            l.action,
            l.module,
            l.details || '',
          ]),
        ]
      : [
          ['Full Name', 'Username', 'Role', 'Status', 'Created'],
          ...filteredUsers.map((u) => [
            u.fullName,
            u.username,
            u.role,
            u.active ? 'Active' : 'Deactivated',
            formatDateDDMMYYYY(u.createdAt),
          ]),
        ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = isAudit ? 'hospital-audit-logs.csv' : 'hospital-staff-users.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const refreshAuditIfActive = () => {
    if (activeTab === 'audit') {
      if (hasActiveAuditFilters) {
        void loadFilteredAuditLogs();
      } else {
        void loadAuditPage('first', [], null, 0);
      }
    }
  };

  const handleLoadDemoData = async () => {
    if (!profile || profile.role !== 'Admin' || loadingDemoData || removingDemoData) return;
    setLoadingDemoData(true);
    setDemoDataError(null);
    setDemoDataMessage(null);
    setDemoProgress({
      phase: 'scanning',
      message: 'Preparing synthetic demo dataset...',
      completedOps: 0,
      totalOps: 100,
      percent: 0,
    });
    try {
      const result = await loadSyntheticDemoData(
        {
          uid: profile.uid,
          username: profile.username,
          role: profile.role,
        },
        (progress) => setDemoProgress(progress),
      );
      if (result.brandingUpdatedFields.length > 0) {
        await refreshBranding();
      }
      const latestCounts = await fetchDemoCountsByCollection();
      setDemoCountsSummary(latestCounts);

      if (result.totalWritten === 0) {
        setDemoDataMessage(
          `Demo data already loaded (${result.alreadyLoadedSkipped} existing isDemo records skipped; zero duplicates created).`,
        );
      } else {
        const brandingNote =
          result.brandingUpdatedFields.length > 0
            ? ` Populated empty branding fields (${result.brandingUpdatedFields.join(', ')}).`
            : '';
        setDemoDataMessage(
          `Loaded ${result.totalWritten} synthetic isDemo records across all modules (${result.patientsWritten} patients, ${result.doctorsWritten} doctors, ${result.writtenByCollection.appointments ?? 0} appointments, ${result.writtenByCollection.invoices ?? 0} invoices, ${result.writtenByCollection.medicines ?? 0} medicines, ${result.writtenByCollection.labOrders ?? 0} lab orders; ${result.alreadyLoadedSkipped} existing skipped).${brandingNote}`,
        );
      }
      refreshAuditIfActive();
    } catch (err) {
      setDemoDataError(
        formatReadableFirestoreError(err, 'Failed to load synthetic demo data.'),
      );
    } finally {
      setLoadingDemoData(false);
    }
  };

  const handleCheckDemoCounts = async () => {
    if (!profile || profile.role !== 'Admin' || checkingDemoCounts) return;
    setCheckingDemoCounts(true);
    setDemoDataError(null);
    try {
      const counts = await fetchDemoCountsByCollection();
      setDemoCountsSummary(counts);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      setDemoDataMessage(
        total > 0
          ? `Found ${total} active isDemo records across hospital collections.`
          : 'No synthetic isDemo records are currently stored in Firestore.',
      );
    } catch (err) {
      setDemoDataError(
        formatReadableFirestoreError(err, 'Failed to inspect demo data counts.'),
      );
    } finally {
      setCheckingDemoCounts(false);
    }
  };

  const handleConfirmRemoveDemoData = async () => {
    if (!profile || profile.role !== 'Admin' || loadingDemoData || removingDemoData) return;
    setConfirmRemoveDemoOpen(false);
    setRemovingDemoData(true);
    setDemoDataError(null);
    setDemoDataMessage(null);
    setDemoProgress({
      phase: 'scanning',
      message: 'Scanning collections for isDemo records...',
      completedOps: 0,
      totalOps: 100,
      percent: 0,
    });
    try {
      const result = await removeSyntheticDemoData(
        {
          uid: profile.uid,
          username: profile.username,
          role: profile.role,
        },
        (progress) => setDemoProgress(progress),
      );
      const latestCounts = await fetchDemoCountsByCollection();
      setDemoCountsSummary(latestCounts);

      if (result.totalDeleted === 0 && result.remainingDemoCount === 0) {
        setDemoDataMessage('No synthetic isDemo records found to remove.');
      } else if (result.remainingDemoCount > 0) {
        setDemoDataError(
          `Removed ${result.totalDeleted} demo records, but ${result.remainingDemoCount} isDemo records still remain.`,
        );
      } else {
        setDemoDataMessage(
          `Removed ${result.totalDeleted} synthetic isDemo records across all modules. Remaining demo records: 0. Real patient/hospital data was preserved.`,
        );
      }
      refreshAuditIfActive();
    } catch (err) {
      setDemoDataError(
        formatReadableFirestoreError(err, 'Failed to remove synthetic demo data.'),
      );
    } finally {
      setRemovingDemoData(false);
    }
  };

  const demoBusy = loadingDemoData || removingDemoData;

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'records',
      title: dict.ribbon.groupRecords,
      actions: [
        {
          id: 'new',
          label: dict.ribbon.new,
          icon: FilePlus2,
          allowedRoles: ['Admin'],
          onClick: () => {
            if (activeTab === 'notices') {
              setNoticeCreateTrigger((c) => c + 1);
            } else if (activeTab === 'departments') {
              setDeptCreateTrigger((c) => c + 1);
            } else {
              setActiveTab('users');
              setShowCreateForm(true);
            }
          },
        },
        {
          id: 'refresh',
          label: dict.ribbon.refresh,
          icon: RefreshCw,
          onClick: () => {
            if (activeTab === 'audit') {
              if (hasActiveAuditFilters) {
                void loadFilteredAuditLogs();
              } else {
                void loadAuditPage('first', [], null, 0);
              }
            } else {
              void loadUsers();
            }
          },
        },
      ],
    },
    {
      id: 'output',
      title: dict.ribbon.groupTools,
      actions: [
        {
          id: 'print',
          label: dict.ribbon.print,
          icon: Printer,
          onClick: () => window.print(),
        },
        {
          id: 'export',
          label: dict.ribbon.export,
          icon: Download,
          allowedRoles: ['Admin'],
          onClick: handleExportActiveCsv,
        },
        {
          id: 'load-demo',
          label: loadingDemoData ? 'Loading...' : 'Load demo data',
          icon: Database,
          allowedRoles: ['Admin'],
          disabled: demoBusy,
          onClick: () => void handleLoadDemoData(),
        },
        {
          id: 'remove-demo',
          label: removingDemoData ? 'Removing...' : 'Remove demo data',
          icon: Trash2,
          allowedRoles: ['Admin'],
          disabled: demoBusy,
          onClick: () => setConfirmRemoveDemoOpen(true),
        },
      ],
    },
  ];

  const tabs: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'users', label: dict.admin.tabUsers, icon: Users },
    { id: 'branding', label: dict.admin.tabBranding, icon: Tag },
    { id: 'notices', label: dict.admin.tabNotices, icon: Bell },
    { id: 'departments', label: dict.admin.tabDepartments, icon: Building2 },
    { id: 'languages', label: dict.admin.tabLanguages, icon: Globe },
    { id: 'theme', label: dict.admin.tabTheme, icon: Palette },
    { id: 'audit', label: dict.admin.tabAudit, icon: FileText },
    { id: 'backup', label: dict.admin.tabBackup, icon: HardDriveDownload },
  ];

  const totalActiveDemoRecords = demoCountsSummary
    ? Object.values(demoCountsSummary).reduce((sum, n) => sum + n, 0)
    : 0;

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            {dict.admin.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {dict.admin.subtitle}
          </p>
        </div>

        {profile?.role === 'Admin' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="admin-check-demo-counts-btn"
              disabled={demoBusy || checkingDemoCounts}
              onClick={() => void handleCheckDemoCounts()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              {checkingDemoCounts ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
              )}
              {checkingDemoCounts ? 'Checking...' : 'Check Demo Counts'}
            </button>

            <button
              type="button"
              data-testid="admin-load-demo-data-btn"
              disabled={demoBusy}
              onClick={() => void handleLoadDemoData()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              {loadingDemoData ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0B4A8B] dark:text-blue-400" />
              ) : (
                <Database className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
              )}
              {loadingDemoData ? 'Loading demo data...' : 'Load demo data'}
            </button>

            <button
              type="button"
              data-testid="admin-remove-demo-data-btn"
              disabled={demoBusy}
              onClick={() => setConfirmRemoveDemoOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 disabled:opacity-50 whitespace-nowrap"
            >
              {removingDemoData ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              {removingDemoData ? 'Removing demo data...' : 'Remove demo data'}
            </button>
          </div>
        )}
      </div>

      {demoProgress && (
        <div
          data-testid="admin-demo-progress-card"
          className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 p-4 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <span className="inline-flex items-center gap-2">
              {demoBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0B4A8B] dark:text-blue-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
              {demoProgress.message}
            </span>
            <span className="font-mono tabular-nums text-[#0B4A8B] dark:text-blue-300">
              {demoProgress.percent}% ({demoProgress.completedOps}/{demoProgress.totalOps})
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={demoProgress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${demoProgress.percent}%`,
                backgroundColor: removingDemoData ? '#dc2626' : 'var(--theme-primary)',
              }}
            />
          </div>
        </div>
      )}

      {demoCountsSummary && (
        <div
          data-testid="admin-demo-counts-summary"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
              Synthetic Demo Records Summary ({totalActiveDemoRecords} total active isDemo docs)
            </div>
            <button
              type="button"
              onClick={() => setDemoCountsSummary(null)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3 h-3" />
              Hide
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
            {[
              { label: 'Patients', count: demoCountsSummary.patients ?? 0 },
              { label: 'Doctors', count: demoCountsSummary.doctors ?? 0 },
              { label: 'Departments', count: demoCountsSummary.departments ?? 0 },
              { label: 'Appointments', count: demoCountsSummary.appointments ?? 0 },
              {
                label: 'Wards / Beds',
                count: `${demoCountsSummary.wards ?? 0} / ${demoCountsSummary.beds ?? 0}`,
              },
              { label: 'Admissions & Disch.', count: demoCountsSummary.admissions ?? 0 },
              { label: 'Invoices', count: demoCountsSummary.invoices ?? 0 },
              {
                label: 'Pharmacy Meds / Sales',
                count: `${demoCountsSummary.medicines ?? 0} / ${demoCountsSummary.pharmacySales ?? 0}`,
              },
              {
                label: 'Lab Tests / Orders',
                count: `${demoCountsSummary.labTests ?? 0} / ${demoCountsSummary.labOrders ?? 0}`,
              },
              { label: 'Inventory Items', count: demoCountsSummary.inventoryItems ?? 0 },
              { label: 'Emergencies', count: demoCountsSummary.emergencies ?? 0 },
              { label: 'OT Surgeries', count: demoCountsSummary.surgeries ?? 0 },
              { label: 'Ambulance Trips', count: demoCountsSummary.ambulanceTrips ?? 0 },
              {
                label: 'Staff / Attendance',
                count: `${demoCountsSummary.staffRecords ?? 0} / ${demoCountsSummary.staffAttendance ?? 0}`,
              },
              { label: 'Insurance Claims', count: demoCountsSummary.insuranceClaims ?? 0 },
              { label: 'Blood Units', count: demoCountsSummary.bloodUnits ?? 0 },
              { label: 'Radiology Orders', count: demoCountsSummary.radiologyOrders ?? 0 },
              { label: 'Feedback / Notices', count: `${demoCountsSummary.patientFeedback ?? 0} / ${demoCountsSummary.notices ?? 0}` },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-2.5 py-2"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {item.label}
                </div>
                <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {item.count}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {demoDataError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{demoDataError}</span>
        </div>
      )}

      {demoDataMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{demoDataMessage}</span>
        </div>
      )}

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label="Admin settings sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                active
                  ? 'shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              style={
                active
                  ? {
                      backgroundColor: 'var(--theme-primary)',
                      color: 'var(--theme-primary-text)',
                    }
                  : undefined
              }
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search staff users"
                  placeholder="Search username or name..."
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as 'ALL' | StaffRole);
                  setUserPage(1);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Roles</option>
                {ALL_STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadUsers()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm((prev) => !prev);
                  setUsersError(null);
                  setUsersSuccess(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--theme-primary)',
                  color: 'var(--theme-primary-text)',
                }}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {showCreateForm ? 'Close Form' : 'Create Staff User'}
              </button>
            </div>
          </div>

          {usersError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p>{usersError}</p>
                {providerDisabledWarning && (
                  <p className="mt-1 text-xs">
                    Enable <strong>Email/Password</strong> in Firebase Console ({firebaseProjectId}) &rarr; Authentication &rarr; Sign-in method.
                  </p>
                )}
              </div>
            </div>
          )}

          {usersSuccess && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{usersSuccess}</span>
            </div>
          )}

          {/* Create User Panel */}
          {showCreateForm && (
            <form
              onSubmit={(e) => void handleCreateUser(e)}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Provision New Staff Account
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Uses a secondary Firebase Auth instance so your Admin session remains signed in.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label
                    htmlFor="new-user-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Full Name
                  </label>
                  <input
                    id="new-user-fullname"
                    type="text"
                    required
                    placeholder="Dr. Vikram Rao"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-user-username"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="new-user-username"
                    type="text"
                    required
                    placeholder="dr_vikram"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-user-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Initial Password (min 8 chars)
                  </label>
                  <input
                    id="new-user-password"
                    type="password"
                    required
                    minLength={8}
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-user-role"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Role
                  </label>
                  <select
                    id="new-user-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffRole)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {ALL_STAFF_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  {creatingUser ? 'Creating User...' : 'Create User'}
                </button>
              </div>
            </form>
          )}

          {/* Staff Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Username</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {loadingUsers ? (
                    Array.from({ length: 4 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={6} className="py-3.5 px-4">
                          <div className="h-5 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : paginatedUsers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        No staff accounts match your current filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.map((u) => {
                      const isSelf = u.uid === profile?.uid;
                      return (
                        <tr
                          key={u.uid}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {u.fullName}
                              {isSelf && (
                                <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                                  (You)
                                </span>
                              )}
                            </div>
                            {u.mustChangePassword && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                                Password reset pending on next sign-in
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                            {u.username}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              aria-label={`Role for ${u.username}`}
                              disabled={isSelf}
                              value={u.role}
                              onChange={(e) =>
                                void handleRoleChange(u, e.target.value as StaffRole)
                              }
                              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60"
                            >
                              {ALL_STAFF_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium">
                            {u.active ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                                <ShieldAlert className="w-3.5 h-3.5" />
                                Deactivated
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDateDDMMYYYY(u.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetMode('flag');
                                  setRotateCurrentPass('');
                                  setRotateNewPass('');
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                              >
                                <KeyRound className="w-3 h-3" />
                                Reset Password
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => void handleToggleUserActive(u)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap disabled:opacity-40 ${
                                  u.active
                                    ? 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                                    : 'border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                {u.active ? (
                                  <UserX className="w-3 h-3 shrink-0" />
                                ) : (
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                )}
                                {u.active ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">
                Showing {paginatedUsers.length} of {filteredUsers.length} users (Page{' '}
                {Math.min(userPage, totalUserPages)} of {totalUserPages})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={userPage <= 1}
                  onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={userPage >= totalUserPages}
                  onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BRANDING & FOOTER */}
      {activeTab === 'branding' && <AdminBrandingPanel />}

      {/* TAB 3: PUBLIC NOTICES */}
      {activeTab === 'notices' && (
        <AdminNoticesPanel externalCreateTrigger={noticeCreateTrigger} />
      )}

      {/* TAB 4: DEPARTMENTS */}
      {activeTab === 'departments' && (
        <AdminDepartmentsPanel externalCreateTrigger={deptCreateTrigger} />
      )}

      {/* TAB 5: LANGUAGES */}
      {activeTab === 'languages' && <AdminLanguagesPanel />}

      {/* TAB 6: THEME SYSTEM */}
      {activeTab === 'theme' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
          <ThemeStudioPanel />
        </div>
      )}

      {/* TAB 7: AUDIT LOGS WITH FILTERS */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                System Audit Trail
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Immutable chronological log stored in Firestore &ldquo;auditLogs&rdquo;.
                {hasActiveAuditFilters
                  ? ` Filtering latest 300 entries (${filteredAuditLogs.length} matched).`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportActiveCsv}
                disabled={visibleAuditLogs.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                disabled={loadingLogs}
                onClick={() => {
                  if (hasActiveAuditFilters) {
                    void loadFilteredAuditLogs();
                  } else {
                    void loadAuditPage('first', [], null, 0);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                Refresh Logs
              </button>
            </div>
          </div>

          {/* Audit Filter Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end shadow-xs">
            <div className="lg:col-span-2">
              <label
                htmlFor="audit-search-input"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Search Action / Details / User
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="audit-search-input"
                  type="search"
                  placeholder="Search action, details, module..."
                  value={auditSearch}
                  onChange={(e) => {
                    setAuditSearch(e.target.value);
                    setAuditFilteredPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="audit-user-filter"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Staff User
              </label>
              <select
                id="audit-user-filter"
                value={auditUsernameFilter}
                onChange={(e) => {
                  setAuditUsernameFilter(e.target.value);
                  setAuditFilteredPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Users</option>
                {auditUsernameOptions.map((uname) => (
                  <option key={uname} value={uname}>
                    {uname}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="audit-module-filter"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Module
              </label>
              <select
                id="audit-module-filter"
                value={auditModuleFilter}
                onChange={(e) => {
                  setAuditModuleFilter(e.target.value);
                  setAuditFilteredPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Modules</option>
                {auditModuleOptions.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end gap-1.5">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="audit-from-date"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  From
                </label>
                <input
                  id="audit-from-date"
                  type="date"
                  value={auditFromIso}
                  onChange={(e) => {
                    setAuditFromIso(e.target.value);
                    setAuditFilteredPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="audit-to-date"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  To
                </label>
                <input
                  id="audit-to-date"
                  type="date"
                  value={auditToIso}
                  onChange={(e) => {
                    setAuditToIso(e.target.value);
                    setAuditFilteredPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              {hasActiveAuditFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setAuditSearch('');
                    setAuditUsernameFilter('ALL');
                    setAuditModuleFilter('ALL');
                    setAuditFromIso('');
                    setAuditToIso('');
                    setAuditFilteredPage(1);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {logsError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{logsError}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {loadingLogs ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={5} className="py-3.5 px-4">
                          <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                        </td>
                      </tr>
                    ))
                  ) : visibleAuditLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        {hasActiveAuditFilters
                          ? 'No audit log entries match the selected filters.'
                          : 'No audit log events recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    visibleAuditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {formatDateTimeDDMMYYYY(log.timestamp)}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                          {log.username}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {log.module}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {log.details || '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {hasActiveAuditFilters ? (
              <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">
                  Showing {visibleAuditLogs.length} of {filteredAuditLogs.length} filtered entries (Page{' '}
                  {Math.min(auditFilteredPage, totalFilteredAuditPages)} of {totalFilteredAuditPages})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={auditFilteredPage <= 1 || loadingLogs}
                    onClick={() => setAuditFilteredPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={auditFilteredPage >= totalFilteredAuditPages || loadingLogs}
                    onClick={() =>
                      setAuditFilteredPage((p) => Math.min(totalFilteredAuditPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">Page {logPageIndex + 1}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={logPageIndex === 0 || loadingLogs}
                    onClick={() =>
                      void loadAuditPage('prev', logCursors, lastLogDoc, logPageIndex)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!hasNextLogPage || loadingLogs}
                    onClick={() =>
                      void loadAuditPage('next', logCursors, lastLogDoc, logPageIndex)
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: BACKUP (JSON EXPORT) */}
      {activeTab === 'backup' && <AdminBackupPanel />}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Reset password for ${resetTarget.username}`}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Reset Password: {resetTarget.username}
              </h3>
              <button
                type="button"
                aria-label="Close reset password modal"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleResetPasswordSubmit(e)} className="mt-4 space-y-4">
              <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setResetMode('flag')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-medium transition ${
                    resetMode === 'flag'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  Require on Next Login
                </button>
                <button
                  type="button"
                  onClick={() => setResetMode('rotate')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-medium transition ${
                    resetMode === 'rotate'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  Rotate Now
                </button>
              </div>

              {resetMode === 'flag' ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Marks <strong>{resetTarget.fullName}</strong> for mandatory password update. On their next sign-in, they must set a new password (min 8 characters) before accessing any module.
                </p>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Rotates credentials directly via a secondary Firebase Auth instance without disrupting your Admin session.
                  </p>
                  <div>
                    <label
                      htmlFor="rotate-current-pass"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      User&apos;s Current Password
                    </label>
                    <input
                      id="rotate-current-pass"
                      type="password"
                      required
                      value={rotateCurrentPass}
                      onChange={(e) => setRotateCurrentPass(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rotate-new-pass"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      New Password (min 8 characters)
                    </label>
                    <input
                      id="rotate-new-pass"
                      type="password"
                      required
                      minLength={8}
                      value={rotateNewPass}
                      onChange={(e) => setRotateNewPass(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  {resetSubmitting
                    ? 'Applying...'
                    : resetMode === 'flag'
                      ? 'Enforce Password Reset'
                      : 'Rotate Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Demo Data Confirmation Modal */}
      {confirmRemoveDemoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm remove synthetic demo data"
          data-testid="remove-demo-confirm-modal"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                Remove All Synthetic Demo Data
              </h3>
              <button
                type="button"
                aria-label="Close remove demo confirmation modal"
                onClick={() => setConfirmRemoveDemoOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                This will permanently delete every Firestore record marked with{' '}
                <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">
                  isDemo: true
                </code>{' '}
                across all hospital modules (patients, doctors, appointments, wards/beds, billing, pharmacy, inventory, laboratory, emergency, OT, ambulance, HR, insurance, blood bank, radiology, feedback, departments, and notices).
              </p>
              <p className="font-medium text-slate-800 dark:text-slate-200">
                Real hospital records, staff user accounts, branding settings, and audit logs will NOT be removed.
              </p>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                data-testid="cancel-remove-demo-btn"
                onClick={() => setConfirmRemoveDemoOpen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-remove-demo-btn"
                onClick={() => void handleConfirmRemoveDemoData()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                Confirm Remove Demo Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
