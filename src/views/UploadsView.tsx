import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Upload,
  Plus,
  Search,
  RefreshCw,
  User as UserIcon,
  LogIn,
  Database,
  Package,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  fetchUploadsSnapshot,
  toggleUploadLike,
  toggleUploadSave,
  deletePublicUpload,
  UPLOAD_CATEGORY_LABELS,
} from '../utils/uploadsService';
import { UploadCard } from '../components/UploadCard';
import { CreateUploadModal } from '../components/CreateUploadModal';
import { UploadDetailModal } from '../components/UploadDetailModal';
import type { PublicUpload, UploadCategory } from '../types';
import type { NavigateOptions } from '../App';

interface UploadsViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

const FILTER_CATEGORIES: Array<'all' | UploadCategory> = [
  'all',
  'minecraft',
  'android',
  'pc-software',
  'source-code',
  'dev-tools',
  'tutorials',
  'files',
  'other',
];

export const UploadsView: React.FC<UploadsViewProps> = ({ onNavigate }) => {
  const { user, openAuthModal } = useAuth();
  const { isAdmin } = useData();
  const { showToast } = useToast();

  const [uploads, setUploads] = useState<PublicUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | UploadCategory>('all');
  const [sortBy, setSortBy] = useState<
    'newest' | 'most-liked' | 'most-downloaded' | 'highest-rated' | 'title'
  >('newest');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedUpload, setSelectedUpload] = useState<PublicUpload | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PublicUpload | null>(null);

  const loadUploads = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const snap = await fetchUploadsSnapshot(user?.id);
      setUploads(snap.uploads);
      setSchemaMissing(snap.schemaMissing);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load public uploads.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadUploads();
  }, [loadUploads]);

  useEffect(() => {
    if (!selectedUpload) return;
    const latest = uploads.find((u) => u.id === selectedUpload.id) || null;
    setSelectedUpload(latest);
  }, [uploads, selectedUpload?.id]);

  const handleOpenCreateModal = () => {
    if (!user) {
      showToast('Sign in with Supabase to publish a public upload.', 'info');
      openAuthModal('signin');
      return;
    }
    setCreateModalOpen(true);
  };

  const handleToggleLike = async (upload: PublicUpload) => {
    if (!user) {
      showToast('Sign in with Supabase to like uploads.', 'info');
      openAuthModal('signin');
      return;
    }
    setBusyId(upload.id);
    try {
      const nowLiked = await toggleUploadLike(upload.id, upload.likedByMe);
      setUploads((prev) =>
        prev.map((u) =>
          u.id === upload.id
            ? {
                ...u,
                likedByMe: nowLiked,
                likesCount: Math.max(0, u.likesCount + (nowLiked ? 1 : -1)),
              }
            : u
        )
      );
      showToast(nowLiked ? 'Added to liked uploads.' : 'Removed like.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update like.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSave = async (upload: PublicUpload) => {
    if (!user) {
      showToast('Sign in with Supabase to save uploads.', 'info');
      openAuthModal('signin');
      return;
    }
    setBusyId(upload.id);
    try {
      const nowSaved = await toggleUploadSave(upload.id, upload.savedByMe);
      setUploads((prev) =>
        prev.map((u) => (u.id === upload.id ? { ...u, savedByMe: nowSaved } : u))
      );
      showToast(nowSaved ? 'Saved to your profile.' : 'Removed from saved uploads.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not save upload.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    try {
      await deletePublicUpload(pendingDelete.id, isAdmin);
      setUploads((prev) => prev.filter((u) => u.id !== pendingDelete.id));
      if (selectedUpload?.id === pendingDelete.id) {
        setSelectedUpload(null);
      }
      showToast('Upload removed.', 'info');
      setPendingDelete(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete upload.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUploadUpdated = useCallback(
    (uploadId: string, patch: Partial<PublicUpload>) => {
      setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, ...patch } : u)));
    },
    []
  );

  const filteredUploads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = uploads.filter((item) => {
      const canSeeUnapproved = Boolean(isAdmin || (user && item.userId === user.id));
      if (item.status !== 'approved' && !canSeeUnapproved) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.ownerName.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      if (sortBy === 'most-liked') return b.likesCount - a.likesCount;
      if (sortBy === 'most-downloaded') return b.downloadsCount - a.downloadsCount;
      if (sortBy === 'highest-rated') return b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount;
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [uploads, searchQuery, categoryFilter, sortBy, isAdmin, user]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
              Public Uploads
            </h1>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              ({filteredUploads.length})
            </span>
          </div>
          <p className="text-sm text-slate-600">
            Community software, mods, APKs, tools, and shared files linked to member accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <UserIcon className="w-3.5 h-3.5 text-slate-600" />
              <span>My Profile</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {user ? <Upload className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
            <span>{user ? 'Publish Upload' : 'Sign In to Upload'}</span>
          </button>
        </div>
      </div>

      {schemaMissing && (
        <div className="p-4 rounded-md border border-amber-200 bg-amber-50 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Public uploads tables are not created in Supabase yet.</p>
              <p className="text-amber-800 mt-0.5">
                Run <code className="font-mono">20261218000004_community_uploads.sql</code> in a blank Supabase SQL Editor tab, then refresh.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadUploads()}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-amber-300 text-amber-950 font-semibold hover:bg-amber-100 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-md border border-rose-200 bg-rose-50 text-xs font-medium text-rose-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void loadUploads()}
            className="px-3 py-1.5 rounded bg-white border border-rose-200 text-rose-800 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-sm border border-slate-200 bg-slate-50/70">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, author, tag, or description..."
            className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-sm bg-white border border-slate-200 text-sm text-zinc-950 placeholder-slate-400 focus:outline-none focus:border-blue-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | UploadCategory)}
            className="min-h-[40px] px-3 py-1.5 rounded-sm bg-white border border-slate-200 text-xs font-semibold text-zinc-900 focus:outline-none focus:border-blue-700"
          >
            {FILTER_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All Categories' : UPLOAD_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort uploads"
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as
                  | 'newest'
                  | 'most-liked'
                  | 'most-downloaded'
                  | 'highest-rated'
                  | 'title'
              )
            }
            className="min-h-[40px] px-3 py-1.5 rounded-sm bg-white border border-slate-200 text-xs font-semibold text-zinc-900 focus:outline-none focus:border-blue-700"
          >
            <option value="newest">Newest First</option>
            <option value="most-downloaded">Most Downloaded</option>
            <option value="highest-rated">Highest Rated</option>
            <option value="most-liked">Most Liked</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-72 rounded-md border border-slate-200 bg-slate-50" />
          ))}
        </div>
      ) : filteredUploads.length === 0 ? (
        <div className="p-10 text-center rounded-md border border-slate-200 bg-white space-y-3">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-950">
            {uploads.length === 0
              ? 'No public uploads yet'
              : 'No matching uploads found'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {uploads.length === 0
              ? 'Sign in with Supabase to publish the first mod, tool, or file.'
              : 'Try adjusting your search or category filter.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {uploads.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('all');
                }}
                className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-zinc-900"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{user ? 'Publish Upload' : 'Sign In to Upload'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredUploads.map((upload) => (
            <UploadCard
              key={upload.id}
              upload={upload}
              canDelete={Boolean(isAdmin || (user && user.id === upload.userId))}
              busyActionId={busyId}
              onSelect={setSelectedUpload}
              onToggleLike={handleToggleLike}
              onToggleSave={handleToggleSave}
              onDelete={setPendingDelete}
              onOpenAuthor={(uid) => onNavigate?.('user', { userId: uid })}
            />
          ))}
        </div>
      )}

      <CreateUploadModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(created) => {
          setUploads((prev) => [created, ...prev]);
        }}
      />

      <UploadDetailModal
        upload={selectedUpload}
        canDelete={Boolean(
          isAdmin || (user && selectedUpload && user.id === selectedUpload.userId)
        )}
        busy={Boolean(selectedUpload && busyId === selectedUpload.id)}
        onClose={() => setSelectedUpload(null)}
        onToggleLike={handleToggleLike}
        onToggleSave={handleToggleSave}
        onDelete={setPendingDelete}
        onUploadUpdated={handleUploadUpdated}
        onOpenAuthor={(uid) => {
          setSelectedUpload(null);
          onNavigate?.('user', { userId: uid });
        }}
      />

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
          onClick={() => setPendingDelete(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="animate-modal-pop w-full max-w-sm rounded-lg bg-white border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-zinc-950">Delete Public Upload?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove <strong className="text-zinc-950">{pendingDelete.title}</strong> and its likes from Supabase.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[36px] px-4 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyId === pendingDelete.id ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
