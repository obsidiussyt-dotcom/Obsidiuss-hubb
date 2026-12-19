import React, { useState, useEffect } from 'react';
import { ArrowLeft, MessageSquare, Shield, Package, Calendar } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { UserAvatar } from '../components/UserAvatar';
import { UploadCard } from '../components/UploadCard';
import { UploadDetailModal } from '../components/UploadDetailModal';
import { fetchProfileById, openDirectMessage } from '../utils/chatApi';
import {
  fetchUploadsSnapshot,
  toggleUploadLike,
  toggleUploadSave,
  deletePublicUpload,
} from '../utils/uploadsService';
import type { PublicUpload, UserProfile } from '../types';
import type { NavigateOptions } from '../App';

interface PublicProfileViewProps {
  userId: string;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

export const PublicProfileView: React.FC<PublicProfileViewProps> = ({ userId, onNavigate }) => {
  const { user, session, openAuthModal } = useAuth();
  const { isAdmin } = useData();
  const { showToast } = useToast();
  const token = session?.access_token || null;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [uploads, setUploads] = useState<PublicUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedUpload, setSelectedUpload] = useState<PublicUpload | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      fetchProfileById(userId, token).catch(() => ({ profile: null })),
      fetchUploadsSnapshot(user?.id || null).catch(() => ({ uploads: [], schemaMissing: false })),
    ])
      .then(([profRes, uploadRes]) => {
        if (cancelled) return;
        setProfile(profRes.profile);
        setUploads(uploadRes.uploads.filter((u) => u.userId === userId));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, token, user?.id]);

  const handleToggleLike = async (upload: PublicUpload) => {
    if (!user) {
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
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update like.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSave = async (upload: PublicUpload) => {
    if (!user) {
      openAuthModal('signin');
      return;
    }
    setBusyId(upload.id);
    try {
      const nowSaved = await toggleUploadSave(upload.id, upload.savedByMe);
      setUploads((prev) =>
        prev.map((u) => (u.id === upload.id ? { ...u, savedByMe: nowSaved } : u))
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save upload.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (upload: PublicUpload) => {
    setBusyId(upload.id);
    try {
      await deletePublicUpload(upload.id, isAdmin);
      setUploads((prev) => prev.filter((u) => u.id !== upload.id));
      if (selectedUpload?.id === upload.id) setSelectedUpload(null);
      showToast('Upload removed.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete upload.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartDm = async () => {
    if (!token) {
      openAuthModal('signin');
      return;
    }
    try {
      await openDirectMessage(token, userId);
      onNavigate?.('chat');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to open direct message.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        <div className="h-32 rounded-sm border border-slate-200 bg-slate-50" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="h-60 rounded-sm border border-slate-200 bg-slate-50" />
          <div className="h-60 rounded-sm border border-slate-200 bg-slate-50" />
        </div>
      </div>
    );
  }

  const displayName = profile?.displayName || uploads[0]?.ownerName || 'Member';
  const isMe = Boolean(user && user.id === userId);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <button
        type="button"
        onClick={() => onNavigate?.('uploads')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-zinc-950"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Uploads</span>
      </button>

      <section className="rounded-sm border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <UserAvatar
            name={displayName}
            src={profile?.avatarUrl}
            sizeClass="w-16 h-16 sm:w-20 sm:h-20 text-xl rounded-sm"
          />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-bold text-zinc-950 truncate">
                {displayName}
              </h1>
              {profile?.role === 'admin' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-blue-700">
                  <Shield className="w-3.5 h-3.5" />
                  <span>ADMIN</span>
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
              {profile?.bio || 'No bio added yet.'}
            </p>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-400">
              {profile?.createdAt && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Joined {new Date(profile.createdAt).toLocaleDateString()}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <Package className="w-3 h-3" />
                {uploads.length} public upload{uploads.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>

        <div className="shrink-0">
          {isMe ? (
            <button
              type="button"
              onClick={() => onNavigate?.('profile')}
              className="min-h-[40px] px-4 py-2 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-950"
            >
              Edit My Profile
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartDm()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Send Direct Message</span>
            </button>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="border-b border-slate-200 pb-3">
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Public Uploads by {displayName}
          </h2>
        </div>

        {uploads.length === 0 ? (
          <div className="p-10 rounded-sm border border-slate-200 bg-white text-center space-y-2">
            <Package className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-zinc-950">No public uploads yet</p>
            <p className="text-xs text-slate-500">
              Uploads published by {displayName} will appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {uploads.map((upload) => (
              <UploadCard
                key={upload.id}
                upload={upload}
                canDelete={Boolean(isAdmin || (user && upload.userId === user.id))}
                busyActionId={busyId}
                onSelect={setSelectedUpload}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onDelete={(u) => void handleDelete(u)}
                onOpenAuthor={(uid) => onNavigate?.('user', { userId: uid })}
              />
            ))}
          </div>
        )}
      </section>

      <UploadDetailModal
        upload={selectedUpload}
        canDelete={Boolean(isAdmin || (selectedUpload && user && selectedUpload.userId === user.id))}
        busy={Boolean(selectedUpload && busyId === selectedUpload.id)}
        onClose={() => setSelectedUpload(null)}
        onToggleLike={handleToggleLike}
        onToggleSave={handleToggleSave}
        onDelete={(u) => void handleDelete(u)}
        onUploadUpdated={(uploadId, patch) => {
          setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, ...patch } : u)));
          setSelectedUpload((prev) =>
            prev && prev.id === uploadId ? { ...prev, ...patch } : prev
          );
        }}
        onOpenAuthor={(uid) => {
          setSelectedUpload(null);
          onNavigate?.('user', { userId: uid });
        }}
      />
    </div>
  );
};
