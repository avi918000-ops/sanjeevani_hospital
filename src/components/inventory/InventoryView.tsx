import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FilePlus2,
  History,
  Loader2,
  Package,
  Printer,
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
  ALL_INVENTORY_CATEGORIES,
  ALL_INVENTORY_UNITS,
  type InventoryCategory,
  type InventoryItemRecord,
  type InventoryTransactionRecord,
  type InventoryTxnType,
} from '../../types/hospital';
import {
  createInventoryItem,
  deleteInventoryItemRecord,
  fetchInventoryItems,
  fetchInventoryTransactions,
  InsufficientInventoryError,
  recordInventoryMovement,
  updateInventoryItem,
  type InventoryItemInput,
} from '../../utils/inventoryService';
import {
  formatDateDDMMYYYY,
  formatINR,
  getTodayIsoDate,
} from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { validateInventoryItemPayload } from '../../utils/phase3Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type InventoryTab = 'items' | 'ledger';

const EMPTY_ITEM_FORM: InventoryItemInput = {
  name: '',
  category: 'Consumables',
  unit: 'Box',
  stockQty: 20,
  reorderLevel: 5,
  unitCostInr: 250,
  location: 'Central Store',
  supplierName: '',
};

export const InventoryView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<InventoryTab>('items');
  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | InventoryCategory>('ALL');
  const [reorderOnly, setReorderOnly] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItemRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Add/Edit Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [itemForm, setItemForm] = useState<InventoryItemInput>(EMPTY_ITEM_FORM);
  const [submittingItem, setSubmittingItem] = useState(false);

  // Stock In / Stock Out Modal
  const [txnTarget, setTxnTarget] = useState<InventoryItemRecord | null>(null);
  const [txnType, setTxnType] = useState<InventoryTxnType>('STOCK_IN');
  const [txnQty, setTxnQty] = useState(1);
  const [txnIsoDate, setTxnIsoDate] = useState(todayIso);
  const [txnReference, setTxnReference] = useState('');
  const [txnError, setTxnError] = useState<string | null>(null);
  const [submittingTxn, setSubmittingTxn] = useState(false);

  const isAdmin = profile?.role === 'Admin';
  const canManageInventory =
    profile?.role === 'Admin' ||
    profile?.role === 'Pharmacist' ||
    profile?.role === 'Lab Technician';

  const actor = useMemo(
    () =>
      profile
        ? { uid: profile.uid, username: profile.username, role: profile.role }
        : null,
    [profile],
  );

  const loadInventoryData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [itemList, txnList] = await Promise.all([
        fetchInventoryItems(300),
        fetchInventoryTransactions(200),
      ]);
      setItems(itemList);
      setTransactions(txnList);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Unable to load inventory data from Firestore.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventoryData();
  }, [loadInventoryData]);

  const reorderCount = useMemo(
    () => items.filter((i) => i.active && i.stockQty <= i.reorderLevel).length,
    [items],
  );

  const totalInventoryValueInr = useMemo(
    () =>
      items
        .filter((i) => i.active)
        .reduce((acc, i) => acc + i.stockQty * i.unitCostInr, 0),
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((i) => {
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      if (reorderOnly && i.stockQty > i.reorderLevel) return false;
      if (!q) return true;
      return (
        i.itemCode.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        (i.location || '').toLowerCase().includes(q) ||
        (i.supplierName || '').toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, items, reorderOnly, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const pagedItems = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, page, totalPages]);

  const openCreateModal = () => {
    setError(null);
    setSuccess(null);
    setEditingItem(null);
    setItemForm({ ...EMPTY_ITEM_FORM });
    setItemModalOpen(true);
  };

  const openEditModal = (item: InventoryItemRecord) => {
    setError(null);
    setSuccess(null);
    setEditingItem(item);
    setItemForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      stockQty: item.stockQty,
      reorderLevel: item.reorderLevel,
      unitCostInr: item.unitCostInr,
      location: item.location || '',
      supplierName: item.supplierName || '',
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !canManageInventory) return;
    setError(null);
    setSuccess(null);

    const validationErr = validateInventoryItemPayload(itemForm);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmittingItem(true);
    try {
      if (editingItem) {
        await updateInventoryItem(editingItem, itemForm, actor);
        setSuccess(`Updated inventory item ${editingItem.itemCode} (${itemForm.name.trim()}).`);
      } else {
        const created = await createInventoryItem(itemForm, actor);
        setSelectedItem(created);
        setSuccess(`Added ${created.name} (${created.itemCode}) to hospital inventory.`);
      }
      setItemModalOpen(false);
      await loadInventoryData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save inventory item.'));
    } finally {
      setSubmittingItem(false);
    }
  };

  const openMovementModal = (item: InventoryItemRecord, mode: InventoryTxnType) => {
    setError(null);
    setSuccess(null);
    setTxnError(null);
    setTxnTarget(item);
    setTxnType(mode);
    setTxnQty(1);
    setTxnIsoDate(todayIso);
    setTxnReference('');
  };

  const handleSubmitMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !txnTarget || !canManageInventory) return;
    setTxnError(null);
    setError(null);
    setSuccess(null);
    setSubmittingTxn(true);
    try {
      await recordInventoryMovement(
        {
          item: txnTarget,
          type: txnType,
          quantity: txnQty,
          txnIsoDate,
          reference: txnReference,
        },
        actor,
      );
      setSuccess(
        `${txnType === 'STOCK_IN' ? 'Stock In' : 'Stock Out'} recorded for ${txnTarget.name} (${txnQty} ${txnTarget.unit}).`,
      );
      setTxnTarget(null);
      await loadInventoryData();
    } catch (err) {
      if (err instanceof InsufficientInventoryError) {
        setTxnError(err.message);
      } else {
        setTxnError(
          formatReadableFirestoreError(err, 'Failed to record stock movement.'),
        );
      }
    } finally {
      setSubmittingTxn(false);
    }
  };

  const handleDeleteItem = async (item: InventoryItemRecord) => {
    if (!actor || !isAdmin) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteInventoryItemRecord(item, actor);
      if (selectedItem?.id === item.id) setSelectedItem(null);
      setSuccess(`Deleted inventory item ${item.itemCode} (${item.name}).`);
      await loadInventoryData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete inventory item.'));
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Item Code', 'Item Name', 'Category', 'Unit', 'Stock Qty', 'Reorder Level', 'Unit Cost (INR)', 'Location', 'Supplier'],
      ...filteredItems.map((i) => [
        i.itemCode,
        i.name,
        i.category,
        i.unit,
        String(i.stockQty),
        String(i.reorderLevel),
        String(i.unitCostInr),
        i.location || '',
        i.supplierName || '',
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hospital-inventory-${todayIso}.csv`;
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
          id: 'new-item',
          label: 'Add Item',
          icon: FilePlus2,
          tone: 'primary',
          allowedRoles: ['Admin', 'Pharmacist', 'Lab Technician'],
          onClick: openCreateModal,
        },
        {
          id: 'stock-in',
          label: 'Stock In',
          icon: ArrowDownLeft,
          allowedRoles: ['Admin', 'Pharmacist', 'Lab Technician'],
          disabled: !selectedItem,
          onClick: () => selectedItem && openMovementModal(selectedItem, 'STOCK_IN'),
        },
        {
          id: 'stock-out',
          label: 'Stock Out',
          icon: ArrowUpRight,
          allowedRoles: ['Admin', 'Pharmacist', 'Lab Technician'],
          disabled: !selectedItem,
          onClick: () => selectedItem && openMovementModal(selectedItem, 'STOCK_OUT'),
        },
        {
          id: 'edit-item',
          label: dict.ribbon.edit,
          icon: Edit3,
          allowedRoles: ['Admin', 'Pharmacist', 'Lab Technician'],
          disabled: !selectedItem,
          onClick: () => selectedItem && openEditModal(selectedItem),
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
          onClick: () => void loadInventoryData(),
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
            Hospital Inventory &amp; General Stores
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Consumables, Medical Equipment, Stock In/Out &amp; Reorder Levels
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Inventory sections"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'items'}
              onClick={() => setActiveTab('items')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'items'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Package className="w-3.5 h-3.5 shrink-0" />
              Stock Items ({items.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ledger'}
              onClick={() => setActiveTab('ledger')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                activeTab === 'ledger'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              Stock In/Out Log ({transactions.length})
            </button>
          </div>

          {canManageInventory && (
            <button
              type="button"
              data-testid="add-inventory-item-button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
              style={{
                backgroundColor: 'var(--theme-primary)',
                color: 'var(--theme-primary-text)',
              }}
            >
              <FilePlus2 className="w-4 h-4" />
              Add Store Item
            </button>
          )}
        </div>
      </div>

      {/* Store Summary + Reorder Alert */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Catalog Items
          </div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {items.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Store Valuation (INR)
          </div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatINR(totalInventoryValueInr)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              At / Below Reorder Level
            </div>
            <div
              className={`mt-1.5 text-xl font-bold tabular-nums ${
                reorderCount > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {reorderCount}
            </div>
          </div>
          {reorderCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('items');
                setReorderOnly((prev) => !prev);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap ${
                reorderOnly
                  ? 'border-[#0B4A8B] bg-[#0B4A8B] text-white'
                  : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {reorderOnly ? 'Showing Reorder' : 'Filter Reorder'}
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

      {/* TAB 1: INVENTORY ITEMS */}
      {activeTab === 'items' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search inventory items by code, name, location, or supplier"
                  placeholder="Search item code, name, location, supplier..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value as 'ALL' | InventoryCategory);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All Categories</option>
                {ALL_INVENTORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading inventory stores...</span>
              </div>
            ) : pagedItems.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Package className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No inventory items found.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add hospital consumables and equipment to track Stock In/Out and reorder alerts.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                      <th className="py-2.5 px-4 font-semibold text-start">Code / Item</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Category &amp; Store</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Stock / Reorder</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Unit Cost</th>
                      <th className="py-2.5 px-4 font-semibold text-start">Alert</th>
                      <th className="py-2.5 px-4 font-semibold text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedItems.map((item) => {
                      const needsReorder = item.stockQty <= item.reorderLevel;
                      const isSelected = selectedItem?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedItem(item)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-mono text-[11px] font-bold text-[#0B4A8B] dark:text-blue-400">
                              {item.itemCode}
                            </div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {item.name}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {item.category}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.location || 'Central Store'}
                              {item.supplierName ? ` · ${item.supplierName}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-end tabular-nums whitespace-nowrap">
                            <span
                              className={`font-bold ${
                                item.stockQty === 0
                                  ? 'text-red-600 dark:text-red-400'
                                  : needsReorder
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {item.stockQty} {item.unit}
                            </span>
                            <div className="text-[11px] text-slate-400">
                              Min: {item.reorderLevel}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-end font-semibold tabular-nums whitespace-nowrap">
                            {formatINR(item.unitCostInr)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {needsReorder ? (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                <AlertTriangle className="w-3 h-3" />
                                Reorder
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                In Stock
                              </span>
                            )}
                          </td>
                          <td
                            className="py-3 px-4 text-end whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {canManageInventory && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openMovementModal(item, 'STOCK_IN')}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                  >
                                    <ArrowDownLeft className="w-3 h-3" />
                                    In
                                  </button>
                                  <button
                                    type="button"
                                    disabled={item.stockQty === 0}
                                    onClick={() => openMovementModal(item, 'STOCK_OUT')}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 disabled:opacity-40"
                                  >
                                    <ArrowUpRight className="w-3 h-3" />
                                    Out
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(item)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  aria-label={`Delete ${item.name}`}
                                  onClick={() => void handleDeleteItem(item)}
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
                Showing {pagedItems.length} of {filteredItems.length} items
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

      {/* TAB 2: STOCK IN / OUT LEDGER */}
      {activeTab === 'ledger' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          {transactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No Stock In or Stock Out movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold text-start">Date</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Item</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Type</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Qty</th>
                    <th className="py-2.5 px-4 font-semibold text-end">Stock Change</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Reference / Dept</th>
                    <th className="py-2.5 px-4 font-semibold text-start">Staff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {transactions.map((txn) => (
                    <tr key={txn.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                        {formatIsoDateToDDMMYYYY(txn.txnIsoDate)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-mono text-[#0B4A8B] dark:text-blue-400 font-semibold">
                          {txn.itemCode}
                        </span>{' '}
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {txn.itemName}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            txn.type === 'STOCK_IN'
                              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                              : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {txn.type === 'STOCK_IN' ? 'Stock In' : 'Stock Out'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end font-bold tabular-nums">
                        {txn.type === 'STOCK_IN' ? '+' : '-'}
                        {txn.quantity}
                      </td>
                      <td className="py-3 px-4 text-end tabular-nums text-slate-600 dark:text-slate-300">
                        {txn.previousStock} &rarr; {txn.newStock}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {txn.reference || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                        @{txn.performedByUsername}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT INVENTORY ITEM MODAL */}
      {itemModalOpen && canManageInventory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingItem ? 'Edit Store Item' : 'Add Store Item'}
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingItem ? `Edit ${editingItem.itemCode}` : 'Add Hospital Inventory Item'}
              </h2>
              <button
                type="button"
                aria-label="Close item dialog"
                onClick={() => setItemModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveItem(e)} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="itm-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Item Name *
                </label>
                <input
                  id="itm-name"
                  type="text"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm((s) => ({ ...s, name: e.target.value }))}
                  placeholder="e.g. Sterile Nitrile Surgical Gloves (Size M)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="itm-cat"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Category *
                  </label>
                  <select
                    id="itm-cat"
                    value={itemForm.category}
                    onChange={(e) =>
                      setItemForm((s) => ({ ...s, category: e.target.value as InventoryCategory }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="itm-unit"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Unit *
                  </label>
                  <select
                    id="itm-unit"
                    value={itemForm.unit}
                    onChange={(e) => setItemForm((s) => ({ ...s, unit: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    {ALL_INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="itm-stock"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Current Stock *
                  </label>
                  <input
                    id="itm-stock"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={itemForm.stockQty}
                    onChange={(e) =>
                      setItemForm((s) => ({
                        ...s,
                        stockQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="itm-reorder"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Reorder Level *
                  </label>
                  <input
                    id="itm-reorder"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={itemForm.reorderLevel}
                    onChange={(e) =>
                      setItemForm((s) => ({
                        ...s,
                        reorderLevel: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="itm-cost"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Unit Cost (INR ₹) *
                  </label>
                  <input
                    id="itm-cost"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={itemForm.unitCostInr}
                    onChange={(e) =>
                      setItemForm((s) => ({
                        ...s,
                        unitCostInr: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="itm-loc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Storage Location
                  </label>
                  <input
                    id="itm-loc"
                    type="text"
                    value={itemForm.location}
                    onChange={(e) => setItemForm((s) => ({ ...s, location: e.target.value }))}
                    placeholder="e.g. Central Store / OT Bay 2"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="itm-supplier"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Preferred Supplier
                  </label>
                  <input
                    id="itm-supplier"
                    type="text"
                    value={itemForm.supplierName}
                    onChange={(e) => setItemForm((s) => ({ ...s, supplierName: e.target.value }))}
                    placeholder="Supplier or vendor name"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingItem}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  {submittingItem ? dict.common.saving : dict.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STOCK IN / STOCK OUT MODAL */}
      {txnTarget && canManageInventory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Stock Movement ${txnTarget.name}`}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {txnType === 'STOCK_IN' ? 'Stock In (Receive)' : 'Stock Out (Issue)'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {txnTarget.itemCode} &middot; {txnTarget.name} (Available: {txnTarget.stockQty}{' '}
                  {txnTarget.unit})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close stock movement dialog"
                onClick={() => setTxnTarget(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {txnError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{txnError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitMovement(e)} className="mt-4 space-y-4">
              <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setTxnType('STOCK_IN')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-semibold transition ${
                    txnType === 'STOCK_IN'
                      ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                  Stock In (+)
                </button>
                <button
                  type="button"
                  onClick={() => setTxnType('STOCK_OUT')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 px-2 text-xs font-semibold transition ${
                    txnType === 'STOCK_OUT'
                      ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                  Stock Out (-)
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="txn-qty"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Quantity ({txnTarget.unit}) *
                  </label>
                  <input
                    id="txn-qty"
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={txnQty}
                    onChange={(e) => setTxnQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="txn-date"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Date ({formatIsoDateToDDMMYYYY(txnIsoDate)})
                  </label>
                  <input
                    id="txn-date"
                    type="date"
                    required
                    value={txnIsoDate}
                    onChange={(e) => setTxnIsoDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="txn-ref"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Reference / GRN / Department Issued To
                </label>
                <input
                  id="txn-ref"
                  type="text"
                  maxLength={160}
                  value={txnReference}
                  onChange={(e) => setTxnReference(e.target.value)}
                  placeholder={
                    txnType === 'STOCK_IN'
                      ? 'PO # or supplier delivery note'
                      : 'Issued to ICU / Ward / Lab'
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setTxnTarget(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  {dict.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submittingTxn}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {submittingTxn ? dict.common.saving : 'Confirm Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
