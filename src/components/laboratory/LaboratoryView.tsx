import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileCheck2,
  FilePlus2,
  FlaskConical,
  Loader2,
  Microscope,
  Printer,
  RefreshCw,
  Save,
  Search,
  TestTube2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_LAB_CATEGORIES,
  ALL_LAB_ORDER_STATUSES,
  ALL_LAB_RESULT_FLAGS,
  ALL_LAB_SAMPLE_TYPES,
  type DoctorRecord,
  type LabOrderRecord,
  type LabOrderStatus,
  type LabResultFlag,
  type LabTestRecord,
  type PatientRecord,
} from '../../types/hospital';
import { fetchDoctors } from '../../utils/doctorsService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import {
  createLabOrder,
  createLabTest,
  deleteLabOrderRecord,
  fetchLabOrders,
  fetchLabTests,
  markLabSampleCollected,
  submitLabResult,
  updateLabTest,
  type LabTestInput,
} from '../../utils/labService';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import { validateLabTestPayload } from '../../utils/phase3Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type LabTab = 'orders' | 'tests';

const EMPTY_TEST_FORM: LabTestInput = {
  testCode: '',
  name: '',
  category: 'Hematology',
  sampleType: 'Whole Blood',
  normalRange: '',
  unit: '',
  priceInr: 350,
  turnaroundHours: 4,
};

function getOrderStatusClasses(status: LabOrderStatus): string {
  switch (status) {
    case 'Ordered':
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    case 'Sample collected':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'Completed':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
  }
}

export const LaboratoryView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<LabTab>('orders');
  const [tests, setTests] = useState<LabTestRecord[]>([]);
  const [orders, setOrders] = useState<LabOrderRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LabOrderStatus>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<LabOrderRecord | null>(null);
  const [selectedTest, setSelectedTest] = useState<LabTestRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Test Master Modal
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<LabTestRecord | null>(null);
  const [testForm, setTestForm] = useState<LabTestInput>(EMPTY_TEST_FORM);
  const [submittingTest, setSubmittingTest] = useState(false);

  // New Lab Order Modal
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderPatientId, setOrderPatientId] = useState('');
  const [orderTestId, setOrderTestId] = useState('');
  const [orderDoctorName, setOrderDoctorName] = useState('');
  const [orderIsoDate, setOrderIsoDate] = useState(todayIso);
  const [orderRemarks, setOrderRemarks] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Result Entry Modal
  const [resultTarget, setResultTarget] = useState<LabOrderRecord | null>(null);
  const [resultValue, setResultValue] = useState('');
  const [resultFlag, setResultFlag] = useState<LabResultFlag>('Normal');
  const [resultRemarks, setResultRemarks] = useState('');
  const [verifiedByName, setVerifiedByName] = useState(profile?.fullName || '');
  const [submittingResult, setSubmittingResult] = useState(false);

  // Printable Report Modal
  const [reportTarget, setReportTarget] = useState<LabOrderRecord | null>(null);

  const isAdmin = profile?.role === 'Admin';
  const canManageLabTech =
    profile?.role === 'Admin' || profile?.role === 'Lab Technician';
  const canPlaceOrders =
    profile?.role === 'Admin' ||
    profile?.role === 'Lab Technician' ||
    profile?.role === 'Doctor';

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadLabData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [testsList, ordersList, patientsList, doctorsList] = await Promise.all([
        fetchLabTests(250),
        fetchLabOrders(300),
        fetchPatients(300),
        fetchDoctors(150),
      ]);
      setTests(testsList);
      setOrders(ordersList);
      setPatients(patientsList);
      setDoctors(doctorsList);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load laboratory records from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLabData();
  }, [loadLabData]);

  const activePatients = useMemo(
    () =>
      patients
        .filter((p) => p.active)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [patients],
  );

  const activeTests = useMemo(
    () => tests.filter((t) => t.active).sort((a, b) => a.name.localeCompare(b.name)),
    [tests],
  );

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.patientName.toLowerCase().includes(q) ||
        o.patientUhid.toLowerCase().includes(q) ||
        o.testCode.toLowerCase().includes(q) ||
        o.testName.toLowerCase().includes(q)
      );
    });
  }, [orders, searchQuery, statusFilter]);

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((t) => {
      if (!q) return true;
      return (
        t.testCode.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.sampleType.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, tests]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const pagedOrders = useMemo(() => {
    const safePage = Math.min(page, totalOrderPages);
    const start = (safePage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, page, totalOrderPages]);

  const openCreateTestModal = () => {
    setError(null);
    setSuccess(null);
    setEditingTest(null);
    setTestForm({ ...EMPTY_TEST_FORM });
    setTestModalOpen(true);
  };

  const openEditTestModal = (t: LabTestRecord) => {
    setError(null);
    setSuccess(null);
    setEditingTest(t);
    setTestForm({
      testCode: t.testCode,
      name: t.name,
      category: t.category,
      sampleType: t.sampleType,
      normalRange: t.normalRange || '',
      unit: t.unit || '',
      priceInr: t.priceInr,
      turnaroundHours: t.turnaroundHours,
    });
    setTestModalOpen(true);
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canManageLabTech) return;
    setError(null);
    setSuccess(null);

    const validationErr = validateLabTestPayload(testForm);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmittingTest(true);
    try {
      if (editingTest) {
        await updateLabTest(editingTest, testForm, actor);
        setSuccess(`Updated lab test ${testForm.testCode.toUpperCase()} (${testForm.name.trim()}).`);
      } else {
        const created = await createLabTest(testForm, actor);
        setSelectedTest(created);
        setSuccess(`Added lab test ${created.testCode} (${created.name}).`);
      }
      setTestModalOpen(false);
      await loadLabData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save lab test.'));
    } finally {
      setSubmittingTest(false);
    }
  };

  const openCreateOrderModal = () => {
    setError(null);
    setSuccess(null);
    setOrderPatientId(activePatients[0]?.id ?? '');
    setOrderTestId(activeTests[0]?.id ?? '');
    setOrderDoctorName(doctors.find((d) => d.active)?.fullName ?? '');
    setOrderIsoDate(todayIso);
    setOrderRemarks('');
    setOrderModalOpen(true);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canPlaceOrders) return;
    setError(null);
    setSuccess(null);

    const patient = patients.find((p) => p.id === orderPatientId);
    const test = tests.find((t) => t.id === orderTestId);
    if (!patient) {
      setError('Please select an active patient.');
      return;
    }
    if (!test) {
      setError('Please select a lab test from Test Master.');
      return;
    }

    setSubmittingOrder(true);
    try {
      const created = await createLabOrder(
        {
          patient,
          test,
          orderIsoDate,
          doctorName: orderDoctorName,
          remarks: orderRemarks,
        },
        actor,
      );
      setOrderModalOpen(false);
      setActiveTab('orders');
      setSelectedOrder(created);
      setSuccess(
        `Created lab order ${created.orderNumber} (${created.testName}) for ${created.patientName}.`,
      );
      await loadLabData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to create lab order.'));
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleMarkSampleCollected = async (order: LabOrderRecord) => {
    if (!actor || !canManageLabTech) return;
    setError(null);
    setSuccess(null);
    try {
      await markLabSampleCollected(order, todayIso, actor);
      setSuccess(`Sample collected for ${order.orderNumber} (${order.testCode}).`);
      await loadLabData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update sample status.'));
    }
  };

  const openResultModal = (order: LabOrderRecord) => {
    setError(null);
    setSuccess(null);
    setResultTarget(order);
    setResultValue(order.resultValue || '');
    setResultFlag(order.resultFlag === 'Pending' ? 'Normal' : order.resultFlag);
    setResultRemarks(order.remarks || '');
    setVerifiedByName(order.verifiedByName || profile?.fullName || '');
  };

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !resultTarget || !canManageLabTech) return;
    if (!resultValue.trim()) {
      setError('Please enter an observed test result value.');
      return;
    }

    setSubmittingResult(true);
    setError(null);
    setSuccess(null);
    try {
      await submitLabResult(
        resultTarget,
        {
          resultValue,
          resultFlag,
          remarks: resultRemarks,
          verifiedByName,
          completedIsoDate: todayIso,
        },
        actor,
      );
      setSuccess(
        `Saved result & completed report for ${resultTarget.orderNumber} (${resultTarget.testName}).`,
      );
      setResultTarget(null);
      await loadLabData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to submit lab results.'));
    } finally {
      setSubmittingResult(false);
    }
  };

  const handleDeleteOrder = async (order: LabOrderRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteLabOrderRecord(order, actor);
      if (selectedOrder?.id === order.id) setSelectedOrder(null);
      setSuccess(`Deleted lab order ${order.orderNumber}.`);
      await loadLabData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete lab order.'));
    }
  };

  const handleExportCsv = () => {
    const rows =
      activeTab === 'orders'
        ? [
            ['Hospital', branding.hospitalName],
            ['Exported On', formatDateDDMMYYYY(new Date())],
            [],
            ['Order #', 'Date', 'Patient UHID', 'Patient Name', 'Test Code', 'Test Name', 'Price (INR)', 'Status', 'Result', 'Flag'],
            ...filteredOrders.map((o) => [
              o.orderNumber,
              formatIsoDateToDDMMYYYY(o.orderIsoDate),
              o.patientUhid,
              o.patientName,
              o.testCode,
              o.testName,
              String(o.priceInr),
              o.status,
              o.resultValue ? `${o.resultValue} ${o.unit}`.trim() : 'Pending',
              o.resultFlag,
            ]),
          ]
        : [
            ['Hospital', branding.hospitalName],
            ['Exported On', formatDateDDMMYYYY(new Date())],
            [],
            ['Test Code', 'Test Name', 'Category', 'Sample Type', 'Reference Range', 'Unit', 'Price (INR)'],
            ...filteredTests.map((t) => [
              t.testCode,
              t.name,
              t.category,
              t.sampleType,
              t.normalRange,
              t.unit,
              String(t.priceInr),
            ]),
          ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hospital-lab-${activeTab}-${todayIso}.csv`;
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
          id: 'new-order',
          label: 'New Order',
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin', 'Lab Technician', 'Doctor'],
          onClick: openCreateOrderModal,
        },
        {
          id: 'new-test',
          label: 'Add Test',
          icon: FlaskConical,
          allowedRoles: ['Admin', 'Lab Technician'],
          onClick: openCreateTestModal,
        },
        {
          id: 'enter-result',
          label: 'Enter Result',
          icon: FileCheck2,
          allowedRoles: ['Admin', 'Lab Technician'],
          disabled: !selectedOrder,
          onClick: () => selectedOrder && openResultModal(selectedOrder),
        },
        {
          id: 'print-report',
          label: 'Lab Report',
          icon: Printer,
          disabled: !selectedOrder,
          onClick: () => selectedOrder && setReportTarget(selectedOrder),
        },
      ],
    },
    {
      id: 'views',
      title: 'Lab Sections',
      actions: [
        {
          id: 'tab-orders',
          label: 'Orders',
          icon: TestTube2,
          active: activeTab === 'orders',
          onClick: () => setActiveTab('orders'),
        },
        {
          id: 'tab-tests',
          label: 'Test Master',
          icon: Microscope,
          active: activeTab === 'tests',
          onClick: () => setActiveTab('tests'),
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
          onClick: () => void loadLabData(),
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
            Laboratory &amp; Diagnostic Pathology
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Test Master, Specimen Tracking, Result Entry &amp; Printable Lab Reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Laboratory views"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'orders'}
              onClick={() => setActiveTab('orders')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'orders'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Microscope className="w-3.5 h-3.5 shrink-0" />
              Lab Orders ({orders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tests'}
              onClick={() => setActiveTab('tests')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'tests'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              Test Master ({tests.length})
            </button>
          </div>

          {canPlaceOrders && (
            <button
              type="button"
              data-testid="new-lab-order-button"
              onClick={openCreateOrderModal}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <FilePlus2 className="w-4 h-4" />
              Order Lab Test
            </button>
          )}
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

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search lab orders or tests"
              placeholder={
                activeTab === 'orders'
                  ? 'Search order #, patient name, UHID, test...'
                  : 'Search test code, test name, category...'
              }
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          {activeTab === 'orders' && (
            <select
              aria-label="Filter lab orders by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | LabOrderStatus);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">All Statuses</option>
              {ALL_LAB_ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}
        </div>

        {activeTab === 'tests' && canManageLabTech && (
          <button
            type="button"
            data-testid="add-lab-test-button"
            onClick={openCreateTestModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400" />
            Add Lab Test
          </button>
        )}
      </div>

      {/* TAB 1: LAB ORDERS WORKBENCH */}
      {activeTab === 'orders' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading laboratory orders...</span>
            </div>
          ) : pagedOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Microscope className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No laboratory orders found.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add tests in Test Master first, then create a patient lab order to track specimen collection and reports.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">Order # / Date</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Patient</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Test &amp; Sample</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Fee (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Result</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Workflow Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedOrders.map((order) => {
                    const isSelected = selectedOrder?.id === order.id;
                    return (
                      <tr
                        key={order.id}
                        onClick={() => setSelectedOrder(order)}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#0B4A8B] dark:text-blue-400">
                            {order.orderNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatIsoDateToDDMMYYYY(order.orderIsoDate)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {order.patientName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {order.patientUhid}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {order.testCode} &middot; {order.testName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Specimen: {order.sampleType}
                            {order.doctorName ? ` · Ref: ${order.doctorName}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-end font-semibold tabular-nums whitespace-nowrap">
                          {formatINR(order.priceInr)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getOrderStatusClasses(
                              order.status,
                            )}`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {order.status === 'Completed' ? (
                            <div>
                              <span className="font-bold text-slate-900 dark:text-slate-100">
                                {order.resultValue} {order.unit}
                              </span>
                              <span
                                className={`ms-1.5 text-[10px] font-bold uppercase ${
                                  order.resultFlag === 'Critical' || order.resultFlag === 'Abnormal'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                ({order.resultFlag})
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>
                        <td
                          className="py-3 px-4 text-end whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {canManageLabTech && order.status === 'Ordered' && (
                              <button
                                type="button"
                                onClick={() => void handleMarkSampleCollected(order)}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                              >
                                <TestTube2 className="w-3 h-3" />
                                Collect Sample
                              </button>
                            )}
                            {canManageLabTech && (
                              <button
                                type="button"
                                onClick={() => openResultModal(order)}
                                className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 px-2 py-1 text-[11px] font-medium text-[#0B4A8B] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              >
                                <FileCheck2 className="w-3 h-3" />
                                {order.status === 'Completed' ? 'Edit Result' : 'Enter Result'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReportTarget(order)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <Printer className="w-3 h-3" />
                              Report
                            </button>
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={`Delete ${order.orderNumber}`}
                                onClick={() => void handleDeleteOrder(order)}
                                className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300"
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
              Showing {pagedOrders.length} of {filteredOrders.length} lab orders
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
                {page} / {totalOrderPages}
              </span>
              <button
                type="button"
                disabled={page >= totalOrderPages}
                onClick={() => setPage((p) => Math.min(totalOrderPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
              >
                {dict.common.next}
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TEST MASTER */}
      {activeTab === 'tests' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          {filteredTests.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FlaskConical className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No tests defined in Test Master yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create laboratory tests with specimen type, normal reference range, and price in INR.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">Code / Test Name</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Category</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Specimen</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Reference Range</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Price (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTests.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTest(t)}
                      className={`cursor-pointer transition ${
                        selectedTest?.id === t.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-[#0B4A8B] dark:text-blue-400">
                          {t.testCode}
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {t.name}
                        </div>
                      </td>
                      <td className="py-3 px-4">{t.category}</td>
                      <td className="py-3 px-4">{t.sampleType}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {t.normalRange ? `${t.normalRange} ${t.unit}`.trim() : '—'}
                      </td>
                      <td className="py-3 px-4 text-end font-semibold tabular-nums">
                        {formatINR(t.priceInr)}
                      </td>
                      <td
                        className="py-3 px-4 text-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canManageLabTech && (
                          <button
                            type="button"
                            onClick={() => openEditTestModal(t)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT LAB TEST MASTER MODAL */}
      {testModalOpen && canManageLabTech && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingTest ? 'Edit Lab Test' : 'Add Lab Test'}
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingTest ? `Edit ${editingTest.testCode}` : 'Add Laboratory Test'}
              </h2>
              <button
                type="button"
                aria-label="Close lab test dialog"
                onClick={() => setTestModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveTest(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="lt-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Test Code *
                  </label>
                  <input
                    id="lt-code"
                    type="text"
                    required
                    value={testForm.testCode}
                    onChange={(e) => setTestForm((s) => ({ ...s, testCode: e.target.value }))}
                    placeholder="e.g. CBC"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="lt-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Test Name *
                  </label>
                  <input
                    id="lt-name"
                    type="text"
                    required
                    value={testForm.name}
                    onChange={(e) => setTestForm((s) => ({ ...s, name: e.target.value }))}
                    placeholder="e.g. Complete Blood Count (Hemogram)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="lt-cat"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Department / Category *
                  </label>
                  <select
                    id="lt-cat"
                    value={testForm.category}
                    onChange={(e) => setTestForm((s) => ({ ...s, category: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_LAB_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="lt-sample"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Specimen / Sample Type *
                  </label>
                  <select
                    id="lt-sample"
                    value={testForm.sampleType}
                    onChange={(e) => setTestForm((s) => ({ ...s, sampleType: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_LAB_SAMPLE_TYPES.map((sType) => (
                      <option key={sType} value={sType}>
                        {sType}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="lt-range"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Normal Reference Range
                  </label>
                  <input
                    id="lt-range"
                    type="text"
                    value={testForm.normalRange}
                    onChange={(e) => setTestForm((s) => ({ ...s, normalRange: e.target.value }))}
                    placeholder="e.g. 13.0 - 17.0"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lt-unit"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Result Unit
                  </label>
                  <input
                    id="lt-unit"
                    type="text"
                    value={testForm.unit}
                    onChange={(e) => setTestForm((s) => ({ ...s, unit: e.target.value }))}
                    placeholder="e.g. g/dL or mg/dL"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="lt-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Test Price (INR ₹) *
                  </label>
                  <input
                    id="lt-price"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={testForm.priceInr}
                    onChange={(e) =>
                      setTestForm((s) => ({
                        ...s,
                        priceInr: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="lt-tat"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Turnaround Time (Hours)
                  </label>
                  <input
                    id="lt-tat"
                    type="number"
                    min={0}
                    max={720}
                    value={testForm.turnaroundHours}
                    onChange={(e) =>
                      setTestForm((s) => ({
                        ...s,
                        turnaroundHours: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTestModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingTest}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submittingTest ? dict.common.saving : dict.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NEW LAB ORDER MODAL */}
      {orderModalOpen && canPlaceOrders && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Order Laboratory Test"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Create Patient Lab Order
              </h2>
              <button
                type="button"
                aria-label="Close order lab test dialog"
                onClick={() => setOrderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitOrder(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="ord-patient"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Patient *
                </label>
                <select
                  id="ord-patient"
                  required
                  value={orderPatientId}
                  onChange={(e) => setOrderPatientId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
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
                  htmlFor="ord-test"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Laboratory Test *
                </label>
                <select
                  id="ord-test"
                  required
                  value={orderTestId}
                  onChange={(e) => setOrderTestId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="">Select test...</option>
                  {activeTests.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.testCode} &middot; {t.name} ({formatINR(t.priceInr)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ord-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Order Date ({formatIsoDateToDDMMYYYY(orderIsoDate)}) *
                  </label>
                  <input
                    id="ord-date"
                    type="date"
                    required
                    value={orderIsoDate}
                    onChange={(e) => setOrderIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="ord-doc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Referring Clinician
                  </label>
                  <input
                    id="ord-doc"
                    type="text"
                    value={orderDoctorName}
                    onChange={(e) => setOrderDoctorName(e.target.value)}
                    placeholder="Doctor name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ord-notes"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Clinical Instructions
                </label>
                <input
                  id="ord-notes"
                  type="text"
                  maxLength={500}
                  value={orderRemarks}
                  onChange={(e) => setOrderRemarks(e.target.value)}
                  placeholder="Fasting status or urgency instructions..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setOrderModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingOrder || !orderPatientId || !orderTestId}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                  {submittingOrder ? 'Creating...' : 'Create Lab Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ENTER RESULT MODAL */}
      {resultTarget && canManageLabTech && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Enter Lab Results for ${resultTarget.orderNumber}`}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Enter Result &middot; {resultTarget.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {resultTarget.patientName} ({resultTarget.patientUhid}) &middot;{' '}
                  {resultTarget.testName}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close result entry dialog"
                onClick={() => setResultTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitResult(e)} className="mt-4 space-y-4">
              {resultTarget.normalRange && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2 text-xs">
                  <strong>Reference Interval:</strong> {resultTarget.normalRange}{' '}
                  {resultTarget.unit}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="res-val"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Observed Value {resultTarget.unit ? `(${resultTarget.unit})` : ''} *
                  </label>
                  <input
                    id="res-val"
                    type="text"
                    required
                    maxLength={300}
                    value={resultValue}
                    onChange={(e) => setResultValue(e.target.value)}
                    placeholder="e.g. 14.2"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="res-flag"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Interpretation Flag
                  </label>
                  <select
                    id="res-flag"
                    value={resultFlag}
                    onChange={(e) => setResultFlag(e.target.value as LabResultFlag)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_LAB_RESULT_FLAGS.filter((f) => f !== 'Pending').map((flag) => (
                      <option key={flag} value={flag}>
                        {flag}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="res-verifier"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Verified By Technician / Pathologist
                </label>
                <input
                  id="res-verifier"
                  type="text"
                  maxLength={120}
                  value={verifiedByName}
                  onChange={(e) => setVerifiedByName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="res-remarks"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Diagnostic Remarks
                </label>
                <textarea
                  id="res-remarks"
                  rows={2}
                  maxLength={500}
                  value={resultRemarks}
                  onChange={(e) => setResultRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setResultTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingResult}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                  {submittingResult ? 'Completing...' : 'Verify & Complete Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE LABORATORY REPORT MODAL */}
      {reportTarget && (
        <div
          className="printable-document-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Printable Lab Report ${reportTarget.orderNumber}`}
        >
          <div className="printable-document-sheet w-full max-w-3xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden my-auto">
            <div className="print:hidden flex items-center justify-between px-6 py-3 bg-slate-100 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">
                Diagnostic Laboratory Report Preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save as PDF
                </button>
                <button
                  type="button"
                  aria-label="Close lab report preview"
                  onClick={() => setReportTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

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
                    <p className="text-xs font-semibold text-slate-700">
                      Department of Laboratory Medicine &amp; Pathology
                    </p>
                    <p className="text-xs text-slate-600">
                      {branding.address} {branding.phone ? `· ${branding.phone}` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-end text-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Laboratory Report
                  </div>
                  <div className="font-mono font-bold text-sm mt-0.5">
                    {reportTarget.orderNumber}
                  </div>
                  <div>Ordered: {formatIsoDateToDDMMYYYY(reportTarget.orderIsoDate)}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Patient Name</span>
                  <strong className="text-slate-900">{reportTarget.patientName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">UHID</span>
                  <strong className="font-mono text-slate-900">{reportTarget.patientUhid}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Age / Gender</span>
                  <strong className="text-slate-900">
                    {reportTarget.patientAge}Y / {reportTarget.patientGender}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Sample / Ref. Doctor</span>
                  <strong className="text-slate-900">
                    {reportTarget.sampleType}
                    {reportTarget.doctorName ? ` · ${reportTarget.doctorName}` : ''}
                  </strong>
                </div>
              </div>

              <table className="w-full text-xs border border-slate-200 border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="py-2.5 px-3 text-start border-b border-slate-200">Investigation</th>
                    <th className="py-2.5 px-3 text-start border-b border-slate-200">Observed Result</th>
                    <th className="py-2.5 px-3 text-start border-b border-slate-200">Unit</th>
                    <th className="py-2.5 px-3 text-start border-b border-slate-200">Reference Interval</th>
                    <th className="py-2.5 px-3 text-start border-b border-slate-200">Flag</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-3 px-3 font-semibold">
                      {reportTarget.testCode} &mdash; {reportTarget.testName}
                    </td>
                    <td className="py-3 px-3 font-bold text-sm">
                      {reportTarget.resultValue || 'Pending'}
                    </td>
                    <td className="py-3 px-3">{reportTarget.unit || '—'}</td>
                    <td className="py-3 px-3">{reportTarget.normalRange || '—'}</td>
                    <td className="py-3 px-3 font-bold">{reportTarget.resultFlag}</td>
                  </tr>
                </tbody>
              </table>

              {reportTarget.remarks && (
                <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <strong>Diagnostic Notes:</strong> {reportTarget.remarks}
                </div>
              )}

              <div className="flex flex-wrap justify-between items-end pt-6 border-t border-slate-200 text-xs text-slate-600">
                <div className="space-y-0.5 tabular-nums">
                  <div>
                    Sample Collected:{' '}
                    {reportTarget.sampleCollectedIsoDate
                      ? formatIsoDateToDDMMYYYY(reportTarget.sampleCollectedIsoDate)
                      : 'Pending'}
                  </div>
                  <div>
                    Report Completed:{' '}
                    {reportTarget.completedIsoDate
                      ? formatIsoDateToDDMMYYYY(reportTarget.completedIsoDate)
                      : 'Pending'}
                  </div>
                </div>
                <div className="text-end">
                  <div className="font-bold text-slate-900">
                    {reportTarget.verifiedByName || 'Laboratory Technician'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Authorized Signatory &middot; {branding.hospitalName}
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
