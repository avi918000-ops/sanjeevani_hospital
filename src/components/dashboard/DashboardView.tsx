import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BedDouble,
  Building2,
  CalendarClock,
  CalendarPlus,
  Download,
  IndianRupee,
  Lock,
  PieChart,
  Pill,
  Printer,
  RefreshCw,
  Settings,
  Star,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  getAggregateFromServer,
  getCountFromServer,
  getDocs,
  limit,
  query,
  sum,
  where,
} from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { db } from '../../firebase/config';
import {
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
} from '../../firebase/errors';
import type {
  AdmissionRecord,
  AppointmentRecord,
  BedRecord,
  DashboardMetrics,
  HospitalModule,
  PatientFeedbackRecord,
  PatientRecord,
} from '../../types/hospital';
import { fetchAppointments } from '../../utils/appointmentsService';
import { fetchAdmissions, fetchBeds } from '../../utils/bedsAdmissionsService';
import {
  buildAppointmentStatusSegments,
  buildBedOccupancySegments,
  buildLast7DaysPatientTrend,
  buildPatientsByDepartment,
  countPatientsRegisteredOnDate,
  getSevenDaysAgoIso,
  getTodaysAppointmentsSorted,
  getWelcomeGreeting,
} from '../../utils/dashboardHelpers';
import { fetchDoctors } from '../../utils/doctorsService';
import { fetchPatientFeedback } from '../../utils/feedbackService';
import { formatDateDDMMYYYY, formatINR, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import {
  canAccessModule,
  getDashboardPermissionsForRole,
  isModuleActive,
} from '../../utils/rbac';
import { useCountUp } from '../../utils/useCountUp';
import { getModuleIcon } from '../layout/ModuleIcons';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';
import {
  HorizontalDepartmentBars,
  PatientTrendAreaChart,
  SvgDonutChart,
} from './DashboardCharts';

interface DashboardViewProps {
  accessibleModules: HospitalModule[];
  onNavigateModule: (moduleId: string) => void;
}

function getAppointmentStatusChipClasses(status: string): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70';
    case 'Scheduled':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70';
    case 'In Progress':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

function getModuleAccentClasses(moduleId: string): {
  tile: string;
  cardTint: string;
} {
  switch (moduleId) {
    case 'patients':
    case 'reports':
      return {
        tile: 'from-sky-400 via-blue-500 to-blue-700',
        cardTint: 'from-white/95 via-white/95 to-blue-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/35',
      };
    case 'appointments':
    case 'payroll':
      return {
        tile: 'from-violet-400 via-purple-500 to-indigo-700',
        cardTint: 'from-white/95 via-white/95 to-violet-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/35',
      };
    case 'pharmacy':
    case 'blood_bank':
    case 'emergency':
      return {
        tile: 'from-pink-400 via-rose-500 to-fuchsia-600',
        cardTint: 'from-white/95 via-white/95 to-rose-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/35',
      };
    case 'billing':
    case 'insurance':
      return {
        tile: 'from-emerald-400 via-green-500 to-emerald-700',
        cardTint: 'from-white/95 via-white/95 to-emerald-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/35',
      };
    case 'laboratory':
    case 'inventory':
    case 'beds':
    case 'ipd':
      return {
        tile: 'from-amber-400 via-orange-500 to-orange-600',
        cardTint: 'from-white/95 via-white/95 to-orange-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/30',
      };
    case 'doctors':
    case 'radiology':
    case 'ambulance':
      return {
        tile: 'from-teal-400 via-cyan-500 to-cyan-700',
        cardTint: 'from-white/95 via-white/95 to-cyan-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-cyan-950/35',
      };
    default:
      return {
        tile: 'from-indigo-400 via-blue-600 to-slate-700',
        cardTint: 'from-white/95 via-white/95 to-slate-100/75 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/50',
      };
  }
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  accessibleModules,
  onNavigateModule,
}) => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    patientsCount: 0,
    doctorsCount: 0,
    todayAppointmentsCount: 0,
    bedsCount: 0,
    availableBedsCount: 0,
    revenueInr: 0,
    feedbackAvgRating: 0,
    feedbackCount: 0,
  });

  const [recentPatients, setRecentPatients] = useState<PatientRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [beds, setBeds] = useState<BedRecord[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [reviewsModalOpen, setReviewsModalOpen] = useState(false);
  const [recentFeedback, setRecentFeedback] = useState<PatientFeedbackRecord[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  const perms = getDashboardPermissionsForRole(profile?.role);

  const fetchMetrics = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);

    const todayIso = getTodayIsoDate();
    const sevenDaysAgoIso = getSevenDaysAgoIso();
    const actor = {
      uid: profile.uid,
      username: profile.username,
      role: profile.role,
    };

    const nextMetrics: DashboardMetrics = {
      patientsCount: perms.canReadPatients ? 0 : null,
      doctorsCount: perms.canReadDoctors ? 0 : null,
      todayAppointmentsCount: perms.canReadAppointments ? 0 : null,
      bedsCount: perms.canReadBeds ? 0 : null,
      availableBedsCount: perms.canReadBeds ? 0 : null,
      revenueInr: perms.canReadRevenue ? 0 : null,
      feedbackAvgRating: perms.canReadFeedback ? 0 : null,
      feedbackCount: perms.canReadFeedback ? 0 : null,
    };

    try {
      const tasks: Promise<void>[] = [];

      if (perms.canReadPatients) {
        tasks.push(
          getCountFromServer(collection(db, 'patients')).then((snap) => {
            nextMetrics.patientsCount = snap.data().count;
          }),
        );
        tasks.push(
          getDocs(
            query(
              collection(db, 'patients'),
              where('registrationIsoDate', '>=', sevenDaysAgoIso),
              limit(400),
            ),
          ).then((snap) => {
            setRecentPatients(
              snap.docs.map((d) => ({
                id: d.id,
                ...(d.data() as Omit<PatientRecord, 'id'>),
              })),
            );
          }),
        );
      } else {
        setRecentPatients([]);
      }

      if (perms.canReadDoctors) {
        tasks.push(
          fetchDoctors(200).then((docsList) => {
            nextMetrics.doctorsCount = docsList.filter((d) => d.active !== false).length;
          }),
        );
      }

      if (perms.canReadAppointments) {
        tasks.push(
          fetchAppointments(actor, 300).then((appts) => {
            setAppointments(appts);
            nextMetrics.todayAppointmentsCount = appts.filter(
              (a) => a.appointmentIsoDate === todayIso,
            ).length;
          }),
        );
      } else {
        setAppointments([]);
      }

      if (perms.canReadBeds) {
        tasks.push(
          fetchBeds(300).then((bedList) => {
            setBeds(bedList);
            const activeBeds = bedList.filter((b) => b.active !== false);
            nextMetrics.bedsCount = activeBeds.length;
            nextMetrics.availableBedsCount = activeBeds.filter(
              (b) => String(b.status).toLowerCase() === 'available',
            ).length;
          }),
        );
        tasks.push(
          fetchAdmissions(250).then((admList) => {
            setAdmissions(admList);
          }),
        );
      } else {
        setBeds([]);
        setAdmissions([]);
      }

      if (perms.canReadRevenue) {
        tasks.push(
          getAggregateFromServer(collection(db, 'invoices'), {
            totalPaid: sum('paidAmount'),
          })
            .then((agg) => {
              const val = agg.data().totalPaid;
              nextMetrics.revenueInr = typeof val === 'number' ? val : 0;
            })
            .catch(() => {
              nextMetrics.revenueInr = 0;
            }),
        );
      }

      if (perms.canReadFeedback) {
        tasks.push(
          Promise.all([
            getCountFromServer(collection(db, 'patientFeedback')),
            getAggregateFromServer(collection(db, 'patientFeedback'), {
              ratingSum: sum('rating'),
            }),
          ])
            .then(([countSnap, sumAgg]) => {
              const cnt = countSnap.data().count;
              const sumVal = sumAgg.data().ratingSum;
              nextMetrics.feedbackCount = cnt;
              nextMetrics.feedbackAvgRating =
                cnt > 0 && typeof sumVal === 'number'
                  ? Math.round((sumVal / cnt) * 10) / 10
                  : 0;
            })
            .catch(() => {
              nextMetrics.feedbackCount = 0;
              nextMetrics.feedbackAvgRating = 0;
            }),
        );
      }

      await Promise.all(tasks);
      setMetrics(nextMetrics);
      setLastUpdated(new Date());
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'dashboard_metrics');
      } catch (wrapped) {
        setError(
          formatReadableFirestoreError(
            wrapped,
            'Failed to load live dashboard counts from Firestore.',
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [
    perms.canReadAppointments,
    perms.canReadBeds,
    perms.canReadDoctors,
    perms.canReadFeedback,
    perms.canReadPatients,
    perms.canReadRevenue,
    profile,
  ]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  const todayIso = getTodayIsoDate();

  const bedOccupancy = useMemo(() => buildBedOccupancySegments(beds), [beds]);
  const appointmentStatuses = useMemo(
    () => buildAppointmentStatusSegments(appointments),
    [appointments],
  );
  const departmentPatients = useMemo(
    () => buildPatientsByDepartment(appointments, admissions),
    [admissions, appointments],
  );
  const patientTrend = useMemo(
    () => buildLast7DaysPatientTrend(recentPatients),
    [recentPatients],
  );
  const todaysAppointments = useMemo(
    () => getTodaysAppointmentsSorted(appointments, todayIso),
    [appointments, todayIso],
  );
  const patientsRegisteredToday = useMemo(
    () => countPatientsRegisteredOnDate(recentPatients, todayIso),
    [recentPatients, todayIso],
  );

  const animatedPatientsCount = useCountUp(metrics.patientsCount);
  const animatedTodayAppts = useCountUp(metrics.todayAppointmentsCount);
  const animatedDoctorsCount = useCountUp(metrics.doctorsCount);
  const animatedAvailableBeds = useCountUp(metrics.availableBedsCount);
  const animatedTotalBeds = useCountUp(metrics.bedsCount);
  const animatedRevenue = useCountUp(metrics.revenueInr);
  const animatedRating = useCountUp(metrics.feedbackAvgRating, 420, 1);
  const animatedPatientsToday = useCountUp(
    perms.canReadPatients ? patientsRegisteredToday : null,
  );

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Date', formatDateDDMMYYYY(new Date())],
      ['Total Patients', String(metrics.patientsCount ?? 'Restricted')],
      ['Active Doctors', String(metrics.doctorsCount ?? 'Restricted')],
      ["Today's Appointments", String(metrics.todayAppointmentsCount ?? 'Restricted')],
      ['Total Beds', String(metrics.bedsCount ?? 'Restricted')],
      ['Available Beds', String(metrics.availableBedsCount ?? 'Restricted')],
      ['Revenue INR', String(metrics.revenueInr ?? 'Restricted')],
      ['Average Patient Rating', String(metrics.feedbackAvgRating ?? 'Restricted')],
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${v.replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hospital-dashboard-${getTodayIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'workspace',
      title: dict.ribbon.groupClipboard,
      actions: [
        {
          id: 'refresh',
          label: dict.ribbon.refresh,
          icon: RefreshCw,
          disabled: loading,
          onClick: () => void fetchMetrics(),
        },
        {
          id: 'admin-settings',
          label: dict.modules.admin_settings,
          icon: Settings,
          allowedRoles: ['Admin'],
          onClick: () => onNavigateModule('admin_settings'),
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
          onClick: handleExportCsv,
        },
      ],
    },
  ];

  const primaryStatCards = [
    {
      id: 'patients',
      label: dict.dashboard.patientsLabel,
      value:
        metrics.patientsCount === null
          ? dict.common.restricted
          : String(animatedPatientsCount ?? metrics.patientsCount),
      subtitle: dict.dashboard.patientsSub,
      icon: Users,
      restricted: metrics.patientsCount === null,
      cardGradient:
        'bg-gradient-to-br from-sky-50 via-blue-50/90 to-indigo-100/75 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/45',
      tileGradient: 'bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700',
    },
    {
      id: 'appointments',
      label: dict.dashboard.todayAppointmentsLabel,
      value:
        metrics.todayAppointmentsCount === null
          ? dict.common.restricted
          : String(animatedTodayAppts ?? metrics.todayAppointmentsCount),
      subtitle: formatDateDDMMYYYY(new Date()),
      icon: CalendarClock,
      restricted: metrics.todayAppointmentsCount === null,
      cardGradient:
        'bg-gradient-to-br from-violet-50 via-purple-50/90 to-fuchsia-100/65 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/45',
      tileGradient: 'bg-gradient-to-br from-violet-400 via-purple-500 to-indigo-700',
    },
    {
      id: 'doctors',
      label: dict.dashboard.doctorsLabel,
      value:
        metrics.doctorsCount === null
          ? dict.common.restricted
          : String(animatedDoctorsCount ?? metrics.doctorsCount),
      subtitle: dict.dashboard.doctorsSub,
      icon: Stethoscope,
      restricted: metrics.doctorsCount === null,
      cardGradient:
        'bg-gradient-to-br from-teal-50 via-cyan-50/90 to-emerald-100/70 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/45',
      tileGradient: 'bg-gradient-to-br from-teal-400 via-cyan-500 to-teal-700',
    },
    {
      id: 'beds',
      label: dict.dashboard.bedsLabel,
      value:
        metrics.bedsCount === null || metrics.availableBedsCount === null
          ? dict.common.restricted
          : `${animatedAvailableBeds ?? metrics.availableBedsCount} / ${animatedTotalBeds ?? metrics.bedsCount}`,
      subtitle:
        metrics.availableBedsCount === null
          ? dict.common.restricted
          : `${bedOccupancy.occupancyPercent}% occupied`,
      icon: BedDouble,
      restricted: metrics.bedsCount === null,
      cardGradient:
        'bg-gradient-to-br from-amber-50 via-orange-50/90 to-yellow-100/75 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/40',
      tileGradient: 'bg-gradient-to-br from-amber-400 via-orange-500 to-orange-600',
    },
  ];

  const quickActions = [
    {
      id: 'patients',
      title: 'Add Patient',
      subtitle: 'Register new EMR & UHID',
      icon: UserPlus,
      tileGradient: 'bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700',
      cardSurface:
        'bg-gradient-to-br from-sky-50/80 via-white/90 to-blue-100/60 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/35',
      cardHover: 'hover:border-blue-300 dark:hover:border-blue-700',
      labelAccent: 'text-blue-600 dark:text-blue-400',
      allowed: canAccessModule(profile?.role, 'patients'),
    },
    {
      id: 'appointments',
      title: 'Book Appointment',
      subtitle: 'Schedule OPD & doctor slot',
      icon: CalendarPlus,
      tileGradient: 'bg-gradient-to-br from-violet-400 via-purple-500 to-indigo-700',
      cardSurface:
        'bg-gradient-to-br from-violet-50/80 via-white/90 to-purple-100/60 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/35',
      cardHover: 'hover:border-violet-300 dark:hover:border-violet-700',
      labelAccent: 'text-violet-600 dark:text-violet-400',
      allowed: canAccessModule(profile?.role, 'appointments'),
    },
    {
      id: 'beds',
      title: 'Manage Beds',
      subtitle: 'Wards, beds & status',
      icon: BedDouble,
      tileGradient: 'bg-gradient-to-br from-amber-400 via-orange-500 to-orange-600',
      cardSurface:
        'bg-gradient-to-br from-amber-50/80 via-white/90 to-orange-100/60 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/35',
      cardHover: 'hover:border-amber-300 dark:hover:border-amber-700',
      labelAccent: 'text-orange-600 dark:text-orange-400',
      allowed: canAccessModule(profile?.role, 'beds'),
    },
    {
      id: 'pharmacy',
      title: 'Pharmacy Stock',
      subtitle: 'Dispense & expiry alerts',
      icon: Pill,
      tileGradient: 'bg-gradient-to-br from-pink-400 via-rose-500 to-fuchsia-600',
      cardSurface:
        'bg-gradient-to-br from-pink-50/80 via-white/90 to-rose-100/60 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/35',
      cardHover: 'hover:border-pink-300 dark:hover:border-pink-700',
      labelAccent: 'text-pink-600 dark:text-pink-400',
      allowed: canAccessModule(profile?.role, 'pharmacy'),
    },
  ];

  const handleOpenReviews = async () => {
    setReviewsModalOpen(true);
    setLoadingReviews(true);
    try {
      const list = await fetchPatientFeedback(50);
      setRecentFeedback(list);
    } catch {
      setRecentFeedback([]);
    } finally {
      setLoadingReviews(false);
    }
  };

  const getModuleTitle = (mod: HospitalModule) =>
    dict.modules[mod.id as keyof typeof dict.modules] ?? mod.label;

  const welcomeGreeting = getWelcomeGreeting();

  return (
    <div className="w-full min-w-0 space-y-6">
      {/* Ribbon Toolbar */}
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      {/* Dashboard Welcome Card */}
      <section
        data-testid="dashboard-welcome-card"
        aria-label="Dashboard welcome summary"
        className="rounded-[20px] border border-white/70 dark:border-slate-800 glass-panel p-5 sm:p-6 transition-all duration-200"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              {branding.hospitalName} &middot; {formatDateDDMMYYYY(new Date())}
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {welcomeGreeting}, {profile?.fullName || profile?.username}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {dict.dashboard.title} &middot; {dict.dashboard.signedInAs}{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {profile?.role}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-2xl border border-blue-200/80 dark:border-blue-800/70 bg-gradient-to-br from-sky-50/90 to-blue-100/70 dark:from-blue-950/60 dark:to-slate-900/90 px-4 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Patients today
                </p>
                {loading ? (
                  <div className="mt-0.5 h-4 w-10 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                ) : (
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {perms.canReadPatients
                      ? (animatedPatientsToday ?? patientsRegisteredToday)
                      : dict.common.restricted}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-violet-200/80 dark:border-violet-800/70 bg-gradient-to-br from-violet-50/90 to-purple-100/70 dark:from-violet-950/60 dark:to-slate-900/90 px-4 py-2.5 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-400 to-purple-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Appointments today
                </p>
                {loading ? (
                  <div className="mt-0.5 h-4 w-10 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                ) : (
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {metrics.todayAppointmentsCount === null
                      ? dict.common.restricted
                      : (animatedTodayAppts ?? metrics.todayAppointmentsCount)}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchMetrics()}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition soft-btn disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{dict.dashboard.refreshCounts}</span>
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[20px] border border-red-200 dark:border-red-900/60 bg-red-50/95 dark:bg-red-950/50 p-4 text-sm text-red-700 dark:text-red-300 card-3d"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">Unable to load live counts</p>
            <p className="mt-0.5 text-xs">{error}</p>
          </div>
        </div>
      )}

      {/* b) Row of 4 Primary Pastel Gradient Stat Cards with Glossy 3D Icon Tiles */}
      <section aria-label="Hospital live metrics" className="w-full min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 w-full">
          {primaryStatCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.id}
                data-testid={`kpi-card-${card.id}`}
                className={`rounded-[20px] border border-white/80 dark:border-slate-800 ${card.cardGradient} p-5 card-3d hover:-translate-y-0.5 transition-all duration-200 flex items-start justify-between gap-3`}
              >
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 block truncate">
                    {card.label}
                  </span>

                  {loading ? (
                    <div className="mt-3 h-8 w-24 rounded-xl bg-slate-200/90 dark:bg-slate-800 animate-pulse" />
                  ) : (
                    <p
                      className={`mt-2.5 font-bold tabular-nums tracking-tight ${
                        card.restricted
                          ? 'text-base text-slate-500 dark:text-slate-400'
                          : 'text-2xl sm:text-3xl text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {card.value}
                    </p>
                  )}

                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                    {card.subtitle}
                  </p>
                </div>

                <div
                  className={`w-12 h-12 rounded-2xl ${card.tileGradient} text-white flex items-center justify-center icon-tile-3d ring-1 ring-white/50 shrink-0`}
                >
                  <Icon className="w-6 h-6" />
                </div>
              </div>
            );
          })}
        </div>

        {/* Secondary Billing (Green) & Feedback (Rose) Strip (role-gated) */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            data-testid="kpi-card-revenue"
            className="rounded-[20px] border border-white/80 dark:border-slate-800 bg-gradient-to-br from-emerald-50 via-green-50/90 to-teal-100/70 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/40 px-5 py-4 card-3d hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 via-green-500 to-emerald-700 text-white flex items-center justify-center icon-tile-3d ring-1 ring-white/40 shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {dict.dashboard.revenueLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {dict.dashboard.revenueSub}
                </p>
              </div>
            </div>
            {loading ? (
              <div className="h-6 w-24 rounded-lg bg-slate-200/90 dark:bg-slate-800 animate-pulse" />
            ) : (
              <span
                className={`text-lg font-bold tabular-nums shrink-0 ${
                  metrics.revenueInr === null
                    ? 'text-slate-500 dark:text-slate-400 text-sm'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {metrics.revenueInr === null
                  ? dict.common.restricted
                  : formatINR(animatedRevenue ?? metrics.revenueInr)}
              </span>
            )}
          </div>

          <button
            type="button"
            data-testid="kpi-card-feedback"
            onClick={() => void handleOpenReviews()}
            className="rounded-[20px] border border-white/80 dark:border-slate-800 bg-gradient-to-br from-rose-50 via-pink-50/90 to-amber-50/75 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950/35 px-5 py-4 card-3d hover:-translate-y-0.5 hover:border-rose-300 dark:hover:border-rose-700 transition-all duration-200 flex items-center justify-between gap-3 text-start soft-btn"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-400 via-rose-500 to-amber-500 text-white flex items-center justify-center icon-tile-3d ring-1 ring-white/40 shrink-0">
                <Star className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Average Patient Rating
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {metrics.feedbackCount === null
                    ? dict.common.restricted
                    : `${metrics.feedbackCount} visit review${metrics.feedbackCount === 1 ? '' : 's'}`}
                </p>
              </div>
            </div>
            {loading ? (
              <div className="h-6 w-20 rounded-lg bg-slate-200/90 dark:bg-slate-800 animate-pulse" />
            ) : (
              <span
                className={`text-lg font-bold tabular-nums shrink-0 ${
                  metrics.feedbackAvgRating === null
                    ? 'text-slate-500 dark:text-slate-400 text-sm'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {metrics.feedbackAvgRating === null
                  ? dict.common.restricted
                  : `${(animatedRating ?? metrics.feedbackAvgRating).toFixed(1)} / 5 ★`}
              </span>
            )}
          </button>
        </div>

        {lastUpdated && !loading && (
          <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            Live Firestore query synced on {formatDateDDMMYYYY(lastUpdated)} at{' '}
            {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </section>

      {/* c, d, e, f) Charts Grid */}
      <section aria-label="Hospital analytics charts" className="grid grid-cols-1 lg:grid-cols-2 gap-5 w-full min-w-0">
        {/* c) Bed Occupancy Donut Chart */}
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <BedDouble className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Bed Occupancy
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Live ward & bed status breakdown
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {perms.canReadBeds ? `${bedOccupancy.totalBeds} beds` : dict.common.restricted}
            </span>
          </div>

          <div className="mt-3">
            <SvgDonutChart
              segments={bedOccupancy.segments}
              centerValue={`${bedOccupancy.occupancyPercent}%`}
              centerLabel="Occupied"
              restricted={!perms.canReadBeds}
              loading={loading}
            />
          </div>
        </div>

        {/* d) Patients by Department Horizontal Bar Chart */}
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Patients by Department
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Unique patients across appointments & IPD
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {perms.canReadAppointments
                ? `${departmentPatients.length} depts`
                : dict.common.restricted}
            </span>
          </div>

          <div className="mt-4">
            <HorizontalDepartmentBars
              items={departmentPatients}
              restricted={!perms.canReadAppointments}
              loading={loading}
            />
          </div>
        </div>

        {/* e) Patient Trend (Last 7 Days) Area/Line Chart */}
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Patient Trend (Last 7 Days)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Daily patient registrations
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
              {patientTrend.totalInWindow} new
            </span>
          </div>

          <div className="mt-3">
            <PatientTrendAreaChart
              points={patientTrend.points}
              totalInWindow={patientTrend.totalInWindow}
              loading={loading}
            />
          </div>
        </div>

        {/* f) Appointment Status Donut Chart */}
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d hover:-translate-y-0.5 transition-all duration-200">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-400 to-purple-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <PieChart className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Appointment Status
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Completed, Scheduled, In Progress & Cancelled
                </p>
              </div>
            </div>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
              {perms.canReadAppointments
                ? `${appointmentStatuses.total} total`
                : dict.common.restricted}
            </span>
          </div>

          <div className="mt-3">
            <SvgDonutChart
              segments={appointmentStatuses.segments}
              centerValue={String(appointmentStatuses.total)}
              centerLabel="Appointments"
              restricted={!perms.canReadAppointments}
              loading={loading}
            />
          </div>
        </div>
      </section>

      {/* g) Today's Appointments Table + h) Quick Actions Tiles */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-5 w-full min-w-0">
        {/* g) Today's Appointments Table */}
        <div className="xl:col-span-2 min-w-0 rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-400 to-indigo-600 text-white flex items-center justify-center icon-tile-3d shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Today&apos;s Appointments
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatDateDDMMYYYY(new Date())} &middot;{' '}
                  {perms.canReadAppointments
                    ? `${todaysAppointments.length} scheduled`
                    : dict.common.restricted}
                </p>
              </div>
            </div>

            {canAccessModule(profile?.role, 'appointments') && (
              <button
                type="button"
                data-testid="dashboard-view-all-appointments"
                onClick={() => onNavigateModule('appointments')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/40 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/70 transition soft-btn whitespace-nowrap shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                <span>View All</span>
              </button>
            )}
          </div>

          <div className="mt-3 overflow-x-auto flex-1">
            {loading ? (
              <div className="space-y-2.5 py-3">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : !perms.canReadAppointments ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <Lock className="w-6 h-6 text-slate-400 mb-2" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Appointment schedule is restricted for your role.
                </p>
              </div>
            ) : todaysAppointments.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <CalendarClock className="w-7 h-7 text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  No data yet
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  No appointments scheduled for today ({formatDateDDMMYYYY(new Date())}).
                </p>
              </div>
            ) : (
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pe-3 text-start">Patient</th>
                    <th className="py-2.5 px-3 text-start">Doctor</th>
                    <th className="py-2.5 px-3 text-start">Department</th>
                    <th className="py-2.5 px-3 text-start">Time</th>
                    <th className="py-2.5 ps-3 text-end">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {todaysAppointments.slice(0, 8).map((appt) => (
                    <tr
                      key={appt.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition"
                    >
                      <td className="py-2.5 pe-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {appt.patientName}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {appt.patientUhid}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {appt.doctorName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {appt.doctorDepartment || 'General'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {appt.timeSlot}
                      </td>
                      <td className="py-2.5 ps-3 text-end whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getAppointmentStatusChipClasses(
                            appt.status,
                          )}`}
                        >
                          {appt.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* h) Quick Actions Tiles with Glossy 3D Icons */}
        <div className="min-w-0 rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 card-3d flex flex-col">
          <div className="flex items-center gap-2.5 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center icon-tile-3d shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Quick Actions
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                One-tap clinical shortcuts
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 flex-1">
            {quickActions.map((qa) => {
              const QaIcon = qa.icon;
              return (
                <button
                  key={qa.id}
                  type="button"
                  data-testid={`quick-action-${qa.id}`}
                  disabled={!qa.allowed}
                  onClick={() => onNavigateModule(qa.id)}
                  className={`group rounded-[20px] border border-white/80 dark:border-slate-800 ${qa.cardSurface} p-4 text-start transition-all duration-200 flex flex-col items-start justify-between gap-3 soft-btn ${
                    qa.allowed
                      ? `${qa.cardHover} hover:-translate-y-0.5`
                      : 'opacity-50 cursor-not-allowed'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl ${qa.tileGradient} text-white flex items-center justify-center icon-tile-3d ring-1 ring-white/50 group-hover:scale-105 transition-transform shrink-0`}
                  >
                    <QaIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0 w-full">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <QaIcon className={`w-3.5 h-3.5 ${qa.labelAccent} shrink-0`} />
                      <span className="truncate">{qa.title}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                      {qa.allowed ? qa.subtitle : dict.common.restricted}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Role-Accessible Modules Overview */}
      <section className="rounded-[20px] border border-white/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900 p-5 sm:p-6 card-3d">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {dict.dashboard.authorizedModulesTitle} ({profile?.role})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {accessibleModules.length} / 22
            </p>
          </div>
          {profile?.role === 'Admin' && (
            <button
              type="button"
              onClick={() => onNavigateModule('admin_settings')}
              className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap soft-btn"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <Settings className="w-3.5 h-3.5 shrink-0" />
              <span>{dict.dashboard.openAdminSettings}</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {accessibleModules.map((mod) => {
            const Icon = getModuleIcon(mod.id);
            const accent = getModuleAccentClasses(mod.id);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigateModule(mod.id)}
                className={`text-start rounded-[20px] border border-white/80 dark:border-slate-800 bg-gradient-to-br ${accent.cardTint} p-3.5 card-3d hover:-translate-y-0.5 transition-all duration-150 flex items-start gap-3 soft-btn`}
              >
                <div
                  className={`p-2.5 rounded-xl bg-gradient-to-br ${accent.tile} text-white shrink-0 icon-tile-3d ring-1 ring-white/40`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {getModuleTitle(mod)}
                    </span>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        isModuleActive(mod)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isModuleActive(mod) ? dict.dashboard.statusActive : 'Workflow Hub'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                    {mod.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {reviewsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Recent Patient Feedback"
        >
          <div className="w-full max-w-xl rounded-[20px] border glass-panel p-6 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Recent Patient Visit Feedback
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Average Rating: {metrics.feedbackAvgRating?.toFixed(1) ?? '0.0'} / 5 ★ (
                  {metrics.feedbackCount ?? 0} reviews)
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setReviewsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 soft-btn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 max-h-80 overflow-y-auto">
              {loadingReviews ? (
                <div className="h-20 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              ) : recentFeedback.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  No patient feedback submitted yet. Record visit ratings from Appointments.
                </p>
              ) : (
                recentFeedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {fb.patientName} ({fb.patientUhid})
                      </span>
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {fb.rating} / 5 ★
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {fb.doctorName ? `${fb.doctorName} · ` : ''}
                      {formatIsoDateToDDMMYYYY(fb.visitIsoDate)}
                    </div>
                    {fb.comment && (
                      <p className="mt-1.5 text-slate-700 dark:text-slate-300">{fb.comment}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
