import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  FilePlus2,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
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
  ALL_ATTENDANCE_STATUSES,
  ALL_LEAVE_TYPES,
  ALL_STAFF_SHIFT_NAMES,
  type AttendanceStatus,
  type LeaveType,
  type StaffAttendanceRecord,
  type StaffLeaveRequestRecord,
  type StaffRecord,
  type StaffShiftName,
  type StaffShiftRecord,
} from '../../types/hospital';
import { formatDateDDMMYYYY, formatINR, getTodayIsoDate } from '../../utils/formatters';
import {
  createLeaveRequest,
  createStaffRecord,
  createStaffShift,
  deleteStaffRecord,
  deleteStaffShift,
  fetchStaffAttendance,
  fetchStaffLeaveRequests,
  fetchStaffRecords,
  fetchStaffShifts,
  markStaffAttendance,
  reviewLeaveRequest,
  toggleStaffActive,
  updateStaffRecord,
  type StaffInput,
} from '../../utils/hrService';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { getDefaultShiftTimings, validateStaffPayload } from '../../utils/phase5Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type HrTab = 'staff' | 'shifts' | 'attendance' | 'leaves';

const STAFF_DEPARTMENTS = [
  'Administration',
  'Cardiology',
  'Emergency & Casualty',
  'General Medicine',
  'General Surgery',
  'Laboratory',
  'Nursing',
  'Pharmacy',
  'Radiology',
  'Finance & Billing',
  'Housekeeping & Fleet',
];

const EMPTY_STAFF_FORM: StaffInput = {
  fullName: '',
  department: 'Nursing',
  designation: '',
  phone: '',
  email: '',
  joiningIsoDate: getTodayIsoDate(),
  monthlySalaryInr: 25000,
};

function getAttendanceBadge(status: AttendanceStatus): string {
  switch (status) {
    case 'Present':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Absent':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
    case 'Half-Day':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'On Leave':
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
  }
}

export const StaffHrView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<HrTab>('staff');
  const [staffList, setStaffList] = useState<StaffRecord[]>([]);
  const [shifts, setShifts] = useState<StaffShiftRecord[]>([]);
  const [attendance, setAttendance] = useState<StaffAttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<StaffLeaveRequestRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(todayIso);
  const [selectedStaff, setSelectedStaff] = useState<StaffRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Staff Add/Edit Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffRecord | null>(null);
  const [staffForm, setStaffForm] = useState<StaffInput>(EMPTY_STAFF_FORM);
  const [savingStaff, setSavingStaff] = useState(false);

  // Shift Roster Modal
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [shiftStaffId, setShiftStaffId] = useState('');
  const [shiftIsoDate, setShiftIsoDate] = useState(todayIso);
  const [shiftName, setShiftName] = useState<StaffShiftName>('Morning');
  const [shiftStartTime, setShiftStartTime] = useState('07:00');
  const [shiftEndTime, setShiftEndTime] = useState('15:00');
  const [shiftNotes, setShiftNotes] = useState('');
  const [savingShift, setSavingShift] = useState(false);

  // Attendance Marking State
  const [markingStaffId, setMarkingStaffId] = useState<string | null>(null);

  // Leave Request Modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveStaffId, setLeaveStaffId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveType>('Casual');
  const [leaveFromDate, setLeaveFromDate] = useState(todayIso);
  const [leaveToDate, setLeaveToDate] = useState(todayIso);
  const [leaveReason, setLeaveReason] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);
  const [reviewingLeaveId, setReviewingLeaveId] = useState<string | null>(null);

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const isAdmin = profile?.role === 'Admin';

  const loadAllHrData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffRes, shiftsRes, attendanceRes, leavesRes] = await Promise.all([
        fetchStaffRecords(),
        fetchStaffShifts(),
        fetchStaffAttendance(),
        fetchStaffLeaveRequests(),
      ]);
      setStaffList(staffRes);
      setShifts(shiftsRes);
      setAttendance(attendanceRes);
      setLeaves(leavesRes);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load Staff & HR records.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllHrData();
  }, [loadAllHrData]);

  const activeStaff = useMemo(
    () => staffList.filter((s) => s.active),
    [staffList],
  );

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staffList.filter((s) => {
      if (!q) return true;
      return (
        s.staffCode.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        s.department.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, staffList]);

  const filteredShifts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shifts.filter((sh) => {
      if (!q) return true;
      return (
        sh.staffCode.toLowerCase().includes(q) ||
        sh.staffName.toLowerCase().includes(q) ||
        sh.department.toLowerCase().includes(q) ||
        sh.shiftName.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, shifts]);

  const attendanceMapForDate = useMemo(() => {
    const map = new Map<string, StaffAttendanceRecord>();
    for (const rec of attendance) {
      if (rec.attendanceIsoDate === attendanceDate) {
        map.set(rec.staffId, rec);
      }
    }
    return map;
  }, [attendance, attendanceDate]);

  const filteredLeaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leaves.filter((lv) => {
      if (!q) return true;
      return (
        lv.staffCode.toLowerCase().includes(q) ||
        lv.staffName.toLowerCase().includes(q) ||
        lv.department.toLowerCase().includes(q) ||
        lv.status.toLowerCase().includes(q)
      );
    });
  }, [leaves, searchQuery]);

  const activeListCount =
    activeTab === 'staff'
      ? filteredStaff.length
      : activeTab === 'shifts'
        ? filteredShifts.length
        : activeTab === 'attendance'
          ? activeStaff.length
          : filteredLeaves.length;

  const totalPages = Math.max(1, Math.ceil(activeListCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedStaff = useMemo(
    () => filteredStaff.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredStaff, safePage],
  );
  const pagedShifts = useMemo(
    () => filteredShifts.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredShifts, safePage],
  );
  const pagedActiveStaff = useMemo(
    () => activeStaff.slice((safePage - 1) * pageSize, safePage * pageSize),
    [activeStaff, safePage],
  );
  const pagedLeaves = useMemo(
    () => filteredLeaves.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredLeaves, safePage],
  );

  const monthlyPayrollTotal = useMemo(
    () =>
      activeStaff.reduce((sum, s) => sum + (Number(s.monthlySalaryInr) || 0), 0),
    [activeStaff],
  );

  const pendingLeavesCount = useMemo(
    () => leaves.filter((l) => l.status === 'Pending').length,
    [leaves],
  );

  const openCreateStaffModal = () => {
    setError(null);
    setSuccess(null);
    setEditingStaff(null);
    setStaffForm({ ...EMPTY_STAFF_FORM, joiningIsoDate: getTodayIsoDate() });
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (staff: StaffRecord) => {
    setError(null);
    setSuccess(null);
    setEditingStaff(staff);
    setStaffForm({
      fullName: staff.fullName,
      department: staff.department,
      designation: staff.designation,
      phone: staff.phone,
      email: staff.email || '',
      joiningIsoDate: staff.joiningIsoDate,
      monthlySalaryInr: staff.monthlySalaryInr,
    });
    setStaffModalOpen(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const validationErr = validateStaffPayload(staffForm);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setSavingStaff(true);
    setError(null);
    setSuccess(null);
    try {
      if (editingStaff) {
        await updateStaffRecord(editingStaff, staffForm, actor);
        setSuccess(`Updated staff profile ${editingStaff.staffCode} (${staffForm.fullName.trim()}).`);
      } else {
        const created = await createStaffRecord(staffForm, actor);
        setSelectedStaff(created);
        setSuccess(`Added staff record ${created.staffCode} (${created.fullName}).`);
      }
      setStaffModalOpen(false);
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save staff record.'));
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (staff: StaffRecord) => {
    if (!actor) return;
    setError(null);
    setSuccess(null);
    try {
      await toggleStaffActive(staff, !staff.active, actor);
      setSuccess(
        `Staff ${staff.staffCode} (${staff.fullName}) ${staff.active ? 'deactivated' : 'reactivated'}.`,
      );
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update staff status.'));
    }
  };

  const handleDeleteStaff = async (staff: StaffRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteStaffRecord(staff, actor);
      if (selectedStaff?.id === staff.id) setSelectedStaff(null);
      setSuccess(`Deleted staff record ${staff.staffCode}.`);
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete staff record.'));
    }
  };

  const openShiftModal = () => {
    setError(null);
    setSuccess(null);
    setShiftStaffId(activeStaff[0]?.id ?? '');
    setShiftIsoDate(todayIso);
    setShiftName('Morning');
    const timings = getDefaultShiftTimings('Morning');
    setShiftStartTime(timings.startTime);
    setShiftEndTime(timings.endTime);
    setShiftNotes('');
    setShiftModalOpen(true);
  };

  const handleSaveShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const staff = staffList.find((s) => s.id === shiftStaffId);
    if (!staff) {
      setError('Please select an active staff member.');
      return;
    }
    setSavingShift(true);
    setError(null);
    setSuccess(null);
    try {
      await createStaffShift(
        {
          staff,
          shiftIsoDate,
          shiftName,
          startTime: shiftStartTime,
          endTime: shiftEndTime,
          notes: shiftNotes,
        },
        actor,
      );
      setShiftModalOpen(false);
      setActiveTab('shifts');
      setSuccess(
        `Assigned ${shiftName} shift (${shiftStartTime}-${shiftEndTime}) to ${staff.fullName} on ${formatIsoDateToDDMMYYYY(shiftIsoDate)}.`,
      );
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to assign shift.'));
    } finally {
      setSavingShift(false);
    }
  };

  const handleMarkAttendance = async (staff: StaffRecord, status: AttendanceStatus) => {
    if (!actor) return;
    setMarkingStaffId(staff.id);
    setError(null);
    setSuccess(null);
    try {
      const nowTime = new Date().toTimeString().slice(0, 5);
      await markStaffAttendance(
        {
          staff,
          attendanceIsoDate: attendanceDate,
          status,
          checkInTime: status === 'Present' || status === 'Half-Day' ? nowTime : '',
          checkOutTime: '',
          remarks: '',
        },
        actor,
      );
      setSuccess(
        `Marked ${staff.fullName} as ${status} for ${formatIsoDateToDDMMYYYY(attendanceDate)}.`,
      );
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save attendance.'));
    } finally {
      setMarkingStaffId(null);
    }
  };

  const openLeaveModal = () => {
    setError(null);
    setSuccess(null);
    setLeaveStaffId(activeStaff[0]?.id ?? '');
    setLeaveType('Casual');
    setLeaveFromDate(todayIso);
    setLeaveToDate(todayIso);
    setLeaveReason('');
    setLeaveModalOpen(true);
  };

  const handleSaveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const staff = staffList.find((s) => s.id === leaveStaffId);
    if (!staff) {
      setError('Please select a staff member.');
      return;
    }
    setSavingLeave(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createLeaveRequest(
        {
          staff,
          leaveType,
          fromIsoDate: leaveFromDate,
          toIsoDate: leaveToDate,
          reason: leaveReason,
        },
        actor,
      );
      setLeaveModalOpen(false);
      setActiveTab('leaves');
      setSuccess(
        `Submitted ${created.leaveType} leave request for ${created.staffName} (${created.daysCount} day(s)).`,
      );
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to submit leave request.'));
    } finally {
      setSavingLeave(false);
    }
  };

  const handleReviewLeave = async (
    leave: StaffLeaveRequestRecord,
    decision: 'Approved' | 'Rejected',
  ) => {
    if (!actor || !profile) return;
    setReviewingLeaveId(leave.id);
    setError(null);
    setSuccess(null);
    try {
      await reviewLeaveRequest(
        leave,
        decision,
        decision === 'Approved' ? 'Approved in HR register' : 'Rejected in HR register',
        profile.fullName,
        actor,
      );
      setSuccess(`${decision} leave request for ${leave.staffName}.`);
      await loadAllHrData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update leave request.'));
    } finally {
      setReviewingLeaveId(null);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Staff Code', 'Full Name', 'Department', 'Designation', 'Phone', 'Joining Date', 'Monthly Salary (INR)', 'Status'],
      ...filteredStaff.map((s) => [
        s.staffCode,
        s.fullName,
        s.department,
        s.designation,
        s.phone,
        formatIsoDateToDDMMYYYY(s.joiningIsoDate),
        String(s.monthlySalaryInr),
        s.active ? 'Active' : 'Inactive',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `staff-hr-register-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'records',
      title: dict.ribbon.groupRecords,
      actions: [
        {
          id: 'new-staff',
          label: 'Add Staff',
          icon: FilePlus2,
          tone: 'primary',
          onClick: openCreateStaffModal,
        },
        {
          id: 'assign-shift',
          label: 'Assign Shift',
          icon: CalendarPlus,
          onClick: openShiftModal,
        },
        {
          id: 'new-leave',
          label: 'Leave Request',
          icon: ClipboardCheck,
          onClick: openLeaveModal,
        },
        {
          id: 'edit-staff',
          label: dict.ribbon.edit,
          icon: Edit3,
          disabled: !selectedStaff,
          onClick: () => selectedStaff && openEditStaffModal(selectedStaff),
        },
        {
          id: 'delete-staff',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedStaff,
          onClick: () => selectedStaff && void handleDeleteStaff(selectedStaff),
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
          onClick: () => void loadAllHrData(),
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

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Staff &amp; HR Management
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Staff Directory, Shift Roster, Daily Attendance &amp; Leave Approvals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openLeaveModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            New Leave Request
          </button>
          <button
            type="button"
            onClick={openCreateStaffModal}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <FilePlus2 className="w-4 h-4" />
            Add Staff Member
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Staff</span>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {activeStaff.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {staffList.length} total records
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Monthly Salary Register</span>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatINR(monthlyPayrollTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active staff base payroll</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Attendance ({formatIsoDateToDDMMYYYY(attendanceDate)})
          </span>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {Array.from(attendanceMapForDate.values()).filter((a) => a.status === 'Present').length} / {activeStaff.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Present today</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Pending Leave Requests</span>
          <p className="mt-1.5 text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
            {pendingLeavesCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Awaiting review</p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {/* Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {(
            [
              { id: 'staff', label: 'Staff Directory', icon: Users },
              { id: 'shifts', label: 'Shift Roster', icon: CalendarClock },
              { id: 'attendance', label: 'Daily Attendance', icon: UserCheck },
              { id: 'leaves', label: `Leave Requests (${pendingLeavesCount})`, icon: ClipboardCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === t.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'attendance' && (
            <input
              type="date"
              aria-label="Attendance date"
              value={attendanceDate}
              onChange={(e) => e.target.value && setAttendanceDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          )}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search name, code, dept..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {/* Main Content Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading Staff &amp; HR data...</span>
          </div>
        ) : activeTab === 'staff' ? (
          pagedStaff.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No staff records found. Click <strong>Add Staff Member</strong> to register staff.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Code</th>
                    <th className="py-2.5 px-4 text-start">Name &amp; Contact</th>
                    <th className="py-2.5 px-4 text-start">Department &amp; Role</th>
                    <th className="py-2.5 px-4 text-start">Joining Date</th>
                    <th className="py-2.5 px-4 text-start">Monthly Salary</th>
                    <th className="py-2.5 px-4 text-start">Status</th>
                    <th className="py-2.5 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedStaff.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedStaff(s)}
                      className={`cursor-pointer ${
                        selectedStaff?.id === s.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">
                        {s.staffCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{s.fullName}</div>
                        <div className="text-[11px] text-slate-500">{s.phone}{s.email ? ` · ${s.email}` : ''}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{s.department}</div>
                        <div className="text-[11px] text-slate-500">{s.designation}</div>
                      </td>
                      <td className="py-3 px-4 tabular-nums">{formatIsoDateToDDMMYYYY(s.joiningIsoDate)}</td>
                      <td className="py-3 px-4 font-semibold tabular-nums">{formatINR(s.monthlySalaryInr)}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            s.active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                          }`}
                        >
                          {s.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditStaffModal(s)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3 h-3 shrink-0" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleStaffActive(s)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            {s.active ? <UserX className="w-3 h-3 shrink-0" /> : <UserCheck className="w-3 h-3 shrink-0" />}
                            {s.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'shifts' ? (
          pagedShifts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No shift roster entries yet. Click <strong>Assign Shift</strong> in the toolbar to schedule staff.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Date</th>
                    <th className="py-2.5 px-4 text-start">Staff</th>
                    <th className="py-2.5 px-4 text-start">Department</th>
                    <th className="py-2.5 px-4 text-start">Shift &amp; Timings</th>
                    <th className="py-2.5 px-4 text-start">Notes</th>
                    {isAdmin && <th className="py-2.5 px-4 text-end">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedShifts.map((sh) => (
                    <tr key={sh.id}>
                      <td className="py-3 px-4 tabular-nums font-medium">
                        {formatIsoDateToDDMMYYYY(sh.shiftIsoDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{sh.staffName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{sh.staffCode}</div>
                      </td>
                      <td className="py-3 px-4">{sh.department}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-[#0B4A8B] dark:text-blue-400">{sh.shiftName}</span>
                        <span className="ms-2 tabular-nums text-slate-500">{sh.startTime} – {sh.endTime}</span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">{sh.notes || '—'}</td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-end">
                          <button
                            type="button"
                            onClick={() => actor && void deleteStaffShift(sh, actor).then(loadAllHrData)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] text-red-700 dark:text-red-300"
                          >
                            <Trash2 className="w-3 h-3 shrink-0" />
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : activeTab === 'attendance' ? (
          pagedActiveStaff.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Add active staff members first to mark daily attendance.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Staff</th>
                    <th className="py-2.5 px-4 text-start">Department</th>
                    <th className="py-2.5 px-4 text-start">Status ({formatIsoDateToDDMMYYYY(attendanceDate)})</th>
                    <th className="py-2.5 px-4 text-end">Mark Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedActiveStaff.map((s) => {
                    const rec = attendanceMapForDate.get(s.id);
                    return (
                      <tr key={s.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{s.fullName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{s.staffCode} · {s.designation}</div>
                        </td>
                        <td className="py-3 px-4">{s.department}</td>
                        <td className="py-3 px-4">
                          {rec ? (
                            <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getAttendanceBadge(rec.status)}`}>
                              {rec.status} {rec.checkInTime ? `(${rec.checkInTime})` : ''}
                            </span>
                          ) : (
                            <span className="text-slate-400">Not marked</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex flex-wrap gap-1 justify-end">
                            {ALL_ATTENDANCE_STATUSES.map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={markingStaffId === s.id}
                                onClick={() => void handleMarkAttendance(s, st)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                                  rec?.status === st
                                    ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white'
                                    : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {st === 'Present' ? (
                                  <Check className="w-3 h-3 shrink-0" />
                                ) : st === 'Absent' ? (
                                  <X className="w-3 h-3 shrink-0" />
                                ) : st === 'Half-Day' ? (
                                  <Clock className="w-3 h-3 shrink-0" />
                                ) : (
                                  <CalendarClock className="w-3 h-3 shrink-0" />
                                )}
                                {st}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : pagedLeaves.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No leave requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-start">Staff</th>
                  <th className="py-2.5 px-4 text-start">Leave Type &amp; Dates</th>
                  <th className="py-2.5 px-4 text-start">Reason</th>
                  <th className="py-2.5 px-4 text-start">Status</th>
                  <th className="py-2.5 px-4 text-end">Approve / Reject</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLeaves.map((lv) => (
                  <tr key={lv.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{lv.staffName}</div>
                      <div className="text-[11px] text-slate-500">{lv.staffCode} · {lv.department}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{lv.leaveType} ({lv.daysCount} day{lv.daysCount === 1 ? '' : 's'})</div>
                      <div className="text-[11px] tabular-nums text-slate-500">
                        {formatIsoDateToDDMMYYYY(lv.fromIsoDate)} to {formatIsoDateToDDMMYYYY(lv.toIsoDate)}
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-xs text-slate-600 dark:text-slate-300">{lv.reason}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          lv.status === 'Approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : lv.status === 'Rejected'
                              ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300'
                              : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        {lv.status}
                      </span>
                      {lv.reviewedByName && (
                        <div className="mt-0.5 text-[10px] text-slate-400">By {lv.reviewedByName}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      {lv.status === 'Pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={reviewingLeaveId === lv.id}
                            onClick={() => void handleReviewLeave(lv, 'Approved')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={reviewingLeaveId === lv.id}
                            onClick={() => void handleReviewLeave(lv, 'Rejected')}
                            className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                          >
                            <X className="w-3 h-3" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
          <span>
            Page {safePage} of {totalPages} ({activeListCount} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              {dict.common.prev}
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              {dict.common.next}
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Staff Modal */}
      {staffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingStaff ? `Edit Staff · ${editingStaff.staffCode}` : 'Add Staff Member'}
              </h2>
              <button type="button" onClick={() => setStaffModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveStaff(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={staffForm.fullName}
                    onChange={(e) => setStaffForm((s) => ({ ...s, fullName: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Department *</label>
                  <select
                    value={staffForm.department}
                    onChange={(e) => setStaffForm((s) => ({ ...s, department: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {STAFF_DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Designation *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior Staff Nurse"
                    value={staffForm.designation}
                    onChange={(e) => setStaffForm((s) => ({ ...s, designation: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={staffForm.phone}
                    onChange={(e) => setStaffForm((s) => ({ ...s, phone: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input
                    type="email"
                    value={staffForm.email}
                    onChange={(e) => setStaffForm((s) => ({ ...s, email: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Joining Date *</label>
                  <input
                    type="date"
                    required
                    value={staffForm.joiningIsoDate}
                    onChange={(e) => setStaffForm((s) => ({ ...s, joiningIsoDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Monthly Salary (₹) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={staffForm.monthlySalaryInr}
                    onChange={(e) => setStaffForm((s) => ({ ...s, monthlySalaryInr: Number(e.target.value || 0) }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setStaffModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium">
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                  style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
                >
                  {savingStaff ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {savingStaff ? 'Saving...' : editingStaff ? 'Save Changes' : 'Add Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Shift Modal */}
      {shiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Assign Staff Shift</h2>
              <button type="button" onClick={() => setShiftModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveShift(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Staff Member *</label>
                <select
                  required
                  value={shiftStaffId}
                  onChange={(e) => setShiftStaffId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">Select staff...</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.staffCode} · {s.fullName} ({s.department})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={shiftIsoDate}
                    onChange={(e) => setShiftIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Shift *</label>
                  <select
                    value={shiftName}
                    onChange={(e) => {
                      const next = e.target.value as StaffShiftName;
                      setShiftName(next);
                      const timings = getDefaultShiftTimings(next);
                      setShiftStartTime(timings.startTime);
                      setShiftEndTime(timings.endTime);
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_STAFF_SHIFT_NAMES.map((sn) => (
                      <option key={sn} value={sn}>{sn}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Start Time *</label>
                  <input
                    type="time"
                    required
                    value={shiftStartTime}
                    onChange={(e) => setShiftStartTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">End Time *</label>
                  <input
                    type="time"
                    required
                    value={shiftEndTime}
                    onChange={(e) => setShiftEndTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Roster Notes</label>
                <input
                  type="text"
                  value={shiftNotes}
                  onChange={(e) => setShiftNotes(e.target.value)}
                  placeholder="Ward / station allocation"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShiftModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium">
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingShift}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                  style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
                >
                  {savingShift ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <CalendarPlus className="w-3.5 h-3.5 shrink-0" />}
                  {savingShift ? 'Saving...' : 'Assign Shift'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Request Modal */}
      {leaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Submit Staff Leave Request</h2>
              <button type="button" onClick={() => setLeaveModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveLeave(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Staff Member *</label>
                <select
                  required
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">Select staff...</option>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>{s.staffCode} · {s.fullName} ({s.department})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Leave Type *</label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_LEAVE_TYPES.map((lt) => (
                      <option key={lt} value={lt}>{lt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">From *</label>
                  <input
                    type="date"
                    required
                    value={leaveFromDate}
                    onChange={(e) => setLeaveFromDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">To *</label>
                  <input
                    type="date"
                    required
                    value={leaveToDate}
                    onChange={(e) => setLeaveToDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setLeaveModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium">
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLeave}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60"
                  style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
                >
                  {savingLeave ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />}
                  {savingLeave ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
