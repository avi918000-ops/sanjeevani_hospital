import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  Info,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Scan,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_RADIOLOGY_MODALITIES,
  ALL_RADIOLOGY_ORDER_STATUSES,
  ALL_RADIOLOGY_PRIORITIES,
  type DoctorRecord,
  type PatientRecord,
  type RadiologyModality,
  type RadiologyOrderRecord,
  type RadiologyOrderStatus,
  type RadiologyPriority,
} from '../../types/hospital';
import { fetchDoctors } from '../../utils/doctorsService';
import { formatDateDDMMYYYY, formatINR, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  createRadiologyOrder,
  deleteRadiologyOrder,
  fetchRadiologyOrders,
  updateRadiologyOrderReport,
} from '../../utils/radiologyService';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

function getOrderStatusBadge(status: RadiologyOrderStatus): string {
  switch (status) {
    case 'Ordered':
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    case 'In Progress':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'Completed':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Cancelled':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
  }
}

export const RadiologyView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [orders, setOrders] = useState<RadiologyOrderRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [modalityFilter, setModalityFilter] = useState<'ALL' | RadiologyModality>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RadiologyOrderStatus>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<RadiologyOrderRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Create Imaging Order Modal
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [ordPatientId, setOrdPatientId] = useState('');
  const [ordDoctorName, setOrdDoctorName] = useState('');
  const [ordIsoDate, setOrdIsoDate] = useState(todayIso);
  const [ordModality, setOrdModality] = useState<RadiologyModality>('X-Ray');
  const [ordStudyName, setOrdStudyName] = useState('');
  const [ordIndication, setOrdIndication] = useState('');
  const [ordPriority, setOrdPriority] = useState<RadiologyPriority>('Routine');
  const [ordPriceInr, setOrdPriceInr] = useState(600);
  const [savingOrder, setSavingOrder] = useState(false);

  // Report Entry Modal
  const [reportTarget, setReportTarget] = useState<RadiologyOrderRecord | null>(null);
  const [repStatus, setRepStatus] = useState<RadiologyOrderStatus>('Completed');
  const [repFindings, setRepFindings] = useState('');
  const [repImpression, setRepImpression] = useState('');
  const [repRadiologist, setRepRadiologist] = useState('');
  const [savingReport, setSavingReport] = useState(false);

  // Printable Report Overlay
  const [printOrder, setPrintOrder] = useState<RadiologyOrderRecord | null>(null);

  const isAdmin = profile?.role === 'Admin';
  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordRes, patRes, docRes] = await Promise.all([
        fetchRadiologyOrders(),
        fetchPatients(300),
        fetchDoctors(150),
      ]);
      setOrders(ordRes);
      setPatients(patRes);
      setDoctors(docRes);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load Radiology orders.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activePatients = useMemo(
    () => patients.filter((p) => p.active).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [patients],
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (modalityFilter !== 'ALL' && o.modality !== modalityFilter) return false;
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.patientName.toLowerCase().includes(q) ||
        o.patientUhid.toLowerCase().includes(q) ||
        o.studyName.toLowerCase().includes(q) ||
        o.modality.toLowerCase().includes(q)
      );
    });
  }, [modalityFilter, orders, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = useMemo(
    () => filteredOrders.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredOrders, safePage],
  );

  const openOrderModal = () => {
    setError(null);
    setSuccess(null);
    setOrdPatientId(activePatients[0]?.id ?? '');
    setOrdDoctorName(doctors.find((d) => d.active)?.fullName ?? '');
    setOrdIsoDate(todayIso);
    setOrdModality('X-Ray');
    setOrdStudyName('');
    setOrdIndication('');
    setOrdPriority('Routine');
    setOrdPriceInr(600);
    setOrderModalOpen(true);
  };

  const handleSaveOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const patient = patients.find((p) => p.id === ordPatientId);
    if (!patient) {
      setError('Please select a patient.');
      return;
    }
    setSavingOrder(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createRadiologyOrder(
        {
          orderIsoDate: ordIsoDate,
          patient,
          doctorName: ordDoctorName,
          modality: ordModality,
          studyName: ordStudyName,
          clinicalIndication: ordIndication,
          priority: ordPriority,
          priceInr: ordPriceInr,
        },
        actor,
      );
      setOrderModalOpen(false);
      setSelectedOrder(created);
      setSuccess(
        `Created imaging order ${created.orderNumber} (${created.modality} - ${created.studyName}) for ${created.patientName}.`,
      );
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to create radiology order.'));
    } finally {
      setSavingOrder(false);
    }
  };

  const openReportModal = (order: RadiologyOrderRecord) => {
    setError(null);
    setSuccess(null);
    setReportTarget(order);
    setRepStatus(order.status === 'Ordered' ? 'Completed' : order.status);
    setRepFindings(order.findingsText || '');
    setRepImpression(order.impressionText || '');
    setRepRadiologist(order.radiologistName || profile?.fullName || '');
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !reportTarget) return;
    setSavingReport(true);
    setError(null);
    setSuccess(null);
    try {
      await updateRadiologyOrderReport(
        reportTarget,
        {
          status: repStatus,
          performedIsoDate: reportTarget.performedIsoDate || todayIso,
          completedIsoDate: repStatus === 'Completed' ? todayIso : reportTarget.completedIsoDate,
          findingsText: repFindings,
          impressionText: repImpression,
          radiologistName: repRadiologist,
        },
        actor,
      );
      setSuccess(`Updated imaging order ${reportTarget.orderNumber} (${repStatus}).`);
      setReportTarget(null);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save radiology report.'));
    } finally {
      setSavingReport(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Order #', 'Date', 'Patient UHID', 'Patient Name', 'Modality', 'Study', 'Priority', 'Fee (INR)', 'Status'],
      ...filteredOrders.map((o) => [
        o.orderNumber,
        formatIsoDateToDDMMYYYY(o.orderIsoDate),
        o.patientUhid,
        o.patientName,
        o.modality,
        o.studyName,
        o.priority,
        String(o.priceInr),
        o.status,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `radiology-orders-${todayIso}.csv`;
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
          id: 'new-order',
          label: 'New Imaging Order',
          icon: FilePlus2,
          tone: 'primary',
          onClick: openOrderModal,
        },
        {
          id: 'enter-report',
          label: 'Enter Report',
          icon: FileText,
          disabled: !selectedOrder,
          onClick: () => selectedOrder && openReportModal(selectedOrder),
        },
        {
          id: 'print-report',
          label: 'Print Report',
          icon: Printer,
          disabled: !selectedOrder,
          onClick: () => selectedOrder && setPrintOrder(selectedOrder),
        },
        {
          id: 'delete-order',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedOrder,
          onClick: () =>
            selectedOrder &&
            actor &&
            void deleteRadiologyOrder(selectedOrder, actor).then(() => {
              setSelectedOrder(null);
              setSuccess(`Deleted radiology order ${selectedOrder.orderNumber}.`);
              void loadData();
            }),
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
          onClick: () => void loadData(),
        },
        {
          id: 'print-list',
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
            Radiology &amp; Diagnostic Imaging
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; X-Ray, CT, MRI &amp; USG Orders and Structured Reporting
          </p>
        </div>

        <button
          type="button"
          onClick={openOrderModal}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95"
          style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
        >
          <FilePlus2 className="w-4 h-4" />
          New Imaging Order
        </button>
      </div>

      {/* Explicit Firebase Storage Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0B4A8B] dark:text-blue-300" />
        <span>
          Structured text reporting is active for X-Ray, CT, MRI, and USG orders. DICOM/image file upload is skipped because Firebase Storage is not enabled on this project.
        </span>
      </div>

      {/* Modality Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {ALL_RADIOLOGY_MODALITIES.map((mod) => {
          const count = orders.filter((o) => o.modality === mod).length;
          return (
            <button
              key={mod}
              type="button"
              onClick={() => {
                setModalityFilter((prev) => (prev === mod ? 'ALL' : mod));
                setPage(1);
              }}
              className={`text-start rounded-xl border p-4 transition ${
                modalityFilter === mod
                  ? 'border-[#0B4A8B] bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Scan className="w-4 h-4 text-[#0B4A8B] dark:text-blue-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-500">{mod}</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold tabular-nums">{count}</p>
            </button>
          );
        })}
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

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by modality"
            value={modalityFilter}
            onChange={(e) => {
              setModalityFilter(e.target.value as 'ALL' | RadiologyModality);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Modalities</option>
            {ALL_RADIOLOGY_MODALITIES.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            aria-label="Filter by order status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | RadiologyOrderStatus);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Statuses</option>
            {ALL_RADIOLOGY_ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Search Order #, patient, study..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading Radiology orders...</span>
          </div>
        ) : pagedOrders.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No imaging orders match your filter. Click <strong>New Imaging Order</strong> to order an X-Ray, CT, MRI, or USG study.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-start">Order # / Date</th>
                  <th className="py-2.5 px-4 text-start">Patient</th>
                  <th className="py-2.5 px-4 text-start">Modality &amp; Study</th>
                  <th className="py-2.5 px-4 text-start">Priority / Fee</th>
                  <th className="py-2.5 px-4 text-start">Status</th>
                  <th className="py-2.5 px-4 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedOrders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedOrder(o)}
                    className={`cursor-pointer ${
                      selectedOrder?.id === o.id
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">{o.orderNumber}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{formatIsoDateToDDMMYYYY(o.orderIsoDate)}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{o.patientName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{o.patientUhid}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{o.modality} · {o.studyName}</div>
                      {o.doctorName && <div className="text-[11px] text-slate-500">Ref: {o.doctorName}</div>}
                    </td>
                    <td className="py-3 px-4 tabular-nums">
                      <div className="font-semibold">{formatINR(o.priceInr)}</div>
                      <div className={`text-[11px] font-semibold ${o.priority === 'STAT' ? 'text-red-600' : o.priority === 'Urgent' ? 'text-amber-700' : 'text-slate-500'}`}>
                        {o.priority}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getOrderStatusBadge(o.status)}`}>
                        {o.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openReportModal(o)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <FileText className="w-3 h-3" />
                          {o.status === 'Completed' ? 'Edit Report' : 'Report / Status'}
                        </button>
                        {o.status === 'Completed' && (
                          <button
                            type="button"
                            onClick={() => setPrintOrder(o)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Printer className="w-3 h-3" />
                            Print
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            aria-label={`Delete ${o.orderNumber}`}
                            onClick={() =>
                              actor &&
                              void deleteRadiologyOrder(o, actor).then(() => {
                                setSuccess(`Deleted order ${o.orderNumber}.`);
                                void loadData();
                              })
                            }
                            className="rounded-md border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] text-red-700 dark:text-red-300"
                          >
                            <Trash2 className="w-3 h-3" />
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

        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
          <span>Page {safePage} of {totalPages} ({filteredOrders.length} orders)</span>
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

      {/* Create Imaging Order Modal */}
      {orderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">New Radiology Imaging Order</h2>
              <button type="button" onClick={() => setOrderModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveOrder(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Patient *</label>
                <select required value={ordPatientId} onChange={(e) => setOrdPatientId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">Select patient...</option>
                  {activePatients.map((p) => (
                    <option key={p.id} value={p.id}>{p.uhid} · {p.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Modality *</label>
                  <select value={ordModality} onChange={(e) => setOrdModality(e.target.value as RadiologyModality)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_RADIOLOGY_MODALITIES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Priority *</label>
                  <select value={ordPriority} onChange={(e) => setOrdPriority(e.target.value as RadiologyPriority)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_RADIOLOGY_PRIORITIES.map((pr) => (
                      <option key={pr} value={pr}>{pr}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Study Name *</label>
                  <input type="text" required placeholder="e.g. Chest PA View / Brain Plain CT" value={ordStudyName} onChange={(e) => setOrdStudyName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Order Date *</label>
                  <input type="date" required value={ordIsoDate} onChange={(e) => setOrdIsoDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Fee (₹) *</label>
                  <input type="number" min={0} required value={ordPriceInr} onChange={(e) => setOrdPriceInr(Number(e.target.value || 0))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Referring Doctor</label>
                <input type="text" value={ordDoctorName} onChange={(e) => setOrdDoctorName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Clinical Indication</label>
                <input type="text" value={ordIndication} onChange={(e) => setOrdIndication(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setOrderModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingOrder} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingOrder ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <FilePlus2 className="w-3.5 h-3.5 shrink-0" />}
                  {savingOrder ? 'Saving...' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Structured Radiology Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold">
                  Radiology Report · {reportTarget.orderNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  {reportTarget.patientUhid} {reportTarget.patientName} &middot; {reportTarget.modality} {reportTarget.studyName}
                </p>
              </div>
              <button type="button" onClick={() => setReportTarget(null)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveReport(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Order Status *</label>
                  <select value={repStatus} onChange={(e) => setRepStatus(e.target.value as RadiologyOrderStatus)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_RADIOLOGY_ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Reported By / Radiologist</label>
                  <input type="text" value={repRadiologist} onChange={(e) => setRepRadiologist(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Findings</label>
                <textarea rows={5} value={repFindings} onChange={(e) => setRepFindings(e.target.value)} placeholder="Structured radiological observations..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Impression</label>
                <textarea rows={3} value={repImpression} onChange={(e) => setRepImpression(e.target.value)} placeholder="Summary diagnostic impression..." className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setReportTarget(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingReport} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {savingReport ? 'Saving...' : 'Save Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Report Overlay */}
      {printOrder && (
        <div className="printable-document-overlay fixed inset-0 z-50 bg-black/60 p-4 overflow-y-auto flex items-start justify-center">
          <div className="printable-document-sheet w-full max-w-3xl rounded-xl bg-white text-slate-900 p-8 shadow-2xl my-auto">
            <div className="flex items-center justify-between gap-4 border-b border-slate-300 pb-4">
              <div className="flex items-center gap-3">
                {branding.logoDataUrl && (
                  <img src={branding.logoDataUrl} alt={branding.hospitalName} className="h-12 w-12 object-contain" />
                )}
                <div>
                  <h2 className="text-lg font-bold">{branding.hospitalName}</h2>
                  <p className="text-xs text-slate-600">{branding.address} {branding.phone ? `· ${branding.phone}` : ''}</p>
                </div>
              </div>
              <div className="text-end text-xs">
                <div className="font-bold uppercase text-slate-700">Radiology Report</div>
                <div className="font-mono">{printOrder.orderNumber}</div>
                <div>{formatIsoDateToDDMMYYYY(printOrder.completedIsoDate || printOrder.orderIsoDate)}</div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-xs border border-slate-200">
              <div><strong>Patient:</strong> {printOrder.patientName} ({printOrder.patientUhid})</div>
              <div><strong>Age / Gender:</strong> {printOrder.patientAge} yrs / {printOrder.patientGender}</div>
              <div><strong>Modality &amp; Study:</strong> {printOrder.modality} – {printOrder.studyName}</div>
              <div><strong>Referring Doctor:</strong> {printOrder.doctorName || '—'}</div>
            </div>

            <div className="mt-5 space-y-4 text-sm">
              <div>
                <h3 className="font-bold text-slate-900 uppercase text-xs tracking-wider">Findings</h3>
                <p className="mt-1 whitespace-pre-wrap text-slate-800">{printOrder.findingsText || 'No findings entered.'}</p>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 uppercase text-xs tracking-wider">Impression</h3>
                <p className="mt-1 whitespace-pre-wrap font-medium text-slate-900">{printOrder.impressionText || '—'}</p>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>Reported by: <strong>{printOrder.radiologistName || 'Radiology Desk'}</strong></span>
              <div className="print:hidden flex items-center gap-2">
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-4 py-2 font-semibold text-white">
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button type="button" onClick={() => setPrintOrder(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 font-medium text-slate-700">
                  <X className="w-3.5 h-3.5 shrink-0" />
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
