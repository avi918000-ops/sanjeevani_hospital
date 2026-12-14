import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FilePlus2,
  ListFilter,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Star,
  Stethoscope,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_APPOINTMENT_STATUSES,
  type AppointmentRecord,
  type AppointmentStatus,
  type DoctorRecord,
  type PatientFeedbackRecord,
  type PatientRecord,
} from '../../types/hospital';
import {
  bookAppointment,
  deleteAppointmentRecord,
  DoubleBookingError,
  fetchAppointments,
  fetchBookedSlotsForDoctorDate,
  rescheduleAppointment,
  updateAppointmentStatusAndNotes,
} from '../../utils/appointmentsService';
import {
  buildMonthCalendarGrid,
  generateTimeSlotsForDoctorOnDate,
  getWeekdayFromIsoDate,
  type GeneratedSlotOption,
} from '../../utils/clinicalHelpers';
import { fetchDoctors } from '../../utils/doctorsService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  fetchPatientFeedback,
  submitPatientVisitFeedback,
} from '../../utils/feedbackService';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

interface AppointmentsViewProps {
  preselectedPatientId?: string | null;
  preselectedDoctorId?: string | null;
  onClearPreselection?: () => void;
}

type AppointmentViewMode = 'daily' | 'calendar';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return getTodayIsoDate();
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getStatusBadgeClasses(status: AppointmentStatus): string {
  switch (status) {
    case 'Scheduled':
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    case 'Completed':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Cancelled':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
    case 'No-show':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
  }
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CALENDAR_DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  preselectedPatientId,
  preselectedDoctorId,
  onClearPreselection,
}) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [feedbackMap, setFeedbackMap] = useState<Map<string, PatientFeedbackRecord>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<AppointmentViewMode>('daily');
  const [selectedIsoDate, setSelectedIsoDate] = useState<string>(todayIso);
  const [showAllDatesInDaily, setShowAllDatesInDaily] = useState<boolean>(false);
  const [calendarYear, setCalendarYear] = useState<number>(() => Number(todayIso.slice(0, 4)));
  const [calendarMonth, setCalendarMonth] = useState<number>(() => Number(todayIso.slice(5, 7)) - 1);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AppointmentStatus>('ALL');
  const [doctorFilterId, setDoctorFilterId] = useState<string>('ALL');
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Booking Modal State
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookPatientId, setBookPatientId] = useState('');
  const [bookDoctorId, setBookDoctorId] = useState('');
  const [bookIsoDate, setBookIsoDate] = useState(todayIso);
  const [bookTimeSlot, setBookTimeSlot] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [bookedSlotsForSelection, setBookedSlotsForSelection] = useState<Set<string>>(new Set());
  const [loadingBookSlots, setLoadingBookSlots] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [submittingBook, setSubmittingBook] = useState(false);

  // Edit / Reschedule / Status Modal State
  const [editTarget, setEditTarget] = useState<AppointmentRecord | null>(null);
  const [editIsoDate, setEditIsoDate] = useState('');
  const [editTimeSlot, setEditTimeSlot] = useState('');
  const [editStatus, setEditStatus] = useState<AppointmentStatus>('Scheduled');
  const [editNotes, setEditNotes] = useState('');
  const [editBookedSlots, setEditBookedSlots] = useState<Set<string>>(new Set());
  const [loadingEditSlots, setLoadingEditSlots] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [submittingEdit, setSubmittingEdit] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // Patient Feedback Modal State
  const [feedbackTarget, setFeedbackTarget] = useState<AppointmentRecord | null>(null);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState<string>('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const isDoctorRole = profile?.role === 'Doctor';
  const isAdmin = profile?.role === 'Admin';
  const canBook = profile?.role === 'Admin' || profile?.role === 'Receptionist';
  const canUpdateAny =
    profile?.role === 'Admin' ||
    profile?.role === 'Receptionist' ||
    profile?.role === 'Doctor';

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadWorkspaceData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    setError(null);
    try {
      const [apptsList, patientsList, doctorsList, feedbackList] = await Promise.all([
        fetchAppointments(actor, 400),
        fetchPatients(300),
        fetchDoctors(200),
        fetchPatientFeedback(300),
      ]);
      setAppointments(apptsList);
      setPatients(patientsList);
      setDoctors(doctorsList);
      const nextFbMap = new Map<string, PatientFeedbackRecord>();
      for (const fb of feedbackList) {
        if (fb.appointmentId) {
          nextFbMap.set(fb.appointmentId, fb);
        }
      }
      setFeedbackMap(nextFbMap);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load appointments from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, [actor]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const activePatients = useMemo(
    () =>
      patients
        .filter((p) => p.active)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [patients],
  );

  const activeDoctors = useMemo(
    () =>
      doctors
        .filter((d) => d.active)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [doctors],
  );

  // Open booking modal automatically when jumped from Patients or Doctors quick action
  useEffect(() => {
    if (!canBook || loading) return;
    if (!preselectedPatientId && !preselectedDoctorId) return;

    setBookingError(null);
    setBookPatientId(
      preselectedPatientId && activePatients.some((p) => p.id === preselectedPatientId)
        ? preselectedPatientId
        : activePatients[0]?.id ?? '',
    );
    setBookDoctorId(
      preselectedDoctorId && activeDoctors.some((d) => d.id === preselectedDoctorId)
        ? preselectedDoctorId
        : activeDoctors[0]?.id ?? '',
    );
    setBookIsoDate(selectedIsoDate || todayIso);
    setBookTimeSlot('');
    setBookNotes('');
    setBookModalOpen(true);
    onClearPreselection?.();
  }, [
    activeDoctors,
    activePatients,
    canBook,
    loading,
    onClearPreselection,
    preselectedDoctorId,
    preselectedPatientId,
    selectedIsoDate,
    todayIso,
  ]);

  // Fetch booked slots whenever booking modal doctor+date change
  useEffect(() => {
    if (!bookModalOpen || !bookDoctorId || !bookIsoDate) {
      setBookedSlotsForSelection(new Set());
      return;
    }
    let cancelled = false;
    setLoadingBookSlots(true);
    fetchBookedSlotsForDoctorDate(bookDoctorId, bookIsoDate)
      .then((bookedSet) => {
        if (!cancelled) {
          setBookedSlotsForSelection(bookedSet);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBookingError(
            formatReadableFirestoreError(err, 'Unable to check doctor slot availability.'),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBookSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookDoctorId, bookIsoDate, bookModalOpen]);

  const selectedBookDoctor = useMemo(
    () => doctors.find((d) => d.id === bookDoctorId) ?? null,
    [bookDoctorId, doctors],
  );

  const bookSlotOptions: GeneratedSlotOption[] = useMemo(
    () =>
      generateTimeSlotsForDoctorOnDate(
        selectedBookDoctor,
        bookIsoDate,
        bookedSlotsForSelection,
      ),
    [selectedBookDoctor, bookIsoDate, bookedSlotsForSelection],
  );

  // Clear selected time slot if doctor/date changes and slot is no longer available
  useEffect(() => {
    if (!bookTimeSlot) return;
    const match = bookSlotOptions.find((s) => s.time === bookTimeSlot);
    if (!match || match.isBooked) {
      setBookTimeSlot('');
    }
  }, [bookSlotOptions, bookTimeSlot]);

  // Fetch booked slots whenever Edit/Reschedule modal date changes (for Admin/Receptionist)
  useEffect(() => {
    if (!editTarget || !canBook || !editIsoDate) {
      setEditBookedSlots(new Set());
      return;
    }
    let cancelled = false;
    setLoadingEditSlots(true);
    fetchBookedSlotsForDoctorDate(editTarget.doctorId, editIsoDate)
      .then((bookedSet) => {
        if (!cancelled) {
          // Allow keeping the appointment's own current date+slot
          if (editIsoDate === editTarget.appointmentIsoDate) {
            bookedSet.delete(editTarget.timeSlot);
          }
          setEditBookedSlots(bookedSet);
        }
      })
      .catch(() => {
        if (!cancelled) setEditBookedSlots(new Set());
      })
      .finally(() => {
        if (!cancelled) setLoadingEditSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canBook, editIsoDate, editTarget]);

  const editDoctor = useMemo(
    () => (editTarget ? doctors.find((d) => d.id === editTarget.doctorId) ?? null : null),
    [doctors, editTarget],
  );

  const editSlotOptions: GeneratedSlotOption[] = useMemo(
    () =>
      editTarget
        ? generateTimeSlotsForDoctorOnDate(editDoctor, editIsoDate, editBookedSlots)
        : [],
    [editBookedSlots, editDoctor, editIsoDate, editTarget],
  );

  // Filtered appointments for list view
  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (!showAllDatesInDaily && a.appointmentIsoDate !== selectedIsoDate) return false;
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (!isDoctorRole && doctorFilterId !== 'ALL' && a.doctorId !== doctorFilterId) {
          return false;
        }
        if (!q) return true;
        return (
          a.appointmentNumber.toLowerCase().includes(q) ||
          a.patientName.toLowerCase().includes(q) ||
          a.patientUhid.toLowerCase().includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.doctorDepartment.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const dCmp = showAllDatesInDaily
          ? b.appointmentIsoDate.localeCompare(a.appointmentIsoDate)
          : 0;
        if (dCmp !== 0) return dCmp;
        return a.timeSlot.localeCompare(b.timeSlot);
      });
  }, [
    appointments,
    doctorFilterId,
    isDoctorRole,
    searchQuery,
    selectedIsoDate,
    showAllDatesInDaily,
    statusFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredAppointments.length / pageSize));
  const pagedAppointments = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredAppointments.slice(start, start + pageSize);
  }, [filteredAppointments, page, totalPages]);

  // Daily summary counts for the selected day
  const dayStats = useMemo(() => {
    const targetList = appointments.filter((a) => a.appointmentIsoDate === selectedIsoDate);
    return {
      total: targetList.length,
      scheduled: targetList.filter((a) => a.status === 'Scheduled').length,
      completed: targetList.filter((a) => a.status === 'Completed').length,
      cancelled: targetList.filter((a) => a.status === 'Cancelled').length,
      noShow: targetList.filter((a) => a.status === 'No-show').length,
    };
  }, [appointments, selectedIsoDate]);

  // Group appointments by ISO date for the monthly Calendar grid
  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, AppointmentRecord[]>();
    const q = searchQuery.trim().toLowerCase();
    for (const appt of appointments) {
      if (statusFilter !== 'ALL' && appt.status !== statusFilter) continue;
      if (!isDoctorRole && doctorFilterId !== 'ALL' && appt.doctorId !== doctorFilterId) {
        continue;
      }
      if (
        q &&
        !(
          appt.appointmentNumber.toLowerCase().includes(q) ||
          appt.patientName.toLowerCase().includes(q) ||
          appt.patientUhid.toLowerCase().includes(q) ||
          appt.doctorName.toLowerCase().includes(q)
        )
      ) {
        continue;
      }
      const list = map.get(appt.appointmentIsoDate) ?? [];
      list.push(appt);
      map.set(appt.appointmentIsoDate, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
    }
    return map;
  }, [appointments, doctorFilterId, isDoctorRole, searchQuery, statusFilter]);

  const calendarCells = useMemo(
    () => buildMonthCalendarGrid(calendarYear, calendarMonth, todayIso),
    [calendarMonth, calendarYear, todayIso],
  );

  const selectedDayCalendarAppointments = useMemo(
    () => appointmentsByDate.get(selectedIsoDate) ?? [],
    [appointmentsByDate, selectedIsoDate],
  );

  const handleShiftMonth = (delta: number) => {
    const dt = new Date(calendarYear, calendarMonth + delta, 1);
    setCalendarYear(dt.getFullYear());
    setCalendarMonth(dt.getMonth());
  };

  const openBookingModal = () => {
    setError(null);
    setSuccess(null);
    setBookingError(null);
    setBookPatientId(activePatients[0]?.id ?? '');
    setBookDoctorId(activeDoctors[0]?.id ?? '');
    setBookIsoDate(selectedIsoDate || todayIso);
    setBookTimeSlot('');
    setBookNotes('');
    setBookModalOpen(true);
  };

  const openEditModal = (appt: AppointmentRecord) => {
    setError(null);
    setSuccess(null);
    setEditError(null);
    setEditTarget(appt);
    setEditIsoDate(appt.appointmentIsoDate);
    setEditTimeSlot(appt.timeSlot);
    setEditStatus(appt.status);
    setEditNotes(appt.notes || '');
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canBook) return;
    setBookingError(null);
    setError(null);
    setSuccess(null);

    const patient = patients.find((p) => p.id === bookPatientId);
    const doctor = doctors.find((d) => d.id === bookDoctorId);

    if (!patient) {
      setBookingError('Please select an active patient.');
      return;
    }
    if (!doctor) {
      setBookingError('Please select an active doctor.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookIsoDate)) {
      setBookingError('Please choose a valid appointment date.');
      return;
    }
    if (!bookTimeSlot) {
      setBookingError('Please select an available time slot.');
      return;
    }

    setSubmittingBook(true);
    try {
      const created = await bookAppointment(
        {
          patient,
          doctor,
          appointmentIsoDate: bookIsoDate,
          timeSlot: bookTimeSlot,
          notes: bookNotes,
        },
        actor,
      );
      setBookModalOpen(false);
      setSelectedIsoDate(created.appointmentIsoDate);
      setShowAllDatesInDaily(false);
      setSelectedAppointment(created);
      setSuccess(
        `Booked ${created.appointmentNumber}: ${created.patientName} with ${created.doctorName} on ${formatIsoDateToDDMMYYYY(created.appointmentIsoDate)} at ${created.timeSlot}.`,
      );
      await loadWorkspaceData();
    } catch (err) {
      if (err instanceof DoubleBookingError) {
        setBookingError(err.message);
        // Refresh available slots right away
        if (bookDoctorId && bookIsoDate) {
          void fetchBookedSlotsForDoctorDate(bookDoctorId, bookIsoDate).then(
            setBookedSlotsForSelection,
          );
        }
      } else {
        setBookingError(
          formatReadableFirestoreError(err, 'Failed to book appointment.'),
        );
      }
    } finally {
      setSubmittingBook(false);
    }
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !editTarget || !canUpdateAny) return;
    setEditError(null);
    setError(null);
    setSuccess(null);

    setSubmittingEdit(true);
    try {
      const dateOrSlotChanged =
        canBook &&
        (editIsoDate !== editTarget.appointmentIsoDate ||
          editTimeSlot !== editTarget.timeSlot);

      if (dateOrSlotChanged) {
        if (!editTimeSlot) {
          setEditError('Please choose a valid time slot for the rescheduled date.');
          setSubmittingEdit(false);
          return;
        }
        await rescheduleAppointment(
          editTarget,
          editIsoDate,
          editTimeSlot,
          editNotes,
          actor,
        );
        if (editStatus !== 'Scheduled' && editStatus !== editTarget.status) {
          await updateAppointmentStatusAndNotes(
            {
              ...editTarget,
              appointmentIsoDate: editIsoDate,
              timeSlot: editTimeSlot,
              status: editTarget.status === 'Cancelled' ? 'Scheduled' : editTarget.status,
            },
            editStatus,
            editNotes,
            actor,
          );
        }
        setSelectedIsoDate(editIsoDate);
        setSuccess(
          `Rescheduled ${editTarget.appointmentNumber} to ${formatIsoDateToDDMMYYYY(editIsoDate)} ${editTimeSlot}.`,
        );
      } else {
        await updateAppointmentStatusAndNotes(
          editTarget,
          editStatus,
          editNotes,
          actor,
        );
        setSuccess(
          `Updated ${editTarget.appointmentNumber} status to ${editStatus}.`,
        );
      }

      setEditTarget(null);
      await loadWorkspaceData();
    } catch (err) {
      if (err instanceof DoubleBookingError) {
        setEditError(err.message);
      } else {
        setEditError(
          formatReadableFirestoreError(err, 'Failed to update appointment.'),
        );
      }
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleQuickStatusChange = async (
    appt: AppointmentRecord,
    nextStatus: AppointmentStatus,
  ) => {
    if (!actor || !canUpdateAny || appt.status === nextStatus) return;
    setError(null);
    setSuccess(null);
    setUpdatingStatusId(appt.id);
    try {
      await updateAppointmentStatusAndNotes(appt, nextStatus, appt.notes || '', actor);
      setSuccess(`${appt.appointmentNumber} marked as ${nextStatus}.`);
      await loadWorkspaceData();
    } catch (err) {
      if (err instanceof DoubleBookingError) {
        setError(err.message);
      } else {
        setError(
          formatReadableFirestoreError(err, 'Failed to change appointment status.'),
        );
      }
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDeleteAppointment = async (appt: AppointmentRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteAppointmentRecord(appt, actor);
      if (selectedAppointment?.id === appt.id) {
        setSelectedAppointment(null);
      }
      setSuccess(`Deleted appointment ${appt.appointmentNumber}.`);
      await loadWorkspaceData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete appointment.'));
    }
  };

  const openFeedbackModal = (appt: AppointmentRecord) => {
    setError(null);
    setSuccess(null);
    const existing = feedbackMap.get(appt.id);
    setFeedbackTarget(appt);
    setFeedbackRating(existing?.rating ?? 5);
    setFeedbackComment(existing?.comment ?? '');
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !feedbackTarget) return;
    setSubmittingFeedback(true);
    setError(null);
    setSuccess(null);
    try {
      await submitPatientVisitFeedback(
        {
          patientId: feedbackTarget.patientId,
          patientUhid: feedbackTarget.patientUhid,
          patientName: feedbackTarget.patientName,
          appointmentId: feedbackTarget.id,
          appointmentNumber: feedbackTarget.appointmentNumber,
          doctorName: feedbackTarget.doctorName,
          visitIsoDate: feedbackTarget.appointmentIsoDate,
          rating: feedbackRating,
          comment: feedbackComment,
        },
        actor,
      );
      setSuccess(
        `Saved ${feedbackRating}/5 star feedback for ${feedbackTarget.patientName} (${feedbackTarget.appointmentNumber}).`,
      );
      setFeedbackTarget(null);
      await loadWorkspaceData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save patient feedback.'));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      [
        'Appointment #',
        'Date',
        'Time Slot',
        'Patient UHID',
        'Patient Name',
        'Doctor',
        'Department',
        'Consultation Fee (INR)',
        'Status',
        'Notes',
      ],
      ...filteredAppointments.map((a) => [
        a.appointmentNumber,
        formatIsoDateToDDMMYYYY(a.appointmentIsoDate),
        a.timeSlot,
        a.patientUhid,
        a.patientName,
        a.doctorName,
        a.doctorDepartment,
        formatINR(a.consultationFeeInr),
        a.status,
        a.notes || '',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `appointments-${selectedIsoDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'records',
      title: dict.ribbon.groupRecords,
      actions: [
        {
          id: 'new',
          label: 'Book Slot',
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin', 'Receptionist'],
          onClick: openBookingModal,
        },
        {
          id: 'edit',
          label: dict.ribbon.edit,
          icon: Edit3,
          allowedRoles: ['Admin', 'Receptionist', 'Doctor'],
          disabled: !selectedAppointment,
          onClick: () => selectedAppointment && openEditModal(selectedAppointment),
        },
        {
          id: 'feedback',
          label: 'Rate Visit',
          icon: Star,
          allowedRoles: ['Admin', 'Receptionist', 'Doctor'],
          disabled: !selectedAppointment,
          onClick: () => selectedAppointment && openFeedbackModal(selectedAppointment),
        },
        {
          id: 'delete',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedAppointment,
          onClick: () =>
            selectedAppointment && void handleDeleteAppointment(selectedAppointment),
        },
      ],
    },
    {
      id: 'views',
      title: 'Schedule View',
      actions: [
        {
          id: 'daily-view',
          label: 'Daily List',
          icon: ListFilter,
          active: viewMode === 'daily',
          onClick: () => setViewMode('daily'),
        },
        {
          id: 'calendar-view',
          label: 'Calendar',
          icon: CalendarDays,
          active: viewMode === 'calendar',
          onClick: () => {
            setViewMode('calendar');
            setCalendarYear(Number(selectedIsoDate.slice(0, 4)));
            setCalendarMonth(Number(selectedIsoDate.slice(5, 7)) - 1);
          },
        },
        {
          id: 'today',
          label: 'Today',
          icon: CalendarIcon,
          onClick: () => {
            setSelectedIsoDate(todayIso);
            setShowAllDatesInDaily(false);
            setCalendarYear(Number(todayIso.slice(0, 4)));
            setCalendarMonth(Number(todayIso.slice(5, 7)) - 1);
            setPage(1);
          },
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
          onClick: () => void loadWorkspaceData(),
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
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Appointment Scheduling &amp; Slot Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot;{' '}
            {isDoctorRole
              ? 'Doctor Queue (Showing your assigned appointments only)'
              : 'Slot-Locked OPD Booking, Daily List & Monthly Calendar'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Appointment view switcher"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              data-testid="view-daily-btn"
              onClick={() => setViewMode('daily')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'daily'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              Daily List
            </button>
            <button
              type="button"
              data-testid="view-calendar-btn"
              onClick={() => {
                setViewMode('calendar');
                setCalendarYear(Number(selectedIsoDate.slice(0, 4)));
                setCalendarMonth(Number(selectedIsoDate.slice(5, 7)) - 1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'calendar'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Calendar
            </button>
          </div>

          {canBook && (
            <button
              type="button"
              data-testid="book-appointment-button"
              onClick={openBookingModal}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <CalendarPlus className="w-4 h-4" />
              Book Appointment
            </button>
          )}
        </div>
      </div>

      {/* Doctor Role Guidance Note */}
      {isDoctorRole && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-blue-900 dark:text-blue-200">
          <Stethoscope className="w-4 h-4 shrink-0 mt-0.5 text-[#0B4A8B] dark:text-blue-300" />
          <div>
            <p className="font-semibold">Doctor Own-Schedule Scope Active</p>
            <p className="mt-0.5 text-blue-800/90 dark:text-blue-300/90">
              Firestore security rules restrict this queue to appointments linked to your staff account (
              <strong>@{profile?.username}</strong>). If your schedule looks empty, ask Admin to link your staff login in the Doctors module.
            </p>
          </div>
        </div>
      )}

      {/* Alerts */}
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

      {/* Search & Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="appointment-search-input"
              aria-label="Search appointments by number, patient, UHID, or doctor"
              placeholder="Search Appt #, patient, UHID, doctor..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | AppointmentStatus);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">All Statuses</option>
            {ALL_APPOINTMENT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          {!isDoctorRole && (
            <select
              aria-label="Filter by doctor"
              value={doctorFilterId}
              onChange={(e) => {
                setDoctorFilterId(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 max-w-[220px]"
            >
              <option value="ALL">All Doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} ({d.department})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Date navigator */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => {
              setSelectedIsoDate((d) => shiftIsoDate(d, -1));
              setShowAllDatesInDaily(false);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <input
            type="date"
            aria-label="Selected appointment date"
            value={selectedIsoDate}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedIsoDate(e.target.value);
                setShowAllDatesInDaily(false);
                setPage(1);
              }
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
          />

          <button
            type="button"
            aria-label="Next day"
            onClick={() => {
              setSelectedIsoDate((d) => shiftIsoDate(d, 1));
              setShowAllDatesInDaily(false);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {viewMode === 'daily' && (
            <button
              type="button"
              onClick={() => {
                setShowAllDatesInDaily((prev) => !prev);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                showAllDatesInDaily
                  ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              {showAllDatesInDaily ? 'Showing All Dates' : 'Show All Dates'}
            </button>
          )}
        </div>
      </div>

      {/* Selected Date Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
          <CalendarIcon className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
          <span>
            {showAllDatesInDaily
              ? `All Dates (${appointments.length} total)`
              : `${formatIsoDateToDDMMYYYY(selectedIsoDate)} (${getWeekdayFromIsoDate(selectedIsoDate) ?? ''})`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="text-slate-600 dark:text-slate-400">
            Total: <strong className="text-slate-900 dark:text-slate-100">{dayStats.total}</strong>
          </span>
          <span className="text-blue-700 dark:text-blue-300">
            Scheduled: <strong>{dayStats.scheduled}</strong>
          </span>
          <span className="text-emerald-700 dark:text-emerald-300">
            Completed: <strong>{dayStats.completed}</strong>
          </span>
          <span className="text-red-700 dark:text-red-300">
            Cancelled: <strong>{dayStats.cancelled}</strong>
          </span>
          <span className="text-amber-700 dark:text-amber-300">
            No-show: <strong>{dayStats.noShow}</strong>
          </span>
        </div>
      </div>

      {/* DAILY LIST VIEW */}
      {viewMode === 'daily' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading appointments from Firestore...</span>
            </div>
          ) : pagedAppointments.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CalendarDays className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {showAllDatesInDaily
                  ? 'No appointments match your current filter.'
                  : `No appointments scheduled on ${formatIsoDateToDDMMYYYY(selectedIsoDate)}.`}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {canBook
                  ? 'Click Book Appointment to reserve an available doctor time slot.'
                  : 'Switch dates or clear filters to inspect other appointments.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">Slot / Appt #</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Patient</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Doctor &amp; Dept</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Fee (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Notes</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedAppointments.map((appt) => {
                    const isSelected = selectedAppointment?.id === appt.id;
                    return (
                      <tr
                        key={appt.id}
                        onClick={() => setSelectedAppointment(appt)}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400" />
                            <span>{appt.timeSlot}</span>
                            {showAllDatesInDaily && (
                              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                ({formatIsoDateToDDMMYYYY(appt.appointmentIsoDate)})
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {appt.appointmentNumber}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {appt.patientName}
                          </div>
                          <div className="font-mono text-[11px] text-[#0B4A8B] dark:text-blue-400">
                            {appt.patientUhid}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {appt.doctorName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {appt.doctorDepartment}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatINR(appt.consultationFeeInr)}
                        </td>
                        <td
                          className="py-3 px-4 whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {canUpdateAny ? (
                            <select
                              aria-label={`Change status for ${appt.appointmentNumber}`}
                              value={appt.status}
                              disabled={updatingStatusId === appt.id}
                              onChange={(e) =>
                                void handleQuickStatusChange(
                                  appt,
                                  e.target.value as AppointmentStatus,
                                )
                              }
                              className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(
                                appt.status,
                              )}`}
                            >
                              {ALL_APPOINTMENT_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getStatusBadgeClasses(
                                appt.status,
                              )}`}
                            >
                              {appt.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[200px] truncate text-slate-600 dark:text-slate-300">
                          {appt.notes || '—'}
                        </td>
                        <td
                          className="py-3 px-4 text-end whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {canUpdateAny && (
                              <button
                                type="button"
                                onClick={() => openFeedbackModal(appt)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                                  feedbackMap.has(appt.id)
                                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                <Star className="w-3 h-3 fill-current" />
                                {feedbackMap.has(appt.id)
                                  ? `${feedbackMap.get(appt.id)!.rating}/5`
                                  : 'Feedback'}
                              </button>
                            )}
                            {canUpdateAny && (
                              <button
                                type="button"
                                onClick={() => openEditModal(appt)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="w-3 h-3" />
                                {canBook ? 'Reschedule / Edit' : 'Update'}
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={`Delete ${appt.appointmentNumber}`}
                                onClick={() => void handleDeleteAppointment(appt)}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                              >
                                <Trash2 className="w-3 h-3" />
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

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Showing {pagedAppointments.length} of {filteredAppointments.length} appointments
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {dict.common.prev}
              </button>
              <span className="tabular-nums">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
              >
                {dict.common.next}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CALENDAR VIEW */}
      {viewMode === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Monthly Grid */}
          <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {MONTH_NAMES[calendarMonth]} {calendarYear}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => handleShiftMonth(-1)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCalendarYear(Number(todayIso.slice(0, 4)));
                    setCalendarMonth(Number(todayIso.slice(5, 7)) - 1);
                    setSelectedIsoDate(todayIso);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => handleShiftMonth(1)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              {CALENDAR_DAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
              {calendarCells.map((cell) => {
                const dayAppts = appointmentsByDate.get(cell.isoDate) ?? [];
                const isSelectedDay = cell.isoDate === selectedIsoDate;
                return (
                  <button
                    key={cell.isoDate}
                    type="button"
                    onClick={() => {
                      setSelectedIsoDate(cell.isoDate);
                      setShowAllDatesInDaily(false);
                    }}
                    className={`min-h-[84px] sm:min-h-[96px] p-1.5 text-start flex flex-col justify-between transition ${
                      isSelectedDay
                        ? 'bg-blue-50/90 dark:bg-blue-950/40 ring-2 ring-inset ring-[#0B4A8B]'
                        : cell.inCurrentMonth
                          ? 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          : 'bg-slate-50/70 dark:bg-slate-950/60 text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-semibold tabular-nums ${
                          cell.isToday
                            ? 'bg-[#0B4A8B] text-white'
                            : cell.inCurrentMonth
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {dayAppts.length > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                          {dayAppts.length}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 space-y-0.5 w-full overflow-hidden">
                      {dayAppts.slice(0, 2).map((a) => (
                        <div
                          key={a.id}
                          className={`truncate rounded px-1 py-0.5 text-[10px] font-medium border ${getStatusBadgeClasses(
                            a.status,
                          )}`}
                        >
                          {a.timeSlot} {a.patientName}
                        </div>
                      ))}
                      {dayAppts.length > 2 && (
                        <div className="text-[10px] font-semibold text-[#0B4A8B] dark:text-blue-400 px-1">
                          +{dayAppts.length - 2} more
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Side Agenda */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {formatIsoDateToDDMMYYYY(selectedIsoDate)} Agenda
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {getWeekdayFromIsoDate(selectedIsoDate)} &middot;{' '}
                  {selectedDayCalendarAppointments.length} appointment(s)
                </p>
              </div>
              {canBook && (
                <button
                  type="button"
                  onClick={() => {
                    setBookIsoDate(selectedIsoDate);
                    setBookPatientId(activePatients[0]?.id ?? '');
                    setBookDoctorId(activeDoctors[0]?.id ?? '');
                    setBookTimeSlot('');
                    setBookNotes('');
                    setBookingError(null);
                    setBookModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Book
                </button>
              )}
            </div>

            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[540px]">
              {selectedDayCalendarAppointments.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No appointments recorded for {formatIsoDateToDDMMYYYY(selectedIsoDate)}.
                </div>
              ) : (
                selectedDayCalendarAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 hover:border-blue-300 dark:hover:border-blue-700 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400" />
                        {appt.timeSlot}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClasses(
                          appt.status,
                        )}`}
                      >
                        {appt.status}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{appt.patientName}</span>
                      <span className="font-mono text-[10px] text-[#0B4A8B] dark:text-blue-400">
                        ({appt.patientUhid})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      {appt.doctorName} &middot; {appt.doctorDepartment} &middot;{' '}
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatINR(appt.consultationFeeInr)}
                      </span>
                    </div>
                    {appt.notes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {appt.notes}
                      </p>
                    )}
                    {canUpdateAny && (
                      <div className="pt-1 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(appt)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                        >
                          <Edit3 className="w-3 h-3" />
                          {canBook ? 'Reschedule / Update' : 'Update Status'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* BOOK APPOINTMENT MODAL */}
      {bookModalOpen && canBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Book Appointment"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Book Appointment Slot
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Double booking of the same doctor, date, and time slot is blocked atomically in Firestore.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close booking dialog"
                onClick={() => setBookModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {bookingError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{bookingError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitBooking(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="book-patient-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Patient (Active) *
                  </label>
                  <select
                    id="book-patient-select"
                    required
                    value={bookPatientId}
                    onChange={(e) => setBookPatientId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select patient...</option>
                    {activePatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.uhid} &middot; {p.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="book-doctor-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Doctor (Active) *
                  </label>
                  <select
                    id="book-doctor-select"
                    required
                    value={bookDoctorId}
                    onChange={(e) => setBookDoctorId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select doctor...</option>
                    {activeDoctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.fullName} &middot; {d.department} ({formatINR(d.consultationFeeInr)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label
                    htmlFor="book-date-input"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Appointment Date *
                  </label>
                  <input
                    id="book-date-input"
                    type="date"
                    required
                    value={bookIsoDate}
                    onChange={(e) => setBookIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 pb-2">
                  Selected: <strong className="text-slate-900 dark:text-slate-100">{formatIsoDateToDDMMYYYY(bookIsoDate)}</strong>{' '}
                  ({getWeekdayFromIsoDate(bookIsoDate) ?? 'Invalid date'})
                  {selectedBookDoctor && (
                    <span className="ms-2">
                      &middot; Fee: <strong>{formatINR(selectedBookDoctor.consultationFeeInr)}</strong>
                    </span>
                  )}
                </div>
              </div>

              {/* Dynamic Weekly Time Slot Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Available Time Slots *
                  </span>
                  {loadingBookSlots && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Checking slot locks...
                    </span>
                  )}
                </div>

                {!selectedBookDoctor ? (
                  <p className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-500">
                    Select a doctor to view weekly availability slots.
                  </p>
                ) : bookSlotOptions.length === 0 ? (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                    <p className="font-semibold">
                      {selectedBookDoctor.fullName} has no clinic hours configured for{' '}
                      {getWeekdayFromIsoDate(bookIsoDate)}.
                    </p>
                    <p className="mt-1">
                      Scheduled days:{' '}
                      {selectedBookDoctor.weeklyAvailability.length > 0
                        ? Array.from(
                            new Set(selectedBookDoctor.weeklyAvailability.map((b) => b.day)),
                          ).join(', ')
                        : 'None configured'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {bookSlotOptions.map((slot) => {
                      const active = bookTimeSlot === slot.time;
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          disabled={slot.isBooked}
                          onClick={() => setBookTimeSlot(slot.time)}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-semibold tabular-nums transition ${
                            slot.isBooked
                              ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 line-through cursor-not-allowed'
                              : active
                                ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white shadow-xs'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-[#0B4A8B]'
                          }`}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{slot.time}</span>
                          </div>
                          {slot.isBooked && (
                            <div className="text-[10px] font-normal no-underline">Booked</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="book-notes-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Reason / Clinical Notes
                </label>
                <textarea
                  id="book-notes-input"
                  rows={2}
                  maxLength={500}
                  value={bookNotes}
                  onChange={(e) => setBookNotes(e.target.value)}
                  placeholder="Chief complaint, follow-up visit note, or referral instructions..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setBookModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingBook || !bookPatientId || !bookDoctorId || !bookTimeSlot}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
                  {submittingBook ? 'Booking...' : 'Confirm Appointment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT / RESCHEDULE / STATUS MODAL */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Manage Appointment ${editTarget.appointmentNumber}`}
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editTarget.appointmentNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editTarget.patientName} ({editTarget.patientUhid}) &middot;{' '}
                  {editTarget.doctorName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close edit dialog"
                onClick={() => setEditTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitEdit(e)} className="mt-4 space-y-4">
              {canBook && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="edit-appt-date"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Appointment Date
                      </label>
                      <input
                        id="edit-appt-date"
                        type="date"
                        required
                        value={editIsoDate}
                        onChange={(e) => {
                          setEditIsoDate(e.target.value);
                          setEditTimeSlot('');
                        }}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="edit-appt-slot"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Time Slot {loadingEditSlots ? '(checking...)' : ''}
                      </label>
                      <select
                        id="edit-appt-slot"
                        required
                        value={editTimeSlot}
                        onChange={(e) => setEditTimeSlot(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      >
                        <option value="">Select slot...</option>
                        {editIsoDate === editTarget.appointmentIsoDate &&
                          !editSlotOptions.some((s) => s.time === editTarget.timeSlot) && (
                            <option value={editTarget.timeSlot}>
                              {editTarget.timeSlot} (Current)
                            </option>
                          )}
                        {editSlotOptions.map((s) => (
                          <option key={s.time} value={s.time} disabled={s.isBooked}>
                            {s.time}
                            {s.isBooked ? ' (Booked)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="edit-appt-status"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Appointment Status
                </label>
                <select
                  id="edit-appt-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as AppointmentStatus)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {ALL_APPOINTMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-appt-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Consultation / Visit Notes
                </label>
                <textarea
                  id="edit-appt-notes"
                  rows={3}
                  maxLength={500}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Visit notes or status remarks..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submittingEdit ? dict.common.saving : dict.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PATIENT VISIT FEEDBACK MODAL */}
      {feedbackTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Patient Feedback for ${feedbackTarget.appointmentNumber}`}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Patient Visit Feedback
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {feedbackTarget.patientName} ({feedbackTarget.patientUhid}) &middot;{' '}
                  {feedbackTarget.appointmentNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackTarget(null)}
                className="p-1.5 rounded-lg text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitFeedback(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                  Visit Rating (1 to 5 Stars) *
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFeedbackRating(star)}
                      aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        feedbackRating >= star
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-400'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${
                          feedbackRating >= star ? 'fill-amber-400 text-amber-500' : ''
                        }`}
                      />
                      {star}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Patient Comment
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Doctor care, wait time, cleanliness, discharge experience..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFeedbackTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Star className="w-3.5 h-3.5 shrink-0" />
                  {submittingFeedback ? 'Saving...' : 'Save Feedback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
