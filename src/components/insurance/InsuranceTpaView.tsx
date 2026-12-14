import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileCheck2,
  FilePlus2,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  ALL_CLAIM_STATUSES,
  ALL_INSURANCE_COMPANY_TYPES,
  ALL_POLICY_STATUSES,
  type ClaimStatus,
  type InsuranceClaimRecord,
  type InsuranceCompanyRecord,
  type InsuranceCompanyType,
  type PatientPolicyRecord,
  type PatientRecord,
  type PolicyStatus,
} from '../../types/hospital';
import { formatDateDDMMYYYY, formatINR, getTodayIsoDate } from '../../utils/formatters';
import {
  createInsuranceClaim,
  createInsuranceCompany,
  createPatientPolicy,
  deleteInsuranceClaim,
  fetchInsuranceClaims,
  fetchInsuranceCompanies,
  fetchPatientPolicies,
  updateInsuranceClaimDecision,
  updatePatientPolicyStatus,
} from '../../utils/insuranceService';
import { formatIsoDateToDDMMYYYY } from '../../utils/mediaHelpers';
import { fetchPatients } from '../../utils/patientsService';
import { RibbonToolbar, type RibbonGroup } from '../layout/RibbonToolbar';

type InsuranceTab = 'claims' | 'policies' | 'companies';

function getClaimBadge(status: ClaimStatus): string {
  switch (status) {
    case 'Submitted':
      return 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
    case 'Approved':
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    case 'Settled':
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
    case 'Rejected':
      return 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800';
  }
}

export const InsuranceTpaView: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();
  const { dict } = useI18n();

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const [activeTab, setActiveTab] = useState<InsuranceTab>('claims');
  const [companies, setCompanies] = useState<InsuranceCompanyRecord[]>([]);
  const [policies, setPolicies] = useState<PatientPolicyRecord[]>([]);
  const [claims, setClaims] = useState<InsuranceClaimRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [claimStatusFilter, setClaimStatusFilter] = useState<'ALL' | ClaimStatus>('ALL');
  const [selectedClaim, setSelectedClaim] = useState<InsuranceClaimRecord | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Company Modal
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [compCode, setCompCode] = useState('');
  const [compName, setCompName] = useState('');
  const [compType, setCompType] = useState<InsuranceCompanyType>('TPA');
  const [compTpaName, setCompTpaName] = useState('');
  const [compContact, setCompContact] = useState('');
  const [compPhone, setCompPhone] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [savingCompany, setSavingCompany] = useState(false);

  // Policy Modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [polNumber, setPolNumber] = useState('');
  const [polPatientId, setPolPatientId] = useState('');
  const [polCompanyId, setPolCompanyId] = useState('');
  const [polSumInsured, setPolSumInsured] = useState(500000);
  const [polValidFrom, setPolValidFrom] = useState(todayIso);
  const [polValidTo, setPolValidTo] = useState(todayIso);
  const [polStatus, setPolStatus] = useState<PolicyStatus>('Active');
  const [polNotes, setPolNotes] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  // New Claim Modal
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [clmPolicyId, setClmPolicyId] = useState('');
  const [clmIsoDate, setClmIsoDate] = useState(todayIso);
  const [clmInvoiceNo, setClmInvoiceNo] = useState('');
  const [clmSummary, setClmSummary] = useState('');
  const [clmAmountInr, setClmAmountInr] = useState(25000);
  const [clmRemarks, setClmRemarks] = useState('');
  const [savingClaim, setSavingClaim] = useState(false);

  // Update Claim Decision Modal
  const [decisionTarget, setDecisionTarget] = useState<InsuranceClaimRecord | null>(null);
  const [decStatus, setDecStatus] = useState<ClaimStatus>('Approved');
  const [decApprovedInr, setDecApprovedInr] = useState(0);
  const [decSettledInr, setDecSettledInr] = useState(0);
  const [decRemarks, setDecRemarks] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);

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
      const [compRes, polRes, clmRes, patRes] = await Promise.all([
        fetchInsuranceCompanies(),
        fetchPatientPolicies(),
        fetchInsuranceClaims(),
        fetchPatients(300),
      ]);
      setCompanies(compRes);
      setPolicies(polRes);
      setClaims(clmRes);
      setPatients(patRes);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load Insurance & TPA records.'));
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

  const activeCompanies = useMemo(
    () => companies.filter((c) => c.active),
    [companies],
  );

  const filteredClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return claims.filter((c) => {
      if (claimStatusFilter !== 'ALL' && c.status !== claimStatusFilter) return false;
      if (!q) return true;
      return (
        c.claimNumber.toLowerCase().includes(q) ||
        c.patientName.toLowerCase().includes(q) ||
        c.patientUhid.toLowerCase().includes(q) ||
        c.policyNumber.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q)
      );
    });
  }, [claimStatusFilter, claims, searchQuery]);

  const filteredPolicies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return policies.filter((p) => {
      if (!q) return true;
      return (
        p.policyNumber.toLowerCase().includes(q) ||
        p.patientName.toLowerCase().includes(q) ||
        p.patientUhid.toLowerCase().includes(q) ||
        p.companyName.toLowerCase().includes(q)
      );
    });
  }, [policies, searchQuery]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companies.filter((c) => {
      if (!q) return true;
      return (
        c.companyCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.tpaName || '').toLowerCase().includes(q)
      );
    });
  }, [companies, searchQuery]);

  const activeCount =
    activeTab === 'claims'
      ? filteredClaims.length
      : activeTab === 'policies'
        ? filteredPolicies.length
        : filteredCompanies.length;

  const totalPages = Math.max(1, Math.ceil(activeCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedClaims = useMemo(
    () => filteredClaims.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredClaims, safePage],
  );
  const pagedPolicies = useMemo(
    () => filteredPolicies.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPolicies, safePage],
  );
  const pagedCompanies = useMemo(
    () => filteredCompanies.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredCompanies, safePage],
  );

  const claimTotals = useMemo(() => {
    return claims.reduce(
      (acc, c) => {
        acc.claimed += Number(c.claimAmountInr) || 0;
        acc.approved += Number(c.approvedAmountInr) || 0;
        acc.settled += Number(c.settledAmountInr) || 0;
        return acc;
      },
      { claimed: 0, approved: 0, settled: 0 },
    );
  }, [claims]);

  const openCompanyModal = () => {
    setError(null);
    setSuccess(null);
    setCompCode('');
    setCompName('');
    setCompType('TPA');
    setCompTpaName('');
    setCompContact('');
    setCompPhone('');
    setCompEmail('');
    setCompanyModalOpen(true);
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setSavingCompany(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createInsuranceCompany(
        {
          companyCode: compCode,
          name: compName,
          companyType: compType,
          tpaName: compTpaName,
          contactPerson: compContact,
          phone: compPhone,
          email: compEmail,
        },
        actor,
      );
      setCompanyModalOpen(false);
      setActiveTab('companies');
      setSuccess(`Added insurer/TPA ${created.companyCode} (${created.name}).`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save insurance company.'));
    } finally {
      setSavingCompany(false);
    }
  };

  const openPolicyModal = () => {
    setError(null);
    setSuccess(null);
    setPolNumber('');
    setPolPatientId(activePatients[0]?.id ?? '');
    setPolCompanyId(activeCompanies[0]?.id ?? '');
    setPolSumInsured(500000);
    setPolValidFrom(todayIso);
    const nextYear = `${Number(todayIso.slice(0, 4)) + 1}${todayIso.slice(4)}`;
    setPolValidTo(nextYear);
    setPolStatus('Active');
    setPolNotes('');
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const patient = patients.find((p) => p.id === polPatientId);
    const company = companies.find((c) => c.id === polCompanyId);
    if (!patient || !company) {
      setError('Select both a patient and an empanelled insurer/TPA.');
      return;
    }
    setSavingPolicy(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createPatientPolicy(
        {
          policyNumber: polNumber,
          patient,
          company,
          sumInsuredInr: polSumInsured,
          validFromIsoDate: polValidFrom,
          validToIsoDate: polValidTo,
          status: polStatus,
          notes: polNotes,
        },
        actor,
      );
      setPolicyModalOpen(false);
      setActiveTab('policies');
      setSuccess(`Linked policy ${created.policyNumber} to ${created.patientName}.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save patient policy.'));
    } finally {
      setSavingPolicy(false);
    }
  };

  const openClaimModal = () => {
    setError(null);
    setSuccess(null);
    const activePol = policies.find((p) => p.status === 'Active') ?? policies[0];
    setClmPolicyId(activePol?.id ?? '');
    setClmIsoDate(todayIso);
    setClmInvoiceNo('');
    setClmSummary('');
    setClmAmountInr(25000);
    setClmRemarks('');
    setClaimModalOpen(true);
  };

  const handleSaveClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const policy = policies.find((p) => p.id === clmPolicyId);
    if (!policy) {
      setError('Please select a patient insurance policy.');
      return;
    }
    setSavingClaim(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createInsuranceClaim(
        {
          claimIsoDate: clmIsoDate,
          policy,
          invoiceNumber: clmInvoiceNo,
          diagnosisOrSummary: clmSummary,
          claimAmountInr: clmAmountInr,
          remarks: clmRemarks,
        },
        actor,
      );
      setClaimModalOpen(false);
      setActiveTab('claims');
      setSelectedClaim(created);
      setSuccess(`Submitted claim ${created.claimNumber} for ${formatINR(created.claimAmountInr)}.`);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to submit insurance claim.'));
    } finally {
      setSavingClaim(false);
    }
  };

  const openDecisionModal = (claim: InsuranceClaimRecord) => {
    setError(null);
    setSuccess(null);
    setDecisionTarget(claim);
    setDecStatus(claim.status === 'Submitted' ? 'Approved' : claim.status);
    setDecApprovedInr(claim.approvedAmountInr || claim.claimAmountInr);
    setDecSettledInr(claim.settledAmountInr);
    setDecRemarks(claim.remarks || '');
  };

  const handleSaveDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !decisionTarget) return;
    setSavingDecision(true);
    setError(null);
    setSuccess(null);
    try {
      await updateInsuranceClaimDecision(
        decisionTarget,
        {
          status: decStatus,
          approvedAmountInr: decStatus === 'Rejected' ? 0 : decApprovedInr,
          settledAmountInr: decStatus === 'Rejected' ? 0 : decSettledInr,
          remarks: decRemarks,
        },
        actor,
      );
      setSuccess(`Updated claim ${decisionTarget.claimNumber} to ${decStatus}.`);
      setDecisionTarget(null);
      await loadData();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to update claim status.'));
    } finally {
      setSavingDecision(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Hospital', branding.hospitalName],
      ['Exported On', formatDateDDMMYYYY(new Date())],
      [],
      ['Claim #', 'Date', 'Patient UHID', 'Patient Name', 'Policy #', 'Insurer/TPA', 'Claimed (INR)', 'Approved (INR)', 'Settled (INR)', 'Status'],
      ...filteredClaims.map((c) => [
        c.claimNumber,
        formatIsoDateToDDMMYYYY(c.claimIsoDate),
        c.patientUhid,
        c.patientName,
        c.policyNumber,
        c.companyName,
        String(c.claimAmountInr),
        String(c.approvedAmountInr),
        String(c.settledAmountInr),
        c.status,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `insurance-claims-${todayIso}.csv`;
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
          id: 'new-claim',
          label: 'Submit Claim',
          icon: FilePlus2,
          tone: 'primary',
          onClick: openClaimModal,
        },
        {
          id: 'new-policy',
          label: 'Add Policy',
          icon: ShieldCheck,
          onClick: openPolicyModal,
        },
        {
          id: 'new-company',
          label: 'Add Insurer / TPA',
          icon: Building2,
          onClick: openCompanyModal,
        },
        {
          id: 'edit-claim',
          label: 'Update Claim',
          icon: Edit3,
          disabled: !selectedClaim,
          onClick: () => selectedClaim && openDecisionModal(selectedClaim),
        },
        {
          id: 'delete-claim',
          label: dict.ribbon.delete,
          icon: Trash2,
          tone: 'danger',
          allowedRoles: ['Admin'],
          hideWhenUnauthorized: true,
          disabled: !selectedClaim,
          onClick: () =>
            selectedClaim &&
            actor &&
            void deleteInsuranceClaim(selectedClaim, actor).then(() => {
              setSelectedClaim(null);
              setSuccess(`Deleted claim ${selectedClaim.claimNumber}.`);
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
            Insurance &amp; TPA Claims
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {branding.hospitalName} &middot; Empanelled Insurers/TPAs, Patient Policies &amp; Claim Settlements
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openPolicyModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Add Policy
          </button>
          <button
            type="button"
            onClick={openClaimModal}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95"
            style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}
          >
            <FilePlus2 className="w-4 h-4" />
            Submit Claim
          </button>
        </div>
      </div>

      {/* KPI Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Claimed</span>
          <p className="mt-1.5 text-2xl font-bold tabular-nums">{formatINR(claimTotals.claimed)}</p>
          <p className="mt-1 text-xs text-slate-500">{claims.length} claims</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Approved</span>
          <p className="mt-1.5 text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
            {formatINR(claimTotals.approved)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Sanctioned by TPA</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Settled</span>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatINR(claimTotals.settled)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Disbursed to hospital</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Policies &amp; TPAs</span>
          <p className="mt-1.5 text-2xl font-bold tabular-nums">{policies.length} / {companies.length}</p>
          <p className="mt-1 text-xs text-slate-500">Active policies / insurers</p>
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
              { id: 'claims', label: `Claims (${claims.length})`, icon: FileCheck2 },
              { id: 'policies', label: `Patient Policies (${policies.length})`, icon: ShieldCheck },
              { id: 'companies', label: `Insurers & TPAs (${companies.length})`, icon: Building2 },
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

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'claims' && (
            <select
              aria-label="Filter claims by status"
              value={claimStatusFilter}
              onChange={(e) => {
                setClaimStatusFilter(e.target.value as 'ALL' | ClaimStatus);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            >
              <option value="ALL">All Claim Statuses</option>
              {ALL_CLAIM_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          )}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search claim #, patient, policy..."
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

      {/* Tables */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading Insurance &amp; TPA data...</span>
          </div>
        ) : activeTab === 'claims' ? (
          pagedClaims.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No insurance claims found. Add an insurer, register a patient policy, then submit a claim.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Claim # / Date</th>
                    <th className="py-2.5 px-4 text-start">Patient</th>
                    <th className="py-2.5 px-4 text-start">Policy &amp; TPA</th>
                    <th className="py-2.5 px-4 text-start">Claimed / Approved / Settled</th>
                    <th className="py-2.5 px-4 text-start">Status</th>
                    <th className="py-2.5 px-4 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedClaims.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedClaim(c)}
                      className={`cursor-pointer ${
                        selectedClaim?.id === c.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">{c.claimNumber}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">{formatIsoDateToDDMMYYYY(c.claimIsoDate)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{c.patientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{c.patientUhid}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium">{c.companyName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{c.policyNumber}{c.invoiceNumber ? ` · Inv ${c.invoiceNumber}` : ''}</div>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <div>Claimed: <strong>{formatINR(c.claimAmountInr)}</strong></div>
                        <div className="text-[11px] text-slate-500">
                          App: {formatINR(c.approvedAmountInr)} · Settled: {formatINR(c.settledAmountInr)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getClaimBadge(c.status)}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDecisionModal(c)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3 h-3 shrink-0" />
                            Update Status
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              aria-label={`Delete ${c.claimNumber}`}
                              onClick={() =>
                                actor &&
                                void deleteInsuranceClaim(c, actor).then(() => {
                                  setSuccess(`Deleted claim ${c.claimNumber}.`);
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
          )
        ) : activeTab === 'policies' ? (
          pagedPolicies.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No patient policies recorded yet. Click <strong>Add Policy</strong> to link a patient with an insurer.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-4 text-start">Policy #</th>
                    <th className="py-2.5 px-4 text-start">Patient</th>
                    <th className="py-2.5 px-4 text-start">Insurer / TPA</th>
                    <th className="py-2.5 px-4 text-start">Sum Insured</th>
                    <th className="py-2.5 px-4 text-start">Validity</th>
                    <th className="py-2.5 px-4 text-start">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedPolicies.map((pol) => (
                    <tr key={pol.id}>
                      <td className="py-3 px-4 font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">
                        {pol.policyNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold">{pol.patientName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{pol.patientUhid}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium">{pol.companyName}</div>
                        {pol.tpaName && <div className="text-[11px] text-slate-500">TPA: {pol.tpaName}</div>}
                      </td>
                      <td className="py-3 px-4 font-semibold tabular-nums">{formatINR(pol.sumInsuredInr)}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatIsoDateToDDMMYYYY(pol.validFromIsoDate)} – {formatIsoDateToDDMMYYYY(pol.validToIsoDate)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Policy status for ${pol.policyNumber}`}
                          value={pol.status}
                          onChange={(e) =>
                            actor &&
                            void updatePatientPolicyStatus(pol, e.target.value as PolicyStatus, actor).then(() => {
                              setSuccess(`Updated policy ${pol.policyNumber} status.`);
                              void loadData();
                            })
                          }
                          className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold"
                        >
                          {ALL_POLICY_STATUSES.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : pagedCompanies.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No empanelled insurance companies or TPAs yet. Click <strong>Add Insurer / TPA</strong> in the toolbar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-4 text-start">Code</th>
                  <th className="py-2.5 px-4 text-start">Company / TPA Name</th>
                  <th className="py-2.5 px-4 text-start">Type</th>
                  <th className="py-2.5 px-4 text-start">Contact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedCompanies.map((comp) => (
                  <tr key={comp.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-[#0B4A8B] dark:text-blue-400">
                      {comp.companyCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{comp.name}</div>
                      {comp.tpaName && <div className="text-[11px] text-slate-500">TPA Desk: {comp.tpaName}</div>}
                    </td>
                    <td className="py-3 px-4">{comp.companyType}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {comp.contactPerson || '—'} {comp.phone ? `· ${comp.phone}` : ''}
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

      {/* Add Insurer/TPA Modal */}
      {companyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Add Insurance Company / TPA</h2>
              <button type="button" onClick={() => setCompanyModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveCompany(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Code *</label>
                  <input type="text" required placeholder="e.g. STAR-TPA" value={compCode} onChange={(e) => setCompCode(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Category *</label>
                  <select value={compType} onChange={(e) => setCompType(e.target.value as InsuranceCompanyType)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {ALL_INSURANCE_COMPANY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Insurer / TPA Name *</label>
                  <input type="text" required value={compName} onChange={(e) => setCompName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Linked TPA Name</label>
                  <input type="text" value={compTpaName} onChange={(e) => setCompTpaName(e.target.value)} placeholder="e.g. Medi Assist / MDIndia" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Contact Person</label>
                  <input type="text" value={compContact} onChange={(e) => setCompContact(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input type="tel" value={compPhone} onChange={(e) => setCompPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setCompanyModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingCompany} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingCompany ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {savingCompany ? 'Saving...' : 'Save Insurer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Patient Policy Modal */}
      {policyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Add Patient Insurance Policy</h2>
              <button type="button" onClick={() => setPolicyModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSavePolicy(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Patient *</label>
                  <select required value={polPatientId} onChange={(e) => setPolPatientId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    <option value="">Select patient...</option>
                    {activePatients.map((p) => (
                      <option key={p.id} value={p.id}>{p.uhid} · {p.fullName}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Insurer / TPA *</label>
                  <select required value={polCompanyId} onChange={(e) => setPolCompanyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    <option value="">Select company...</option>
                    {activeCompanies.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} ({c.companyType})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Policy Number *</label>
                  <input type="text" required value={polNumber} onChange={(e) => setPolNumber(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Sum Insured (₹) *</label>
                  <input type="number" min={0} required value={polSumInsured} onChange={(e) => setPolSumInsured(Number(e.target.value || 0))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Valid From *</label>
                  <input type="date" required value={polValidFrom} onChange={(e) => setPolValidFrom(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Valid To *</label>
                  <input type="date" required value={polValidTo} onChange={(e) => setPolValidTo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setPolicyModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingPolicy} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingPolicy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
                  {savingPolicy ? 'Saving...' : 'Save Policy'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submit Claim Modal */}
      {claimModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Submit Insurance / TPA Claim</h2>
              <button type="button" onClick={() => setClaimModalOpen(false)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveClaim(e)} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Patient Policy *</label>
                <select required value={clmPolicyId} onChange={(e) => setClmPolicyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">Select policy...</option>
                  {policies.map((p) => (
                    <option key={p.id} value={p.id}>{p.policyNumber} · {p.patientName} ({p.companyName})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Claim Date *</label>
                  <input type="date" required value={clmIsoDate} onChange={(e) => setClmIsoDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Claim Amount (₹) *</label>
                  <input type="number" min={1} required value={clmAmountInr} onChange={(e) => setClmAmountInr(Number(e.target.value || 0))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Invoice # (Optional)</label>
                <input type="text" placeholder="e.g. INV-2026-000001" value={clmInvoiceNo} onChange={(e) => setClmInvoiceNo(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Diagnosis / Treatment Summary</label>
                <input type="text" value={clmSummary} onChange={(e) => setClmSummary(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setClaimModalOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingClaim} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingClaim ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <FilePlus2 className="w-3.5 h-3.5 shrink-0" />}
                  {savingClaim ? 'Submitting...' : 'Submit Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Claim Decision Modal */}
      {decisionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-bold">Update Claim · {decisionTarget.claimNumber}</h2>
              <button type="button" onClick={() => setDecisionTarget(null)} className="p-1.5 rounded-lg text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveDecision(e)} className="mt-4 space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                Patient: <strong>{decisionTarget.patientName}</strong> · Claimed: <strong>{formatINR(decisionTarget.claimAmountInr)}</strong>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Claim Status *</label>
                <select value={decStatus} onChange={(e) => setDecStatus(e.target.value as ClaimStatus)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  {ALL_CLAIM_STATUSES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              {decStatus !== 'Rejected' && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Approved (₹)</label>
                    <input type="number" min={0} max={decisionTarget.claimAmountInr} value={decApprovedInr} onChange={(e) => setDecApprovedInr(Number(e.target.value || 0))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Settled (₹)</label>
                    <input type="number" min={0} max={decisionTarget.claimAmountInr} value={decSettledInr} onChange={(e) => setDecSettledInr(Number(e.target.value || 0))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums" />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">TPA Remarks</label>
                <textarea rows={2} value={decRemarks} onChange={(e) => setDecRemarks(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setDecisionTarget(null)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"><X className="w-3.5 h-3.5 shrink-0" />Cancel</button>
                <button type="submit" disabled={savingDecision} className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-60" style={{ backgroundColor: 'var(--theme-primary)', color: 'var(--theme-primary-text)' }}>
                  {savingDecision ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
                  {savingDecision ? 'Updating...' : 'Save Claim Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
