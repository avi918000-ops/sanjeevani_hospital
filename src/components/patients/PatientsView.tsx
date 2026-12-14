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
  Eye,
  FilePlus2,
  Phone,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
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
  ALL_BLOOD_GROUPS,
  ALL_GENDERS,
  type AppointmentRecord,
  type BloodGroup,
  type Gender,
  type PatientFeedbackRecord,
  type PatientRecord,
} from '../../types/hospital';
import { validatePatientPayload } from '../../utils/clinicalHelpers';
import { loadSyntheticDemoData } from '../../utils/demoDataService';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import {
  createPatient,
  fetchPatientAppointmentsHistory,
  fetchPatients,
  togglePatientActive,
  updatePatient,
  type PatientInput,
} from '../../utils/patientsService';
import { fetchFeedbackForPatient } from '../../utils/feedbackService';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

interface PatientsViewProps {
  onBookAppointmentForPatient?: (patientId: string) => void;
}

const EMPTY_FORM: PatientInput = {
  fullName: '',
  age: 30,
  gender: 'Male',
  phone: '',
  address: '',
  bloodGroup: 'O+',
  emergencyContact: '',
  allergies: '',
  registrationIsoDate: getTodayIsoDate(),
};

export const PatientsView: React.FC<PatientsViewProps> = ({
  onBookAppointmentForPatient,
}) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [selectedPatient, setSelectedPatient] = useState<PatientRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientRecord | null>(null);
  const [formState, setFormState] = useState<PatientInput>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  // Patient History Drawer/Modal
  const [timelinePatient, setTimelinePatient] = useState<PatientRecord | null>(null);
  const [timelineAppointments, setTimelineAppointments] = useState<AppointmentRecord[]>([]);
  const [timelineFeedback, setTimelineFeedback] = useState<PatientFeedbackRecord[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadPatientsList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPatients(300);
      setPatients(list);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load patients from Firestore.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPatientsList();
  }, [loadPatientsList]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return patients.filter((p) => {
      if (statusFilter === 'ACTIVE' && !p.active) return false;
      if (statusFilter === 'INACTIVE' && p.active) return false;
      if (!q) return true;
      return (
        p.uhid.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.bloodGroup.toLowerCase().includes(q) ||
        (p.allergies || '').toLowerCase().includes(q)
      );
    });
  }, [patients, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPatients.length / pageSize));
  const pagedPatients = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredPatients.slice(start, start + pageSize);
  }, [filteredPatients, page, totalPages]);

  const openCreateModal = () => {
    setError(null);
    setSuccess(null);
    setEditingPatient(null);
    setFormState({ ...EMPTY_FORM, registrationIsoDate: getTodayIsoDate() });
    setFormOpen(true);
  };

  const openEditModal = (patient: PatientRecord) => {
    setError(null);
    setSuccess(null);
    setEditingPatient(patient);
    setFormState({
      fullName: patient.fullName,
      age: patient.age,
      gender: patient.gender,
      phone: patient.phone,
      address: patient.address || '',
      bloodGroup: patient.bloodGroup,
      emergencyContact: patient.emergencyContact || '',
      allergies: patient.allergies || '',
      registrationIsoDate: patient.registrationIsoDate || getTodayIsoDate(),
    });
    setFormOpen(true);
  };

  const openTimelineModal = async (patient: PatientRecord) => {
    if (!actor) return;
    setTimelinePatient(patient);
    setTimelineAppointments([]);
    setTimelineFeedback([]);
    setTimelineError(null);
    setLoadingTimeline(true);
    try {
      const [history, fbList] = await Promise.all([
        fetchPatientAppointmentsHistory(patient.id, actor),
        fetchFeedbackForPatient(patient.id),
      ]);
      setTimelineAppointments(history);
      setTimelineFeedback(fbList);
    } catch (err) {
      setTimelineError(
        formatReadableFirestoreError(err, 'Unable to load patient appointment history.'),
      );
    } finally {
      setLoadingTimeline(false);
    }
  };

  const handleSavePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;

    setError(null);
    setSuccess(null);

    const validationErr = validatePatientPayload(formState);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      if (editingPatient) {
        await updatePatient(editingPatient, formState, actor);
        setSuccess(`Updated patient ${editingPatient.uhid} (${formState.fullName.trim()}).`);
      } else {
        const created = await createPatient(formState, actor);
        setSelectedPatient(created);
        setSuccess(
          `Registered patient ${created.fullName} with auto-generated UHID ${created.uhid}.`,
        );
      }
      setFormOpen(false);
      await loadPatientsList();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save patient record.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (patient: PatientRecord) => {
    if (!actor) return;
    setError(null);
    setSuccess(null);
    const nextActive = !patient.active;
    try {
      await togglePatientActive(patient, nextActive, actor);
      setSuccess(
        `Patient ${patient.uhid} (${patient.fullName}) ${
          nextActive ? 'reactivated' : 'deactivated'
        }.`,
      );
      if (selectedPatient?.id === patient.id) {
        setSelectedPatient({ ...patient, active: nextActive });
      }
      await loadPatientsList();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update patient status.'));
    }
  };

  const handleLoadDemo = async () => {
    if (!actor || actor.role !== 'Admin') return;
    setError(null);
    setSuccess(null);
    setLoadingDemo(true);
    try {
      const res = await loadSyntheticDemoData(actor);
      setSuccess(
        `Loaded ${res.patientsWritten} synthetic patients and ${res.doctorsWritten} synthetic doctors (${res.alreadyLoadedCount} existing demo records preserved).`,
      );
      await loadPatientsList();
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
        'UHID',
        'Full Name',
        'Age',
        'Gender',
        'Phone',
        'Blood Group',
        'Allergies',
        'Emergency Contact',
        'Address',
        'Registration Date',
        'Status',
      ],
      ...filteredPatients.map((p) => [
        p.uhid,
        p.fullName,
        String(p.age),
        p.gender,
        p.phone,
        p.bloodGroup,
        p.allergies || 'None known',
        p.emergencyContact || '',
        p.address || '',
        formatIsoDateToDDMMYYYY(p.registrationIsoDate),
        p.active ? 'Active' : 'Deactivated',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `patients-registry-${getTodayIsoDate()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const canModify =
    profile?.role === 'Admin' ||
    profile?.role === 'Receptionist' ||
    profile?.role === 'Doctor';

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
          allowedRoles: ['Admin', 'Receptionist', 'Doctor'],
          onClick: openCreateModal,
        },
        {
          id: 'view',
          label: 'Timeline',
          icon: Eye,
          disabled: !selectedPatient,
          onClick: () => selectedPatient && void openTimelineModal(selectedPatient),
        },
        {
          id: 'edit',
          label: dict.ribbon.edit,
          icon: Edit3,
          allowedRoles: ['Admin', 'Receptionist', 'Doctor'],
          disabled: !selectedPatient,
          onClick: () => selectedPatient && openEditModal(selectedPatient),
        },
        {
          id: 'toggle-active',
          label: selectedPatient?.active === false ? 'Activate' : 'Deactivate',
          icon: selectedPatient?.active === false ? UserCheck : UserX,
          tone: selectedPatient?.active === false ? 'default' : 'danger',
          allowedRoles: ['Admin', 'Receptionist', 'Doctor'],
          disabled: !selectedPatient,
          onClick: () => selectedPatient && void handleToggleActive(selectedPatient),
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
          onClick: () => void loadPatientsList(),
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
            Patient Registration &amp; EMR
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; UHID Registry, Allergies &amp; Longitudinal History
          </p>
        </div>

        {canModify && (
          <button
            type="button"
            data-testid="new-patient-button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <FilePlus2 className="w-4 h-4" />
            Register Patient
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
              data-testid="patient-search-input"
              aria-label="Search patients by UHID, name, phone, or allergy"
              placeholder="Search UHID, patient name, phone, blood group..."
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
            aria-label="Filter patient status"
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
                    ? 'Deactivated'
                    : 'All'}
              </button>
            ))}
          </div>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {filteredPatients.length} patient{filteredPatients.length === 1 ? '' : 's'}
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

      {/* Patients Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">UHID</th>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Phone &amp; Emergency</th>
                <th className="py-3 px-4">Blood / Allergies</th>
                <th className="py-3 px-4">Registered</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="py-3.5 px-4">
                      <div className="h-5 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : pagedPatients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No patient records found
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Register a new patient to auto-generate a hospital UHID or adjust your search filter.
                    </p>
                    {canModify && (
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        Register First Patient
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedPatients.map((p) => {
                  const isSelected = selectedPatient?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPatient(p)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0B4A8B] dark:text-blue-400 tabular-nums whitespace-nowrap">
                        {p.uhid}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {p.fullName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {p.age} yrs &middot; {p.gender}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                          {p.phone}
                        </div>
                        {p.emergencyContact && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                            ICE: {p.emergencyContact}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {p.bloodGroup}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                          Allergies: {p.allergies || 'None known'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        {formatIsoDateToDDMMYYYY(p.registrationIsoDate)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        {p.active ? (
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
                      <td
                        className="py-3 px-4 text-end whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openTimelineModal(p)}
                            aria-label={`View history for ${p.fullName}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Eye className="w-3 h-3" />
                            History
                          </button>
                          {canModify && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                aria-label={`Edit ${p.fullName}`}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(p)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
                                  p.active
                                    ? 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                                    : 'border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                }`}
                              >
                                {p.active ? (
                                  <UserX className="w-3 h-3 shrink-0" />
                                ) : (
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                )}
                                {p.active ? 'Deactivate' : 'Activate'}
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

        {/* Pagination */}
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            Showing {pagedPatients.length} of {filteredPatients.length} patients (Page{' '}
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

      {/* Create / Edit Patient Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={editingPatient ? 'Edit Patient Record' : 'Register New Patient'}
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingPatient
                    ? `Edit Patient · ${editingPatient.uhid}`
                    : 'Register New Patient (Auto UHID)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All timestamps &amp; UHID numbers are assigned securely on save.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close patient form"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSavePatient(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="pat-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Patient Full Name *
                  </label>
                  <input
                    id="pat-name"
                    type="text"
                    required
                    value={formState.fullName}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, fullName: e.target.value }))
                    }
                    placeholder="e.g. Ramesh Verma (Demo)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pat-age"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Age (Years) *
                  </label>
                  <input
                    id="pat-age"
                    type="number"
                    min={0}
                    max={150}
                    required
                    value={formState.age}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        age: Number(e.target.value || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pat-gender"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Gender *
                  </label>
                  <select
                    id="pat-gender"
                    value={formState.gender}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, gender: e.target.value as Gender }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {ALL_GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pat-phone"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Phone Number *
                  </label>
                  <input
                    id="pat-phone"
                    type="tel"
                    required
                    value={formState.phone}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, phone: e.target.value }))
                    }
                    placeholder="+91 90000 00101"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pat-blood"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Blood Group *
                  </label>
                  <select
                    id="pat-blood"
                    value={formState.bloodGroup}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        bloodGroup: e.target.value as BloodGroup,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {ALL_BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pat-ice"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Emergency Contact
                  </label>
                  <input
                    id="pat-ice"
                    type="text"
                    value={formState.emergencyContact}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        emergencyContact: e.target.value,
                      }))
                    }
                    placeholder="Name & phone"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pat-reg-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Registration Date *
                  </label>
                  <input
                    id="pat-reg-date"
                    type="date"
                    required
                    value={formState.registrationIsoDate}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        registrationIsoDate: e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="pat-address"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Address
                  </label>
                  <input
                    id="pat-address"
                    type="text"
                    value={formState.address}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, address: e.target.value }))
                    }
                    placeholder="House / Street / City"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="pat-allergies"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Known Allergies
                  </label>
                  <textarea
                    id="pat-allergies"
                    rows={2}
                    value={formState.allergies}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, allergies: e.target.value }))
                    }
                    placeholder="e.g. Penicillin, Peanuts (leave blank for None known)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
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
                    : editingPatient
                      ? 'Save Changes'
                      : 'Register Patient'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Patient Detail & History Timeline Modal */}
      {timelinePatient && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Patient History: ${timelinePatient.fullName}`}
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-bold text-[#0B4A8B] dark:text-blue-400">
                    {timelinePatient.uhid}
                  </span>
                  <span>&middot;</span>
                  <span>
                    {timelinePatient.age} yrs &middot; {timelinePatient.gender}
                  </span>
                  <span>&middot;</span>
                  <span>Blood: {timelinePatient.bloodGroup}</span>
                </div>
                <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {timelinePatient.fullName}
                </h2>
              </div>

              <button
                type="button"
                aria-label="Close patient history"
                onClick={() => setTimelinePatient(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-950/50 rounded-lg p-4 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="tabular-nums">{timelinePatient.phone}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Emergency: </span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {timelinePatient.emergencyContact || '—'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 dark:text-slate-400">Address: </span>
                <span className="text-slate-800 dark:text-slate-200">
                  {timelinePatient.address || '—'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 dark:text-slate-400">Allergies: </span>
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  {timelinePatient.allergies || 'None known'}
                </span>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Patient History Timeline
                </h3>
                {profile?.role === 'Doctor' && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Showing appointments assigned to you
                  </span>
                )}
              </div>

              {timelineError && (
                <div className="mb-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                  {timelineError}
                </div>
              )}

              <div className="space-y-3 max-h-72 overflow-y-auto pe-1">
                {loadingTimeline ? (
                  <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                ) : (
                  <>
                    {timelineAppointments.map((appt) => (
                      <div
                        key={appt.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs flex items-start justify-between gap-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">
                              {appt.appointmentNumber}
                            </span>
                            <span className="text-slate-400">&middot;</span>
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {appt.doctorName}
                            </span>
                            <span className="text-slate-500">({appt.doctorDepartment})</span>
                          </div>
                          <p className="mt-1 text-slate-600 dark:text-slate-300 tabular-nums">
                            {formatIsoDateToDDMMYYYY(appt.appointmentIsoDate)} at {appt.timeSlot}
                          </p>
                          {appt.notes && (
                            <p className="mt-1 text-slate-500 dark:text-slate-400">
                              Notes: {appt.notes}
                            </p>
                          )}
                        </div>
                        <span className="font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                          {appt.status}
                        </span>
                      </div>
                    ))}

                    {timelineFeedback.map((fb) => (
                      <div
                        key={fb.id}
                        className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3 text-xs flex items-start justify-between gap-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                            <span>Visit Feedback: {fb.rating} / 5</span>
                            {fb.appointmentNumber && (
                              <span className="font-mono text-[11px]">({fb.appointmentNumber})</span>
                            )}
                          </div>
                          {fb.comment && (
                            <p className="mt-1 text-slate-700 dark:text-slate-300">{fb.comment}</p>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {formatIsoDateToDDMMYYYY(fb.visitIsoDate)}
                        </span>
                      </div>
                    ))}

                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 text-xs flex items-center gap-2.5">
                      <Clock className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Patient Registered ({timelinePatient.uhid})
                        </span>
                        <span className="ms-2 text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatIsoDateToDDMMYYYY(timelinePatient.registrationIsoDate)}
                        </span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              {onBookAppointmentForPatient &&
                (profile?.role === 'Admin' || profile?.role === 'Receptionist') &&
                timelinePatient.active && (
                  <button
                    type="button"
                    onClick={() => {
                      const patId = timelinePatient.id;
                      setTimelinePatient(null);
                      onBookAppointmentForPatient(patId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Book Appointment
                  </button>
                )}

              <button
                type="button"
                onClick={() => setTimelinePatient(null)}
                className="ms-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
