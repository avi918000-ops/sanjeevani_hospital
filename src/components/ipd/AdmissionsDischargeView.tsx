import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_DISCHARGE_CONDITIONS,
  type AdmissionRecord,
  type AdmissionStatus,
  type BedRecord,
  type DischargeCondition,
  type DoctorRecord,
  type PatientRecord,
} from '../../types/hospital';
import {
  admitPatientToBed,
  BedOccupancyError,
  dischargePatient,
  fetchAdmissions,
  fetchBeds,
  updateDischargeSummaryText,
} from '../../utils/bedsAdmissionsService';
import { fetchDoctors } from '../../utils/doctorsService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  getNowTimeHHMM,
  validateAdmissionPayload,
  validateDischargeSummaryPayload,
} from '../../utils/phase4Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

const PAGE_SIZE = 12;

export const AdmissionsDischargeView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | AdmissionStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  // Admit Patient Modal
  const [admitModalOpen, setAdmitModalOpen] = useState(false);
  const [admitPatientId, setAdmitPatientId] = useState('');
  const [admitDoctorId, setAdmitDoctorId] = useState('');
  const [admitBedId, setAdmitBedId] = useState('');
  const [admitDate, setAdmitDate] = useState(getTodayIsoDate());
  const [admitReason, setAdmitReason] = useState('');
  const [admitDiagnosis, setAdmitDiagnosis] = useState('');
  const [savingAdmit, setSavingAdmit] = useState(false);
  const [admitError, setAdmitError] = useState<string | null>(null);

  // Discharge / Summary Form Modal
  const [dischargeTarget, setDischargeTarget] = useState<AdmissionRecord | null>(null);
  const [isEditingExistingSummary, setIsEditingExistingSummary] = useState(false);
  const [dischargeDate, setDischargeDate] = useState(getTodayIsoDate());
  const [dischargeCondition, setDischargeCondition] =
    useState<Exclude<DischargeCondition, ''>>('Stable');
  const [finalDiagnosis, setFinalDiagnosis] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');
  const [treatmentGiven, setTreatmentGiven] = useState('');
  const [medicationsOnDischarge, setMedicationsOnDischarge] = useState('');
  const [followUpInstructions, setFollowUpInstructions] = useState('');
  const [savingDischarge, setSavingDischarge] = useState(false);
  const [dischargeError, setDischargeError] = useState<string | null>(null);

  // Printable Discharge Summary Modal
  const [printTarget, setPrintTarget] = useState<AdmissionRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [admRows, bedRows, patRows, docRows] = await Promise.all([
        fetchAdmissions(),
        fetchBeds(),
        fetchPatients(),
        fetchDoctors(),
      ]);
      setAdmissions(admRows);
      setBeds(bedRows);
      setPatients(patRows.filter((p) => p.active));
      setDoctors(docRows.filter((d) => d.active));
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load admissions and discharges.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const availableBeds = useMemo(
    () => beds.filter((b) => b.active && b.status === 'Available'),
    [beds],
  );

  const activeAdmittedPatientIds = useMemo(() => {
    const s = new Set<string>();
    for (const adm of admissions) {
      if (adm.status === 'Admitted') s.add(adm.patientId);
    }
    return s;
  }, [admissions]);

  const filteredAdmissions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return admissions.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.admissionNumber.toLowerCase().includes(q) ||
        a.patientName.toLowerCase().includes(q) ||
        a.patientUhid.toLowerCase().includes(q) ||
        a.wardName.toLowerCase().includes(q) ||
        a.bedNumber.toLowerCase().includes(q) ||
        a.doctorName.toLowerCase().includes(q)
      );
    });
  }, [admissions, statusFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredAdmissions.length / PAGE_SIZE));
  const pagedAdmissions = filteredAdmissions.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchTerm]);

  const admittedCount = admissions.filter((a) => a.status === 'Admitted').length;
  const dischargedCount = admissions.filter((a) => a.status === 'Discharged').length;

  const openAdmitModal = () => {
    const eligible = patients.filter((p) => !activeAdmittedPatientIds.has(p.id));
    setAdmitPatientId(eligible[0]?.id ?? patients[0]?.id ?? '');
    setAdmitDoctorId(doctors[0]?.id ?? '');
    setAdmitBedId(availableBeds[0]?.id ?? '');
    setAdmitDate(getTodayIsoDate());
    setAdmitReason('');
    setAdmitDiagnosis('');
    setAdmitError(null);
    setAdmitModalOpen(true);
  };

  const handleAdmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const errText = validateAdmissionPayload({
      patientId: admitPatientId,
      doctorId: admitDoctorId,
      bedId: admitBedId,
      admissionIsoDate: admitDate,
      admissionReason: admitReason,
    });
    if (errText) {
      setAdmitError(errText);
      return;
    }

    const patient = patients.find((p) => p.id === admitPatientId);
    const doctor = doctors.find((d) => d.id === admitDoctorId);
    const bed = beds.find((b) => b.id === admitBedId);
    if (!patient || !doctor || !bed) {
      setAdmitError('Selected patient, doctor, or bed is unavailable.');
      return;
    }

    setSavingAdmit(true);
    setAdmitError(null);
    try {
      const adm = await admitPatientToBed(
        {
          patient,
          doctor,
          bed,
          admissionIsoDate: admitDate,
          admissionTime: getNowTimeHHMM(),
          admissionReason: admitReason,
          diagnosis: admitDiagnosis || admitReason,
        },
        actor,
      );
      setAdmitModalOpen(false);
      setNoticeMsg(
        `Admitted ${patient.fullName} (${adm.admissionNumber}) to ${bed.ward} · Bed ${bed.bedNumber}.`,
      );
      await loadData();
    } catch (err) {
      setAdmitError(
        err instanceof BedOccupancyError
          ? err.message
          : formatReadableFirestoreError(err, 'Failed to admit patient.'),
      );
    } finally {
      setSavingAdmit(false);
    }
  };

  const openDischargeForm = (adm: AdmissionRecord, editExisting: boolean) => {
    setDischargeTarget(adm);
    setIsEditingExistingSummary(editExisting);
    setDischargeDate(adm.dischargeIsoDate || getTodayIsoDate());
    setDischargeCondition(
      (adm.dischargeCondition as Exclude<DischargeCondition, ''>) || 'Stable',
    );
    setFinalDiagnosis(adm.diagnosis || adm.admissionReason);
    setClinicalSummary(adm.clinicalSummary || '');
    setTreatmentGiven(adm.treatmentGiven || '');
    setMedicationsOnDischarge(adm.medicationsOnDischarge || '');
    setFollowUpInstructions(adm.followUpInstructions || '');
    setDischargeError(null);
  };

  const handleDischargeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !dischargeTarget) return;

    const validationErr = validateDischargeSummaryPayload({
      dischargeIsoDate: dischargeDate,
      dischargeCondition,
      clinicalSummary,
    });
    if (validationErr) {
      setDischargeError(validationErr);
      return;
    }

    setSavingDischarge(true);
    setDischargeError(null);
    try {
      if (isEditingExistingSummary) {
        await updateDischargeSummaryText(
          dischargeTarget.id,
          {
            diagnosis: finalDiagnosis,
            dischargeCondition,
            clinicalSummary,
            treatmentGiven,
            medicationsOnDischarge,
            followUpInstructions,
          },
          actor,
        );
        setNoticeMsg(
          `Discharge summary updated for ${dischargeTarget.patientName} (${dischargeTarget.admissionNumber}).`,
        );
      } else {
        await dischargePatient(
          {
            admission: dischargeTarget,
            dischargeIsoDate: dischargeDate,
            dischargeTime: getNowTimeHHMM(),
            dischargeCondition,
            diagnosis: finalDiagnosis,
            clinicalSummary,
            treatmentGiven,
            medicationsOnDischarge,
            followUpInstructions,
          },
          actor,
          profile?.fullName || actor.username,
        );
        setNoticeMsg(
          `Discharged ${dischargeTarget.patientName} (${dischargeTarget.admissionNumber}). Bed ${dischargeTarget.bedNumber} is now Available.`,
        );
      }
      setDischargeTarget(null);
      await loadData();
    } catch (err) {
      setDischargeError(
        err instanceof BedOccupancyError
          ? err.message
          : formatReadableFirestoreError(err, 'Failed to process discharge.'),
      );
    } finally {
      setSavingDischarge(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Admission #',
      'Patient',
      'UHID',
      'Ward',
      'Bed',
      'Doctor',
      'Admitted Date',
      'Discharge Date',
      'Status',
      'Condition',
    ];
    const rows = filteredAdmissions.map((a) => [
      a.admissionNumber,
      a.patientName,
      a.patientUhid,
      a.wardName,
      a.bedNumber,
      a.doctorName,
      formatIsoDateToDDMMYYYY(a.admissionIsoDate),
      a.dischargeIsoDate ? formatIsoDateToDDMMYYYY(a.dischargeIsoDate) : '',
      a.status,
      a.dischargeCondition,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ipd-admissions-discharges-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'ipd-actions',
      title: 'IPD Actions',
      actions: [
        {
          id: 'admit-patient',
          label: 'Admit Patient',
          icon: UserPlus,
          onClick: openAdmitModal,
          disabled: availableBeds.length === 0,
          tone: 'primary',
        },
      ],
    },
    {
      id: 'data-print',
      title: 'Data & Print',
      actions: [
        {
          id: 'refresh',
          label: 'Refresh',
          icon: RefreshCw,
          onClick: () => void loadData(),
        },
        {
          id: 'export',
          label: 'Export CSV',
          icon: Download,
          onClick: handleExportCsv,
          disabled: filteredAdmissions.length === 0,
        },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          IPD Admissions &amp; Discharge Summaries
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage inpatient admissions, doctor discharge notes, automatic bed release on discharge, and printable summaries.
        </p>
      </div>

      {noticeMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{noticeMsg}</span>
          <button type="button" onClick={() => setNoticeMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
            Currently Admitted
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {admittedCount}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Discharged Patients
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {dischargedCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Available Beds Ready</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {availableBeds.length}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search admission #, patient name, UHID, bed, or doctor..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AdmissionStatus)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          >
            <option value="ALL">All Admissions</option>
            <option value="Admitted">Currently Admitted</option>
            <option value="Discharged">Discharged</option>
          </select>
        </div>

        {loading ? (
          <div className="p-12 flex items-center justify-center gap-3 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
            <span>Loading inpatient admissions...</span>
          </div>
        ) : pagedAdmissions.length === 0 ? (
          <div className="p-12 text-center">
            <BedDouble className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              No admissions found.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Admit a patient to an available bed from Wards &amp; Beds or the button above.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Admission #</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Ward &amp; Bed</th>
                  <th className="py-3 px-4">Doctor</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedAdmissions.map((adm) => (
                  <tr key={adm.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {adm.admissionNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {adm.patientName}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {adm.patientUhid} · {adm.patientAge}y {adm.patientGender}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {adm.wardName}
                      </div>
                      <div className="text-xs text-slate-500">Bed {adm.bedNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800 dark:text-slate-200">{adm.doctorName}</div>
                      <div className="text-xs text-slate-500">{adm.doctorDepartment}</div>
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      <div>Adm: {formatIsoDateToDDMMYYYY(adm.admissionIsoDate)}</div>
                      {adm.dischargeIsoDate && (
                        <div>Dis: {formatIsoDateToDDMMYYYY(adm.dischargeIsoDate)}</div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {adm.status === 'Admitted' ? (
                        <span className="inline-flex rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                          Admitted
                        </span>
                      ) : (
                        <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                          Discharged ({adm.dischargeCondition || 'Stable'})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {adm.status === 'Admitted' ? (
                          <button
                            type="button"
                            onClick={() => openDischargeForm(adm, false)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Discharge
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openDischargeForm(adm, true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Edit Summary
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintTarget(adm)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Print Summary
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>
              Page {page} of {totalPages} ({filteredAdmissions.length} records)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                Previous
              </button>
              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ADMIT PATIENT MODAL */}
      {admitModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                New IPD Admission
              </h2>
              <button type="button" onClick={() => setAdmitModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {admitError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {admitError}
              </div>
            )}
            <form onSubmit={(e) => void handleAdmitSubmit(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Patient *</label>
                <select
                  required
                  value={admitPatientId}
                  onChange={(e) => setAdmitPatientId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {patients.map((p) => {
                    const already = activeAdmittedPatientIds.has(p.id);
                    return (
                      <option key={p.id} value={p.id} disabled={already}>
                        {p.fullName} ({p.uhid}){already ? ' — Already Admitted' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Doctor *</label>
                  <select
                    required
                    value={admitDoctorId}
                    onChange={(e) => setAdmitDoctorId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} ({d.department})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Available Bed *</label>
                  <select
                    required
                    value={admitBedId}
                    onChange={(e) => setAdmitBedId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {availableBeds.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.ward} · Bed {b.bedNumber} ({formatINR(b.dailyChargeInr)}/day)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Admission Date</label>
                  <input
                    required
                    type="date"
                    value={admitDate}
                    onChange={(e) => setAdmitDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Diagnosis</label>
                  <input
                    value={admitDiagnosis}
                    onChange={(e) => setAdmitDiagnosis(e.target.value)}
                    placeholder="Primary clinical diagnosis"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Admission Reason *
                </label>
                <textarea
                  required
                  rows={2}
                  value={admitReason}
                  onChange={(e) => setAdmitReason(e.target.value)}
                  placeholder="Clinical reason for IPD admission..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdmitModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdmit || availableBeds.length === 0 || patients.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingAdmit ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <UserPlus className="w-3.5 h-3.5 shrink-0" />}
                  Confirm Admission
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISCHARGE & SUMMARY FORM MODAL */}
      {dischargeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isEditingExistingSummary
                    ? 'Edit Discharge Summary'
                    : 'Discharge Patient & Write Discharge Summary'}
                </h2>
                <p className="text-xs text-slate-500">
                  {dischargeTarget.admissionNumber} &middot; {dischargeTarget.patientName} (
                  {dischargeTarget.patientUhid}) &middot; Bed {dischargeTarget.bedNumber}
                  {!isEditingExistingSummary && ' — bed will be freed automatically'}
                </p>
              </div>
              <button type="button" onClick={() => setDischargeTarget(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {dischargeError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {dischargeError}
              </div>
            )}

            <form onSubmit={(e) => void handleDischargeSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Discharge Date (DD/MM/YYYY: {formatIsoDateToDDMMYYYY(dischargeDate)})
                  </label>
                  <input
                    required
                    disabled={isEditingExistingSummary}
                    type="date"
                    value={dischargeDate}
                    onChange={(e) => setDischargeDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Condition at Discharge *
                  </label>
                  <select
                    value={dischargeCondition}
                    onChange={(e) =>
                      setDischargeCondition(
                        e.target.value as Exclude<DischargeCondition, ''>,
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_DISCHARGE_CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Final Diagnosis</label>
                  <input
                    value={finalDiagnosis}
                    onChange={(e) => setFinalDiagnosis(e.target.value)}
                    placeholder="Confirmed final diagnosis"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Clinical Discharge Summary (Doctor Notes) *
                </label>
                <textarea
                  required
                  rows={4}
                  value={clinicalSummary}
                  onChange={(e) => setClinicalSummary(e.target.value)}
                  placeholder="Enter clinical course in hospital, examination findings, investigations summary, and recovery status..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Treatment / Procedures Given
                </label>
                <textarea
                  rows={2}
                  value={treatmentGiven}
                  onChange={(e) => setTreatmentGiven(e.target.value)}
                  placeholder="IV therapy, surgical procedures, physiotherapy, or supportive care administered..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Medications on Discharge
                  </label>
                  <textarea
                    rows={3}
                    value={medicationsOnDischarge}
                    onChange={(e) => setMedicationsOnDischarge(e.target.value)}
                    placeholder="Tab/Cap list with dosage & duration..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Follow-up &amp; Advice
                  </label>
                  <textarea
                    rows={3}
                    value={followUpInstructions}
                    onChange={(e) => setFollowUpInstructions(e.target.value)}
                    placeholder="OPD review date, diet, warning signs to report immediately..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDischargeTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDischarge}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {savingDischarge ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : isEditingExistingSummary ? (
                    <Save className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {isEditingExistingSummary
                    ? 'Save Summary'
                    : 'Confirm Discharge & Free Bed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE DISCHARGE SUMMARY / SAVE AS PDF MODAL */}
      {printTarget && (
        <div
          className="printable-document-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Discharge Summary ${printTarget.admissionNumber}`}
        >
          <div className="printable-document-sheet w-full max-w-3xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden my-auto">
            <div className="print:hidden flex items-center justify-between px-6 py-3 bg-slate-100 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">
                Discharge Summary Preview &mdash; Print or &ldquo;Save as PDF&rdquo;
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Close
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6">
              {/* Hospital Header */}
              <div className="flex items-start justify-between border-b-2 border-[#0B4A8B] pb-4 gap-4">
                <div className="flex items-center gap-3">
                  {branding.logoDataUrl && (
                    <img
                      src={branding.logoDataUrl}
                      alt={branding.hospitalName}
                      className="w-14 h-14 object-contain rounded-lg border border-slate-200 p-1"
                    />
                  )}
                  <div>
                    <h2 className="text-lg font-bold text-[#0B4A8B]">
                      {branding.hospitalName}
                    </h2>
                    <p className="text-xs text-slate-600">{branding.tagline}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {branding.address} &middot; {branding.phone}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-bold uppercase tracking-wide text-[#0B4A8B]">
                    Discharge Summary
                  </p>
                  <p className="text-xs font-semibold tabular-nums mt-1">
                    IPD No: {printTarget.admissionNumber}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Printed: {formatDateDDMMYYYY(new Date())}
                  </p>
                </div>
              </div>

              {/* Patient & Stay Grid */}
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="space-y-1">
                  <p>
                    <span className="font-semibold text-slate-600">Patient Name:</span>{' '}
                    <strong>{printTarget.patientName}</strong>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">UHID:</span>{' '}
                    <span className="tabular-nums">{printTarget.patientUhid}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Age / Gender:</span>{' '}
                    {printTarget.patientAge} yrs / {printTarget.patientGender}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Contact:</span>{' '}
                    {printTarget.patientPhone}
                  </p>
                </div>
                <div className="space-y-1">
                  <p>
                    <span className="font-semibold text-slate-600">Attending Consultant:</span>{' '}
                    <strong>{printTarget.doctorName}</strong> ({printTarget.doctorDepartment})
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Ward / Last Bed:</span>{' '}
                    {printTarget.wardName} &middot; Bed {printTarget.bedNumber}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Date of Admission:</span>{' '}
                    <span className="tabular-nums">
                      {formatIsoDateToDDMMYYYY(printTarget.admissionIsoDate)}{' '}
                      {printTarget.admissionTime}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Date of Discharge:</span>{' '}
                    <span className="tabular-nums">
                      {formatIsoDateToDDMMYYYY(printTarget.dischargeIsoDate)}{' '}
                      {printTarget.dischargeTime}
                    </span>
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Final Diagnosis &amp; Condition at Discharge
                  </h3>
                  <p className="mt-1 font-semibold text-slate-900">
                    {printTarget.diagnosis || printTarget.admissionReason} &mdash; Condition:{' '}
                    {printTarget.dischargeCondition || 'Stable'}
                  </p>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Clinical Summary &amp; Hospital Course
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-slate-800 leading-relaxed">
                    {printTarget.clinicalSummary || '—'}
                  </p>
                </div>

                {printTarget.treatmentGiven && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Treatment &amp; Procedures Administered
                    </h3>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800 leading-relaxed">
                      {printTarget.treatmentGiven}
                    </p>
                  </div>
                )}

                {printTarget.medicationsOnDischarge && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Medications Advised on Discharge
                    </h3>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800 leading-relaxed">
                      {printTarget.medicationsOnDischarge}
                    </p>
                  </div>
                )}

                {printTarget.followUpInstructions && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Follow-Up &amp; Home Care Instructions
                    </h3>
                    <p className="mt-1 whitespace-pre-wrap text-slate-800 leading-relaxed">
                      {printTarget.followUpInstructions}
                    </p>
                  </div>
                )}
              </div>

              <div className="pt-8 border-t border-slate-200 flex items-end justify-between text-xs text-slate-600">
                <div>
                  <p>Authorized Medical Record &middot; {branding.hospitalName}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-slate-900">
                    {printTarget.dischargedByName || printTarget.doctorName}
                  </p>
                  <p>Signing Physician / Authorized Signatory</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
