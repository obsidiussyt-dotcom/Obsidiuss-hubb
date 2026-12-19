import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BadgeCheck,
  Award,
  Check,
  X,
  Trash2,
  RefreshCw,
  Download,
  Star,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  Search,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  fetchUploadsSnapshot,
  updateUploadAdminMeta,
  deletePublicUpload,
  UPLOAD_CATEGORY_LABELS,
} from '../../utils/uploadsService';
import type { PublicUpload, UploadStatus } from '../../types';

export const AdminUploadsPanel: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [uploads, setUploads] = useState<PublicUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | UploadStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await fetchUploadsSnapshot(user?.id);
      setUploads(snap.uploads);
      setSchemaMissing(snap.schemaMissing);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to load public uploads.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user?.id, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePatch = async (
    uploadId: string,
    patch: { status?: UploadStatus; featured?: boolean; verified?: boolean },
    successMsg: string
  ) => {
    setBusyId(uploadId);
    try {
      await updateUploadAdminMeta(uploadId, patch);
      setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, ...patch } : u)));
      showToast(successMsg, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (uploadId: string) => {
    setBusyId(uploadId);
    try {
      await deletePublicUpload(uploadId, true);
      setUploads((prev) => prev.filter((u) => u.id !== uploadId));
      setConfirmDeleteId(null);
      showToast('Public upload deleted.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete upload.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const u of uploads) {
      if (u.status === 'pending') pending += 1;
      else if (u.status === 'rejected') rejected += 1;
      else approved += 1;
    }
    return { all: uploads.length, pending, approved, rejected };
  }, [uploads]);

  const visible = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return uploads.filter((u) => {
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.title.toLowerCase().includes(q) ||
        u.ownerName.toLowerCase().includes(q) ||
        u.category.toLowerCase().includes(q)
      );
    });
  }, [uploads, statusFilter, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Public Uploads Moderation
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Approve or reject submissions, assign Verified and Featured badges, or remove files.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-900 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {schemaMissing && (
        <div className="p-3.5 rounded-sm border border-amber-200 bg-amber-50 text-xs text-amber-900">
          Run <code className="font-mono">20261218000007_upload_reviews_downloads_admin.sql</code> in Supabase to activate approval status and badge updates.
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'approved', label: `Approved (${counts.approved})` },
              { id: 'rejected', label: `Rejected (${counts.rejected})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[34px] px-3 py-1 rounded-sm border text-xs font-semibold tabular-nums transition-colors ${
                statusFilter === f.id
                  ? 'border-zinc-950 bg-zinc-950 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-zinc-950'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by title or author..."
            className="w-full min-h-[36px] pl-8 pr-3 py-1 rounded-sm border border-slate-300 bg-white text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
          />
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded-sm bg-white">
          Loading public uploads...
        </div>
      ) : visible.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-sm bg-white">
          No public uploads match this filter.
        </div>
      ) : (
        <div className="border border-slate-200 rounded-sm bg-white divide-y divide-slate-200">
          {visible.map((u) => {
            const busy = busyId === u.id;
            return (
              <div
                key={u.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-zinc-950 truncate">
                      {u.title}
                    </span>
                    <span className="text-[11px] font-mono text-blue-700">
                      {UPLOAD_CATEGORY_LABELS[u.category]} · v{u.version}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-sm border ${
                        u.status === 'approved'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : u.status === 'pending'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {u.status}
                    </span>
                    {u.verified && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-blue-700">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        VERIFIED
                      </span>
                    )}
                    {u.featured && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-semibold text-amber-700">
                        <Award className="w-3.5 h-3.5" />
                        FEATURED
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 tabular-nums">
                    <span>By {u.ownerName}</span>
                    <span>{new Date(u.createdAt).toLocaleDateString()}</span>
                    <span className="inline-flex items-center gap-1">
                      <Download className="w-3 h-3" />
                      {u.downloadsCount}
                    </span>
                    {u.ratingCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-zinc-800">
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                        {u.ratingAvg.toFixed(1)} ({u.ratingCount})
                      </span>
                    )}
                    {u.scanVerdict && (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          u.scanVerdict === 'CLEAN' || u.scanVerdict === 'LOW_RISK'
                            ? 'text-emerald-700'
                            : u.scanVerdict === 'SUSPICIOUS'
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {u.scanVerdict === 'CLEAN' || u.scanVerdict === 'LOW_RISK' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <ShieldAlert className="w-3 h-3" />
                        )}
                        {u.scanVerdict}
                      </span>
                    )}
                    {u.downloadUrl && (
                      <a
                        href={u.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Link
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {u.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePatch(u.id, { status: 'approved' }, 'Upload approved.')}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                  )}
                  {u.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePatch(u.id, { status: 'rejected' }, 'Upload rejected.')}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatch(
                        u.id,
                        { verified: !u.verified },
                        u.verified ? 'Verified badge removed.' : 'Upload marked Verified.'
                      )
                    }
                    className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm border text-xs font-semibold disabled:opacity-50 ${
                      u.verified
                        ? 'border-blue-700 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-zinc-950'
                    }`}
                  >
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>{u.verified ? 'Unverify' : 'Verify'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePatch(
                        u.id,
                        { featured: !u.featured },
                        u.featured ? 'Removed from Featured.' : 'Upload marked Featured.'
                      )
                    }
                    className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm border text-xs font-semibold disabled:opacity-50 ${
                      u.featured
                        ? 'border-amber-600 bg-amber-50 text-amber-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-zinc-950'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>{u.featured ? 'Unfeature' : 'Feature'}</span>
                  </button>

                  {confirmDeleteId === u.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(u.id)}
                        className="min-h-[34px] px-2.5 rounded-sm bg-rose-600 text-white text-xs font-semibold"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] px-2 rounded-sm border border-slate-300 text-xs text-slate-700"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(u.id)}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                      title="Delete upload"
                      aria-label={`Delete ${u.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
