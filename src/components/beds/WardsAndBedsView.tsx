import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BedDouble,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_WARD_TYPES,
  MANUAL_BED_STATUSES,
  type AdmissionRecord,
  type BedRecord,
  type BedStatus,
  type DoctorRecord,
  type PatientRecord,
  type WardRecord,
  type WardType,
} from '../../types/hospital';
import {
  admitPatientToBed,
  BedOccupancyError,
  createBed,
  createWard,
  deleteBedRecord,
  deleteWardRecord,
  fetchAdmissions,
  fetchBeds,
  fetchWards,
  transferPatientBed,
  updateBedManualStatus,
  updateWard,
} from '../../utils/bedsAdmissionsService';
import { fetchDoctors } from '../../utils/doctorsService';
import { formatINR, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  getNowTimeHHMM,
  validateAdmissionPayload,
  validateBedPayload,
  validateWardPayload,
} from '../../utils/phase4Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type BedTab = 'beds' | 'wards';

const PAGE_SIZE = 12;

export const WardsAndBedsView: React.FC = () => {
  const { profile } = useAuth();
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const [tab, setTab] = useState<BedTab>('beds');
  const [wards, setWards] = useState<WardRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [wardFilter, setWardFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BedStatus>('ALL');
  const [page, setPage] = useState(1);

  // Ward Modal
  const [wardModalOpen, setWardModalOpen] = useState(false);
  const [editingWard, setEditingWard] = useState<WardRecord | null>(null);
  const [wardCode, setWardCode] = useState('');
  const [wardName, setWardName] = useState('');
  const [wardFloor, setWardFloor] = useState('1st Floor');
  const [wardType, setWardType] = useState<WardType>('General');
  const [wardCharge, setWardCharge] = useState('1500');
  const [savingWard, setSavingWard] = useState(false);
  const [wardError, setWardError] = useState<string | null>(null);

  // Bed Modal
  const [bedModalOpen, setBedModalOpen] = useState(false);
  const [bedNumber, setBedNumber] = useState('');
  const [bedWardId, setBedWardId] = useState('');
  const [bedInitialStatus, setBedInitialStatus] =
    useState<Exclude<BedStatus, 'Occupied'>>('Available');
  const [savingBed, setSavingBed] = useState(false);
  const [bedError, setBedError] = useState<string | null>(null);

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

  // Transfer Bed Modal
  const [transferModalAdmission, setTransferModalAdmission] =
    useState<AdmissionRecord | null>(null);
  const [transferTargetBedId, setTransferTargetBedId] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayIsoDate());
  const [transferOldBedStatus, setTransferOldBedStatus] = useState<
    'Available' | 'Cleaning'
  >('Cleaning');
  const [transferNotes, setTransferNotes] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const [busyBedId, setBusyBedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wardRows, bedRows, admRows, patientRows, docRows] = await Promise.all([
        fetchWards(),
        fetchBeds(),
        fetchAdmissions(),
        fetchPatients(),
        fetchDoctors(),
      ]);
      setWards(wardRows);
      setBeds(bedRows);
      setAdmissions(admRows);
      setPatients(patientRows.filter((p) => p.active));
      setDoctors(docRows.filter((d) => d.active));
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Failed to load wards, beds, and occupancy.'),
      );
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

  const activeAdmissionsByBedId = useMemo(() => {
    const map = new Map<string, AdmissionRecord>();
    for (const adm of admissions) {
      if (adm.status === 'Admitted') {
        map.set(adm.bedId, adm);
      }
    }
    return map;
  }, [admissions]);

  const activeAdmittedPatientIds = useMemo(() => {
    const set = new Set<string>();
    for (const adm of admissions) {
      if (adm.status === 'Admitted') set.add(adm.patientId);
    }
    return set;
  }, [admissions]);

  const filteredBeds = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return beds.filter((b) => {
      if (wardFilter !== 'ALL' && b.wardId !== wardFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.bedNumber.toLowerCase().includes(q) ||
        b.ward.toLowerCase().includes(q) ||
        b.currentPatientName.toLowerCase().includes(q) ||
        b.currentPatientUhid.toLowerCase().includes(q)
      );
    });
  }, [beds, wardFilter, statusFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredBeds.length / PAGE_SIZE));
  const pagedBeds = filteredBeds.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [wardFilter, statusFilter, searchTerm, tab]);

  const stats = useMemo(() => {
    const total = beds.length;
    const avail = beds.filter((b) => b.status === 'Available').length;
    const occupied = beds.filter((b) => b.status === 'Occupied').length;
    const maint = beds.filter(
      (b) => b.status === 'Cleaning' || b.status === 'Maintenance',
    ).length;
    return { total, avail, occupied, maint };
  }, [beds]);

  const openCreateWard = () => {
    setEditingWard(null);
    setWardCode('');
    setWardName('');
    setWardFloor('1st Floor');
    setWardType('General');
    setWardCharge('1500');
    setWardError(null);
    setWardModalOpen(true);
  };

  const openEditWard = (w: WardRecord) => {
    setEditingWard(w);
    setWardCode(w.wardCode);
    setWardName(w.name);
    setWardFloor(w.floor);
    setWardType(w.wardType);
    setWardCharge(String(w.dailyChargeInr));
    setWardError(null);
    setWardModalOpen(true);
  };

  const handleSaveWard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const validationErr = validateWardPayload({
      wardCode,
      name: wardName,
      wardType,
      dailyChargeInr: Number(wardCharge),
    });
    if (validationErr) {
      setWardError(validationErr);
      return;
    }

    setSavingWard(true);
    setWardError(null);
    try {
      if (editingWard) {
        await updateWard(
          editingWard.id,
          {
            wardCode,
            name: wardName,
            floor: wardFloor,
            wardType,
            dailyChargeInr: Number(wardCharge),
            active: editingWard.active,
          },
          actor,
        );
        setNoticeMsg(`Ward "${wardName.trim()}" updated.`);
      } else {
        await createWard(
          {
            wardCode,
            name: wardName,
            floor: wardFloor,
            wardType,
            dailyChargeInr: Number(wardCharge),
          },
          actor,
        );
        setNoticeMsg(`Ward "${wardName.trim()}" created.`);
      }
      setWardModalOpen(false);
      await loadData();
    } catch (err) {
      setWardError(formatReadableFirestoreError(err, 'Unable to save ward.'));
    } finally {
      setSavingWard(false);
    }
  };

  const openCreateBed = (presetWardId?: string) => {
    setBedNumber('');
    setBedWardId(presetWardId ?? wards[0]?.id ?? '');
    setBedInitialStatus('Available');
    setBedError(null);
    setBedModalOpen(true);
  };

  const handleSaveBed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const validationErr = validateBedPayload({ bedNumber, wardId: bedWardId });
    if (validationErr) {
      setBedError(validationErr);
      return;
    }
    const targetWard = wards.find((w) => w.id === bedWardId);
    if (!targetWard) {
      setBedError('Select an existing ward.');
      return;
    }

    const dup = beds.find(
      (b) =>
        b.wardId === targetWard.id &&
        b.bedNumber.toLowerCase() === bedNumber.trim().toLowerCase(),
    );
    if (dup) {
      setBedError(`Bed ${bedNumber.trim().toUpperCase()} already exists in ${targetWard.name}.`);
      return;
    }

    setSavingBed(true);
    setBedError(null);
    try {
      await createBed(
        {
          bedNumber,
          ward: targetWard,
          initialStatus: bedInitialStatus,
        },
        actor,
      );
      setBedModalOpen(false);
      setNoticeMsg(`Bed ${bedNumber.trim().toUpperCase()} added to ${targetWard.name}.`);
      await loadData();
    } catch (err) {
      setBedError(formatReadableFirestoreError(err, 'Unable to create bed.'));
    } finally {
      setSavingBed(false);
    }
  };

  const handleManualStatusChange = async (
    bed: BedRecord,
    nextStatus: 'Available' | 'Cleaning' | 'Maintenance',
  ) => {
    if (!actor) return;
    setBusyBedId(bed.id);
    setError(null);
    setNoticeMsg(null);
    try {
      await updateBedManualStatus(bed, nextStatus, actor);
      setNoticeMsg(`Bed ${bed.bedNumber} status changed to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof BedOccupancyError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to update bed status.'),
      );
    } finally {
      setBusyBedId(null);
    }
  };

  const openAdmitModal = (presetBedId?: string) => {
    const eligiblePatients = patients.filter((p) => !activeAdmittedPatientIds.has(p.id));
    setAdmitPatientId(eligiblePatients[0]?.id ?? patients[0]?.id ?? '');
    setAdmitDoctorId(doctors[0]?.id ?? '');
    setAdmitBedId(presetBedId ?? availableBeds[0]?.id ?? '');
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
          : formatReadableFirestoreError(err, 'Failed to admit patient to bed.'),
      );
    } finally {
      setSavingAdmit(false);
    }
  };

  const openTransferModal = (bed: BedRecord) => {
    const adm =
      activeAdmissionsByBedId.get(bed.id) ??
      admissions.find((a) => a.id === bed.currentAdmissionId && a.status === 'Admitted');
    if (!adm) {
      setError(`No active admission record found for bed ${bed.bedNumber}.`);
      return;
    }
    const candidateBed = availableBeds.find((b) => b.id !== bed.id);
    setTransferTargetBedId(candidateBed?.id ?? '');
    setTransferDate(getTodayIsoDate());
    setTransferOldBedStatus('Cleaning');
    setTransferNotes('');
    setTransferError(null);
    setTransferModalAdmission(adm);
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !transferModalAdmission) return;
    const targetBed = beds.find((b) => b.id === transferTargetBedId);
    if (!targetBed) {
      setTransferError('Select an available destination bed.');
      return;
    }

    setSavingTransfer(true);
    setTransferError(null);
    try {
      await transferPatientBed(
        {
          admission: transferModalAdmission,
          targetBed,
          transferIsoDate: transferDate,
          previousBedNextStatus: transferOldBedStatus,
          notes: transferNotes,
        },
        actor,
      );
      setTransferModalAdmission(null);
      setNoticeMsg(
        `Transferred ${transferModalAdmission.patientName} to ${targetBed.ward} · Bed ${targetBed.bedNumber}.`,
      );
      await loadData();
    } catch (err) {
      setTransferError(
        err instanceof BedOccupancyError
          ? err.message
          : formatReadableFirestoreError(err, 'Failed to transfer bed.'),
      );
    } finally {
      setSavingTransfer(false);
    }
  };

  const handleDeleteBed = async (bed: BedRecord) => {
    if (!actor || profile?.role !== 'Admin') return;
    setBusyBedId(bed.id);
    try {
      await deleteBedRecord(bed, actor);
      setNoticeMsg(`Bed ${bed.bedNumber} deleted.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof BedOccupancyError
          ? err.message
          : formatReadableFirestoreError(err, 'Unable to delete bed.'),
      );
    } finally {
      setBusyBedId(null);
    }
  };

  const handleDeleteWard = async (w: WardRecord) => {
    if (!actor || profile?.role !== 'Admin') return;
    const hasBeds = beds.some((b) => b.wardId === w.id);
    if (hasBeds) {
      setError(`Remove or reassign beds inside "${w.name}" before deleting the ward.`);
      return;
    }
    try {
      await deleteWardRecord(w.id, `${w.wardCode} · ${w.name}`, actor);
      setNoticeMsg(`Ward "${w.name}" deleted.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to delete ward.'));
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Bed Number',
      'Ward',
      'Ward Type',
      'Daily Charge (INR)',
      'Status',
      'Current Patient',
      'Patient UHID',
    ];
    const lines = filteredBeds.map((b) => [
      b.bedNumber,
      b.ward,
      b.wardType,
      String(b.dailyChargeInr),
      b.status,
      b.currentPatientName,
      b.currentPatientUhid,
    ]);
    const csv = [header, ...lines]
      .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wards-beds-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'ward-bed-setup',
      title: 'Ward & Bed Setup',
      actions: [
        {
          id: 'new-ward',
          label: 'New Ward',
          icon: Building2,
          onClick: openCreateWard,
          disabled: profile?.role === 'Doctor',
          tone: 'primary',
        },
        {
          id: 'new-bed',
          label: 'Add Bed',
          icon: Plus,
          onClick: () => openCreateBed(),
          disabled: wards.length === 0,
        },
      ],
    },
    {
      id: 'patient-placement',
      title: 'Patient Placement',
      actions: [
        {
          id: 'admit-bed',
          label: 'Admit Patient',
          icon: UserPlus,
          onClick: () => openAdmitModal(),
          disabled: availableBeds.length === 0,
        },
      ],
    },
    {
      id: 'data-export',
      title: 'Data & Export',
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
          disabled: filteredBeds.length === 0,
        },
      ],
    },
  ];

  const getStatusBadgeClass = (status: BedStatus | string) => {
    switch (status) {
      case 'Available':
      case 'available':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'Occupied':
      case 'occupied':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
      case 'Cleaning':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Wards &amp; Bed Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage hospital wards, bed housekeeping status, single-patient occupancy locks, and bed transfers.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab('beds')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'beds'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BedDouble className="w-3.5 h-3.5 shrink-0" />
            Beds Board ({beds.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('wards')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'wards'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            Wards Master ({wards.length})
          </button>
        </div>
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Total Beds</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {stats.total}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Available Beds
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {stats.avail}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-rose-700 dark:text-rose-400">
            Occupied Beds
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-300">
            {stats.occupied}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Cleaning / Maintenance
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {stats.maint}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 flex items-center justify-center gap-3 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
          <span>Loading wards and beds from Firestore...</span>
        </div>
      ) : tab === 'beds' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search bed #, ward, or patient name / UHID..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0B4A8B]"
              />
            </div>

            <select
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Wards</option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.wardType})
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BedStatus)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Statuses</option>
              <option value="Available">Available</option>
              <option value="Occupied">Occupied</option>
              <option value="Cleaning">Cleaning</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </div>

          {pagedBeds.length === 0 ? (
            <div className="p-12 text-center">
              <BedDouble className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                {wards.length === 0
                  ? 'No wards configured yet.'
                  : 'No beds match your filter.'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {wards.length === 0
                  ? 'Create a ward first, then add beds to track admissions.'
                  : 'Use Add Bed in the ribbon to add beds to a ward.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Bed #</th>
                    <th className="py-3 px-4">Ward &amp; Type</th>
                    <th className="py-3 px-4">Charge / Day</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Assigned Patient</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedBeds.map((bed) => {
                    const isBusy = busyBedId === bed.id;
                    return (
                      <tr
                        key={bed.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {bed.bedNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {bed.ward}
                          </div>
                          <div className="text-xs text-slate-500">{bed.wardType}</div>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                          {formatINR(bed.dailyChargeInr)}
                        </td>
                        <td className="py-3 px-4">
                          {bed.status === 'Occupied' ? (
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(
                                bed.status,
                              )}`}
                            >
                              Occupied
                            </span>
                          ) : (
                            <select
                              aria-label={`Status for bed ${bed.bedNumber}`}
                              disabled={isBusy}
                              value={bed.status}
                              onChange={(e) =>
                                void handleManualStatusChange(
                                  bed,
                                  e.target.value as 'Available' | 'Cleaning' | 'Maintenance',
                                )
                              }
                              className={`rounded-md border px-2 py-1 text-xs font-semibold ${getStatusBadgeClass(
                                bed.status,
                              )}`}
                            >
                              {MANUAL_BED_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {bed.status === 'Occupied' && bed.currentPatientName ? (
                            <div>
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {bed.currentPatientName}
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                {bed.currentPatientUhid}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {bed.status === 'Available' && (
                              <button
                                type="button"
                                onClick={() => openAdmitModal(bed.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Admit
                              </button>
                            )}
                            {bed.status === 'Occupied' && (
                              <button
                                type="button"
                                onClick={() => openTransferModal(bed)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                Transfer
                              </button>
                            )}
                            {profile?.role === 'Admin' && bed.status !== 'Occupied' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteBed(bed)}
                                title="Delete bed"
                                className="rounded-lg border border-red-200 dark:border-red-900/50 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>
                Page {page} of {totalPages} ({filteredBeds.length} beds)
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
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {wards.length === 0 ? (
            <div className="p-12 text-center">
              <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No hospital wards created yet.
              </p>
              <button
                type="button"
                onClick={openCreateWard}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="w-4 h-4" /> Create First Ward
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Ward Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Floor</th>
                    <th className="py-3 px-4">Daily Rate</th>
                    <th className="py-3 px-4">Beds (Avail / Total)</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {wards.map((w) => {
                    const wardBeds = beds.filter((b) => b.wardId === w.id);
                    const availCount = wardBeds.filter((b) => b.status === 'Available').length;
                    return (
                      <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {w.wardCode}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                          {w.name}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {w.wardType}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {w.floor || '—'}
                        </td>
                        <td className="py-3 px-4 tabular-nums font-medium text-slate-900 dark:text-slate-100">
                          {formatINR(w.dailyChargeInr)}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                          {availCount} / {wardBeds.length}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCreateBed(w.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Plus className="w-3.5 h-3.5 shrink-0" />
                              Bed
                            </button>
                            {profile?.role !== 'Doctor' && (
                              <button
                                type="button"
                                onClick={() => openEditWard(w)}
                                className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="Edit ward"
                              >
                                <Wrench className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {profile?.role === 'Admin' && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteWard(w)}
                                className="rounded-lg border border-red-200 dark:border-red-900/50 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                title="Delete ward"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT WARD MODAL */}
      {wardModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingWard ? 'Edit Ward' : 'Create Hospital Ward'}
              </h2>
              <button type="button" onClick={() => setWardModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {wardError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {wardError}
              </div>
            )}
            <form onSubmit={(e) => void handleSaveWard(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ward Code *
                  </label>
                  <input
                    required
                    value={wardCode}
                    onChange={(e) => setWardCode(e.target.value)}
                    placeholder="e.g. W-ICU-1"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ward Type *
                  </label>
                  <select
                    value={wardType}
                    onChange={(e) => setWardType(e.target.value as WardType)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_WARD_TYPES.map((wt) => (
                      <option key={wt} value={wt}>
                        {wt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ward Name *
                </label>
                <input
                  required
                  value={wardName}
                  onChange={(e) => setWardName(e.target.value)}
                  placeholder="e.g. Surgical ICU Ward"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Floor / Wing
                  </label>
                  <input
                    value={wardFloor}
                    onChange={(e) => setWardFloor(e.target.value)}
                    placeholder="e.g. 2nd Floor"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Daily Charge (₹) *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    step="1"
                    value={wardCharge}
                    onChange={(e) => setWardCharge(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWardModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingWard ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {editingWard ? 'Save Ward' : 'Create Ward'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD BED MODAL */}
      {bedModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Add Bed to Ward
              </h2>
              <button type="button" onClick={() => setBedModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {bedError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {bedError}
              </div>
            )}
            <form onSubmit={(e) => void handleSaveBed(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ward *
                </label>
                <select
                  value={bedWardId}
                  onChange={(e) => setBedWardId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.wardType}) — {formatINR(w.dailyChargeInr)}/day
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Bed Number *
                  </label>
                  <input
                    required
                    value={bedNumber}
                    onChange={(e) => setBedNumber(e.target.value)}
                    placeholder="e.g. ICU-01"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Initial Status
                  </label>
                  <select
                    value={bedInitialStatus}
                    onChange={(e) =>
                      setBedInitialStatus(e.target.value as Exclude<BedStatus, 'Occupied'>)
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    <option value="Available">Available</option>
                    <option value="Cleaning">Cleaning</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBedModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBed}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingBed ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Plus className="w-3.5 h-3.5 shrink-0" />}
                  Add Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIT PATIENT TO BED MODAL */}
      {admitModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Admit Patient to Bed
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
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Patient *
                </label>
                <select
                  required
                  value={admitPatientId}
                  onChange={(e) => setAdmitPatientId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {patients.map((p) => {
                    const alreadyAdmitted = activeAdmittedPatientIds.has(p.id);
                    return (
                      <option key={p.id} value={p.id} disabled={alreadyAdmitted}>
                        {p.fullName} ({p.uhid})
                        {alreadyAdmitted ? ' — Already Admitted' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Admitting Doctor *
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Available Bed *
                  </label>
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
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Admission Date (DD/MM/YYYY: {formatIsoDateToDDMMYYYY(admitDate)})
                  </label>
                  <input
                    required
                    type="date"
                    value={admitDate}
                    onChange={(e) => setAdmitDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Working Diagnosis
                  </label>
                  <input
                    value={admitDiagnosis}
                    onChange={(e) => setAdmitDiagnosis(e.target.value)}
                    placeholder="e.g. Community Acquired Pneumonia"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Reason for Admission *
                </label>
                <textarea
                  required
                  rows={2}
                  value={admitReason}
                  onChange={(e) => setAdmitReason(e.target.value)}
                  placeholder="Chief complaints and clinical indication for inpatient care..."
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

      {/* TRANSFER BED MODAL */}
      {transferModalAdmission && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Transfer Patient Bed
              </h2>
              <button type="button" onClick={() => setTransferModalAdmission(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="mb-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {transferModalAdmission.patientName} ({transferModalAdmission.patientUhid})
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                Current Bed: <strong>{transferModalAdmission.wardName}</strong> &middot;{' '}
                <strong>{transferModalAdmission.bedNumber}</strong> (
                {transferModalAdmission.admissionNumber})
              </p>
            </div>
            {transferError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {transferError}
              </div>
            )}
            <form onSubmit={(e) => void handleTransferSubmit(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  New Available Bed *
                </label>
                <select
                  required
                  value={transferTargetBedId}
                  onChange={(e) => setTransferTargetBedId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {availableBeds.length === 0 && (
                    <option value="">No available beds</option>
                  )}
                  {availableBeds.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.ward} · Bed {b.bedNumber} ({formatINR(b.dailyChargeInr)}/day)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Transfer Date
                  </label>
                  <input
                    required
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Previous Bed Status
                  </label>
                  <select
                    value={transferOldBedStatus}
                    onChange={(e) =>
                      setTransferOldBedStatus(e.target.value as 'Available' | 'Cleaning')
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    <option value="Cleaning">Cleaning</option>
                    <option value="Available">Available immediately</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Transfer Notes
                </label>
                <input
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="e.g. Stepped down from ICU to General Ward"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalAdmission(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTransfer || availableBeds.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingTransfer ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />}
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
