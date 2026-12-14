import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  FileUp,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../context/I18nContext';
import { formatReadableFirestoreError } from '../../firebase/errors';
import type { HospitalNotice, NoticeCategory } from '../../types/hospital';
import { getTodayIsoDate } from '../../utils/formatters';
import {
  downloadDataUrl,
  formatIsoDateToDDMMYYYY,
  isNoticeNew,
  MAX_NOTICE_FILE_BYTES,
  readNoticeAttachmentFile,
  sanitizeExternalUrl,
} from '../../utils/mediaHelpers';
import {
  createHospitalNotice,
  deleteHospitalNotice,
  fetchPublicNotices,
  updateHospitalNotice,
} from '../../utils/noticesService';

interface AdminNoticesPanelProps {
  externalCreateTrigger?: number;
}

export const AdminNoticesPanel: React.FC<AdminNoticesPanelProps> = ({
  externalCreateTrigger = 0,
}) => {
  const { profile } = useAuth();
  const { dict } = useI18n();

  const [notices, setNotices] = useState<HospitalNotice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Create/Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('results_announcements');
  const [publishedIsoDate, setPublishedIsoDate] = useState(getTodayIsoDate());
  const [linkUrl, setLinkUrl] = useState('');
  const [fileDataUrl, setFileDataUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileMimeType, setFileMimeType] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [readingFile, setReadingFile] = useState(false);

  const loadNotices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchPublicNotices(100);
      setNotices(items);
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Unable to load notices from Firestore.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  useEffect(() => {
    if (externalCreateTrigger > 0) {
      resetForm();
      setFormOpen(true);
    }
  }, [externalCreateTrigger]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory('results_announcements');
    setPublishedIsoDate(getTodayIsoDate());
    setLinkUrl('');
    setFileDataUrl('');
    setFileName('');
    setFileMimeType('');
  };

  const handleOpenEdit = (item: HospitalNotice) => {
    setError(null);
    setSuccess(null);
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setPublishedIsoDate(item.publishedIsoDate);
    setLinkUrl(item.linkUrl ?? '');
    setFileDataUrl(item.fileDataUrl ?? '');
    setFileName(item.fileName ?? '');
    setFileMimeType(item.fileMimeType ?? '');
    setFormOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setReadingFile(true);
    try {
      const encoded = await readNoticeAttachmentFile(file, MAX_NOTICE_FILE_BYTES);
      setFileDataUrl(encoded.dataUrl);
      setFileName(encoded.fileName);
      setFileMimeType(encoded.mimeType);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setReadingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError(null);
    setSuccess(null);

    if (title.trim().length < 2) {
      setError('Notice title must be at least 2 characters.');
      return;
    }

    const sanitizedLink = linkUrl.trim() ? sanitizeExternalUrl(linkUrl) : null;
    if (linkUrl.trim() && !sanitizedLink) {
      setError('Please enter a valid http:// or https:// link URL.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        category,
        publishedIsoDate,
        linkUrl: sanitizedLink ?? '',
        fileDataUrl,
        fileName,
        fileMimeType,
      };

      if (editingId) {
        await updateHospitalNotice(editingId, payload, profile.uid, profile.username);
        setSuccess(`Updated notice "${payload.title}" in Firestore.`);
      } else {
        await createHospitalNotice(payload, profile.uid, profile.username);
        setSuccess(`Published notice "${payload.title}" to Firestore.`);
      }

      resetForm();
      setFormOpen(false);
      await loadNotices();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to save notice to Firestore.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item: HospitalNotice) => {
    if (!profile) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteHospitalNotice(item.id, item.title, profile.uid, profile.username);
      setSuccess(`Deleted notice "${item.title}".`);
      await loadNotices();
    } catch (err) {
      setError(formatReadableFirestoreError(err, 'Failed to delete notice.'));
    }
  };

  const totalPages = Math.max(1, Math.ceil(notices.length / pageSize));
  const pagedNotices = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return notices.slice(start, start + pageSize);
  }, [notices, page, totalPages]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Public Notices &amp; Announcements Manager
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Published notices appear immediately on the public marquee bar, two-column notice board, and staff notifications bell.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadNotices()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {dict.common.refresh}
          </button>

          <button
            type="button"
            onClick={() => {
              if (formOpen) {
                setFormOpen(false);
                resetForm();
              } else {
                resetForm();
                setFormOpen(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-3.5 py-2 text-xs font-semibold text-white transition"
          >
            <Plus className="w-3.5 h-3.5" />
            {formOpen ? dict.common.close : dict.admin.createNotice}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Public Notice' : 'Publish New Public Notice'}
            </h4>
            <button
              type="button"
              aria-label="Close notice form"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="p-1 rounded text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label
                htmlFor="notice-title-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Notice Title
              </label>
              <input
                id="notice-title-input"
                type="text"
                required
                minLength={2}
                maxLength={200}
                placeholder="e.g. OPD Winter Schedule & Cardiology Camp Circular"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="notice-category-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Category Column
              </label>
              <select
                id="notice-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="results_announcements">Results &amp; Announcements</option>
                <option value="important_notices">Important Notices</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="notice-date-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Published Date (NEW badge active for 7 days)
              </label>
              <input
                id="notice-date-input"
                type="date"
                required
                value={publishedIsoDate}
                onChange={(e) => setPublishedIsoDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="notice-link-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                External Link URL (optional)
              </label>
              <input
                id="notice-link-input"
                type="url"
                placeholder="https://example.org/circular.pdf"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Attachment File (optional, max 500 KB)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{readingFile ? 'Encoding...' : 'Upload File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />
                </label>

                {fileName && (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 text-xs font-medium text-[#0B4A8B] dark:text-blue-300">
                    <span className="max-w-[160px] truncate">{fileName}</span>
                    <button
                      type="button"
                      aria-label="Remove attachment"
                      onClick={() => {
                        setFileDataUrl('');
                        setFileName('');
                        setFileMimeType('');
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                resetForm();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || readingFile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B4A8B] hover:bg-[#093C72] px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-60 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              {submitting ? dict.common.saving : dict.admin.saveNotice}
            </button>
          </div>
        </form>
      )}

      {/* Notices Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4 text-start">Notice Title</th>
                <th className="py-3 px-4 text-start">Category</th>
                <th className="py-3 px-4 text-start">Published Date</th>
                <th className="py-3 px-4 text-start">Attachment / Link</th>
                <th className="py-3 px-4 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={5} className="py-3.5 px-4">
                      <div className="h-5 w-full rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : pagedNotices.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No public notices published yet. Click &ldquo;{dict.admin.createNotice}&rdquo; to publish one.
                  </td>
                </tr>
              ) : (
                pagedNotices.map((item) => {
                  const hasFile = Boolean(item.fileDataUrl?.startsWith('data:'));
                  const safeLink = item.linkUrl
                    ? sanitizeExternalUrl(item.linkUrl)
                    : null;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {item.title}
                          </span>
                          {isNoticeNew(item.publishedIsoDate) && (
                            <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                              {dict.publicHome.newBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {item.category === 'results_announcements'
                          ? dict.publicHome.resultsColumnTitle
                          : dict.publicHome.importantColumnTitle}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatIsoDateToDDMMYYYY(item.publishedIsoDate)}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {hasFile ? (
                          <button
                            type="button"
                            onClick={() =>
                              downloadDataUrl(
                                item.fileDataUrl!,
                                item.fileName || 'notice-attachment',
                              )
                            }
                            className="inline-flex items-center gap-1 text-[#0B4A8B] dark:text-blue-400 font-medium hover:underline"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {item.fileName || 'File'}
                          </button>
                        ) : safeLink ? (
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#0B4A8B] dark:text-blue-400 font-medium hover:underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            External Link
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Bell className="w-3.5 h-3.5" />
                            Text Notice
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3 h-3" />
                            {dict.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-900/60 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3 h-3" />
                            {dict.common.delete}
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

        <div className="flex items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
          <span className="tabular-nums">
            {dict.common.showing} {pagedNotices.length} {dict.common.of} {notices.length} (
            {dict.common.page} {Math.min(page, totalPages)} {dict.common.of} {totalPages})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              {dict.common.prev}
            </button>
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
    </div>
  );
};
