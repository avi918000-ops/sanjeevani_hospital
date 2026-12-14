import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BedDouble,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  IndianRupee,
  Lock,
  Microscope,
  Pill,
  Printer,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  buildSafeFileSlug,
  computeAppointmentReportSummary,
  computeBedOccupancyReportSummary,
  computeLabTestsReportSummary,
  computePatientReportSummary,
  computePharmacySalesReportSummary,
  computePresetDateRange,
  computeRevenueReportSummary,
  isIsoDateInRange,
  REPORT_DATE_PRESETS,
  type DateRangePreset,
} from '../../utils/phase6Helpers';
import {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { getReportPermissionsForRole } from '../../utils/rbac';
import {
  fetchRoleScopedReportsData,
  logReportExportEvent,
  type RoleScopedReportDataset,
} from '../../utils/reportsService';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';
import {
  DonutBreakdownChart,
  HorizontalBarChart,
  VerticalBarChart,
} from './AnalyticsCharts';

type ReportSectionTab =
  | 'overview'
  | 'patients'
  | 'appointments'
  | 'revenue'
  | 'pharmacy'
  | 'beds'
  | 'lab';

const EMPTY_DATASET: RoleScopedReportDataset = {
  patients: [],
  appointments: [],
  invoices: [],
  pharmacySales: [],
  beds: [],
  admissions: [],
  labOrders: [],
};

export const ReportsView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const perms = useMemo(
    () => getReportPermissionsForRole(profile?.role),
    [profile?.role],
  );

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const defaultRange = useMemo(() => computePresetDateRange('thisMonth'), []);
  const [activePreset, setActivePreset] = useState<DateRangePreset['id'] | 'custom'>('thisMonth');
  const [fromIso, setFromIso] = useState(defaultRange.fromIso);
  const [toIso, setToIso] = useState(defaultRange.toIso);
  const [activeTab, setActiveTab] = useState<ReportSectionTab>('overview');

  const [dataset, setDataset] = useState<RoleScopedReportDataset>(EMPTY_DATASET);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [tablePage, setTablePage] = useState(1);
  const pageSize = 10;

  const loadReports = useCallback(async () => {
    if (!actor || !perms.canAccessReportsModule) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchRoleScopedReportsData(actor, perms);
      setDataset(data);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load MIS analytics data from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, [actor, perms]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    setTablePage(1);
  }, [activeTab, fromIso, toIso]);

  const applyPreset = (presetId: DateRangePreset['id']) => {
    const next = computePresetDateRange(presetId);
    setActivePreset(presetId);
    setFromIso(next.fromIso);
    setToIso(next.toIso);
  };

  // Filtered records for detail tables
  const filteredPatients = useMemo(
    () =>
      dataset.patients.filter((p) =>
        isIsoDateInRange(p.registrationIsoDate, fromIso, toIso),
      ),
    [dataset.patients, fromIso, toIso],
  );

  const filteredAppointments = useMemo(
    () =>
      dataset.appointments.filter((a) =>
        isIsoDateInRange(a.appointmentIsoDate, fromIso, toIso),
      ),
    [dataset.appointments, fromIso, toIso],
  );

  const filteredInvoices = useMemo(
    () =>
      dataset.invoices.filter((inv) =>
        isIsoDateInRange(inv.invoiceIsoDate, fromIso, toIso),
      ),
    [dataset.invoices, fromIso, toIso],
  );

  const filteredPharmacySales = useMemo(
    () =>
      dataset.pharmacySales.filter((s) =>
        isIsoDateInRange(s.saleIsoDate, fromIso, toIso),
      ),
    [dataset.pharmacySales, fromIso, toIso],
  );

  const filteredLabOrders = useMemo(
    () =>
      dataset.labOrders.filter((o) =>
        isIsoDateInRange(o.orderIsoDate, fromIso, toIso),
      ),
    [dataset.labOrders, fromIso, toIso],
  );

  // Analytics Summaries
  const patientSummary = useMemo(
    () => computePatientReportSummary(dataset.patients, fromIso, toIso),
    [dataset.patients, fromIso, toIso],
  );
  const appointmentSummary = useMemo(
    () => computeAppointmentReportSummary(dataset.appointments, fromIso, toIso),
    [dataset.appointments, fromIso, toIso],
  );
  const revenueSummary = useMemo(
    () => computeRevenueReportSummary(dataset.invoices, fromIso, toIso),
    [dataset.invoices, fromIso, toIso],
  );
  const pharmacySummary = useMemo(
    () => computePharmacySalesReportSummary(dataset.pharmacySales, fromIso, toIso),
    [dataset.pharmacySales, fromIso, toIso],
  );
  const bedSummary = useMemo(
    () => computeBedOccupancyReportSummary(dataset.beds, dataset.admissions, fromIso, toIso),
    [dataset.admissions, dataset.beds, fromIso, toIso],
  );
  const labSummary = useMemo(
    () => computeLabTestsReportSummary(dataset.labOrders, fromIso, toIso),
    [dataset.labOrders, fromIso, toIso],
  );

  const dateRangeLabel = useMemo(() => {
    if (!fromIso && !toIso) return 'All Dates';
    const f = fromIso ? formatIsoDateToDDMMYYYY(fromIso) : 'Start';
    const t = toIso ? formatIsoDateToDDMMYYYY(toIso) : 'Today';
    return `${f} to ${t}`;
  }, [fromIso, toIso]);

  const handleExportCsv = async () => {
    if (!actor) return;
    const rows: string[][] = [
      ['Hospital', branding.hospitalName],
      ['Report Scope', `${profile?.role ?? ''} (${profile?.username ?? ''})`],
      ['Date Range', dateRangeLabel],
      ['Generated On', formatDateTimeDDMMYYYY(new Date())],
      [],
      ['Section', 'Metric', 'Value'],
    ];

    if (perms.canViewPatientsReport) {
      rows.push(['Patients', 'Total Registered (All Time)', String(patientSummary.totalAllTime)]);
      rows.push(['Patients', 'Active Patients', String(patientSummary.activeCount)]);
      rows.push(['Patients', 'New Registrations in Range', String(patientSummary.registeredInRange)]);
    }
    if (perms.canViewAppointmentsReport) {
      rows.push([
        'Appointments',
        perms.appointmentsScope === 'own' ? 'My Appointments in Range' : 'Total Appointments in Range',
        String(appointmentSummary.totalInRange),
      ]);
      rows.push(['Appointments', 'Scheduled', String(appointmentSummary.scheduledCount)]);
      rows.push(['Appointments', 'Completed', String(appointmentSummary.completedCount)]);
      rows.push(['Appointments', 'Cancelled / No-show', String(appointmentSummary.cancelledCount + appointmentSummary.noShowCount)]);
    }
    if (perms.canViewRevenueReport) {
      rows.push(['Revenue', 'Invoices in Range', String(revenueSummary.invoiceCount)]);
      rows.push(['Revenue', 'Total Billed (INR)', String(revenueSummary.totalBilledInr)]);
      rows.push(['Revenue', 'Total Collected (INR)', String(revenueSummary.totalCollectedInr)]);
      rows.push(['Revenue', 'Outstanding Balance (INR)', String(revenueSummary.outstandingInr)]);
    }
    if (perms.canViewPharmacySalesReport) {
      rows.push(['Pharmacy Sales', 'Dispensing Bills in Range', String(pharmacySummary.salesCount)]);
      rows.push(['Pharmacy Sales', 'Units Sold', String(pharmacySummary.totalUnitsSold)]);
      rows.push(['Pharmacy Sales', 'Pharmacy Sales Revenue (INR)', String(pharmacySummary.totalSalesInr)]);
    }
    if (perms.canViewBedOccupancyReport) {
      rows.push(['Bed Occupancy', 'Total Active Beds', String(bedSummary.totalBeds)]);
      rows.push(['Bed Occupancy', 'Occupied Beds', String(bedSummary.occupiedBeds)]);
      rows.push(['Bed Occupancy', 'Available Beds', String(bedSummary.availableBeds)]);
      rows.push(['Bed Occupancy', 'Occupancy Rate (%)', `${bedSummary.occupancyPercent}%`]);
      rows.push(['Bed Occupancy', 'Admissions in Range', String(bedSummary.admissionsInRange)]);
      rows.push(['Bed Occupancy', 'Discharges in Range', String(bedSummary.dischargesInRange)]);
    }
    if (perms.canViewLabTestsReport) {
      rows.push(['Lab Tests', 'Total Lab Orders in Range', String(labSummary.totalOrders)]);
      rows.push(['Lab Tests', 'Completed Reports', String(labSummary.completedCount)]);
      rows.push(['Lab Tests', 'Pending / Sample Collected', String(labSummary.orderedCount + labSummary.sampleCollectedCount)]);
      rows.push(['Lab Tests', 'Lab Billing Value (INR)', String(labSummary.totalValueInr)]);
    }

    // Append active tab detail rows (strictly role-guarded)
    if (activeTab === 'patients' && perms.canViewPatientsReport) {
      rows.push([], ['UHID', 'Patient Name', 'Age/Gender', 'Blood Group', 'Registration Date', 'Status']);
      for (const p of filteredPatients) {
        rows.push([
          p.uhid,
          p.fullName,
          `${p.age}y / ${p.gender}`,
          p.bloodGroup,
          formatIsoDateToDDMMYYYY(p.registrationIsoDate),
          p.active ? 'Active' : 'Inactive',
        ]);
      }
    } else if (activeTab === 'appointments' && perms.canViewAppointmentsReport) {
      rows.push([], ['Appointment #', 'Date', 'Slot', 'Patient', 'Doctor', 'Status', 'Fee INR']);
      for (const a of filteredAppointments) {
        rows.push([
          a.appointmentNumber,
          formatIsoDateToDDMMYYYY(a.appointmentIsoDate),
          a.timeSlot,
          `${a.patientName} (${a.patientUhid})`,
          a.doctorName,
          a.status,
          String(a.consultationFeeInr),
        ]);
      }
    } else if (activeTab === 'revenue' && perms.canViewRevenueReport) {
      rows.push([], ['Invoice #', 'Date', 'Patient', 'Status', 'Mode', 'Total INR', 'Paid INR', 'Balance INR']);
      for (const inv of filteredInvoices) {
        rows.push([
          inv.invoiceNumber,
          formatIsoDateToDDMMYYYY(inv.invoiceIsoDate),
          `${inv.patientName} (${inv.patientUhid})`,
          inv.paymentStatus,
          inv.paymentMode,
          String(inv.totalAmountInr),
          String(inv.paidAmount),
          String(inv.balanceInr),
        ]);
      }
    } else if (activeTab === 'pharmacy' && perms.canViewPharmacySalesReport) {
      rows.push([], ['Sale #', 'Date', 'Patient', 'Items', 'Payment Mode', 'Total INR']);
      for (const s of filteredPharmacySales) {
        rows.push([
          s.saleNumber,
          formatIsoDateToDDMMYYYY(s.saleIsoDate),
          `${s.patientName} (${s.patientUhid})`,
          String(s.items?.length ?? 0),
          s.paymentMode,
          String(s.totalAmountInr),
        ]);
      }
    } else if (activeTab === 'beds' && perms.canViewBedOccupancyReport) {
      rows.push([], ['Ward Name', 'Total Beds', 'Occupied', 'Available', 'Occupancy %']);
      for (const w of bedSummary.wardBreakdown) {
        rows.push([
          w.wardName,
          String(w.totalBeds),
          String(w.occupiedBeds),
          String(w.availableBeds),
          `${w.occupancyPercent}%`,
        ]);
      }
    } else if (activeTab === 'lab' && perms.canViewLabTestsReport) {
      rows.push([], ['Order #', 'Date', 'Patient', 'Test Name', 'Status', 'Result Flag', 'Price INR']);
      for (const o of filteredLabOrders) {
        rows.push([
          o.orderNumber,
          formatIsoDateToDDMMYYYY(o.orderIsoDate),
          `${o.patientName} (${o.patientUhid})`,
          o.testName,
          o.status,
          o.resultFlag,
          String(o.priceInr),
        ]);
      }
    }

    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = buildSafeFileSlug(branding.hospitalName);
    link.href = url;
    link.download = `${slug}-mis-report-${activeTab}-${getTodayIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    try {
      await logReportExportEvent(
        actor,
        'CSV',
        `Tab: ${activeTab} · Range: ${dateRangeLabel}`,
      );
    } catch {
      // Non-blocking audit log on file download
    }
  };

  const handleTriggerPdfPrint = async () => {
    window.print();
    if (actor) {
      try {
        await logReportExportEvent(
          actor,
          'PDF',
          `PDF/Print MIS Report · Range: ${dateRangeLabel}`,
        );
      } catch {
        // Non-blocking
      }
    }
  };

  const sectionTabs: Array<{
    id: ReportSectionTab;
    label: string;
    allowed: boolean;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'All Permitted KPIs', allowed: true, icon: BarChart3 },
    { id: 'patients', label: 'Patient Count', allowed: perms.canViewPatientsReport, icon: Users },
    {
      id: 'appointments',
      label: perms.appointmentsScope === 'own' ? 'My Appointments' : 'Appointments',
      allowed: perms.canViewAppointmentsReport,
      icon: CalendarClock,
    },
    { id: 'revenue', label: 'Revenue', allowed: perms.canViewRevenueReport, icon: IndianRupee },
    { id: 'pharmacy', label: 'Pharmacy Sales', allowed: perms.canViewPharmacySalesReport, icon: Pill },
    { id: 'beds', label: 'Bed Occupancy', allowed: perms.canViewBedOccupancyReport, icon: BedDouble },
    { id: 'lab', label: 'Lab Tests', allowed: perms.canViewLabTestsReport, icon: Microscope },
  ];

  const visibleTabs = sectionTabs.filter((t) => t.allowed);

  useEffect(() => {
    const stillAllowed = visibleTabs.some((t) => t.id === activeTab);
    if (!stillAllowed) {
      setActiveTab('overview');
    }
  }, [activeTab, visibleTabs]);

  const ribbonGroups: RibbonGroup[] = [
    {
      id: 'records',
      title: dict.ribbon.groupRecords,
      actions: [
        {
          id: 'refresh',
          label: dict.ribbon.refresh,
          icon: RefreshCw,
          disabled: loading,
          onClick: () => void loadReports(),
        },
      ],
    },
    {
      id: 'output',
      title: dict.ribbon.groupTools,
      actions: [
        {
          id: 'export-csv',
          label: 'Export CSV',
          icon: Download,
          disabled: loading,
          onClick: () => void handleExportCsv(),
        },
        {
          id: 'export-pdf',
          label: 'Export PDF',
          icon: Printer,
          disabled: loading,
          tone: 'primary',
          onClick: () => setPrintModalOpen(true),
        },
      ],
    },
  ];

  // Pagination helper for current detail table
  const currentDetailTotal = useMemo(() => {
    switch (activeTab) {
      case 'patients':
        return filteredPatients.length;
      case 'appointments':
        return filteredAppointments.length;
      case 'revenue':
        return filteredInvoices.length;
      case 'pharmacy':
        return filteredPharmacySales.length;
      case 'beds':
        return bedSummary.wardBreakdown.length;
      case 'lab':
        return filteredLabOrders.length;
      default:
        return 0;
    }
  }, [
    activeTab,
    bedSummary.wardBreakdown.length,
    filteredAppointments.length,
    filteredInvoices.length,
    filteredLabOrders.length,
    filteredPatients.length,
    filteredPharmacySales.length,
  ]);

  const totalPages = Math.max(1, Math.ceil(currentDetailTotal / pageSize));
  const safePage = Math.min(tablePage, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  if (!perms.canAccessReportsModule) {
    return (
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-6 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <span>Reports &amp; Analytics is restricted to Admin, Doctor, and Accountant roles.</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <RibbonToolbar userRole={profile?.role} groups={ribbonGroups} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Reports &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Role scope:{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {profile?.role}
            </span>
            {profile?.role === 'Doctor' && ' (Clinical metrics & own appointments only)'}
            {profile?.role === 'Accountant' && ' (Patient count & Billing revenue only)'}
            {profile?.role === 'Admin' && ' (Full hospital MIS access)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => setPrintModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <Printer className="w-3.5 h-3.5" />
            Export PDF / Print Report
          </button>
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {REPORT_DATE_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-[#0B4A8B] text-white'
                      : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>From</span>
              <input
                type="date"
                aria-label="Report start date"
                value={fromIso}
                onChange={(e) => {
                  setActivePreset('custom');
                  setFromIso(e.target.value);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span>To</span>
              <input
                type="date"
                aria-label="Report end date"
                value={toIso}
                onChange={(e) => {
                  setActivePreset('custom');
                  setToIso(e.target.value);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2.5">
          <span className="tabular-nums">
            Active Date Filter: <strong className="text-slate-800 dark:text-slate-200">{dateRangeLabel}</strong>
          </span>
          {profile?.role !== 'Admin' && (
            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5 text-amber-600" />
              Unauthorized report modules are locked for {profile?.role}.
            </span>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium">Unable to load reports</p>
            <p className="mt-0.5 text-xs">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 dark:border-red-800 px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Report Category Tabs */}
      <div
        role="tablist"
        aria-label="Report categories"
        className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3"
      >
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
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

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* 6 Summary Cards showing Restricted state cleanly if role cannot access */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* 1. Patient Count */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Patient Count
                    </span>
                    <Users className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {patientSummary.registeredInRange}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    New in range &middot; {patientSummary.totalAllTime} total ({patientSummary.activeCount} active)
                  </p>
                </div>

                {/* 2. Appointments */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {perms.appointmentsScope === 'own' ? 'My Appointments' : 'Appointments'}
                    </span>
                    <CalendarClock className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  {perms.canViewAppointmentsReport ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {appointmentSummary.totalInRange}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {appointmentSummary.completedCount} completed &middot; {appointmentSummary.scheduledCount} scheduled
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-base font-semibold text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> Restricted
                      </p>
                      <p className="mt-1 text-xs text-slate-400">Clinical access required</p>
                    </>
                  )}
                </div>

                {/* 3. Revenue */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Revenue (Collected)
                    </span>
                    <IndianRupee className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  {perms.canViewRevenueReport ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(revenueSummary.totalCollectedInr)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Billed {formatINR(revenueSummary.totalBilledInr)} &middot; Due {formatINR(revenueSummary.outstandingInr)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-base font-semibold text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> Restricted
                      </p>
                      <p className="mt-1 text-xs text-slate-400">Admin / Accountant only</p>
                    </>
                  )}
                </div>

                {/* 4. Pharmacy Sales */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Pharmacy Sales
                    </span>
                    <Pill className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  {perms.canViewPharmacySalesReport ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatINR(pharmacySummary.totalSalesInr)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {pharmacySummary.salesCount} bills &middot; {pharmacySummary.totalUnitsSold} units dispensed
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-base font-semibold text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> Restricted
                      </p>
                      <p className="mt-1 text-xs text-slate-400">Admin pharmacy access only</p>
                    </>
                  )}
                </div>

                {/* 5. Bed Occupancy */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Bed Occupancy
                    </span>
                    <BedDouble className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  {perms.canViewBedOccupancyReport ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {bedSummary.occupancyPercent}%
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {bedSummary.occupiedBeds} / {bedSummary.totalBeds} occupied &middot; {bedSummary.admissionsInRange} admissions
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-base font-semibold text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> Restricted
                      </p>
                      <p className="mt-1 text-xs text-slate-400">Clinical access required</p>
                    </>
                  )}
                </div>

                {/* 6. Lab Tests */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Lab Tests
                    </span>
                    <Microscope className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
                  </div>
                  {perms.canViewLabTestsReport ? (
                    <>
                      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {labSummary.totalOrders}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {labSummary.completedCount} completed &middot; {formatINR(labSummary.totalValueInr)} value
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-base font-semibold text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" /> Restricted
                      </p>
                      <p className="mt-1 text-xs text-slate-400">Clinical access required</p>
                    </>
                  )}
                </div>
              </div>

              {/* Overview Charts Grid (strictly role-permitted charts only) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {perms.canViewRevenueReport && (
                  <VerticalBarChart
                    title="Daily Collected Revenue (INR)"
                    subtitle={`Collected invoice payments across ${dateRangeLabel}`}
                    items={revenueSummary.dailyTrend}
                    formatValue={(v) => formatINR(v)}
                    formatLabelAsDate
                    barColor="#0B4A8B"
                  />
                )}
                {perms.canViewAppointmentsReport && (
                  <DonutBreakdownChart
                    title={
                      perms.appointmentsScope === 'own'
                        ? 'My Appointment Status Distribution'
                        : 'Appointment Status Distribution'
                    }
                    subtitle={dateRangeLabel}
                    items={appointmentSummary.statusBreakdown}
                  />
                )}
                {perms.canViewPharmacySalesReport && (
                  <VerticalBarChart
                    title="Daily Pharmacy Sales (INR)"
                    subtitle={`Dispensing revenue across ${dateRangeLabel}`}
                    items={pharmacySummary.dailyTrend}
                    formatValue={(v) => formatINR(v)}
                    formatLabelAsDate
                    barColor="#0F766E"
                  />
                )}
                {perms.canViewBedOccupancyReport && (
                  <DonutBreakdownChart
                    title="Live Bed Status Snapshot"
                    subtitle={`${bedSummary.occupiedBeds} occupied of ${bedSummary.totalBeds} active beds`}
                    items={bedSummary.statusBreakdown}
                    centerLabel={`${bedSummary.occupancyPercent}%`}
                  />
                )}
                {perms.canViewLabTestsReport && (
                  <HorizontalBarChart
                    title="Top Ordered Laboratory Tests"
                    subtitle={dateRangeLabel}
                    items={labSummary.topTests}
                  />
                )}
                {perms.canViewPatientsReport && (
                  <DonutBreakdownChart
                    title="New Patient Registrations by Gender"
                    subtitle={dateRangeLabel}
                    items={patientSummary.genderBreakdown}
                  />
                )}
              </div>
            </div>
          )}

          {/* PATIENTS REPORT TAB */}
          {activeTab === 'patients' && perms.canViewPatientsReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="Daily Patient Registrations"
                  subtitle={dateRangeLabel}
                  items={patientSummary.dailyRegistrations}
                  formatLabelAsDate
                />
                <HorizontalBarChart
                  title="Blood Group Distribution (Filtered Range)"
                  subtitle={`${patientSummary.registeredInRange} patients registered in range`}
                  items={patientSummary.bloodGroupBreakdown}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">UHID</th>
                        <th className="py-3 px-4">Patient Name</th>
                        <th className="py-3 px-4">Age / Gender</th>
                        <th className="py-3 px-4">Blood Group</th>
                        <th className="py-3 px-4">Registered</th>
                        <th className="py-3 px-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredPatients.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            No patient registrations found in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredPatients.slice(startIdx, startIdx + pageSize).map((p) => (
                          <tr key={p.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {p.uhid}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                              {p.fullName}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {p.age}y / {p.gender}
                            </td>
                            <td className="py-2.5 px-4 font-mono">{p.bloodGroup}</td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {formatIsoDateToDDMMYYYY(p.registrationIsoDate)}
                            </td>
                            <td className="py-2.5 px-4">
                              {p.active ? 'Active' : 'Inactive'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* APPOINTMENTS REPORT TAB */}
          {activeTab === 'appointments' && perms.canViewAppointmentsReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="Daily Appointment Volume"
                  subtitle={dateRangeLabel}
                  items={appointmentSummary.dailyTrend}
                  formatLabelAsDate
                />
                <HorizontalBarChart
                  title="Appointments by Consultant"
                  subtitle={dateRangeLabel}
                  items={appointmentSummary.topDoctors}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">Appt #</th>
                        <th className="py-3 px-4">Date &amp; Slot</th>
                        <th className="py-3 px-4">Patient</th>
                        <th className="py-3 px-4">Doctor</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Fee</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredAppointments.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            No appointments found in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredAppointments.slice(startIdx, startIdx + pageSize).map((a) => (
                          <tr key={a.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {a.appointmentNumber}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {formatIsoDateToDDMMYYYY(a.appointmentIsoDate)} &middot; {a.timeSlot}
                            </td>
                            <td className="py-2.5 px-4">
                              {a.patientName} ({a.patientUhid})
                            </td>
                            <td className="py-2.5 px-4">{a.doctorName}</td>
                            <td className="py-2.5 px-4 font-medium">{a.status}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {formatINR(a.consultationFeeInr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* REVENUE REPORT TAB */}
          {activeTab === 'revenue' && perms.canViewRevenueReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="Daily Revenue Collected (INR)"
                  subtitle={dateRangeLabel}
                  items={revenueSummary.dailyTrend}
                  formatValue={(v) => formatINR(v)}
                  formatLabelAsDate
                />
                <HorizontalBarChart
                  title="Revenue by Billing Category"
                  subtitle="Consultation, Lab, Medicine, Bed & Other"
                  items={revenueSummary.categoryBreakdown}
                  formatValue={(v) => formatINR(v)}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">Invoice #</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Patient</th>
                        <th className="py-3 px-4">Mode / Status</th>
                        <th className="py-3 px-4 text-right">Billed</th>
                        <th className="py-3 px-4 text-right">Collected</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-500">
                            No billing invoices found in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredInvoices.slice(startIdx, startIdx + pageSize).map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {inv.invoiceNumber}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {formatIsoDateToDDMMYYYY(inv.invoiceIsoDate)}
                            </td>
                            <td className="py-2.5 px-4">
                              {inv.patientName} ({inv.patientUhid})
                            </td>
                            <td className="py-2.5 px-4">
                              {inv.paymentMode} &middot; {inv.paymentStatus}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {formatINR(inv.totalAmountInr)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatINR(inv.paidAmount)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {formatINR(inv.balanceInr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* PHARMACY SALES TAB */}
          {activeTab === 'pharmacy' && perms.canViewPharmacySalesReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <VerticalBarChart
                  title="Daily Pharmacy Dispensing Revenue (INR)"
                  subtitle={dateRangeLabel}
                  items={pharmacySummary.dailyTrend}
                  formatValue={(v) => formatINR(v)}
                  formatLabelAsDate
                  barColor="#0F766E"
                />
                <HorizontalBarChart
                  title="Top Dispensed Medicines by Revenue"
                  subtitle={dateRangeLabel}
                  items={pharmacySummary.topMedicines}
                  formatValue={(v) => formatINR(v)}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">Sale #</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Patient</th>
                        <th className="py-3 px-4">Items</th>
                        <th className="py-3 px-4">Mode</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredPharmacySales.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            No pharmacy sales found in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredPharmacySales.slice(startIdx, startIdx + pageSize).map((s) => (
                          <tr key={s.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {s.saleNumber}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {formatIsoDateToDDMMYYYY(s.saleIsoDate)}
                            </td>
                            <td className="py-2.5 px-4">
                              {s.patientName} ({s.patientUhid})
                            </td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {s.items?.length ?? 0} line item(s)
                            </td>
                            <td className="py-2.5 px-4">{s.paymentMode}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                              {formatINR(s.totalAmountInr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* BED OCCUPANCY TAB */}
          {activeTab === 'beds' && perms.canViewBedOccupancyReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <DonutBreakdownChart
                  title="Hospital Bed Status Breakdown"
                  subtitle={`${bedSummary.occupiedBeds} occupied of ${bedSummary.totalBeds} beds`}
                  items={bedSummary.statusBreakdown}
                  centerLabel={`${bedSummary.occupancyPercent}%`}
                />
                <HorizontalBarChart
                  title="Occupied Beds by Ward"
                  subtitle={`${bedSummary.admissionsInRange} admissions & ${bedSummary.dischargesInRange} discharges in range`}
                  items={bedSummary.wardBreakdown.map((w) => ({
                    label: `${w.wardName} (${w.occupiedBeds}/${w.totalBeds})`,
                    value: w.occupiedBeds,
                  }))}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">Ward Name</th>
                        <th className="py-3 px-4 text-right">Total Beds</th>
                        <th className="py-3 px-4 text-right">Occupied</th>
                        <th className="py-3 px-4 text-right">Available</th>
                        <th className="py-3 px-4 text-right">Occupancy %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {bedSummary.wardBreakdown.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-slate-500">
                            No wards or beds configured yet.
                          </td>
                        </tr>
                      ) : (
                        bedSummary.wardBreakdown.slice(startIdx, startIdx + pageSize).map((w) => (
                          <tr key={w.wardName}>
                            <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                              {w.wardName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {w.totalBeds}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 dark:text-amber-300">
                              {w.occupiedBeds}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {w.availableBeds}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                              {w.occupancyPercent}%
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* LAB TESTS TAB */}
          {activeTab === 'lab' && perms.canViewLabTestsReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <DonutBreakdownChart
                  title="Lab Result Flag Distribution"
                  subtitle={dateRangeLabel}
                  items={labSummary.flagBreakdown}
                />
                <HorizontalBarChart
                  title="Most Ordered Laboratory Tests"
                  subtitle={dateRangeLabel}
                  items={labSummary.topTests}
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                        <th className="py-3 px-4">Order #</th>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Patient</th>
                        <th className="py-3 px-4">Test</th>
                        <th className="py-3 px-4">Status / Flag</th>
                        <th className="py-3 px-4 text-right">Fee</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredLabOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-slate-500">
                            No laboratory orders found in this date range.
                          </td>
                        </tr>
                      ) : (
                        filteredLabOrders.slice(startIdx, startIdx + pageSize).map((o) => (
                          <tr key={o.id}>
                            <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {o.orderNumber}
                            </td>
                            <td className="py-2.5 px-4 tabular-nums">
                              {formatIsoDateToDDMMYYYY(o.orderIsoDate)}
                            </td>
                            <td className="py-2.5 px-4">
                              {o.patientName} ({o.patientUhid})
                            </td>
                            <td className="py-2.5 px-4">{o.testName}</td>
                            <td className="py-2.5 px-4">
                              {o.status} &middot; {o.resultFlag}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {formatINR(o.priceInr)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Shared Pagination Footer for Detail Tabs */}
          {activeTab !== 'overview' && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="tabular-nums">
                Showing {Math.min(pageSize, Math.max(0, currentDetailTotal - startIdx))} of{' '}
                {currentDetailTotal} records (Page {safePage} of {totalPages})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setTablePage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Printable MIS Report / Save as PDF Overlay */}
      {printModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto printable-document-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Printable MIS Report"
        >
          <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white text-slate-900 p-6 sm:p-8 shadow-2xl my-auto printable-document-sheet">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <span className="text-xs font-semibold text-slate-600">
                Print Preview &mdash; Use your browser&apos;s Save as PDF destination to download PDF.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTriggerPdfPrint()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  aria-label="Close print preview"
                  onClick={() => setPrintModalOpen(false)}
                  className="p-1.5 rounded-lg border border-slate-300 text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Branded Hospital Header */}
            <div className="mt-4 flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0B4A8B] pb-4">
              <div className="flex items-center gap-3">
                {branding.logoDataUrl && (
                  <img
                    src={branding.logoDataUrl}
                    alt={branding.hospitalName}
                    className="h-14 w-14 object-contain rounded-lg border border-slate-200 p-1"
                  />
                )}
                <div>
                  <h2 className="text-lg font-bold text-[#0B1F3A]">
                    {branding.hospitalName}
                  </h2>
                  <p className="text-xs text-slate-600">{branding.address}</p>
                  <p className="text-xs text-slate-600">
                    {branding.phone} &middot; {branding.email}
                    {branding.gstNumber ? ` · GSTIN: ${branding.gstNumber}` : ''}
                  </p>
                </div>
              </div>

              <div className="text-right text-xs">
                <p className="font-bold text-sm text-[#0B4A8B]">MIS &amp; ANALYTICS REPORT</p>
                <p className="mt-1 text-slate-600">Period: {dateRangeLabel}</p>
                <p className="text-slate-600">Generated: {formatDateDDMMYYYY(new Date())}</p>
                <p className="text-slate-600">
                  Prepared for: {profile?.fullName} ({profile?.role})
                </p>
              </div>
            </div>

            {/* Permitted KPI Matrix */}
            <div className="mt-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Executive Summary ({profile?.role} Scope)
              </h3>
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 py-2 px-3 text-left">Module</th>
                    <th className="border border-slate-300 py-2 px-3 text-left">Metric</th>
                    <th className="border border-slate-300 py-2 px-3 text-right">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {perms.canViewPatientsReport && (
                    <>
                      <tr>
                        <td className="border border-slate-300 py-1.5 px-3 font-medium">Patients</td>
                        <td className="border border-slate-300 py-1.5 px-3">New Registrations in Range / Total All-Time</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                          {patientSummary.registeredInRange} / {patientSummary.totalAllTime}
                        </td>
                      </tr>
                    </>
                  )}
                  {perms.canViewAppointmentsReport && (
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">
                        {perms.appointmentsScope === 'own' ? 'My Appointments' : 'Appointments'}
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3">
                        Total / Completed / Scheduled
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {appointmentSummary.totalInRange} / {appointmentSummary.completedCount} /{' '}
                        {appointmentSummary.scheduledCount}
                      </td>
                    </tr>
                  )}
                  {perms.canViewRevenueReport && (
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">Billing Revenue</td>
                      <td className="border border-slate-300 py-1.5 px-3">
                        Collected / Billed / Balance ({revenueSummary.invoiceCount} invoices)
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(revenueSummary.totalCollectedInr)} /{' '}
                        {formatINR(revenueSummary.totalBilledInr)} /{' '}
                        {formatINR(revenueSummary.outstandingInr)}
                      </td>
                    </tr>
                  )}
                  {perms.canViewPharmacySalesReport && (
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">Pharmacy Sales</td>
                      <td className="border border-slate-300 py-1.5 px-3">
                        Sales Total ({pharmacySummary.salesCount} bills, {pharmacySummary.totalUnitsSold} units)
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatINR(pharmacySummary.totalSalesInr)}
                      </td>
                    </tr>
                  )}
                  {perms.canViewBedOccupancyReport && (
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">Bed Occupancy</td>
                      <td className="border border-slate-300 py-1.5 px-3">
                        Occupied / Total Beds (Admissions / Discharges in range)
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {bedSummary.occupiedBeds} / {bedSummary.totalBeds} ({bedSummary.occupancyPercent}%) &middot;{' '}
                        {bedSummary.admissionsInRange} / {bedSummary.dischargesInRange}
                      </td>
                    </tr>
                  )}
                  {perms.canViewLabTestsReport && (
                    <tr>
                      <td className="border border-slate-300 py-1.5 px-3 font-medium">Laboratory</td>
                      <td className="border border-slate-300 py-1.5 px-3">
                        Total Orders / Completed / Billed Value
                      </td>
                      <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">
                        {labSummary.totalOrders} / {labSummary.completedCount} /{' '}
                        {formatINR(labSummary.totalValueInr)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {perms.canViewBedOccupancyReport && bedSummary.wardBreakdown.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Ward-wise Occupancy Breakdown
                </h3>
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 py-1.5 px-3 text-left">Ward</th>
                      <th className="border border-slate-300 py-1.5 px-3 text-right">Total</th>
                      <th className="border border-slate-300 py-1.5 px-3 text-right">Occupied</th>
                      <th className="border border-slate-300 py-1.5 px-3 text-right">Available</th>
                      <th className="border border-slate-300 py-1.5 px-3 text-right">Occupancy %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bedSummary.wardBreakdown.map((w) => (
                      <tr key={w.wardName}>
                        <td className="border border-slate-300 py-1.5 px-3">{w.wardName}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">{w.totalBeds}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">{w.occupiedBeds}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">{w.availableBeds}</td>
                        <td className="border border-slate-300 py-1.5 px-3 text-right font-mono tabular-nums">{w.occupancyPercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="mt-6 text-[11px] text-slate-500 border-t border-slate-200 pt-3 text-center">
              {branding.hospitalName} &middot; Automated MIS Analytics Export &middot; All currency values in INR (&#8377;)
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
