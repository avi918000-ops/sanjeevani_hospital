import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Droplets,
  FilePlus2,
  History,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_BLOOD_BANK_GROUPS,
  ALL_BLOOD_COMPONENT_TYPES,
  ALL_BLOOD_UNIT_STATUSES,
  type BloodBankGroup,
  type BloodComponentType,
  type BloodIssueLogRecord,
  type BloodUnitRecord,
  type BloodUnitStatus,
  type DoctorRecord,
  type PatientRecord,
} from '../../types/hospital';
import {
  createBloodUnit,
  deleteBloodUnit,
  fetchBloodIssueLogs,
  fetchBloodUnits,
  issueBloodUnitToPatient,
  updateBloodUnitStatus,
} from '../../utils/bloodBankService';
import { fetchDoctors } from '../../utils/doctorsService';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/formatters';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import {
  computeBloodGroupStockSummary,
  DEFAULT_BLOOD_LOW_STOCK_THRESHOLD,
  isBloodUnitExpired,
  isBloodUnitNearExpiry,
} from '../../utils/phase5Helpers';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type BloodBankTab = 'units' | 'issues';

function addDaysIso(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export const BloodBankView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<BloodBankTab>('units');
  const [units, setUnits] = useState<BloodUnitRecord[]>([]);
  const [issueLogs, setIssueLogs] = useState<BloodIssueLogRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<DoctorRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | BloodBankGroup>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BloodUnitStatus>('ALL');
  const [selectedUnit, setSelectedUnit] = useState<BloodUnitRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Add Blood Unit Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [bagNumber, setBagNumber] = useState('');
  const [bloodGroup, setBloodGroup] = useState<BloodBankGroup>('O+');
  const [componentType, setComponentType] = useState<BloodComponentType>('PRBC');
  const [volumeMl, setVolumeMl] = useState(350);
  const [donorName, setDonorName] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [collectionIsoDate, setCollectionIsoDate] = useState(todayIso);
  const [expiryIsoDate, setExpiryIsoDate] = useState(() => addDaysIso(todayIso, 35));
  const [initialStatus, setInitialStatus] = useState<'Available' | 'Quarantined'>('Available');
  const [savingUnit, setSavingUnit] = useState(false);

  // Issue Blood Unit Modal
  const [issueTarget, setIssueTarget] = useState<BloodUnitRecord | null>(null);
  const [issuePatientId, setIssuePatientId] = useState('');
  const [issueDoctorName, setIssueDoctorName] = useState('');
  const [issueIsoDate, setIssueIsoDate] = useState(todayIso);
  const [crossMatchRef, setCrossMatchRef] = useState('');
  const [issueNotes, setIssueNotes] = useState('');
  const [issuingUnit, setIssuingUnit] = useState(false);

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
      const [unitsRes, logsRes, patRes, docRes] = await Promise.all([
        fetchBloodUnits(),
        fetchBloodIssueLogs(),
        fetchPatients(300),
        fetchDoctors(150),
      ]);
      setUnits(unitsRes);
      setIssueLogs(logsRes);
      setPatients(patRes);
      setDoctors(docRes);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load Blood Bank data.'));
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

  const stockSummary = useMemo(
    () => computeBloodGroupStockSummary(units, todayIso, DEFAULT_BLOOD_LOW_STOCK_THRESHOLD),
    [todayIso, units],
  );

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return units.filter((u) => {
      if (groupFilter !== 'ALL' && u.bloodGroup !== groupFilter) return false;
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.unitNumber.toLowerCase().includes(q) ||
        u.bagNumber.toLowerCase().includes(q) ||
        u.bloodGroup.toLowerCase().includes(q) ||
        u.donorName.toLowerCase().includes(q) ||
        u.issuedToPatientName.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, searchQuery, statusFilter, units]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return issueLogs.filter((l) => {
      if (groupFilter !== 'ALL' && l.bloodGroup !== groupFilter) return false;
      if (!q) return true;
      return (
        l.unitNumber.toLowerCase().includes(q) ||
        l.bagNumber.toLowerCase().includes(q) ||
        l.patientName.toLowerCase().includes(q) ||
        l.patientUhid.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, issueLogs, searchQuery]);

  const activeCount = activeTab === 'units' ? filteredUnits.length : filteredIssues.length;
  const totalPages = Math.max(1, Math.ceil(activeCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedUnits = useMemo(
    () => filteredUnits.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredUnits, safePage],
  );
  const pagedIssues = useMemo(
    () => filteredIssues.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredIssues, safePage],
  );

  const openAddModal = () => {
    setError(null);
    setSuccess(null);
    setBagNumber('');
    setBloodGroup('O+');
    setComponentType('PRBC');
    setVolumeMl(350);
    setDonorName('');
    setDonorPhone('');
    setCollectionIsoDate(todayIso);
    setExpiryIsoDate(addDaysIso(todayIso, 35));
    setInitialStatus('Available');
    setAddModalOpen(true);
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setSavingUnit(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createBloodUnit(
        {
          bagNumber,
          bloodGroup,
          componentType,
          volumeMl,
          donorName,
          donorPhone,
          collectionIsoDate,
          expiryIsoDate,
          initialStatus,
        },
        actor,
      );
      setAddModalOpen(false);
      setSelectedUnit(created);
      setSuccess(
        `Added blood unit ${created.unitNumber} (Bag ${created.bagNumber}, ${created.bloodGroup} ${created.componentType}).`,
      );
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to add blood unit.'));
    } finally {
      setSavingUnit(false);
    }
  };

  const openIssueModal = (unit: BloodUnitRecord) => {
    setError(null);
    setSuccess(null);
    setIssueTarget(unit);
    setIssuePatientId(activePatients[0]?.id ?? '');
    setIssueDoctorName(doctors.find((d) => d.active)?.fullName ?? '');
    setIssueIsoDate(todayIso);
    setCrossMatchRef('');
    setIssueNotes('');
  };

  const handleConfirmIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !profile || !issueTarget) return;
    const patient = patients.find((p) => p.id === issuePatientId);
    if (!patient) {
      setError('Please select a patient receiving the blood unit.');
      return;
    }
    setIssuingUnit(true);
    setError(null);
    setSuccess(null);
    try {
      await issueBloodUnitToPatient(
        {
          unit: issueTarget,
          patient,
          doctorName: issueDoctorName,
          issueIsoDate,
          crossMatchRef,
          notes: issueNotes,
          issuedByName: profile.fullName,
        },
        actor,
      );
      setSuccess(
        `Issued ${issueTarget.unitNumber} (${issueTarget.bloodGroup}) to ${patient.uhid} ${patient.fullName}.`,
      );
      setIssueTarget(null);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to issue blood unit.'));
    } finally {
      setIssuingUnit(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Unit #', 'Bag #', 'Blood Group', 'Component', 'Volume (mL)', 'Collection', 'Expiry', 'Status', 'Issued Patient'],
      ...filteredUnits.map((u) => [
        u.unitNumber,
        u.bagNumber,
        u.bloodGroup,
        u.componentType,
        String(u.volumeMl),
        formatIsoDateToDDMMYYYY(u.collectionIsoDate),
        formatIsoDateToDDMMYYYY(u.expiryIsoDate),
        u.status,
        u.issuedToPatientName ? `${u.issuedToPatientUhid} ${u.issuedToPatientName}` : '',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `blood-bank-inventory-${todayIso}.csv`;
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
          id: 'add-unit',
          label: 'Add Blood Unit',
          icon: FilePlus2,
          tone: 'primary',
          onClick: openAddModal,
        },
        {
          id: 'issue-unit',
          label: 'Issue to Patient',
          icon: Send,
          disabled:
            !selectedUnit ||
            selectedUnit.status !== 'Available' ||
            isBloodUnitExpired(selectedUnit.expiryIsoDate, todayIso),
          onClick: () => selectedUnit && openIssueModal(selectedUnit),
        },
        {
          id: 'delete-unit',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedUnit || selectedUnit.status === 'Issued',
          onClick: () =>
            selectedUnit &&
            actor &&
            void deleteBloodUnit(selectedUnit, actor).then(() => {
              setSelectedUnit(null);
              setSuccess(`Deleted blood unit ${selectedUnit.unitNumber}.`);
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
            Blood Bank &amp; Component Inventory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Group Stock Summary, Low-Stock Alerts &amp; Atomic Cross-Match Issuance
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95"
          style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
        >
          <FilePlus2 className="w-4 h-4" />
          Add Blood Unit
        </button>
      </div>

      {/* Low Stock Alert Banner */}
      {!loading && stockSummary.lowStockGroups.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">
              Low Blood Stock Alert (&lt; {DEFAULT_BLOOD_LOW_STOCK_THRESHOLD} available units)
            </p>
            <p className="mt-0.5">
              Low-stock blood groups: <strong>{stockSummary.lowStockGroups.join(', ')}</strong>
            </p>
          </div>
        </div>
      )}

      {/* Blood Group Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        {stockSummary.groups.map((grp) => (
          <button
            key={grp.bloodGroup}
            type="button"
            onClick={() => {
              setGroupFilter((prev) => (prev === grp.bloodGroup ? 'ALL' : grp.bloodGroup));
              setPage(1);
            }}
            className={`text-start rounded-xl border p-3.5 transition ${
              groupFilter === grp.bloodGroup
                ? 'border-[#0B4A8B] bg-blue-50/70 dark:bg-blue-950/30'
                : grp.isLowStock
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-base font-bold text-rose-700 dark:text-rose-400">
                <Droplets className="w-4 h-4 shrink-0" />
                {grp.bloodGroup}
              </span>
              {grp.isLowStock && (
                <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Low</span>
              )}
            </div>
            <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {grp.availableCount}
            </p>
            <p className="text-[11px] text-slate-500">
              {grp.nearExpiryCount > 0 ? `${grp.nearExpiryCount} expiring soon` : 'Available units'}
            </p>
          </button>
        ))}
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

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('units');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'units'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" />
            Blood Units ({units.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('issues');
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              activeTab === 'issues'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Issue Log ({issueLogs.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by blood group"
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value as 'ALL' | BloodBankGroup);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Blood Groups</option>
            {ALL_BLOOD_BANK_GROUPS.map((bg) => (
              <option key={bg} value={bg}>{bg}</option>
            ))}
          </select>

          {activeTab === 'units' && (
            <select
              aria-label="Filter by unit status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | BloodUnitStatus);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            >
              <option value="ALL">All Statuses</option>
              {ALL_BLOOD_UNIT_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search unit #, bag #, donor..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 ps-9 pe-3 py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading Blood Bank inventory...</span>
          </div>
        ) : activeTab === 'units' ? (
          pagedUnits.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No blood units match your filter. Click <strong>Add Blood Unit</strong> to register inventory.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Unit / Bag #</th>
                    <th className="py-2.5 px-4 text-start">Group &amp; Component</th>
                    <th className="py-2.5 px-4 text-start">Donor</th>
                    <th className="py-2.5 px-4 text-start">Collection / Expiry</th>
                    <th className="py-2.5 px-4 text-start">Status / Patient</th>
                    <th className="py-2.5 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedUnits.map((u) => {
                    const expired = isBloodUnitExpired(u.expiryIsoDate, todayIso);
                    const nearExp = isBloodUnitNearExpiry(u.expiryIsoDate, todayIso, 7);
                    const canIssue = u.status === 'Available' && !expired;
                    return (
                      <tr
                        key={u.id}
                        onClick={() => setSelectedUnit(u)}
                        className={`cursor-pointer ${
                          selectedUnit?.id === u.id
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">{u.unitNumber}</div>
                          <div className="text-[11px] text-slate-500">Bag: {u.bagNumber}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-rose-700 dark:text-rose-400">{u.bloodGroup}</span>
                          <span className="ms-2 text-slate-700 dark:text-slate-200">{u.componentType}</span>
                          <div className="text-[11px] text-slate-500 tabular-nums">{u.volumeMl} mL</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium">{u.donorName || 'Voluntary Donor'}</div>
                          {u.donorPhone && <div className="text-[11px] text-slate-500">{u.donorPhone}</div>}
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          <div>Col: {formatIsoDateToDDMMYYYY(u.collectionIsoDate)}</div>
                          <div className={`text-[11px] ${expired ? 'text-red-600 font-semibold' : nearExp ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>
                            Exp: {formatIsoDateToDDMMYYYY(u.expiryIsoDate)}
                            {expired ? ' (Expired)' : nearExp ? ' (Near Expiry)' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              u.status === 'Available' && !expired
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : u.status === 'Issued'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300'
                                  : 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300'
                            }`}
                          >
                            {expired && u.status === 'Available' ? 'Expired' : u.status}
                          </span>
                          {u.issuedToPatientName && (
                            <div className="mt-1 text-[11px] text-slate-500">
                              Issued: {u.issuedToPatientUhid} {u.issuedToPatientName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5">
                            {canIssue && (
                              <button
                                type="button"
                                onClick={() => openIssueModal(u)}
                                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-white"
                                style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
                              >
                                <Send className="w-3 h-3" />
                                Issue
                              </button>
                            )}
                            {u.status !== 'Issued' && (
                              <select
                                aria-label={`Status for ${u.unitNumber}`}
                                value={u.status}
                                onChange={(e) =>
                                  actor &&
                                  void updateBloodUnitStatus(
                                    u,
                                    e.target.value as Exclude<BloodUnitStatus, 'Issued'>,
                                    actor,
                                  ).then(() => {
                                    setSuccess(`Updated ${u.unitNumber} status.`);
                                    void loadData();
                                  })
                                }
                                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                              >
                                <option value="Available">Available</option>
                                <option value="Quarantined">Quarantined</option>
                                <option value="Expired">Expired</option>
                              </select>
                            )}
                            {isAdmin && u.status !== 'Issued' && (
                              <button
                                type="button"
                                aria-label={`Delete ${u.unitNumber}`}
                                onClick={() =>
                                  actor &&
                                  void deleteBloodUnit(u, actor).then(() => {
                                    setSuccess(`Deleted blood unit ${u.unitNumber}.`);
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : pagedIssues.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No blood units have been issued yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-start">Issue Date</th>
                  <th className="py-2.5 px-4 text-start">Unit / Bag</th>
                  <th className="py-2.5 px-4 text-start">Group &amp; Component</th>
                  <th className="py-2.5 px-4 text-start">Patient</th>
                  <th className="py-2.5 px-4 text-start">Cross-Match / Issued By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedIssues.map((l) => (
                  <tr key={l.id}>
                    <td className="py-3 px-4 tabular-nums">{formatIsoDateToDDMMYYYY(l.issueIsoDate)}</td>
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">{l.unitNumber}</div>
                      <div className="text-[11px] text-slate-500">Bag: {l.bagNumber}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-rose-700 dark:text-rose-400">{l.bloodGroup}</span>
                      <span className="ms-2">{l.componentType}</span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{l.patientName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{l.patientUhid}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      <div>{l.crossMatchRef || 'Cross-matched'} {l.doctorName ? `· ${l.doctorName}` : ''}</div>
                      <div className="text-[11px] text-slate-400">Issued by {l.issuedByName}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
          <span>Page {safePage} of {totalPages} ({activeCount} total)</span>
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

      {/* Add Blood Unit Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Add Blood Unit to Inventory</h2>
              <button type="button" onClick={() => setAddModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveUnit(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Bag Number *</label>
                  <input type="text" required placeholder="e.g. BAG-2026-884" value={bagNumber} onChange={(e) => setBagNumber(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Blood Group *</label>
                  <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value as BloodBankGroup)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_BLOOD_BANK_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Component Type *</label>
                  <select value={componentType} onChange={(e) => setComponentType(e.target.value as BloodComponentType)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_BLOOD_COMPONENT_TYPES.map((ct) => (
                      <option key={ct} value={ct}>{ct}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Volume (mL) *</label>
                  <input type="number" min={50} max={1000} required value={volumeMl} onChange={(e) => setVolumeMl(Number(e.target.value || 350))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Donor Name</label>
                  <input type="text" value={donorName} onChange={(e) => setDonorName(e.target.value)} placeholder="Optional / Anonymous" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Initial Status *</label>
                  <select value={initialStatus} onChange={(e) => setInitialStatus(e.target.value as 'Available' | 'Quarantined')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    <option value="Available">Available</option>
                    <option value="Quarantined">Quarantined</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Collection Date *</label>
                  <input type="date" required value={collectionIsoDate} onChange={(e) => setCollectionIsoDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Expiry Date *</label>
                  <input type="date" required value={expiryIsoDate} onChange={(e) => setExpiryIsoDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setAddModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingUnit} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingUnit ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {savingUnit ? 'Saving...' : 'Save Blood Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Blood Unit Modal */}
      {issueTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">
                Issue Blood Unit · {issueTarget.unitNumber} ({issueTarget.bloodGroup})
              </h2>
              <button type="button" onClick={() => setIssueTarget(null)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleConfirmIssue(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Recipient Patient *</label>
                <select required value={issuePatientId} onChange={(e) => setIssuePatientId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">Select patient...</option>
                  {activePatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.uhid} · {p.fullName} (Blood: {p.bloodGroup})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Issue Date *</label>
                  <input type="date" required value={issueIsoDate} onChange={(e) => setIssueIsoDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Cross-Match Ref #</label>
                  <input type="text" placeholder="e.g. XM-2026-14" value={crossMatchRef} onChange={(e) => setCrossMatchRef(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Requesting Doctor</label>
                <input type="text" value={issueDoctorName} onChange={(e) => setIssueDoctorName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Clinical Notes</label>
                <input type="text" value={issueNotes} onChange={(e) => setIssueNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIssueTarget(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={issuingUnit} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {issuingUnit ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Send className="w-3.5 h-3.5 shrink-0" />}
                  {issuingUnit ? 'Issuing...' : 'Confirm Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
