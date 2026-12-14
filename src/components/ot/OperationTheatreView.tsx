import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_OT_ROOM_STATUSES,
  ALL_OT_TYPES,
  ALL_SURGERY_STATUSES,
  type DoctorRecord,
  type OTDaySlotEntry,
  type OTRoomRecord,
  type OTRoomStatus,
  type PatientRecord,
  type SurgeryBookingRecord,
  type SurgeryStatus,
} from '../../types/hospital';
import { fetchDoctors } from '../../utils/doctorsService';
import { getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import {
  createOTRoom,
  deleteSurgeryRecord,
  fetchOTRooms,
  fetchSurgeries,
  OTConflictError,
  scheduleSurgery,
  updateOTRoom,
  updateSurgeryStatusAndNotes,
} from '../../utils/otService';
import { fetchPatients } from '../../utils/patientsService';
import {
  computeEndTimeHHMM,
  findOverlappingOTSlot,
  validateOTRoomPayload,
  validateSurgeryPayload,
} from '../../utils/phase4Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type OTTab = 'schedule' | 'rooms';
const PAGE_SIZE = 12;

export const OperationTheatreView: React.FC = () => {
  const { profile } = useAuth();
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const [tab, setTab] = useState<OTTab>('schedule');
  const [otRooms, setOtRooms] = useState<OTRoomRecord[]>([]);
  const [surgeries, setSurgeries] = useState<SurgeryBookingRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SurgeryStatus>('ALL');
  const [page, setPage] = useState(1);

  // Schedule Surgery Modal
  const [bookOpen, setBookOpen] = useState(false);
  const [bookPatientId, setBookPatientId] = useState('');
  const [bookSurgeonId, setBookSurgeonId] = useState('');
  const [bookAnesthetist, setBookAnesthetist] = useState('');
  const [bookRoomId, setBookRoomId] = useState('');
  const [bookProcedure, setBookProcedure] = useState('');
  const [bookDate, setBookDate] = useState(getTodayIsoDate());
  const [bookStartTime, setBookStartTime] = useState('09:00');
  const [bookDuration, setBookDuration] = useState('90');
  const [bookPreOpNotes, setBookPreOpNotes] = useState('');
  const [savingBooking, setSavingBooking] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);

  // OT Room Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<OTRoomRecord | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomFloor, setRoomFloor] = useState('3rd Floor');
  const [roomType, setRoomType] = useState(ALL_OT_TYPES[0]);
  const [roomStatus, setRoomStatus] = useState<OTRoomStatus>('Available');
  const [savingRoom, setSavingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Update Surgery Status Modal
  const [updateTarget, setUpdateTarget] = useState<SurgeryBookingRecord | null>(null);
  const [nextSurgeryStatus, setNextSurgeryStatus] = useState<SurgeryStatus>('In Progress');
  const [postOpNotes, setPostOpNotes] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [roomRows, surgeryRows, patRows, docRows] = await Promise.all([
        fetchOTRooms(),
        fetchSurgeries(),
        fetchPatients(),
        fetchDoctors(),
      ]);
      setOtRooms(roomRows);
      setSurgeries(surgeryRows);
      setPatients(patRows.filter((p) => p.active));
      setDoctors(docRows.filter((d) => d.active));
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load Operation Theatre data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeRooms = useMemo(() => otRooms.filter((r) => r.active), [otRooms]);

  const filteredSurgeries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return surgeries.filter((s) => {
      if (dateFilter && s.scheduledIsoDate !== dateFilter) return false;
      if (roomFilter !== 'ALL' && s.otRoomId !== roomFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.bookingNumber.toLowerCase().includes(q) ||
        s.patientName.toLowerCase().includes(q) ||
        s.patientUhid.toLowerCase().includes(q) ||
        s.surgeonName.toLowerCase().includes(q) ||
        s.procedureName.toLowerCase().includes(q) ||
        s.otRoomName.toLowerCase().includes(q)
      );
    });
  }, [surgeries, dateFilter, roomFilter, statusFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredSurgeries.length / PAGE_SIZE));
  const pagedSurgeries = filteredSurgeries.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE,
  );

  useEffect(() => {
    setPage(1);
  }, [dateFilter, roomFilter, statusFilter, searchTerm, tab]);

  const liveSelectedRoomDaySlots = useMemo<OTDaySlotEntry[]>(() => {
    if (!bookRoomId || !bookDate) return [];
    return surgeries
      .filter(
        (s) =>
          s.otRoomId === bookRoomId &&
          s.scheduledIsoDate === bookDate &&
          s.status !== 'Cancelled',
      )
      .map((s) => ({
        bookingId: s.id,
        bookingNumber: s.bookingNumber,
        startTime: s.startTime,
        endTime: s.endTime,
        status: s.status,
      }))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [surgeries, bookRoomId, bookDate]);

  const computedEndTime = useMemo(
    () => computeEndTimeHHMM(bookStartTime, Number(bookDuration)),
    [bookStartTime, bookDuration],
  );

  const liveOverlapWarning = useMemo(() => {
    if (!computedEndTime) return null;
    return findOverlappingOTSlot(
      liveSelectedRoomDaySlots,
      bookStartTime,
      computedEndTime,
    );
  }, [liveSelectedRoomDaySlots, bookStartTime, computedEndTime]);

  const openBookModal = () => {
    setBookPatientId(patients[0]?.id ?? '');
    setBookSurgeonId(doctors[0]?.id ?? '');
    setBookAnesthetist('');
    setBookRoomId(activeRooms.find((r) => r.status !== 'Maintenance')?.id ?? activeRooms[0]?.id ?? '');
    setBookProcedure('');
    setBookDate(getTodayIsoDate());
    setBookStartTime('09:00');
    setBookDuration('90');
    setBookPreOpNotes('');
    setBookError(null);
    setBookOpen(true);
  };

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const validationErr = validateSurgeryPayload({
      patientId: bookPatientId,
      surgeonId: bookSurgeonId,
      otRoomId: bookRoomId,
      procedureName: bookProcedure,
      scheduledIsoDate: bookDate,
      startTime: bookStartTime,
      durationMinutes: Number(bookDuration),
    });
    if (validationErr) {
      setBookError(validationErr);
      return;
    }

    const patient = patients.find((p) => p.id === bookPatientId);
    const surgeon = doctors.find((d) => d.id === bookSurgeonId);
    const otRoom = otRooms.find((r) => r.id === bookRoomId);
    if (!patient || !surgeon || !otRoom) {
      setBookError('Selected patient, surgeon, or OT room is unavailable.');
      return;
    }

    setSavingBooking(true);
    setBookError(null);
    try {
      const created = await scheduleSurgery(
        {
          patient,
          surgeon,
          anesthetistName: bookAnesthetist,
          otRoom,
          procedureName: bookProcedure,
          scheduledIsoDate: bookDate,
          startTime: bookStartTime,
          durationMinutes: Number(bookDuration),
          preOpNotes: bookPreOpNotes,
        },
        actor,
      );
      setBookOpen(false);
      setNoticeMsg(
        `Scheduled ${created.bookingNumber}: ${created.procedureName} in ${created.otRoomName} (${formatIsoDateToDDMMYYYY(created.scheduledIsoDate)} ${created.startTime}–${created.endTime}).`,
      );
      await loadData();
    } catch (err) {
      setBookError(
        err instanceof OTConflictError
          ? err.message
          : formatReadableFirestoreError(err, 'Failed to schedule surgery.'),
      );
    } finally {
      setSavingBooking(false);
    }
  };

  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomCode('');
    setRoomName('');
    setRoomFloor('3rd Floor');
    setRoomType(ALL_OT_TYPES[0]);
    setRoomStatus('Available');
    setRoomError(null);
    setRoomModalOpen(true);
  };

  const openEditRoom = (r: OTRoomRecord) => {
    setEditingRoom(r);
    setRoomCode(r.roomCode);
    setRoomName(r.name);
    setRoomFloor(r.floor);
    setRoomType(r.otType);
    setRoomStatus(r.status);
    setRoomError(null);
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const errText = validateOTRoomPayload({ roomCode, name: roomName, otType: roomType });
    if (errText) {
      setRoomError(errText);
      return;
    }
    setSavingRoom(true);
    setRoomError(null);
    try {
      if (editingRoom) {
        await updateOTRoom(
          editingRoom.id,
          {
            roomCode,
            name: roomName,
            floor: roomFloor,
            otType: roomType,
            status: roomStatus,
            active: editingRoom.active,
          },
          actor,
        );
        setNoticeMsg(`Updated OT room "${roomName.trim()}".`);
      } else {
        await createOTRoom(
          {
            roomCode,
            name: roomName,
            floor: roomFloor,
            otType: roomType,
            status: roomStatus,
          },
          actor,
        );
        setNoticeMsg(`Created OT room "${roomName.trim()}".`);
      }
      setRoomModalOpen(false);
      await loadData();
    } catch (err) {
      setRoomError(formatReadableFirestoreError(err, 'Failed to save OT room.'));
    } finally {
      setSavingRoom(false);
    }
  };

  const openUpdateSurgery = (s: SurgeryBookingRecord) => {
    setUpdateTarget(s);
    setNextSurgeryStatus(s.status === 'Scheduled' ? 'In Progress' : s.status);
    setPostOpNotes(s.postOpNotes);
  };

  const handleUpdateSurgery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !updateTarget) return;
    setSavingUpdate(true);
    try {
      await updateSurgeryStatusAndNotes(
        updateTarget,
        { status: nextSurgeryStatus, postOpNotes },
        actor,
      );
      setUpdateTarget(null);
      setNoticeMsg(`Surgery ${updateTarget.bookingNumber} updated to ${nextSurgeryStatus}.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to update surgery status.'));
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleDeleteSurgery = async (s: SurgeryBookingRecord) => {
    if (!actor || profile?.role !== 'Admin') return;
    try {
      await deleteSurgeryRecord(s, actor);
      setNoticeMsg(`Deleted surgery booking ${s.bookingNumber}.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to delete surgery booking.'));
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Booking #',
      'Date',
      'Time Window',
      'OT Room',
      'Patient',
      'UHID',
      'Surgeon',
      'Procedure',
      'Status',
    ];
    const rows = filteredSurgeries.map((s) => [
      s.bookingNumber,
      formatIsoDateToDDMMYYYY(s.scheduledIsoDate),
      `${s.startTime}-${s.endTime}`,
      s.otRoomName,
      s.patientName,
      s.patientUhid,
      s.surgeonName,
      s.procedureName,
      s.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ot-schedule-${getTodayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'ot-scheduling',
      title: 'OT Scheduling',
      actions: [
        {
          id: 'book-surgery',
          label: 'Schedule Surgery',
          icon: CalendarPlus,
          onClick: openBookModal,
          disabled: activeRooms.length === 0 || patients.length === 0 || doctors.length === 0,
          tone: 'primary',
        },
        {
          id: 'add-ot-room',
          label: 'Add OT Room',
          icon: Plus,
          onClick: openCreateRoom,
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
          disabled: filteredSurgeries.length === 0,
        },
      ],
    },
  ];

  const todayScheduledCount = surgeries.filter(
    (s) => s.scheduledIsoDate === getTodayIsoDate() && s.status !== 'Cancelled',
  ).length;
  const inProgressCount = surgeries.filter((s) => s.status === 'In Progress').length;
  const completedCount = surgeries.filter((s) => s.status === 'Completed').length;

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Scissors className="w-6 h-6 text-[#0B4A8B]" />
            Operation Theatre &amp; Surgery Scheduling
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage surgical suites and schedule procedures with atomic overlap protection per OT room.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab('schedule')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'schedule'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Scissors className="w-3.5 h-3.5 shrink-0" />
            Surgery Schedule ({surgeries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('rooms')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
              tab === 'rooms'
                ? 'bg-[#0B4A8B] text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 shrink-0" />
            OT Suites ({otRooms.length})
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

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">OT Suites</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {otRooms.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500">Today&apos;s Surgeries</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0B4A8B] dark:text-blue-400">
            {todayScheduledCount}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            In Progress Now
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {inProgressCount}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Completed Surgeries
          </p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {completedCount}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 flex items-center justify-center gap-3 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B4A8B]" />
          <span>Loading Operation Theatre schedule...</span>
        </div>
      ) : tab === 'schedule' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search booking #, patient, surgeon, or procedure..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-9 pr-3 py-2 text-sm"
              />
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            />

            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="ALL">All OT Rooms</option>
              {otRooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.roomCode} · {r.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SurgeryStatus)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="ALL">All Statuses</option>
              {ALL_SURGERY_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {pagedSurgeries.length === 0 ? (
            <div className="p-12 text-center">
              <Scissors className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                {otRooms.length === 0
                  ? 'No OT rooms created yet.'
                  : 'No surgeries scheduled for the selected filters.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Booking #</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">OT Suite</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">Surgeon &amp; Procedure</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedSurgeries.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {s.bookingNumber}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatIsoDateToDDMMYYYY(s.scheduledIsoDate)}
                        </div>
                        <div className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="w-3 h-3" /> {s.startTime}–{s.endTime} ({s.durationMinutes}m)
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {s.otRoomName}
                        </div>
                        <div className="text-xs text-slate-500">{s.otRoomCode}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.patientName}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">{s.patientUhid}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {s.procedureName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {s.surgeonName}
                          {s.anesthetistName ? ` · Anesth: ${s.anesthetistName}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            s.status === 'Completed'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : s.status === 'In Progress'
                                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                                : s.status === 'Cancelled'
                                  ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                  : 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openUpdateSurgery(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Status / Notes
                          </button>
                          {profile?.role === 'Admin' && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteSurgery(s)}
                              className="rounded-lg border border-red-200 dark:border-red-900/50 p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Delete booking"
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
                Page {page} of {totalPages} ({filteredSurgeries.length} bookings)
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
          {otRooms.length === 0 ? (
            <div className="p-12 text-center">
              <Settings2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                No Operation Theatre suites created yet.
              </p>
              <button
                type="button"
                onClick={openCreateRoom}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Plus className="w-4 h-4" /> Add First OT Room
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">OT Name</th>
                    <th className="py-3 px-4">Specialty</th>
                    <th className="py-3 px-4">Floor</th>
                    <th className="py-3 px-4">Current Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {otRooms.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold tabular-nums">{r.roomCode}</td>
                      <td className="py-3 px-4 font-medium">{r.name}</td>
                      <td className="py-3 px-4">{r.otType}</td>
                      <td className="py-3 px-4">{r.floor || '—'}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-xs font-semibold">
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditRoom(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SCHEDULE SURGERY MODAL */}
      {bookOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Schedule OT Surgery
              </h2>
              <button type="button" onClick={() => setBookOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {bookError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {bookError}
              </div>
            )}
            <form onSubmit={(e) => void handleBookSubmit(e)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Patient *</label>
                  <select
                    required
                    value={bookPatientId}
                    onChange={(e) => setBookPatientId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.uhid})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Lead Surgeon *</label>
                  <select
                    required
                    value={bookSurgeonId}
                    onChange={(e) => setBookSurgeonId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} ({d.department})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">OT Suite / Room *</label>
                  <select
                    required
                    value={bookRoomId}
                    onChange={(e) => setBookRoomId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {activeRooms.map((r) => (
                      <option key={r.id} value={r.id} disabled={r.status === 'Maintenance'}>
                        {r.roomCode} · {r.name}
                        {r.status === 'Maintenance' ? ' (Maintenance)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Anesthetist</label>
                  <input
                    value={bookAnesthetist}
                    onChange={(e) => setBookAnesthetist(e.target.value)}
                    placeholder="Anesthesiologist name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Surgical Procedure Name *
                </label>
                <input
                  required
                  value={bookProcedure}
                  onChange={(e) => setBookProcedure(e.target.value)}
                  placeholder="e.g. Laparoscopic Cholecystectomy"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Surgery Date *</label>
                  <input
                    required
                    type="date"
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Start Time *</label>
                  <input
                    required
                    type="time"
                    value={bookStartTime}
                    onChange={(e) => setBookStartTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Duration (mins) *</label>
                  <input
                    required
                    type="number"
                    min="15"
                    max="720"
                    step="15"
                    value={bookDuration}
                    onChange={(e) => setBookDuration(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              {computedEndTime && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Reserved window: <strong>{bookStartTime} – {computedEndTime}</strong> on{' '}
                  {formatIsoDateToDDMMYYYY(bookDate)}
                </p>
              )}

              {liveSelectedRoomDaySlots.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-2.5 text-xs space-y-1">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    Existing bookings in this OT on {formatIsoDateToDDMMYYYY(bookDate)}:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {liveSelectedRoomDaySlots.map((slot) => (
                      <span
                        key={slot.bookingId}
                        className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-0.5 tabular-nums"
                      >
                        {slot.startTime}–{slot.endTime} ({slot.bookingNumber})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {liveOverlapWarning && (
                <div className="rounded-lg border border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40 p-2.5 text-xs font-medium text-red-700 dark:text-red-300">
                  Overlap Conflict: conflicts with {liveOverlapWarning.bookingNumber} (
                  {liveOverlapWarning.startTime}–{liveOverlapWarning.endTime}). Choose another time or OT room.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Pre-Op Notes</label>
                <textarea
                  rows={2}
                  value={bookPreOpNotes}
                  onChange={(e) => setBookPreOpNotes(e.target.value)}
                  placeholder="NPO status, blood cross-match, implants, consent..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBookOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBooking || Boolean(liveOverlapWarning)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingBooking ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <CalendarPlus className="w-3.5 h-3.5 shrink-0" />}
                  Book Operation Theatre
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT OT ROOM MODAL */}
      {roomModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {editingRoom ? 'Edit OT Suite' : 'Add OT Suite'}
              </h2>
              <button type="button" onClick={() => setRoomModalOpen(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {roomError && (
              <div className="mb-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-2.5 text-xs text-red-700 dark:text-red-300">
                {roomError}
              </div>
            )}
            <form onSubmit={(e) => void handleSaveRoom(e)} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">OT Code *</label>
                  <input
                    required
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value)}
                    placeholder="e.g. OT-01"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={roomStatus}
                    onChange={(e) => setRoomStatus(e.target.value as OTRoomStatus)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_OT_ROOM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">OT Suite Name *</label>
                <input
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g. Modular Theatre 1"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Specialty *</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  >
                    {ALL_OT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Floor</label>
                  <input
                    value={roomFloor}
                    onChange={(e) => setRoomFloor(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRoom}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingRoom ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  Save OT Suite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* UPDATE SURGERY STATUS / POST-OP NOTES MODAL */}
      {updateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {updateTarget.bookingNumber} &middot; {updateTarget.procedureName}
              </h2>
              <button type="button" onClick={() => setUpdateTarget(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={(e) => void handleUpdateSurgery(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Surgery Status</label>
                <select
                  value={nextSurgeryStatus}
                  onChange={(e) => setNextSurgeryStatus(e.target.value as SurgeryStatus)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                >
                  {ALL_SURGERY_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Intra-Op / Post-Op Operative Notes
                </label>
                <textarea
                  rows={4}
                  value={postOpNotes}
                  onChange={(e) => setPostOpNotes(e.target.value)}
                  placeholder="Operative findings, anesthesia recovery, complications if any..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUpdateTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUpdate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  {savingUpdate ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  Update Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
