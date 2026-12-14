import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FilePlus2,
  IndianRupee,
  Loader2,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_INVOICE_CATEGORIES,
  ALL_PAYMENT_MODES,
  ALL_PAYMENT_STATUSES,
  type InvoiceItemCategory,
  type InvoiceLineItem,
  type InvoiceRecord,
  type PatientRecord,
  type PaymentMode,
  type PaymentStatus,
} from '../../types/hospital';
import {
  createInvoice,
  deleteInvoiceRecord,
  fetchInvoices,
  updateInvoicePayment,
} from '../../utils/billingService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  computeInvoiceTotals,
  summarizeRevenueByDayAndMonth,
  validateInvoiceInput,
} from '../../utils/phase3Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type BillingTab = 'invoices' | 'revenue';

interface DraftLineItem {
  id: string;
  category: InvoiceItemCategory;
  description: string;
  quantity: number;
  unitPriceInr: number;
}

const DEFAULT_LINE: DraftLineItem = {
  id: 'line_1',
  category: 'Consultation',
  description: 'OPD Consultation Fee',
  quantity: 1,
  unitPriceInr: 600,
};

function getPaymentBadgeClasses(status: PaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Partial':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'Unpaid':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
  }
}

export const BillingView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<BillingTab>('invoices');
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PaymentStatus>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | PaymentMode>('ALL');
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Revenue Summary view sub-tab
  const [revenueBreakdownMode, setRevenueBreakdownMode] = useState<'day' | 'month'>('day');

  // Create Invoice Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [invoiceIsoDate, setInvoiceIsoDate] = useState(todayIso);
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([{ ...DEFAULT_LINE }]);
  const [discountInr, setDiscountInr] = useState(0);
  const [gstPercent, setGstPercent] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [paidAmountInput, setPaidAmountInput] = useState(0);
  const [notes, setNotes] = useState('');
  const [submittingCreate, setSubmittingCreate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Payment Update Modal
  const [payTarget, setPayTarget] = useState<InvoiceRecord | null>(null);
  const [payStatus, setPayStatus] = useState<PaymentStatus>('Paid');
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payAmount, setPayAmount] = useState(0);
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Printable Invoice / PDF Modal
  const [printTarget, setPrintTarget] = useState<InvoiceRecord | null>(null);

  const isAdmin = profile?.role === 'Admin';
  const canCreate =
    profile?.role === 'Admin' ||
    profile?.role === 'Accountant' ||
    profile?.role === 'Receptionist';
  const canSettlePayment = profile?.role === 'Admin' || profile?.role === 'Accountant';

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadBillingData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invList, patList] = await Promise.all([
        fetchInvoices(400),
        fetchPatients(300),
      ]);
      setInvoices(invList);
      setPatients(patList);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load billing invoices from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBillingData();
  }, [loadBillingData]);

  const activePatients = useMemo(
    () =>
      patients
        .filter((p) => p.active)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [patients],
  );

  const liveCalc = useMemo(
    () =>
      computeInvoiceTotals({
        lineItems,
        discountInr,
        gstPercent,
        paymentStatus,
        paidAmountInput,
      }),
    [discountInr, gstPercent, lineItems, paidAmountInput, paymentStatus],
  );

  const revenueSummary = useMemo(
    () => summarizeRevenueByDayAndMonth(invoices),
    [invoices],
  );

  const todaySummary = useMemo(
    () => revenueSummary.byDay.find((d) => d.periodKey === todayIso) ?? null,
    [revenueSummary.byDay, todayIso],
  );

  const monthSummary = useMemo(
    () =>
      revenueSummary.byMonth.find((m) => m.periodKey === todayIso.slice(0, 7)) ?? null,
    [revenueSummary.byMonth, todayIso],
  );

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'ALL' && inv.paymentStatus !== statusFilter) return false;
      if (modeFilter !== 'ALL' && inv.paymentMode !== modeFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.patientName.toLowerCase().includes(q) ||
        inv.patientUhid.toLowerCase().includes(q) ||
        (inv.patientPhone || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, modeFilter, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const pagedInvoices = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredInvoices.slice(start, start + pageSize);
  }, [filteredInvoices, page, totalPages]);

  const openCreateInvoiceModal = () => {
    setError(null);
    setSuccess(null);
    setFormError(null);
    setPatientId(activePatients[0]?.id ?? '');
    setInvoiceIsoDate(todayIso);
    setLineItems([{ ...DEFAULT_LINE, id: `line_${Date.now()}` }]);
    setDiscountInr(0);
    setGstPercent(0);
    setPaymentStatus('Paid');
    setPaymentMode('UPI');
    setPaidAmountInput(600);
    setNotes('');
    setCreateOpen(true);
  };

  const handleAddLineItem = (category: InvoiceItemCategory = 'Consultation') => {
    const defaults: Record<InvoiceItemCategory, { desc: string; price: number }> = {
      Consultation: { desc: 'Specialist Consultation Fee', price: 700 },
      Laboratory: { desc: 'Diagnostic Lab Test Panel', price: 450 },
      Medicine: { desc: 'Dispensed Pharmacy Medicines', price: 250 },
      Bed: { desc: 'Ward / Bed Charges (Per Day)', price: 2500 },
      Other: { desc: 'Procedure / Nursing Service', price: 500 },
    };
    const preset = defaults[category];
    setLineItems((prev) => [
      ...prev,
      {
        id: `line_${Date.now()}_${prev.length}`,
        category,
        description: preset.desc,
        quantity: 1,
        unitPriceInr: preset.price,
      },
    ]);
  };

  const handleUpdateLineItem = (
    idx: number,
    patch: Partial<DraftLineItem>,
  ) => {
    setLineItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );
  };

  const handleRemoveLineItem = (idx: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmitCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canCreate) return;
    setFormError(null);
    setError(null);
    setSuccess(null);

    const patient = patients.find((p) => p.id === patientId);
    if (!patient) {
      setFormError('Please select a patient.');
      return;
    }

    const normalizedLines: InvoiceLineItem[] = liveCalc.lineItems;
    const validationErr = validateInvoiceInput({
      patientId,
      invoiceIsoDate,
      lineItems: normalizedLines,
      discountInr,
      gstPercent,
      paymentStatus,
      paymentMode,
    });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setSubmittingCreate(true);
    try {
      const created = await createInvoice(
        {
          patient,
          invoiceIsoDate,
          lineItems: normalizedLines,
          discountInr,
          gstPercent,
          paymentStatus,
          paymentMode,
          paidAmountInput,
          notes,
        },
        actor,
      );
      setCreateOpen(false);
      setSelectedInvoice(created);
      setPrintTarget(created);
      setSuccess(
        `Created invoice ${created.invoiceNumber} (${formatINR(created.totalAmountInr)}) for ${created.patientName}.`,
      );
      await loadBillingData();
    } catch (err) {
      setFormError(formatReadableFirestoreError(err, 'Failed to create invoice.'));
    } finally {
      setSubmittingCreate(false);
    }
  };

  const openPaymentModal = (inv: InvoiceRecord) => {
    setError(null);
    setSuccess(null);
    setPayTarget(inv);
    setPayStatus(inv.paymentStatus);
    setPayMode(inv.paymentMode);
    setPayAmount(inv.paidAmount);
    setPayNotes(inv.notes || '');
  };

  const handleSubmitPaymentUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !payTarget || !canSettlePayment) return;
    setSubmittingPay(true);
    setError(null);
    setSuccess(null);
    try {
      await updateInvoicePayment(
        payTarget,
        payStatus,
        payMode,
        payAmount,
        payNotes,
        actor,
      );
      setSuccess(`Updated payment on ${payTarget.invoiceNumber} to ${payStatus} (${payMode}).`);
      setPayTarget(null);
      await loadBillingData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update invoice payment.'));
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleDeleteInvoice = async (inv: InvoiceRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteInvoiceRecord(inv, actor);
      if (selectedInvoice?.id === inv.id) setSelectedInvoice(null);
      setSuccess(`Deleted invoice ${inv.invoiceNumber}.`);
      await loadBillingData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete invoice.'));
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['GSTIN', branding.gstNumber || 'N/A'],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      [
        'Invoice #',
        'Date',
        'UHID',
        'Patient Name',
        'Subtotal (INR)',
        'Discount (INR)',
        'GST %',
        'GST Amount (INR)',
        'Total (INR)',
        'Paid (INR)',
        'Balance (INR)',
        'Status',
        'Payment Mode',
      ],
      ...filteredInvoices.map((inv) => [
        inv.invoiceNumber,
        formatIsoDateToDDMMYYYY(inv.invoiceIsoDate),
        inv.patientUhid,
        inv.patientName,
        String(inv.subtotalInr),
        String(inv.discountInr),
        String(inv.gstPercent),
        String(inv.gstAmountInr),
        String(inv.totalAmountInr),
        String(inv.paidAmount),
        String(inv.balanceInr),
        inv.paymentStatus,
        inv.paymentMode,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hospital-invoices-${todayIso}.csv`;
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
          id: 'new-invoice',
          label: 'New Invoice',
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin', 'Accountant', 'Receptionist'],
          onClick: openCreateInvoiceModal,
        },
        {
          id: 'settle',
          label: 'Payment',
          icon: CreditCard,
          allowedRoles: ['Admin', 'Accountant'],
          disabled: !selectedInvoice,
          onClick: () => selectedInvoice && openPaymentModal(selectedInvoice),
        },
        {
          id: 'print-invoice',
          label: 'Print / PDF',
          icon: Printer,
          disabled: !selectedInvoice,
          onClick: () => selectedInvoice && setPrintTarget(selectedInvoice),
        },
        {
          id: 'delete-invoice',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedInvoice,
          onClick: () => selectedInvoice && void handleDeleteInvoice(selectedInvoice),
        },
      ],
    },
    {
      id: 'views',
      title: 'Ledger Views',
      actions: [
        {
          id: 'tab-invoices',
          label: 'Invoices',
          icon: Receipt,
          active: activeTab === 'invoices',
          onClick: () => setActiveTab('invoices'),
        },
        {
          id: 'tab-revenue',
          label: 'Revenue',
          icon: BarChart3,
          active: activeTab === 'revenue',
          onClick: () => setActiveTab('revenue'),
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
          onClick: () => void loadBillingData(),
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
            Billing, GST Invoicing &amp; Revenue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Itemized INR Billing, GST Calculation &amp; Daily/Monthly Settlement
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Billing sections"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'invoices'}
              onClick={() => setActiveTab('invoices')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'invoices'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 shrink-0" />
              Invoices ({invoices.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'revenue'}
              onClick={() => setActiveTab('revenue')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'revenue'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              Revenue Summary
            </button>
          </div>

          {canCreate && (
            <button
              type="button"
              data-testid="new-invoice-button"
              onClick={openCreateInvoiceModal}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <FilePlus2 className="w-4 h-4" />
              Create Invoice
            </button>
          )}
        </div>
      </div>

      {/* Live Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Today&apos;s Collection ({formatIsoDateToDDMMYYYY(todayIso)})</span>
            <IndianRupee className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(todaySummary?.collectedInr ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Billed today: {formatINR(todaySummary?.billedInr ?? 0)} ({todaySummary?.invoiceCount ?? 0} bills)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>This Month ({todayIso.slice(0, 7)})</span>
            <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(monthSummary?.collectedInr ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Billed this month: {formatINR(monthSummary?.billedInr ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Cumulative Collected</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatINR(revenueSummary.totalCollectedInr)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            Across {invoices.length} invoices
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Outstanding Receivables</span>
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatINR(revenueSummary.totalPendingInr)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Unpaid &amp; partial invoice balance
          </p>
        </div>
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

      {/* TAB 1: INVOICES LIST */}
      {activeTab === 'invoices' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search invoices by invoice number, patient name, or UHID"
                  placeholder="Search invoice #, patient name, UHID..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <select
                aria-label="Filter by payment status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | PaymentStatus);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                {ALL_PAYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by payment mode"
                value={modeFilter}
                onChange={(e) => {
                  setModeFilter(e.target.value as 'ALL' | PaymentMode);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Payment Modes</option>
                {ALL_PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading billing invoices...</span>
              </div>
            ) : pagedInvoices.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Receipt className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No invoices found.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create a patient invoice with Consultation, Lab, Medicine, or Bed charges to begin tracking revenue.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-4 font-semibold text-start">Invoice # / Date</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Patient</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Items &amp; GST</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Total (INR)</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Paid / Due</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Status &amp; Mode</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedInvoices.map((inv) => {
                      const isSelected = selectedInvoice?.id === inv.id;
                      return (
                        <tr
                          key={inv.id}
                          onClick={() => setSelectedInvoice(inv)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-bold text-[#0B4A8B] dark:text-blue-400">
                              {inv.invoiceNumber}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatIsoDateToDDMMYYYY(inv.invoiceIsoDate)}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {inv.patientName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {inv.patientUhid}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-800 dark:text-slate-200">
                              {inv.lineItems.length} item(s)
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              Disc: {formatINR(inv.discountInr)} &middot; GST {inv.gstPercent}%
                            </div>
                          </td>
                          <td className="py-3 px-4 text-end font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatINR(inv.totalAmountInr)}
                          </td>
                          <td className="py-3 px-4 text-end tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                              {formatINR(inv.paidAmount)}
                            </div>
                            {inv.balanceInr > 0 && (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                Due: {formatINR(inv.balanceInr)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getPaymentBadgeClasses(
                                inv.paymentStatus,
                              )}`}
                            >
                              {inv.paymentStatus}
                            </span>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {inv.paymentMode}
                            </div>
                          </td>
                          <td
                            className="py-3 px-4 text-end whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPrintTarget(inv)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Printer className="w-3 h-3" />
                                Print / PDF
                              </button>
                              {canSettlePayment && (
                                <button
                                  type="button"
                                  onClick={() => openPaymentModal(inv)}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 px-2 py-1 text-[11px] font-medium text-[#0B4A8B] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                >
                                  <CreditCard className="w-3 h-3" />
                                  Settle
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${inv.invoiceNumber}`}
                                  onClick={() => void handleDeleteInvoice(inv)}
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

            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
              <span>
                Showing {pagedInvoices.length} of {filteredInvoices.length} invoices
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
        </>
      )}

      {/* TAB 2: REVENUE SUMMARY BY DAY / MONTH */}
      {activeTab === 'revenue' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Revenue Summary ({revenueBreakdownMode === 'day' ? 'Daily' : 'Monthly'} Ledger)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aggregated from real Firestore invoices across Cash, UPI, and Card settlements.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setRevenueBreakdownMode('day')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                  revenueBreakdownMode === 'day'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                By Day
              </button>
              <button
                type="button"
                onClick={() => setRevenueBreakdownMode('month')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                  revenueBreakdownMode === 'month'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                By Month
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {(revenueBreakdownMode === 'day' ? revenueSummary.byDay : revenueSummary.byMonth)
              .length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No revenue entries yet. Create an invoice to populate daily and monthly summaries.
              </div>
            ) : (
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">
                      {revenueBreakdownMode === 'day' ? 'Date' : 'Month (MM/YYYY)'}
                    </th>
                    <th className="py-2.5 px-4 font-semibold text-end">Invoices</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Billed (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Collected (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Pending Due</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Cash</th>
                    <th className="py-2.5 px-4 font-semibold text-end">UPI</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {(revenueBreakdownMode === 'day'
                    ? revenueSummary.byDay
                    : revenueSummary.byMonth
                  ).map((row) => {
                    const label =
                      revenueBreakdownMode === 'day'
                        ? formatIsoDateToDDMMYYYY(row.periodKey)
                        : `${row.periodKey.slice(5, 7)}/${row.periodKey.slice(0, 4)}`;
                    return (
                      <tr key={row.periodKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                          {label}
                        </td>
                        <td className="py-3 px-4 text-end">{row.invoiceCount}</td>
                        <td className="py-3 px-4 text-end font-medium">
                          {formatINR(row.billedInr)}
                        </td>
                        <td className="py-3 px-4 text-end font-bold text-emerald-700 dark:text-emerald-400">
                          {formatINR(row.collectedInr)}
                        </td>
                        <td className="py-3 px-4 text-end text-amber-700 dark:text-amber-400">
                          {formatINR(row.pendingInr)}
                        </td>
                        <td className="py-3 px-4 text-end">{formatINR(row.cashCollectedInr)}</td>
                        <td className="py-3 px-4 text-end">{formatINR(row.upiCollectedInr)}</td>
                        <td className="py-3 px-4 text-end">{formatINR(row.cardCollectedInr)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CREATE INVOICE MODAL */}
      {createOpen && canCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Patient Invoice"
        >
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Create Patient Tax Invoice
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-generates sequential invoice # and logs financial activity in audit logs.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create invoice dialog"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitCreateInvoice(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="inv-patient"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Patient *
                  </label>
                  <select
                    id="inv-patient"
                    required
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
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
                    htmlFor="inv-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Invoice Date ({formatIsoDateToDDMMYYYY(invoiceIsoDate)}) *
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    required
                    value={invoiceIsoDate}
                    onChange={(e) => setInvoiceIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Line Items Builder */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Billable Line Items *
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['Consultation', 'Laboratory', 'Medicine', 'Bed'] as InvoiceItemCategory[]).map(
                      (cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleAddLineItem(cat)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Plus className="w-3 h-3" />
                          {cat}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  {lineItems.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-12 gap-2 items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5"
                    >
                      <div className="col-span-12 sm:col-span-3">
                        <select
                          aria-label={`Line ${idx + 1} category`}
                          value={row.category}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, {
                              category: e.target.value as InvoiceItemCategory,
                            })
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
                        >
                          {ALL_INVOICE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-12 sm:col-span-4">
                        <input
                          type="text"
                          required
                          aria-label={`Line ${idx + 1} description`}
                          placeholder="Service or item description"
                          value={row.description}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, { description: e.target.value })
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          required
                          aria-label={`Line ${idx + 1} quantity`}
                          value={row.quantity}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs tabular-nums"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          required
                          aria-label={`Line ${idx + 1} unit price INR`}
                          value={row.unitPriceInr}
                          onChange={(e) =>
                            handleUpdateLineItem(idx, {
                              unitPriceInr: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs tabular-nums"
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1 text-end">
                        {lineItems.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove line ${idx + 1}`}
                            onClick={() => handleRemoveLineItem(idx)}
                            className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Discount, GST, Payment Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="inv-discount"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Discount (INR ₹)
                  </label>
                  <input
                    id="inv-discount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={discountInr}
                    onChange={(e) => setDiscountInr(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-gst"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    GST % (0 – 28)
                  </label>
                  <input
                    id="inv-gst"
                    type="number"
                    min={0}
                    max={28}
                    step="0.5"
                    value={gstPercent}
                    onChange={(e) =>
                      setGstPercent(Math.max(0, Math.min(28, Number(e.target.value) || 0)))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="inv-status"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Payment Status
                  </label>
                  <select
                    id="inv-status"
                    value={paymentStatus}
                    onChange={(e) => {
                      const next = e.target.value as PaymentStatus;
                      setPaymentStatus(next);
                      if (next === 'Partial') {
                        setPaidAmountInput(Math.round(liveCalc.totalAmountInr / 2));
                      }
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_PAYMENT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inv-mode"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Payment Mode
                  </label>
                  <select
                    id="inv-mode"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {paymentStatus === 'Partial' && (
                <div className="max-w-xs">
                  <label
                    htmlFor="inv-partial-paid"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Amount Paid Now (INR ₹)
                  </label>
                  <input
                    id="inv-partial-paid"
                    type="number"
                    min={1}
                    max={liveCalc.totalAmountInr}
                    step="0.01"
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="inv-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Billing Notes
                </label>
                <input
                  id="inv-notes"
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional reference, TPA/receipt remark..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              {/* Live Tax & Total Breakdown */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs tabular-nums">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Subtotal</span>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {formatINR(liveCalc.subtotalInr)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Discount</span>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    -{formatINR(liveCalc.discountInr)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    GST ({liveCalc.gstPercent}%)
                  </span>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    +{formatINR(liveCalc.gstAmountInr)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Grand Total</span>
                  <div className="font-bold text-sm text-[#0B4A8B] dark:text-blue-400 mt-0.5">
                    {formatINR(liveCalc.totalAmountInr)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Balance Due</span>
                  <div className="font-bold text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                    {formatINR(liveCalc.balanceInr)}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingCreate || !patientId}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submittingCreate ? 'Creating...' : 'Save Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PAYMENT SETTLEMENT MODAL */}
      {payTarget && canSettlePayment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Update Payment ${payTarget.invoiceNumber}`}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Update Payment &middot; {payTarget.invoiceNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {payTarget.patientName} &middot; Total {formatINR(payTarget.totalAmountInr)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close payment dialog"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitPaymentUpdate(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="settle-status"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Payment Status
                </label>
                <select
                  id="settle-status"
                  value={payStatus}
                  onChange={(e) => {
                    const next = e.target.value as PaymentStatus;
                    setPayStatus(next);
                    if (next === 'Paid') setPayAmount(payTarget.totalAmountInr);
                    if (next === 'Unpaid') setPayAmount(0);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {ALL_PAYMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settle-mode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Payment Mode
                </label>
                <select
                  id="settle-mode"
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {ALL_PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {payStatus === 'Partial' && (
                <div>
                  <label
                    htmlFor="settle-amount"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Paid Amount (INR ₹)
                  </label>
                  <input
                    id="settle-amount"
                    type="number"
                    min={0}
                    max={payTarget.totalAmountInr}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="settle-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Payment Notes / Transaction Ref
                </label>
                <input
                  id="settle-notes"
                  type="text"
                  maxLength={500}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  {submittingPay ? dict.common.saving : 'Update Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE INVOICE / SAVE AS PDF MODAL */}
      {printTarget && (
        <div
          className="printable-document-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Printable Invoice ${printTarget.invoiceNumber}`}
        >
          <div className="printable-document-sheet w-full max-w-3xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden my-auto">
            {/* Toolbar (hidden when printing) */}
            <div className="print:hidden flex items-center justify-between px-6 py-3 bg-slate-100 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">
                Print Preview &mdash; Use &ldquo;Save as PDF&rdquo; in browser print dialog
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save as PDF
                </button>
                <button
                  type="button"
                  aria-label="Close invoice print preview"
                  onClick={() => setPrintTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Hospital-Branded Printable Invoice Body */}
            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0B4A8B] pb-4">
                <div className="flex items-center gap-3">
                  {branding.logoDataUrl && (
                    <img
                      src={branding.logoDataUrl}
                      alt={branding.hospitalName}
                      className="w-12 h-12 object-contain rounded-lg border border-slate-200"
                    />
                  )}
                  <div>
                    <h2 className="text-lg font-extrabold tracking-tight text-[#0B4A8B]">
                      {branding.hospitalName}
                    </h2>
                    <p className="text-xs text-slate-600">{branding.address}</p>
                    <p className="text-xs text-slate-600">
                      {branding.phone}
                      {branding.email ? ` · ${branding.email}` : ''}
                    </p>
                    {branding.gstNumber && (
                      <p className="text-xs font-semibold text-slate-700 mt-0.5">
                        GSTIN: {branding.gstNumber}
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-end">
                  <div className="text-xs font-bold uppercase tracking-widest text-slate-500">
                    Tax Invoice / Receipt
                  </div>
                  <div className="text-base font-mono font-bold text-slate-900 mt-0.5">
                    {printTarget.invoiceNumber}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    Date: {formatIsoDateToDDMMYYYY(printTarget.invoiceIsoDate)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 rounded-lg p-4 border border-slate-200">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-500">Billed To</div>
                  <div className="font-bold text-sm text-slate-900 mt-0.5">
                    {printTarget.patientName}
                  </div>
                  <div className="font-mono text-slate-700">UHID: {printTarget.patientUhid}</div>
                  {printTarget.patientPhone && (
                    <div className="text-slate-600">Phone: {printTarget.patientPhone}</div>
                  )}
                </div>
                <div className="sm:text-end">
                  <div className="text-[11px] font-semibold uppercase text-slate-500">
                    Settlement Details
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    Status: {printTarget.paymentStatus}
                  </div>
                  <div className="text-slate-700">Payment Mode: {printTarget.paymentMode}</div>
                  <div className="text-slate-600">
                    Issued By: {printTarget.createdByUsername || 'Accounts'}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="py-2 px-3 text-start border-b border-slate-200">#</th>
                    <th className="py-2 px-3 text-start border-b border-slate-200">Category</th>
                    <th className="py-2 px-3 text-start border-b border-slate-200">Description</th>
                    <th className="py-2 px-3 text-end border-b border-slate-200">Qty</th>
                    <th className="py-2 px-3 text-end border-b border-slate-200">Rate (INR)</th>
                    <th className="py-2 px-3 text-end border-b border-slate-200">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {printTarget.lineItems.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td className="py-2 px-3">{idx + 1}</td>
                      <td className="py-2 px-3 font-medium">{item.category}</td>
                      <td className="py-2 px-3">{item.description}</td>
                      <td className="py-2 px-3 text-end">{item.quantity}</td>
                      <td className="py-2 px-3 text-end">{formatINR(item.unitPriceInr)}</td>
                      <td className="py-2 px-3 text-end font-semibold">
                        {formatINR(item.amountInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-wrap justify-between items-start gap-6">
                <div className="text-xs text-slate-600 max-w-sm">
                  {printTarget.notes && (
                    <p>
                      <strong>Remarks:</strong> {printTarget.notes}
                    </p>
                  )}
                  <p className="mt-2 text-[11px] text-slate-500">
                    Computer-generated invoice from {branding.hospitalName}. All amounts in Indian Rupees (INR).
                  </p>
                </div>

                <div className="w-64 space-y-1.5 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Subtotal:</span>
                    <span>{formatINR(printTarget.subtotalInr)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Discount:</span>
                    <span>-{formatINR(printTarget.discountInr)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Taxable Value:</span>
                    <span>{formatINR(printTarget.taxableAmountInr)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">GST ({printTarget.gstPercent}%):</span>
                    <span>+{formatINR(printTarget.gstAmountInr)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Grand Total:</span>
                    <span>{formatINR(printTarget.totalAmountInr)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Paid ({printTarget.paymentMode}):</span>
                    <span>{formatINR(printTarget.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-semibold">
                    <span>Balance Due:</span>
                    <span>{formatINR(printTarget.balanceInr)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
