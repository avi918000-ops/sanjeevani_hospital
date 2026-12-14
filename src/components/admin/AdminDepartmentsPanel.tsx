import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import type { DepartmentRecord } from '../../types/hospital';
import {
  createDepartment,
  deleteDepartment,
  fetchDepartments,
  seedDefaultDepartments,
  toggleDepartmentActive,
  updateDepartment,
} from '../../utils/departmentsService';
import { formatDateDDMMYYYY } from '../../utils/formatters';
import type { DepartmentPayloadInput } from '../../utils/phase6Helpers';

interface AdminDepartmentsPanelProps {
  externalCreateTrigger?: number;
}

const EMPTY_FORM: DepartmentPayloadInput = {
  code: '',
  name: '',
  headOfDepartment: '',
  locationFloor: '',
  phoneExtension: '',
  description: '',
};

export const AdminDepartmentsPanel: React.FC<AdminDepartmentsPanelProps> = ({
  externalCreateTrigger = 0,
}) => {
  const { profile } = useAuth();

  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<DepartmentRecord | null>(null);
  const [form, setForm] = useState<DepartmentPayloadInput>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchDepartments();
      setDepartments(list);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to load departments.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    if (externalCreateTrigger > 0) {
      setEditingTarget(null);
      setForm(EMPTY_FORM);
      setModalOpen(true);
    }
  }, [externalCreateTrigger]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return departments.filter((d) => {
      if (statusFilter === 'ACTIVE' && !d.active) return false;
      if (statusFilter === 'INACTIVE' && d.active) return false;
      if (!q) return true;
      return (
        d.code.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.headOfDepartment.toLowerCase().includes(q) ||
        d.locationFloor.toLowerCase().includes(q)
      );
    });
  }, [departments, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, totalPages]);

  const openCreateModal = () => {
    setEditingTarget(null);
    setForm(EMPTY_FORM);
    setError(null);
    setSuccess(null);
    setModalOpen(true);
  };

  const openEditModal = (dept: DepartmentRecord) => {
    setEditingTarget(dept);
    setForm({
      code: dept.code,
      name: dept.name,
      headOfDepartment: dept.headOfDepartment,
      locationFloor: dept.locationFloor,
      phoneExtension: dept.phoneExtension,
      description: dept.description,
    });
    setError(null);
    setSuccess(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const actor = {
        uid: profile.uid,
        username: profile.username,
        role: profile.role,
      };
      if (editingTarget) {
        await updateDepartment(editingTarget, form, actor);
        setSuccess(`Department "${form.name.trim()}" updated.`);
      } else {
        const created = await createDepartment(form, actor);
        setSuccess(`Department "${created.name}" (${created.code}) created.`);
      }
      setModalOpen(false);
      await loadDepartments();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save department.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (dept: DepartmentRecord) => {
    if (!profile) return;
    setBusyId(dept.id);
    setError(null);
    setSuccess(null);
    try {
      await toggleDepartmentActive(dept, {
        uid: profile.uid,
        username: profile.username,
        role: profile.role,
      });
      setSuccess(
        `Department "${dept.name}" marked as ${dept.active ? 'Inactive' : 'Active'}.`,
      );
      await loadDepartments();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to change department status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (dept: DepartmentRecord) => {
    if (!profile) return;
    setBusyId(dept.id);
    setError(null);
    setSuccess(null);
    try {
      await deleteDepartment(dept, {
        uid: profile.uid,
        username: profile.username,
        role: profile.role,
      });
      setSuccess(`Department "${dept.name}" deleted.`);
      await loadDepartments();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete department.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedDefaults = async () => {
    if (!profile) return;
    setSeeding(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await seedDefaultDepartments(departments, {
        uid: profile.uid,
        username: profile.username,
        role: profile.role,
      });
      setSuccess(
        res.createdCount > 0
          ? `Added ${res.createdCount} standard hospital departments (${res.skippedCount} already present).`
          : 'All standard hospital departments are already configured.',
      );
      await loadDepartments();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to seed standard departments.'));
    } finally {
      setSeeding(false);
    }
  };

  const activeCount = useMemo(() => departments.filter((d) => d.active).length, [departments]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Hospital Department Management
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure clinical & diagnostic departments, department heads, floor locations, and phone extensions ({activeCount} active / {departments.length} total).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding || loading}
            onClick={() => void handleSeedDefaults()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Seeding...' : 'Load Standard Departments'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDepartments()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            data-testid="add-department-btn"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition hover:opacity-95 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--theme-primary)',
              color: 'var(--theme-primary-text)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Department
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search departments"
            placeholder="Search code, name, HOD, location..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <select
          aria-label="Filter departments by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Only</option>
          <option value="INACTIVE">Inactive Only</option>
        </select>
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

      {/* Departments Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Head / Lead</th>
                <th className="py-3 px-4">Location &amp; Ext</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="py-3.5 px-4">
                      <div className="h-5 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : paginated.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    <Building2 className="w-8 h-8 mx-auto mb-2 text-slate-400 opacity-70" />
                    No hospital departments match your filters. Click &ldquo;Add Department&rdquo; or &ldquo;Load Standard Departments&rdquo;.
                  </td>
                </tr>
              ) : (
                paginated.map((dept) => {
                  const isBusy = busyId === dept.id;
                  return (
                    <tr
                      key={dept.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {dept.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {dept.name}
                        </div>
                        {dept.description && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 max-w-xs">
                            {dept.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {dept.headOfDepartment || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <div>{dept.locationFloor || '—'}</div>
                        {dept.phoneExtension && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {dept.phoneExtension}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            dept.active
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {dept.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDateDDMMYYYY(dept.updatedAt ?? dept.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditModal(dept)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleActive(dept)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Power className="w-3 h-3 shrink-0" />
                            <span>{dept.active ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${dept.name}`}
                            onClick={() => void handleDelete(dept)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2 py-1 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            Showing {paginated.length} of {filtered.length} departments (Page{' '}
            {Math.min(page, totalPages)} of {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingTarget ? 'Edit department' : 'Add department'}
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingTarget ? `Edit Department: ${editingTarget.code}` : 'New Hospital Department'}
              </h3>
              <button
                type="button"
                aria-label="Close department modal"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="dept-code"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Department Code *
                  </label>
                  <input
                    id="dept-code"
                    type="text"
                    required
                    disabled={Boolean(editingTarget)}
                    placeholder="CARD"
                    value={form.code}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="dept-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Department Name *
                  </label>
                  <input
                    id="dept-name"
                    type="text"
                    required
                    placeholder="Cardiology"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="dept-hod"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Head of Department
                  </label>
                  <input
                    id="dept-hod"
                    type="text"
                    placeholder="Dr. A. Mehta"
                    value={form.headOfDepartment}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, headOfDepartment: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="dept-floor"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Floor / Wing Location
                  </label>
                  <input
                    id="dept-floor"
                    type="text"
                    placeholder="2nd Floor, Block A"
                    value={form.locationFloor}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, locationFloor: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="dept-ext"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Intercom / Phone Extension
                  </label>
                  <input
                    id="dept-ext"
                    type="text"
                    placeholder="Ext 201"
                    value={form.phoneExtension}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, phoneExtension: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="dept-desc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Scope &amp; Clinical Notes
                  </label>
                  <textarea
                    id="dept-desc"
                    rows={2}
                    placeholder="Outpatient, inpatient, and specialty diagnostics scope..."
                    value={form.description}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-95 disabled:opacity-60 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--theme-primary)',
                    color: 'var(--theme-primary-text)',
                  }}
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {submitting
                      ? 'Saving...'
                      : editingTarget
                        ? 'Save Changes'
                        : 'Create Department'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
