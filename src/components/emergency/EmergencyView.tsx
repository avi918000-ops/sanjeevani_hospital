import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Siren,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_BLOOD_GROUPS,
  ALL_EMERGENCY_STATUSES,
  ALL_GENDERS,
  ALL_TRIAGE_LEVELS,
  type BedRecord,
  type BloodGroup,
  type DoctorRecord,
  type EmergencyCaseRecord,
  type EmergencyStatus,
  type Gender,
  type PatientRecord,
  type TriageLevel,
} from '../../types/hospital';
import {
  admitPatientToBed,
  BedOccupancyError,
  fetchBeds,
} from '../../utils/bedsAdmissionsService';
import { fetchDoctors } from '../../utils/doctorsService';
import {
  deleteEmergencyCaseRecord,
  registerEmergencyCase,
  subscribeEmergencyQueue,
  updateEmergencyCase,
} from '../../utils/emergencyService';
import { formatINR, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { createPatient, fetchPatients } from '../../utils/patientsService';
import { getNowTimeHHMM, validateEmergencyPayload } from '../../utils/phase4Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

const PAGE_SIZE = 12;

export const EmergencyView: React.FC = () => {
  const { profile } = useAuth();
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const [queue, setQueue] = useState<EmergencyCaseRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [availableBeds, setAvailableBeds] = useState<BedRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [triageFilter, setTriageFilter] = useState<'ALL' | TriageLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmergencyStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  // Quick Registration Modal
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeMode, setIntakeMode] = useState<'quick_new' | 'existing'>('quick_new');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickAge, setQuickAge] = useState('35');
  const [quickGender, setQuickGender] = useState<Gender>('Male');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickBloodGroup, setQuickBloodGroup] = useState<BloodGroup>('Unknown');
  const [createUhidToo, setCreateUhidToo] = useState(true);

  const [triageLevel, setTriageLevel] = useState<TriageLevel>('Red');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [vitalsSummary, setVitalsSummary] = useState('');
  const [assignedDoctorName, setAssignedDoctorName] = useState('');
  const [arrivalDate, setArrivalDate] = useState(getTodayIsoDate());
  const [arrivalTime, setArrivalTime] = useState(getNowTimeHHMM());
  const [notes, setNotes] = useState('');
  const [savingIntake, setSavingIntake] = useState(false);
  const [intakeError, setIntakeError] = useState<string | null>(null);

  // Update Triage / Status Modal
  const [editCase, setEditCase] = useState<EmergencyCaseRecord | null>(null);
  const [editTriage, setEditTriage] = useState<TriageLevel>('Red');
  const [editStatus, setEditStatus] = useState<EmergencyStatus>('Waiting');
  const [editVitals, setEditVitals] = useState('');
  const [editDoctor, setEditDoctor] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Admit to Bed from Emergency Modal
  const [admitFromEmg, setAdmitFromEmg] = useState<EmergencyCaseRecord | null>(null);
  const [admitBedId, setAdmitBedId] = useState('');
  const [admitDoctorId, setAdmitDoctorId] = useState('');
  const [savingAdmit, setSavingAdmit] = useState(false);
  const [admitError, setAdmitError] = useState<string | null>(null);

  const loadReferenceData = useCallback(async () => {
    try {
      const [patRows, docRows, bedRows] = await Promise.all([
        fetchPatients(),
        fetchDoctors(),
        fetchBeds(),
      ]);
      setPatients(patRows.filter((p) => p.active));
      setDoctors(docRows.filter((d) => d.active));
      setAvailableBeds(bedRows.filter((b) => b.active && b.status === 'Available'));
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load clinical reference lists.'));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadReferenceData();
    const unsub = subscribeEmergencyQueue(
      (cases) => {
        setQueue(cases);
        setLoading(false);
      },
      (err) => {
        setError(formatReadableFirestoreError(err, 'Live emergency queue subscription failed.'));
        setLoading(false);
      },
    );
    return () => unsub();
  }, [loadReferenceData]);

  const filteredQueue = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return queue.filter((c) => {
      if (triageFilter !== 'ALL' && c.triageLevel !== triageFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.emergencyNumber.toLowerCase().includes(q) ||
        c.patientName.toLowerCase().includes(q) ||
        c.patientUhid.toLowerCase().includes(q) ||
        c.chiefComplaint.toLowerCase().includes(q)
      );
    });
  }, [queue, triageFilter, statusFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredQueue.length / PAGE_SIZE));
  const pagedQueue = filteredQueue.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [triageFilter, statusFilter, searchTerm]);

  const liveCounts = useMemo(() => {
    const active = queue.filter(
      (c) => c.status === 'Waiting' || c.status === 'In Treatment',
    );
    return {
      activeTotal: active.length,
      red: active.filter((c) => c.triageLevel === 'Red').length,
      yellow: active.filter((c) => c.triageLevel === 'Yellow').length,
      green: active.filter((c) => c.triageLevel === 'Green').length,
    };
  }, [queue]);

  const openIntakeModal = () => {
    setIntakeMode('quick_new');
    setSelectedPatientId(patients[0]?.id ?? '');
    setQuickName('');
    setQuickAge('35');
    setQuickGender('Male');
    setQuickPhone('');
    setQuickBloodGroup('Unknown');
    setCreateUhidToo(true);
    setTriageLevel('Red');
    setChiefComplaint('');
    setVitalsSummary('');
    setAssignedDoctorName(doctors[0]?.fullName ?? '');
    setArrivalDate(getTodayIsoDate());
    setArrivalTime(getNowTimeHHMM());
    setNotes('');
    setIntakeError(null);
    setIntakeOpen(true);
  };

  const handleIntakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;

    let patId = '';
    let patUhid = '';
    let patName = quickName.trim();
    let patAge = Number(quickAge);
    let patGender = quickGender;
    let patPhone = quickPhone.trim();

    if (intakeMode === 'existing') {
      const existing = patients.find((p) => p.id === selectedPatientId);
      if (!existing) {
        setIntakeError('Select a registered patient.');
        return;
      }
      patId = existing.id;
      patUhid = existing.uhid;
      patName = existing.fullName;
      patAge = existing.age;
      patGender = existing.gender;
      patPhone = existing.phone;
    }

    const validationErr = validateEmergencyPayload({
      patientName: patName,
      age: patAge,
      chiefComplaint,
      arrivalIsoDate: arrivalDate,
      arrivalTime,
    });
    if (validationErr) {
      setIntakeError(validationErr);
      return;
    }

    setSavingIntake(true);
    setIntakeError(null);
    try {
      if (intakeMode === 'quick_new' && createUhidToo) {
        const createdPatient = await createPatient(
          {
            fullName: patName,
            age: patAge,
            gender: patGender,
            phone: patPhone || '0000000000',
            address: 'Emergency Casualty Intake',
            bloodGroup: quickBloodGroup,
            emergencyContact: patPhone || 'Casualty Desk',
            allergies: 'To be assessed',
            registrationIsoDate: arrivalDate,
          },
          actor,
        );
        patId = createdPatient.id;
        patUhid = createdPatient.uhid;
      }

      const createdCase = await registerEmergencyCase(
        {
          arrivalIsoDate: arrivalDate,
          arrivalTime,
          patientId: patId,
          patientUhid: patUhid,
          patientName: patName,
          patientAge: patAge,
          patientGender: patGender,
          patientPhone: patPhone,
          triageLevel,
          chiefComplaint,
          vitalsSummary,
          assignedDoctorName,
          notes,
        },
        actor,
      );

      setIntakeOpen(false);
      setNoticeMsg(
        `Registered ${createdCase.emergencyNumber} [${createdCase.triageLevel}] for ${createdCase.patientName}.`,
      );
      await loadReferenceData();
    } catch (err) {
      setIntakeError(formatReadableFirestoreError(err, 'Failed to register emergency case.'));
    } finally {
      setSavingIntake(false);
    }
  };

  const openEditModal = (c: EmergencyCaseRecord) => {
    setEditCase(c);
    setEditTriage(c.triageLevel);
    setEditStatus(c.status);
    setEditVitals(c.vitalsSummary);
    setEditDoctor(c.assignedDoctorName);
    setEditNotes(c.notes);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !editCase) return;
    setSavingEdit(true);
    try {
      await updateEmergencyCase(
        editCase.id,
        editCase.emergencyNumber,
        {
          triageLevel: editTriage,
          status: editStatus,
          vitalsSummary: editVitals,
          assignedDoctorName: editDoctor,
          notes: editNotes,
        },
        actor,
      );
      setEditCase(null);
      setNoticeMsg(`Updated ${editCase.emergencyNumber} (${editTriage} · ${editStatus}).`);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update triage case.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const openAdmitFromEmergency = (c: EmergencyCaseRecord) => {
    if (!c.patientId) {
      setError('Patient must have a UHID patient record to admit to IPD.');
      return;
    }
    setAdmitFromEmg(c);
    setAdmitBedId(availableBeds[0]?.id ?? '');
    setAdmitDoctorId(doctors[0]?.id ?? '');
    setAdmitError(null);
  };

  const handleAdmitFromEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !admitFromEmg) return;
    const patient = patients.find((p) => p.id === admitFromEmg.patientId);
    const doctor = doctors.find((d) => d.id === admitDoctorId);
    const bed = availableBeds.find((b) => b.id === admitBedId);
    if (!patient || !doctor || !bed) {
      setAdmitError('Select an available bed and attending doctor.');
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
          admissionIsoDate: getTodayIsoDate(),
          admissionTime: getNowTimeHHMM(),
          admissionReason: `Emergency (${admitFromEmg.emergencyNumber}): ${admitFromEmg.chiefComplaint}`,
          diagnosis: admitFromEmg.chiefComplaint,
        },
        actor,
      );
      await updateEmergencyCase(
        admitFromEmg.id,
        admitFromEmg.emergencyNumber,
        {
          triageLevel: admitFromEmg.triageLevel,
          status: 'Admitted',
          vitalsSummary: admitFromEmg.vitalsSummary,
          assignedDoctorName: doctor.fullName,
          notes: `${admitFromEmg.notes ? `${admitFromEmg.notes} | ` : ''}Admitted ${adm.admissionNumber} (${bed.ward} · ${bed.bedNumber})`,
        },
        actor,
      );
      setAdmitFromEmg(null);
      setNoticeMsg(
        `${patient.fullName} admitted to ${bed.ward} · Bed ${bed.bedNumber} (${adm.admissionNumber}).`,
      );
      await loadReferenceData();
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

  const handleDelete = async (c: EmergencyCaseRecord) => {
    if (!actor || profile?.role !== 'Admin') return;
    try {
      await deleteEmergencyCaseRecord(c.id, `${c.emergencyNumber} · ${c.patientName}`, actor);
      setNoticeMsg(`Deleted emergency record ${c.emergencyNumber}.`);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete emergency case.'));
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Case #',
      'Arrival Date',
      'Time',
      'Triage',
      'Patient',
      'UHID',
      'Chief Complaint',
      'Vitals',
      'Doctor',
      'Status',
    ];
    const rows = filteredQueue.map((c) => [
      c.emergencyNumber,
      formatIsoDateToDDMMYYYY(c.arrivalIsoDate),
      c.arrivalTime,
      c.triageLevel,
      c.patientName,
      c.patientUhid,
      c.chiefComplaint,
      c.vitalsSummary,
      c.assignedDoctorName,
      c.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `emergency-queue-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getTriageBadge = (triage: TriageLevel) => {
    switch (triage) {
      case 'Red':
        return 'bg-red-600 text-white border-red-700';
      case 'Yellow':
        return 'bg-amber-400 text-slate-950 border-amber-500';
      case 'Green':
        return 'bg-emerald-600 text-white border-emerald-700';
    }
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'casualty-triage',
      title: 'Casualty Triage',
      actions: [
        {
          id: 'quick-intake',
          label: 'Quick Registration',
          icon: Plus,
          onClick: openIntakeModal,
          tone: 'primary',
        },
      ],
    },
    {
      id: 'queue-export',
      title: 'Queue & Export',
      actions: [
        {
          id: 'refresh',
          label: 'Refresh Refs',
          icon: RefreshCw,
          onClick: () => void loadReferenceData(),
        },
        {
          id: 'export',
          label: 'Export CSV',
          icon: Download,
          onClick: handleExportCsv,
          disabled: filteredQueue.length === 0,
        },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Siren className="w-6 h-6 text-red-600" />
            Emergency &amp; Live Triage Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Rapid casualty registration prioritized automatically by Red, Yellow, and Green triage severity.
          </p>
        </div>
        <button
          type="button"
          onClick={openIntakeModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
        >
          <Plus className="w-4 h-4" /> Quick Casualty Registration
        </button>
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

      {/* Live Triage Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Active Live Queue</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {liveCounts.activeTotal}
          </p>
        </div>
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/60 dark:bg-red-950/30 p-4">
          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
            Red &mdash; Immediate
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
            {liveCounts.red}
          </p>
        </div>
        <div className="rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 p-4">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Yellow &mdash; Urgent
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">
            {liveCounts.yellow}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-4">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Green &mdash; Non-Urgent
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {liveCounts.green}
          </p>
        </div>
      </div>

      {/* Live Queue Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search case #, patient name, UHID, or complaint..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <select
            value={triageFilter}
            onChange={(e) => setTriageFilter(e.target.value as 'ALL' | TriageLevel)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          >
            <option value="ALL">All Triage Levels</option>
            {ALL_TRIAGE_LEVELS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EmergencyStatus)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          >
            <option value="ALL">All Statuses</option>
            {ALL_EMERGENCY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="p-12 flex items-center justify-center gap-3 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
            <span>Connecting to live emergency queue...</span>
          </div>
        ) : pagedQueue.length === 0 ? (
          <div className="p-12 text-center">
            <Activity className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              Emergency queue is clear.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Use Quick Casualty Registration above to log an incoming trauma or emergency case.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Triage &amp; Case #</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Chief Complaint &amp; Vitals</th>
                  <th className="py-3 px-4">Arrival</th>
                  <th className="py-3 px-4">Status &amp; Doctor</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedQueue.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-bold ${getTriageBadge(
                            c.triageLevel,
                          )}`}
                        >
                          {c.triageLevel.toUpperCase()}
                        </span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {c.emergencyNumber}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {c.patientName}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {c.patientUhid ? `${c.patientUhid} · ` : ''}
                        {c.patientAge}y {c.patientGender}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {c.chiefComplaint}
                      </div>
                      {c.vitalsSummary && (
                        <div className="text-xs text-slate-500">{c.vitalsSummary}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      <div>{formatIsoDateToDDMMYYYY(c.arrivalIsoDate)}</div>
                      <div className="inline-flex items-center gap-1 text-slate-500">
                        <Clock className="w-3 h-3" /> {c.arrivalTime}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {c.status}
                      </div>
                      <div className="text-xs text-slate-500">
                        {c.assignedDoctorName || 'Unassigned'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          Update Triage
                        </button>
                        {(c.status === 'Waiting' || c.status === 'In Treatment') &&
                          c.patientId &&
                          availableBeds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openAdmitFromEmergency(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              <BedDouble className="w-3.5 h-3.5" /> Admit
                            </button>
                          )}
                        {profile?.role === 'Admin' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(c)}
                            className="rounded-lg border border-red-200 dark:border-red-900/50 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title="Delete emergency case"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
              Page {page} of {totalPages} ({filteredQueue.length} cases)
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

      {/* QUICK CASUALTY REGISTRATION MODAL */}
      {intakeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Emergency Quick Registration
              </h2>
              <button type="button" onClick={() => setIntakeOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {intakeError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {intakeError}
              </div>
            )}

            <form onSubmit={(e) => void handleIntakeSubmit(e)} className="space-y-3.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIntakeMode('quick_new')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    intakeMode === 'quick_new'
                      ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Siren className="w-3.5 h-3.5 shrink-0" />
                  Quick New Walk-in
                </button>
                <button
                  type="button"
                  onClick={() => setIntakeMode('existing')}
                  disabled={patients.length === 0}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                    intakeMode === 'existing'
                      ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  Existing Registered Patient
                </button>
              </div>

              {intakeMode === 'existing' ? (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Select Registered Patient *
                  </label>
                  <select
                    value={selectedPatientId}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.uhid}) · {p.age}y {p.gender}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Patient Name *
                      </label>
                      <input
                        required
                        value={quickName}
                        onChange={(e) => setQuickName(e.target.value)}
                        placeholder="Full name / John Doe"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Phone</label>
                      <input
                        value={quickPhone}
                        onChange={(e) => setQuickPhone(e.target.value)}
                        placeholder="Attendant / caller mobile"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Age *</label>
                      <input
                        required
                        type="number"
                        min="0"
                        max="150"
                        value={quickAge}
                        onChange={(e) => setQuickAge(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Gender</label>
                      <select
                        value={quickGender}
                        onChange={(e) => setQuickGender(e.target.value as Gender)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                      >
                        {ALL_GENDERS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Blood</label>
                      <select
                        value={quickBloodGroup}
                        onChange={(e) => setQuickBloodGroup(e.target.value as BloodGroup)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
                      >
                        {ALL_BLOOD_GROUPS.map((bg) => (
                          <option key={bg} value={bg}>
                            {bg}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={createUhidToo}
                      onChange={(e) => setCreateUhidToo(e.target.checked)}
                    />
                    Auto-create permanent UHID patient record in registry
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Triage Priority *</label>
                <div className="grid grid-cols-3 gap-2">
                  {ALL_TRIAGE_LEVELS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setTriageLevel(lvl)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-bold transition ${
                        triageLevel === lvl
                          ? getTriageBadge(lvl) + ' ring-2 ring-offset-1 ring-slate-400'
                          : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Chief Complaint / Trauma Reason *
                </label>
                <input
                  required
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="e.g. Chest pain, RTA polytrauma, Acute dyspnea"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Initial Vitals</label>
                  <input
                    value={vitalsSummary}
                    onChange={(e) => setVitalsSummary(e.target.value)}
                    placeholder="BP 110/70 · HR 96 · SpO2 97%"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Attending ER Doctor
                  </label>
                  <input
                    list="er-doctors-list"
                    value={assignedDoctorName}
                    onChange={(e) => setAssignedDoctorName(e.target.value)}
                    placeholder="Doctor name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                  <datalist id="er-doctors-list">
                    {doctors.map((d) => (
                      <option key={d.id} value={d.fullName} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Arrival Date</label>
                  <input
                    required
                    type="date"
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Arrival Time</label>
                  <input
                    required
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIntakeOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingIntake}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {savingIntake ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Siren className="w-3.5 h-3.5 shrink-0" />}
                  Register to Live Queue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE TRIAGE / STATUS MODAL */}
      {editCase && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Update {editCase.emergencyNumber}
              </h2>
              <button type="button" onClick={() => setEditCase(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={(e) => void handleEditSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Triage Level</label>
                  <select
                    value={editTriage}
                    onChange={(e) => setEditTriage(e.target.value as TriageLevel)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_TRIAGE_LEVELS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Case Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as EmergencyStatus)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_EMERGENCY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Latest Vitals</label>
                <input
                  value={editVitals}
                  onChange={(e) => setEditVitals(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Attending Doctor</label>
                <input
                  value={editDoctor}
                  onChange={(e) => setEditDoctor(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ER Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditCase(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  Save Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIT FROM EMERGENCY TO BED MODAL */}
      {admitFromEmg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Admit Emergency Patient to Bed
              </h2>
              <button type="button" onClick={() => setAdmitFromEmg(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {admitError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {admitError}
              </div>
            )}
            <form onSubmit={(e) => void handleAdmitFromEmergencySubmit(e)} className="space-y-3.5">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Patient: <strong>{admitFromEmg.patientName}</strong> ({admitFromEmg.patientUhid})
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1">Admitting Doctor *</label>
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
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdmitFromEmg(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAdmit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingAdmit ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <BedDouble className="w-3.5 h-3.5 shrink-0" />}
                  Admit &amp; Assign Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
