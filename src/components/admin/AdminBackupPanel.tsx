import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  Download,
  HardDriveDownload,
  Square,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBranding } from '../../context/BrandingContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import {
  BACKUP_COLLECTION_DESCRIPTORS,
  generateAndDownloadHospitalBackup,
  type BackupCollectionDescriptor,
  type HospitalBackupResult,
} from '../../utils/backupService';

const GROUPS: BackupCollectionDescriptor['group'][] = [
  'System & Admin',
  'Clinical & Inpatient',
  'Billing, Pharmacy & Lab',
  'HR, Insurance, Blood & Radiology',
];

export const AdminBackupPanel: React.FC = () => {
  const { profile } = useAuth();
  const { branding } = useBranding();

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    BACKUP_COLLECTION_DESCRIPTORS.map((d) => d.id),
  );
  const [exporting, setExporting] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string>('');
  const [progressCompleted, setProgressCompleted] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<HospitalBackupResult | null>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleGroup = (group: BackupCollectionDescriptor['group']) => {
    const groupIds = BACKUP_COLLECTION_DESCRIPTORS.filter((d) => d.group === group).map(
      (d) => d.id,
    );
    const allSelected = groupIds.every((id) => selectedSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !groupIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const selectAll = () => {
    setSelectedIds(BACKUP_COLLECTION_DESCRIPTORS.map((d) => d.id));
  };

  const clearAll = () => {
    setSelectedIds([]);
  };

  const handleExportJson = async () => {
    if (!profile) return;
    setExporting(true);
    setError(null);
    setProgressLabel('Starting backup...');
    setProgressCompleted(0);
    setProgressTotal(selectedIds.length);

    try {
      const result = await generateAndDownloadHospitalBackup({
        selectedCollectionIds: selectedIds,
        hospitalName: branding.hospitalName,
        appName: branding.appName,
        actor: {
          uid: profile.uid,
          username: profile.username,
          role: profile.role,
        },
        onProgress: (label, completed, total) => {
          setProgressLabel(label);
          setProgressCompleted(completed);
          setProgressTotal(total);
        },
      });
      setLastResult(result);
    } catch (err) {
      setError(
        formatReadableFirestoreError(err, 'Failed to generate JSON hospital backup.'),
      );
    } finally {
      setExporting(false);
    }
  };

  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressCompleted / progressTotal) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Full Hospital Data Backup (JSON)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Export Firestore collections for <strong>{branding.hospitalName}</strong> into a structured, timestamped JSON archive with ISO timestamps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={selectAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <CheckSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Select All ({BACKUP_COLLECTION_DESCRIPTORS.length})</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={clearAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 shrink-0" />
            <span>Clear Selection</span>
          </button>
          <button
            type="button"
            data-testid="export-json-backup-btn"
            disabled={exporting || selectedIds.length === 0}
            onClick={() => void handleExportJson()}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            {exporting
              ? `Exporting (${progressCompleted}/${progressTotal})...`
              : `Export Selected (${selectedIds.length}) to JSON`}
          </button>
        </div>
      </div>

      {exporting && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
            <span className="font-medium">{progressLabel}</span>
            <span className="tabular-nums font-semibold">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${progressPct}%`,
                backgroundColor: 'var(--theme-primary)',
              }}
            />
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

      {lastResult && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                JSON Backup Downloaded: <span className="font-mono">{lastResult.fileName}</span>
              </p>
              <p className="text-xs mt-0.5">
                Exported {lastResult.totalRecords} total records across{' '}
                {Object.keys(lastResult.collectionCounts).length} collections and recorded an audit entry.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400">
                  <th className="py-2 px-3">Collection</th>
                  <th className="py-2 px-3 text-right">Records Included</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {Object.entries(lastResult.collectionCounts).map(([colId, count]) => {
                  const desc = BACKUP_COLLECTION_DESCRIPTORS.find((d) => d.id === colId);
                  return (
                    <tr key={colId}>
                      <td className="py-1.5 px-3 text-slate-800 dark:text-slate-200">
                        <span className="font-medium">{desc?.label ?? colId}</span>{' '}
                        <span className="font-mono text-[11px] text-slate-500">({colId})</span>
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Collection Groups Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GROUPS.map((group) => {
          const items = BACKUP_COLLECTION_DESCRIPTORS.filter((d) => d.group === group);
          const selectedInGroup = items.filter((d) => selectedSet.has(d.id)).length;
          const allSelected = selectedInGroup === items.length;

          return (
            <div
              key={group}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    {group}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedInGroup} of {items.length} selected
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => toggleGroup(group)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {allSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#0B4A8B] dark:text-blue-400" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  {allSelected ? 'Uncheck Group' : 'Select Group'}
                </button>
              </div>

              <div className="space-y-1.5">
                {items.map((item) => {
                  const checked = selectedSet.has(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={exporting}
                          onChange={() => toggleItem(item.id)}
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                        <span className="text-slate-800 dark:text-slate-200 truncate font-medium">
                          {item.label}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {item.id}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <Download className="w-4 h-4 shrink-0 text-slate-500" />
        <span>
          Note: Each selected collection exports up to 1,000 most recent documents with all Firestore timestamps converted to standard ISO-8601 strings for portability.
        </span>
      </div>
    </div>
  );
};
