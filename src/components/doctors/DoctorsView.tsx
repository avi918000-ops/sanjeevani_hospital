import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  Download,
  Edit3,
  FilePlus2,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_WEEKDAYS,
  type DoctorAvailabilityBlock,
  type DoctorRecord,
  type UserProfile,
  type WeekdayShort,
} from '../../types/hospital';
import {
  formatAvailabilitySummary,
  validateDoctorPayload,
} from '../../utils/clinicalHelpers';
import { loadSyntheticDemoData } from '../../utils/demoDataService';
import {
  createDoctor,
  fetchDoctors,
  fetchDoctorStaffAccounts,
  toggleDoctorActive,
  updateDoctor,
  type DoctorInput,
} from '../../utils/doctorsService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

interface DoctorsViewProps {
  onBookWithDoctor?: (doctorId: string) => void;
}

const DEFAULT_SLOT_BLOCK: DoctorAvailabilityBlock = {
  day: 'Mon',
  startTime: '09:00',
  endTime: '13:00',
  slotMinutes: 30,
};

const EMPTY_DOCTOR_FORM: DoctorInput = {
  fullName: '',
  specialization: '',
  department: '',
  qualification: '',
  consultationFeeInr: 600,
  linkedStaffUid: '',
  linkedStaffUsername: '',
  weeklyAvailability: [{ ...DEFAULT_SLOT_BLOCK }],
};

export const DoctorsView: React.FC<DoctorsViewProps> = ({ onBookWithDoctor }) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [doctorStaffAccounts, setDoctorStaffAccounts] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<DoctorRecord | null>(null);
  const [formState, setFormState] = useState<DoctorInput>(EMPTY_DOCTOR_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const isAdmin = profile?.role === 'Admin';
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadDoctorsList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docsList, staffList] = await Promise.all([
        fetchDoctors(200),
        isAdmin ? fetchDoctorStaffAccounts().catch(() => []) : Promise.resolve([]),
      ]);
      setDoctors(docsList);
      setDoctorStaffAccounts(staffList);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load doctor roster.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadDoctorsList();
  }, [loadDoctorsList]);

  const filteredDoctors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return doctors.filter((d) => {
      if (statusFilter === 'ACTIVE' && !d.active) return false;
      if (statusFilter === 'INACTIVE' && d.active) return false;
      if (!q) return true;
      return (
        d.doctorCode.toLowerCase().includes(q) ||
        d.fullName.toLowerCase().includes(q) ||
        d.specialization.toLowerCase().includes(q) ||
        d.department.toLowerCase().includes(q) ||
        d.qualification.toLowerCase().includes(q)
      );
    });
  }, [doctors, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDoctors.length / pageSize));
  const pagedDoctors = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredDoctors.slice(start, start + pageSize);
  }, [filteredDoctors, page, totalPages]);

  const openCreateModal = () => {
    if (!isAdmin) return;
    setError(null);
    setSuccess(null);
    setEditingDoctor(null);
    setFormState({
      ...EMPTY_DOCTOR_FORM,
      weeklyAvailability: [{ ...DEFAULT_SLOT_BLOCK }],
    });
    setFormOpen(true);
  };

  const openEditModal = (docRecord: DoctorRecord) => {
    if (!isAdmin) return;
    setError(null);
    setSuccess(null);
    setEditingDoctor(docRecord);
    setFormState({
      fullName: docRecord.fullName,
      specialization: docRecord.specialization,
      department: docRecord.department,
      qualification: docRecord.qualification,
      consultationFeeInr: docRecord.consultationFeeInr,
      linkedStaffUid: docRecord.linkedStaffUid || '',
      linkedStaffUsername: docRecord.linkedStaffUsername || '',
      weeklyAvailability:
        docRecord.weeklyAvailability.length > 0
          ? docRecord.weeklyAvailability.map((b) => ({ ...b }))
          : [{ ...DEFAULT_SLOT_BLOCK }],
    });
    setFormOpen(true);
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);

    const validationErr = validateDoctorPayload(formState);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      if (editingDoctor) {
        await updateDoctor(editingDoctor, formState, actor);
        setSuccess(`Updated ${editingDoctor.doctorCode} (${formState.fullName.trim()}).`);
      } else {
        const created = await createDoctor(formState, actor);
        setSelectedDoctor(created);
        setSuccess(`Added ${created.fullName} (${created.doctorCode}) to roster.`);
      }
      setFormOpen(false);
      await loadDoctorsList();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save doctor profile.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (docRecord: DoctorRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    const nextActive = !docRecord.active;
    try {
      await toggleDoctorActive(docRecord, nextActive, actor);
      setSuccess(
        `${docRecord.fullName} (${docRecord.doctorCode}) ${
          nextActive ? 'activated' : 'deactivated'
        }.`,
      );
      await loadDoctorsList();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update doctor status.'));
    }
  };

  const handleLoadDemo = async () => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    setLoadingDemo(true);
    try {
      const res = await loadSyntheticDemoData(actor);
      setSuccess(
        `Loaded ${res.doctorsWritten} synthetic doctors and ${res.patientsWritten} synthetic patients.`,
      );
      await loadDoctorsList();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load synthetic demo data.'));
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      [
        'Code',
        'Doctor Name',
        'Specialization',
        'Department',
        'Qualification',
        'Fee (INR)',
        'Weekly Availability',
        'Status',
      ],
      ...filteredDoctors.map((d) => [
        d.doctorCode,
        d.fullName,
        d.specialization,
        d.department,
        d.qualification,
        String(d.consultationFeeInr),
        formatAvailabilitySummary(d.weeklyAvailability),
        d.active ? 'Active' : 'Deactivated',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doctors-roster-${getTodayIsoDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const addAvailabilityRow = () => {
    if (formState.weeklyAvailability.length >= 21) return;
    setFormState((s) => ({
      ...s,
      weeklyAvailability: [
        ...s.weeklyAvailability,
        { day: 'Wed', startTime: '14:00', endTime: '17:00', slotMinutes: 30 },
      ],
    }));
  };

  const updateAvailabilityRow = (
    idx: number,
    patch: Partial<DoctorAvailabilityBlock>,
  ) => {
    setFormState((s) => ({
      ...s,
      weeklyAvailability: s.weeklyAvailability.map((row, i) =>
        i === idx ? { ...row, ...patch } : row,
      ),
    }));
  };

  const removeAvailabilityRow = (idx: number) => {
    setFormState((s) => ({
      ...s,
      weeklyAvailability: s.weeklyAvailability.filter((_, i) => i !== idx),
    }));
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'records',
      title: dict.ribbon.groupRecords,
      actions: [
        {
          id: 'new',
          label: dict.ribbon.new,
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin'],
          onClick: openCreateModal,
        },
        {
          id: 'edit',
          label: dict.ribbon.edit,
          icon: Edit3,
          allowedRoles: ['Admin'],
          disabled: !selectedDoctor,
          onClick: () => selectedDoctor && openEditModal(selectedDoctor),
        },
        {
          id: 'toggle-active',
          label: selectedDoctor?.active === false ? 'Activate' : 'Deactivate',
          icon: selectedDoctor?.active === false ? UserCheck : UserX,
          tone: selectedDoctor?.active === false ? 'default' : 'danger',
          allowedRoles: ['Admin'],
          disabled: !selectedDoctor,
          onClick: () => selectedDoctor && void handleToggleActive(selectedDoctor),
        },
      ],
    },
    {
      id: 'tools',
      title: dict.ribbon.groupTools,
      actions: [
        {
          id: 'refresh',
          label: dict.ribbon.refresh,
          icon: RefreshCw,
          disabled: loading,
          onClick: () => void loadDoctorsList(),
        },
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
          onClick: handleExportCsv,
        },
        {
          id: 'load-demo',
          label: loadingDemo ? 'Loading...' : 'Load Demo Data',
          icon: Database,
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: loadingDemo,
          onClick: () => void handleLoadDemo(),
        },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Doctors &amp; Duty Roster
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Consultant Directory, Fees (INR) &amp; Weekly Slot Schedules
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            data-testid="new-doctor-button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <FilePlus2 className="w-4 h-4" />
            Add Doctor
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="doctor-search-input"
              aria-label="Search doctors by name, specialization, or department"
              placeholder="Search doctor, specialization, department..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div
            role="group"
            aria-label="Filter doctor status"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            {(['ACTIVE', 'INACTIVE', 'ALL'] as const).map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                onClick={() => {
                  setStatusFilter(statusKey);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                  statusFilter === statusKey
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {statusKey === 'ACTIVE' ? (
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                ) : statusKey === 'INACTIVE' ? (
                  <UserX className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Users className="w-3.5 h-3.5 shrink-0" />
                )}
                {statusKey === 'ACTIVE'
                  ? 'Active'
                  : statusKey === 'INACTIVE'
                    ? 'Inactive'
                    : 'All'}
              </button>
            ))}
          </div>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {filteredDoctors.length} doctor{filteredDoctors.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* Doctors Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Consultant</th>
                <th className="py-3 px-4">Department &amp; Specialization</th>
                <th className="py-3 px-4">Fee (INR)</th>
                <th className="py-3 px-4">Weekly Availability</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="py-3.5 px-4">
                      <div className="h-5 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : pagedDoctors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No doctors in roster
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Add doctors with consultation fees and weekly availability slots to enable appointment booking.
                    </p>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Add First Doctor
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedDoctors.map((docItem) => {
                  const isSelected = selectedDoctor?.id === docItem.id;
                  return (
                    <tr
                      key={docItem.id}
                      onClick={() => setSelectedDoctor(docItem)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0B4A8B] dark:text-blue-400 whitespace-nowrap">
                        {docItem.doctorCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {docItem.fullName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {docItem.qualification}
                        </div>
                        {docItem.linkedStaffUsername && (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            Login: @{docItem.linkedStaffUsername}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {docItem.department}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {docItem.specialization}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        {formatINR(docItem.consultationFeeInr)}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        {docItem.weeklyAvailability.length === 0 ? (
                          <span className="text-xs text-slate-400">No slots configured</span>
                        ) : (
                          <div className="space-y-0.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                            {docItem.weeklyAvailability.slice(0, 3).map((b, i) => (
                              <div key={i} className="flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>
                                  {b.day} {b.startTime}&ndash;{b.endTime} ({b.slotMinutes}m)
                                </span>
                              </div>
                            ))}
                            {docItem.weeklyAvailability.length > 3 && (
                              <div className="text-[11px] text-slate-400">
                                +{docItem.weeklyAvailability.length - 3} more shift(s)
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        {docItem.active ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-end whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {onBookWithDoctor &&
                            (profile?.role === 'Admin' || profile?.role === 'Receptionist') &&
                            docItem.active && (
                              <button
                                type="button"
                                onClick={() => onBookWithDoctor(docItem.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1 text-xs font-medium text-[#0B4A8B] dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70"
                              >
                                <CalendarPlus className="w-3 h-3" />
                                Book
                              </button>
                            )}

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(docItem)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(docItem)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
                                  docItem.active
                                    ? 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                                    : 'border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                {docItem.active ? (
                                  <UserX className="w-3 h-3 shrink-0" />
                                ) : (
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                )}
                                {docItem.active ? 'Deactivate' : 'Activate'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            Showing {pagedDoctors.length} of {filteredDoctors.length} doctors (Page{' '}
            {Math.min(page, totalPages)} of {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Doctor Modal */}
      {formOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingDoctor ? 'Edit Doctor Profile' : 'Add New Doctor'}
        >
          <div className="w-full max-w-3xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingDoctor
                    ? `Edit Doctor · ${editingDoctor.doctorCode}`
                    : 'Add Consultant to Roster'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure consultation fee (₹), weekly slots, and optional staff portal account link.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close doctor form"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveDoctor(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="doc-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Doctor Full Name *
                  </label>
                  <input
                    id="doc-name"
                    type="text"
                    required
                    value={formState.fullName}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, fullName: e.target.value }))
                    }
                    placeholder="e.g. Dr. Ananya Deshmukh"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-department"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Department *
                  </label>
                  <input
                    id="doc-department"
                    type="text"
                    required
                    value={formState.department}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, department: e.target.value }))
                    }
                    placeholder="e.g. Cardiology"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-spec"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Specialization *
                  </label>
                  <input
                    id="doc-spec"
                    type="text"
                    required
                    value={formState.specialization}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        specialization: e.target.value,
                      }))
                    }
                    placeholder="e.g. Interventional Cardiology"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-qual"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Qualification *
                  </label>
                  <input
                    id="doc-qual"
                    type="text"
                    required
                    value={formState.qualification}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        qualification: e.target.value,
                      }))
                    }
                    placeholder="e.g. MBBS, MD, DM"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-fee"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Consultation Fee (INR ₹) *
                  </label>
                  <input
                    id="doc-fee"
                    type="number"
                    min={0}
                    max={1000000}
                    required
                    value={formState.consultationFeeInr}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        consultationFeeInr: Number(e.target.value || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="doc-staff-link"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Linked Doctor Staff Account (for Doctor login scope)
                  </label>
                  <select
                    id="doc-staff-link"
                    value={formState.linkedStaffUid}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const match = doctorStaffAccounts.find((u) => u.uid === uid);
                      setFormState((s) => ({
                        ...s,
                        linkedStaffUid: uid,
                        linkedStaffUsername: match?.username || '',
                      }));
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Not linked to staff login</option>
                    {doctorStaffAccounts.map((acc) => (
                      <option key={acc.uid} value={acc.uid}>
                        {acc.fullName} (@{acc.username})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Weekly Availability Slots Builder */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Weekly Availability Slots
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Used to generate bookable time slots when scheduling appointments.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addAvailabilityRow}
                    disabled={formState.weeklyAvailability.length >= 21}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Shift
                  </button>
                </div>

                {formState.weeklyAvailability.length === 0 ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    No weekly availability added. Add at least one shift block so Receptionists can book slots.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                    {formState.weeklyAvailability.map((block, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/70 dark:bg-slate-950/40"
                      >
                        <select
                          aria-label={`Shift ${idx + 1} weekday`}
                          value={block.day}
                          onChange={(e) =>
                            updateAvailabilityRow(idx, {
                              day: e.target.value as WeekdayShort,
                            })
                          }
                          className="sm:col-span-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                        >
                          {ALL_WEEKDAYS.map((day) => (
                            <option key={day} value={day}>
                              {day}
                            </option>
                          ))}
                        </select>

                        <input
                          type="time"
                          aria-label={`Shift ${idx + 1} start time`}
                          value={block.startTime}
                          onChange={(e) =>
                            updateAvailabilityRow(idx, { startTime: e.target.value })
                          }
                          className="sm:col-span-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs tabular-nums"
                        />

                        <input
                          type="time"
                          aria-label={`Shift ${idx + 1} end time`}
                          value={block.endTime}
                          onChange={(e) =>
                            updateAvailabilityRow(idx, { endTime: e.target.value })
                          }
                          className="sm:col-span-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs tabular-nums"
                        />

                        <select
                          aria-label={`Shift ${idx + 1} slot duration`}
                          value={block.slotMinutes}
                          onChange={(e) =>
                            updateAvailabilityRow(idx, {
                              slotMinutes: Number(e.target.value),
                            })
                          }
                          className="sm:col-span-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs tabular-nums"
                        >
                          {[15, 20, 30, 45, 60].map((m) => (
                            <option key={m} value={m}>
                              {m}m
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          aria-label={`Remove shift ${idx + 1}`}
                          onClick={() => removeAvailabilityRow(idx)}
                          className="sm:col-span-1 inline-flex items-center justify-center p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submitting
                    ? 'Saving...'
                    : editingDoctor
                      ? 'Save Changes'
                      : 'Add Doctor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
