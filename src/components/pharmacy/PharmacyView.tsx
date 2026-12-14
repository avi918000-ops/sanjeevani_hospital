import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FilePlus2,
  Loader2,
  Pill,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_PAYMENT_MODES,
  type MedicineRecord,
  type PatientRecord,
  type PaymentMode,
  type PharmacySaleRecord,
} from '../../types/hospital';
import { fetchPatients } from '../../utils/patientsService';
import {
  getMedicineAlerts,
  validateMedicinePayload,
} from '../../utils/phase3Helpers';
import {
  createMedicine,
  deleteMedicineRecord,
  dispenseMedicinesToPatient,
  fetchMedicines,
  fetchPharmacySales,
  InsufficientStockError,
  toggleMedicineActive,
  updateMedicine,
  type DispenseCartEntry,
  type MedicineInput,
} from '../../utils/pharmacyService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type PharmacyTab = 'catalog' | 'sales';

const EMPTY_MED_FORM: MedicineInput = {
  name: '',
  genericName: '',
  batchNumber: '',
  expiryIsoDate: '',
  stockQty: 50,
  reorderLevel: 15,
  unitPriceInr: 25,
  manufacturer: '',
};

export const PharmacyView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<PharmacyTab>('catalog');
  const [medicines, setMedicines] = useState<MedicineRecord[]>([]);
  const [sales, setSales] = useState<PharmacySaleRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [alertFilter, setAlertFilter] = useState<
    'ALL' | 'LOW_STOCK' | 'NEAR_EXPIRY' | 'INACTIVE'
  >('ALL');
  const [selectedMedicine, setSelectedMedicine] = useState<MedicineRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Add / Edit Medicine Modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMed, setEditingMed] = useState<MedicineRecord | null>(null);
  const [medForm, setMedForm] = useState<MedicineInput>(EMPTY_MED_FORM);
  const [submittingMed, setSubmittingMed] = useState(false);

  // Dispense / Sell Medicine Modal
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [sellPatientId, setSellPatientId] = useState('');
  const [sellIsoDate, setSellIsoDate] = useState(todayIso);
  const [sellMode, setSellMode] = useState<PaymentMode>('Cash');
  const [sellNotes, setSellNotes] = useState('');
  const [cart, setCart] = useState<DispenseCartEntry[]>([]);
  const [pickMedicineId, setPickMedicineId] = useState('');
  const [pickQty, setPickQty] = useState(1);
  const [sellError, setSellError] = useState<string | null>(null);
  const [submittingSell, setSubmittingSell] = useState(false);

  // Receipt Print Modal
  const [receiptTarget, setReceiptTarget] = useState<PharmacySaleRecord | null>(null);

  const isAdmin = profile?.role === 'Admin';
  const canManagePharmacy =
    profile?.role === 'Admin' || profile?.role === 'Pharmacist';

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadPharmacyData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [medList, patList, salesList] = await Promise.all([
        fetchMedicines(300),
        fetchPatients(300),
        canManagePharmacy ? fetchPharmacySales(200) : Promise.resolve([]),
      ]);
      setMedicines(medList);
      setPatients(patList);
      setSales(salesList);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load pharmacy records from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, [canManagePharmacy]);

  useEffect(() => {
    void loadPharmacyData();
  }, [loadPharmacyData]);

  const alertCounts = useMemo(() => {
    let lowStock = 0;
    let outOfStock = 0;
    let nearExpiry = 0;
    let expired = 0;
    for (const m of medicines) {
      if (!m.active) continue;
      const al = getMedicineAlerts(m, todayIso, 60);
      if (al.isOutOfStock) outOfStock++;
      else if (al.isLowStock) lowStock++;
      if (al.isExpired) expired++;
      else if (al.isNearExpiry) nearExpiry++;
    }
    return { lowStock, outOfStock, nearExpiry, expired };
  }, [medicines, todayIso]);

  const filteredMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return medicines.filter((m) => {
      const al = getMedicineAlerts(m, todayIso, 60);
      if (alertFilter === 'LOW_STOCK' && !(m.active && (al.isLowStock || al.isOutOfStock))) {
        return false;
      }
      if (alertFilter === 'NEAR_EXPIRY' && !(m.active && (al.isNearExpiry || al.isExpired))) {
        return false;
      }
      if (alertFilter === 'INACTIVE' && m.active) {
        return false;
      }
      if (alertFilter === 'ALL' && !m.active) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericName.toLowerCase().includes(q) ||
        m.batchNumber.toLowerCase().includes(q) ||
        (m.manufacturer || '').toLowerCase().includes(q)
      );
    });
  }, [alertFilter, medicines, searchQuery, todayIso]);

  const totalPages = Math.max(1, Math.ceil(filteredMedicines.length / pageSize));
  const pagedMedicines = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredMedicines.slice(start, start + pageSize);
  }, [filteredMedicines, page, totalPages]);

  const activePatients = useMemo(
    () =>
      patients
        .filter((p) => p.active)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [patients],
  );

  const dispensableMedicines = useMemo(
    () =>
      medicines.filter(
        (m) => m.active && m.stockQty > 0 && m.expiryIsoDate >= todayIso,
      ),
    [medicines, todayIso],
  );

  const cartSummary = useMemo(() => {
    let totalInr = 0;
    const detailed = cart
      .map((entry) => {
        const med = medicines.find((m) => m.id === entry.medicineId);
        if (!med) return null;
        const lineTotal = Math.round(entry.quantity * med.unitPriceInr * 100) / 100;
        totalInr += lineTotal;
        return { ...entry, med, lineTotal };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    return { detailed, totalInr: Math.round(totalInr * 100) / 100 };
  }, [cart, medicines]);

  const openCreateMedicineModal = () => {
    setError(null);
    setSuccess(null);
    setEditingMed(null);
    setMedForm({ ...EMPTY_MED_FORM });
    setMedModalOpen(true);
  };

  const openEditMedicineModal = (med: MedicineRecord) => {
    setError(null);
    setSuccess(null);
    setEditingMed(med);
    setMedForm({
      name: med.name,
      genericName: med.genericName || '',
      batchNumber: med.batchNumber,
      expiryIsoDate: med.expiryIsoDate,
      stockQty: med.stockQty,
      reorderLevel: med.reorderLevel,
      unitPriceInr: med.unitPriceInr,
      manufacturer: med.manufacturer || '',
    });
    setMedModalOpen(true);
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canManagePharmacy) return;
    setError(null);
    setSuccess(null);

    const validationErr = validateMedicinePayload(medForm);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmittingMed(true);
    try {
      if (editingMed) {
        await updateMedicine(editingMed, medForm, actor);
        setSuccess(`Updated ${medForm.name.trim()} (Batch ${medForm.batchNumber.trim()}).`);
      } else {
        const created = await createMedicine(medForm, actor);
        setSelectedMedicine(created);
        setSuccess(`Added medicine ${created.name} (Batch ${created.batchNumber}).`);
      }
      setMedModalOpen(false);
      await loadPharmacyData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save medicine record.'));
    } finally {
      setSubmittingMed(false);
    }
  };

  const handleToggleActive = async (med: MedicineRecord) => {
    if (!actor || !canManagePharmacy) return;
    setError(null);
    setSuccess(null);
    const nextActive = !med.active;
    try {
      await toggleMedicineActive(med, nextActive, actor);
      setSuccess(`${med.name} ${nextActive ? 'reactivated' : 'deactivated'}.`);
      await loadPharmacyData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update medicine status.'));
    }
  };

  const handleDeleteMedicine = async (med: MedicineRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteMedicineRecord(med, actor);
      if (selectedMedicine?.id === med.id) setSelectedMedicine(null);
      setSuccess(`Deleted medicine ${med.name} (Batch ${med.batchNumber}).`);
      await loadPharmacyData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete medicine.'));
    }
  };

  const openSellModal = (preselectMed?: MedicineRecord) => {
    setError(null);
    setSuccess(null);
    setSellError(null);
    setSellPatientId(activePatients[0]?.id ?? '');
    setSellIsoDate(todayIso);
    setSellMode('Cash');
    setSellNotes('');
    if (preselectMed && preselectMed.stockQty > 0 && preselectMed.expiryIsoDate >= todayIso) {
      setCart([{ medicineId: preselectMed.id, quantity: 1 }]);
      setPickMedicineId(preselectMed.id);
    } else {
      setCart([]);
      setPickMedicineId(dispensableMedicines[0]?.id ?? '');
    }
    setPickQty(1);
    setSellModalOpen(true);
  };

  const handleAddToCart = () => {
    if (!pickMedicineId || pickQty <= 0) return;
    const med = medicines.find((m) => m.id === pickMedicineId);
    if (!med) return;
    setSellError(null);

    setCart((prev) => {
      const existing = prev.find((c) => c.medicineId === pickMedicineId);
      const nextQty = (existing?.quantity ?? 0) + Math.floor(pickQty);
      if (nextQty > med.stockQty) {
        setSellError(`Only ${med.stockQty} units available in batch ${med.batchNumber}.`);
        return prev;
      }
      if (existing) {
        return prev.map((c) =>
          c.medicineId === pickMedicineId ? { ...c, quantity: nextQty } : c,
        );
      }
      return [...prev, { medicineId: pickMedicineId, quantity: Math.floor(pickQty) }];
    });
  };

  const handleSubmitDispense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canManagePharmacy) return;
    setSellError(null);
    setError(null);
    setSuccess(null);

    const patient = patients.find((p) => p.id === sellPatientId);
    if (!patient) {
      setSellError('Please select an active patient.');
      return;
    }
    if (cart.length === 0) {
      setSellError('Add at least one medicine to dispense.');
      return;
    }

    setSubmittingSell(true);
    try {
      const sale = await dispenseMedicinesToPatient(
        {
          patient,
          saleIsoDate: sellIsoDate,
          cart,
          paymentMode: sellMode,
          notes: sellNotes,
        },
        actor,
      );
      setSellModalOpen(false);
      setReceiptTarget(sale);
      setSuccess(
        `Dispensed ${sale.saleNumber} to ${sale.patientName} (${formatINR(sale.totalAmountInr)}) — medicine stock automatically deducted.`,
      );
      await loadPharmacyData();
    } catch (err) {
      if (err instanceof InsufficientStockError) {
        setSellError(err.message);
      } else {
        setSellError(
          formatReadableFirestoreError(err, 'Failed to dispense medicine.'),
        );
      }
    } finally {
      setSubmittingSell(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Medicine Name', 'Generic Name', 'Batch', 'Expiry Date', 'Stock Qty', 'Reorder Level', 'Price (INR)', 'Manufacturer', 'Status'],
      ...filteredMedicines.map((m) => [
        m.name,
        m.genericName || '',
        m.batchNumber,
        formatIsoDateToDDMMYYYY(m.expiryIsoDate),
        String(m.stockQty),
        String(m.reorderLevel),
        String(m.unitPriceInr),
        m.manufacturer || '',
        m.active ? 'Active' : 'Inactive',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pharmacy-stock-${todayIso}.csv`;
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
          id: 'new-med',
          label: 'Add Medicine',
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin', 'Pharmacist'],
          onClick: openCreateMedicineModal,
        },
        {
          id: 'sell-med',
          label: 'Dispense',
          icon: ShoppingCart,
          allowedRoles: ['Admin', 'Pharmacist'],
          onClick: () => openSellModal(selectedMedicine ?? undefined),
        },
        {
          id: 'edit-med',
          label: dict.ribbon.edit,
          icon: Edit3,
          allowedRoles: ['Admin', 'Pharmacist'],
          disabled: !selectedMedicine,
          onClick: () => selectedMedicine && openEditMedicineModal(selectedMedicine),
        },
        {
          id: 'toggle-med',
          label: selectedMedicine?.active === false ? 'Activate' : 'Deactivate',
          icon: selectedMedicine?.active === false ? UserCheck : UserX,
          allowedRoles: ['Admin', 'Pharmacist'],
          disabled: !selectedMedicine,
          onClick: () => selectedMedicine && void handleToggleActive(selectedMedicine),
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
          onClick: () => void loadPharmacyData(),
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
            Pharmacy Master &amp; Patient Dispensing
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Batch Tracking, Auto-Deducted Sales, Low-Stock &amp; 60-Day Expiry Alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Pharmacy views"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'catalog'}
              onClick={() => setActiveTab('catalog')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'catalog'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Pill className="w-3.5 h-3.5 shrink-0" />
              Medicine Master ({medicines.length})
            </button>
            {canManagePharmacy && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'sales'}
                onClick={() => setActiveTab('sales')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                  activeTab === 'sales'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                Dispensing History ({sales.length})
              </button>
            )}
          </div>

          {canManagePharmacy && (
            <button
              type="button"
              data-testid="dispense-medicine-button"
              onClick={() => openSellModal(selectedMedicine ?? undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <ShoppingCart className="w-4 h-4" />
              Sell to Patient
            </button>
          )}
        </div>
      </div>

      {/* Low Stock & Near Expiry Alert Strip */}
      {(alertCounts.lowStock > 0 ||
        alertCounts.outOfStock > 0 ||
        alertCounts.nearExpiry > 0 ||
        alertCounts.expired > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Pharmacy Stock Alerts:</strong>{' '}
              {alertCounts.outOfStock} out-of-stock, {alertCounts.lowStock} low-stock,{' '}
              {alertCounts.nearExpiry} expiring within 60 days, {alertCounts.expired} expired.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('catalog');
                setAlertFilter('LOW_STOCK');
                setPage(1);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-semibold whitespace-nowrap"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              View Low Stock
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('catalog');
                setAlertFilter('NEAR_EXPIRY');
                setPage(1);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-semibold whitespace-nowrap"
            >
              <Clock className="w-3 h-3 shrink-0" />
              View Near Expiry
            </button>
          </div>
        </div>
      )}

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

      {/* TAB 1: MEDICINE MASTER */}
      {activeTab === 'catalog' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search medicines by name, generic, batch, or manufacturer"
                  placeholder="Search medicine name, batch #, generic..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    { id: 'ALL', label: 'Active' },
                    { id: 'LOW_STOCK', label: 'Low Stock' },
                    { id: 'NEAR_EXPIRY', label: 'Near Expiry' },
                    { id: 'INACTIVE', label: 'Inactive' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setAlertFilter(tab.id);
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition whitespace-nowrap ${
                      alertFilter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.id === 'ALL' ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                    ) : tab.id === 'LOW_STOCK' ? (
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                    ) : tab.id === 'NEAR_EXPIRY' ? (
                      <Clock className="w-3 h-3 shrink-0" />
                    ) : (
                      <UserX className="w-3 h-3 shrink-0" />
                    )}
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {canManagePharmacy && (
              <button
                type="button"
                onClick={openCreateMedicineModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400" />
                Add Medicine
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading medicine inventory...</span>
              </div>
            ) : pagedMedicines.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Pill className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No medicines match this filter.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add medicines with batch number, expiry date, stock quantity, and unit price in INR.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-4 font-semibold text-start">Medicine</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Batch #</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Expiry Date</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Stock / Min</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Price (INR)</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Alerts</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedMedicines.map((med) => {
                      const al = getMedicineAlerts(med, todayIso, 60);
                      const isSelected = selectedMedicine?.id === med.id;
                      return (
                        <tr
                          key={med.id}
                          onClick={() => setSelectedMedicine(med)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {med.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {med.genericName || med.manufacturer || 'Formulary item'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {med.batchNumber}
                          </td>
                          <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                            {formatIsoDateToDDMMYYYY(med.expiryIsoDate)}
                          </td>
                          <td className="py-3 px-4 text-end tabular-nums whitespace-nowrap">
                            <span
                              className={`font-bold ${
                                al.isOutOfStock
                                  ? 'text-red-600 dark:text-red-400'
                                  : al.isLowStock
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {med.stockQty}
                            </span>
                            <span className="text-slate-400"> / {med.reorderLevel}</span>
                          </td>
                          <td className="py-3 px-4 text-end font-semibold tabular-nums whitespace-nowrap">
                            {formatINR(med.unitPriceInr)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1">
                              {al.isOutOfStock && (
                                <span className="rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                                  Out of Stock
                                </span>
                              )}
                              {al.isLowStock && (
                                <span className="rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                  Low Stock
                                </span>
                              )}
                              {al.isExpired && (
                                <span className="rounded border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                                  Expired
                                </span>
                              )}
                              {al.isNearExpiry && (
                                <span className="rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                  Exp in {al.daysToExpiry}d
                                </span>
                              )}
                              {!al.isOutOfStock &&
                                !al.isLowStock &&
                                !al.isExpired &&
                                !al.isNearExpiry && (
                                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                                    Healthy
                                  </span>
                                )}
                            </div>
                          </td>
                          <td
                            className="py-3 px-4 text-end whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {canManagePharmacy && med.active && med.stockQty > 0 && !al.isExpired && (
                                <button
                                  type="button"
                                  onClick={() => openSellModal(med)}
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 px-2 py-1 text-[11px] font-medium text-[#0B4A8B] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                >
                                  <ShoppingCart className="w-3 h-3" />
                                  Sell
                                </button>
                              )}
                              {canManagePharmacy && (
                                <button
                                  type="button"
                                  onClick={() => openEditMedicineModal(med)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  Edit
                                </button>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${med.name}`}
                                  onClick={() => void handleDeleteMedicine(med)}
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
                Showing {pagedMedicines.length} of {filteredMedicines.length} medicines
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

      {/* TAB 2: DISPENSING SALES LEDGER */}
      {activeTab === 'sales' && canManagePharmacy && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          {sales.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No medicine sales recorded yet. Use &ldquo;Sell to Patient&rdquo; to dispense medicines and deduct stock automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">Sale # / Date</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Patient</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Dispensed Medicines</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Mode</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Total (INR)</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#0B4A8B] dark:text-blue-400">
                          {s.saleNumber}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatIsoDateToDDMMYYYY(s.saleIsoDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {s.patientName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {s.patientUhid}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {s.items
                          .map((i) => `${i.medicineName} ×${i.quantity}`)
                          .join(', ')}
                      </td>
                      <td className="py-3 px-4">{s.paymentMode}</td>
                      <td className="py-3 px-4 text-end font-bold tabular-nums">
                        {formatINR(s.totalAmountInr)}
                      </td>
                      <td className="py-3 px-4 text-end">
                        <button
                          type="button"
                          onClick={() => setReceiptTarget(s)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium"
                        >
                          <Printer className="w-3 h-3" />
                          Print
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

      {/* ADD / EDIT MEDICINE MODAL */}
      {medModalOpen && canManagePharmacy && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingMed ? 'Edit Medicine' : 'Add Medicine'}
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingMed ? `Edit ${editingMed.name}` : 'Add Medicine to Formulary'}
              </h2>
              <button
                type="button"
                aria-label="Close medicine dialog"
                onClick={() => setMedModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveMedicine(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="med-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Medicine Name *
                  </label>
                  <input
                    id="med-name"
                    type="text"
                    required
                    value={medForm.name}
                    onChange={(e) => setMedForm((s) => ({ ...s, name: e.target.value }))}
                    placeholder="e.g. Amoxicillin 500mg Cap"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-generic"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Generic Composition
                  </label>
                  <input
                    id="med-generic"
                    type="text"
                    value={medForm.genericName}
                    onChange={(e) => setMedForm((s) => ({ ...s, genericName: e.target.value }))}
                    placeholder="e.g. Amoxicillin Trihydrate"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="med-batch"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Batch Number *
                  </label>
                  <input
                    id="med-batch"
                    type="text"
                    required
                    value={medForm.batchNumber}
                    onChange={(e) => setMedForm((s) => ({ ...s, batchNumber: e.target.value }))}
                    placeholder="e.g. B-2026-88A"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-expiry"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Expiry Date *
                  </label>
                  <input
                    id="med-expiry"
                    type="date"
                    required
                    value={medForm.expiryIsoDate}
                    onChange={(e) => setMedForm((s) => ({ ...s, expiryIsoDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="med-stock"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Stock Qty *
                  </label>
                  <input
                    id="med-stock"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={medForm.stockQty}
                    onChange={(e) =>
                      setMedForm((s) => ({ ...s, stockQty: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-reorder"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Low-Stock Alert At *
                  </label>
                  <input
                    id="med-reorder"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={medForm.reorderLevel}
                    onChange={(e) =>
                      setMedForm((s) => ({
                        ...s,
                        reorderLevel: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="med-price"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Unit Price (INR ₹) *
                  </label>
                  <input
                    id="med-price"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={medForm.unitPriceInr}
                    onChange={(e) =>
                      setMedForm((s) => ({
                        ...s,
                        unitPriceInr: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="med-mfg"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Manufacturer
                </label>
                <input
                  id="med-mfg"
                  type="text"
                  value={medForm.manufacturer}
                  onChange={(e) => setMedForm((s) => ({ ...s, manufacturer: e.target.value }))}
                  placeholder="Optional pharmaceutical manufacturer"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMedModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingMed}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submittingMed ? dict.common.saving : dict.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DISPENSE / SELL MEDICINE MODAL */}
      {sellModalOpen && canManagePharmacy && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Dispense Medicine to Patient"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Sell / Dispense Medicine to Patient
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Atomically deducts medicine stock from batch inventory and records financial sale in audit log.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dispense dialog"
                onClick={() => setSellModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sellError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{sellError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitDispense(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="sell-patient"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Patient *
                  </label>
                  <select
                    id="sell-patient"
                    required
                    value={sellPatientId}
                    onChange={(e) => setSellPatientId(e.target.value)}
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
                    htmlFor="sell-mode"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Payment Mode
                  </label>
                  <select
                    id="sell-mode"
                    value={sellMode}
                    onChange={(e) => setSellMode(e.target.value as PaymentMode)}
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

              {/* Add Medicine Picker */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-3">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Add Medicine to Cart
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select medicine to dispense"
                    value={pickMedicineId}
                    onChange={(e) => setPickMedicineId(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  >
                    <option value="">Select available medicine batch...</option>
                    {dispensableMedicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (Batch {m.batchNumber} · Avail: {m.stockQty} · {formatINR(m.unitPriceInr)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    aria-label="Dispense quantity"
                    value={pickQty}
                    onChange={(e) => setPickQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!pickMedicineId}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B4A8B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>

                {cartSummary.detailed.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {cartSummary.detailed.map((item) => (
                      <div
                        key={item.medicineId}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold">{item.med.name}</span>{' '}
                          <span className="text-slate-500">
                            (Batch {item.med.batchNumber}) &times; {item.quantity}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums">
                          <span className="font-semibold">{formatINR(item.lineTotal)}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.med.name}`}
                            onClick={() =>
                              setCart((prev) =>
                                prev.filter((c) => c.medicineId !== item.medicineId),
                              )
                            }
                            className="text-red-600 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    <div className="flex items-center justify-between px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800/50">
                      <span>Total Dispensing Amount</span>
                      <span className="text-[#0B4A8B] dark:text-blue-400 tabular-nums">
                        {formatINR(cartSummary.totalInr)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="sell-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Dispense Date ({formatIsoDateToDDMMYYYY(sellIsoDate)})
                  </label>
                  <input
                    id="sell-date"
                    type="date"
                    required
                    value={sellIsoDate}
                    onChange={(e) => setSellIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sell-notes"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Prescription / Notes
                  </label>
                  <input
                    id="sell-notes"
                    type="text"
                    maxLength={400}
                    value={sellNotes}
                    onChange={(e) => setSellNotes(e.target.value)}
                    placeholder="Prescription ref or dosage instructions..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSellModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingSell || !sellPatientId || cart.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  {submittingSell ? 'Dispensing...' : 'Confirm & Deduct Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINTABLE PHARMACY RECEIPT MODAL */}
      {receiptTarget && (
        <div
          className="printable-document-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Pharmacy Receipt ${receiptTarget.saleNumber}`}
        >
          <div className="printable-document-sheet w-full max-w-xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden">
            <div className="print:hidden flex items-center justify-between px-5 py-3 bg-slate-100 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Pharmacy Dispensing Receipt</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save as PDF
                </button>
                <button
                  type="button"
                  aria-label="Close receipt preview"
                  onClick={() => setReceiptTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <div className="border-b border-slate-300 pb-3 flex items-start justify-between">
                <div>
                  <h2 className="text-base font-extrabold text-[#0B4A8B]">
                    {branding.hospitalName}
                  </h2>
                  <p className="text-xs text-slate-600">Pharmacy &amp; Dispensary Receipt</p>
                </div>
                <div className="text-end text-xs">
                  <div className="font-mono font-bold">{receiptTarget.saleNumber}</div>
                  <div>{formatIsoDateToDDMMYYYY(receiptTarget.saleIsoDate)}</div>
                </div>
              </div>

              <div className="text-xs flex justify-between bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <strong>Patient:</strong> {receiptTarget.patientName} ({receiptTarget.patientUhid})
                </div>
                <div>
                  <strong>Mode:</strong> {receiptTarget.paymentMode}
                </div>
              </div>

              <table className="w-full text-xs border border-slate-200 border-collapse">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="py-1.5 px-2.5 text-start border-b border-slate-200">Medicine</th>
                    <th className="py-1.5 px-2.5 text-start border-b border-slate-200">Batch</th>
                    <th className="py-1.5 px-2.5 text-end border-b border-slate-200">Qty</th>
                    <th className="py-1.5 px-2.5 text-end border-b border-slate-200">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 tabular-nums">
                  {receiptTarget.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 px-2.5">{item.medicineName}</td>
                      <td className="py-1.5 px-2.5 font-mono">{item.batchNumber}</td>
                      <td className="py-1.5 px-2.5 text-end">{item.quantity}</td>
                      <td className="py-1.5 px-2.5 text-end font-semibold">
                        {formatINR(item.lineTotalInr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between items-center text-sm font-bold pt-2 border-t border-slate-300 tabular-nums">
                <span>Total Collected ({receiptTarget.paymentMode})</span>
                <span>{formatINR(receiptTarget.totalAmountInr)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
