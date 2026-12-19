import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  User as UserIcon,
  Heart,
  Bookmark,
  Upload,
  Plus,
  LogIn,
  LogOut,
  Check,
  RefreshCw,
  Shield,
  Package,
  Camera,
  MessageSquare,
  Edit3,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { UserAvatar } from '../components/UserAvatar';
import { UploadCard } from '../components/UploadCard';
import { CreateUploadModal } from '../components/CreateUploadModal';
import { UploadDetailModal } from '../components/UploadDetailModal';
import { uploadAvatarFile } from '../utils/chatApi';
import {
  fetchUploadsSnapshot,
  toggleUploadLike,
  toggleUploadSave,
  deletePublicUpload,
} from '../utils/uploadsService';
import type { PublicUpload } from '../types';
import type { NavigateOptions } from '../App';

interface ProfileViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

type ProfileTab = 'liked' | 'saved' | 'uploads';

export const ProfileView: React.FC<ProfileViewProps> = ({ onNavigate }) => {
  const {
    user,
    session,
    loading: authLoading,
    displayName,
    email,
    avatarUrl,
    bio,
    openAuthModal,
    updateProfile,
    signOut,
  } = useAuth();
  const { isAdmin } = useData();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ProfileTab>('liked');
  const [uploads, setUploads] = useState<PublicUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [bioDraft, setBioDraft] = useState(bio);
  const [avatarDraft, setAvatarDraft] = useState(avatarUrl);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedUpload, setSelectedUpload] = useState<PublicUpload | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PublicUpload | null>(null);

  useEffect(() => {
    setNameDraft(displayName);
    setBioDraft(bio);
    setAvatarDraft(avatarUrl);
  }, [displayName, bio, avatarUrl]);

  const loadUserUploads = useCallback(async () => {
    if (!user) {
      setUploads([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snap = await fetchUploadsSnapshot(user.id);
      setUploads(snap.uploads);
      setSchemaMissing(snap.schemaMissing);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to load your profile data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, showToast]);

  useEffect(() => {
    void loadUserUploads();
  }, [loadUserUploads]);

  useEffect(() => {
    if (!selectedUpload) return;
    const latest = uploads.find((u) => u.id === selectedUpload.id) || null;
    setSelectedUpload(latest);
  }, [uploads, selectedUpload?.id]);

  const likedUploads = useMemo(() => uploads.filter((u) => u.likedByMe), [uploads]);
  const savedUploads = useMemo(() => uploads.filter((u) => u.savedByMe), [uploads]);
  const myUploads = useMemo(
    () => (user ? uploads.filter((u) => u.userId === user.id) : []),
    [uploads, user]
  );

  const visibleList =
    activeTab === 'liked' ? likedUploads : activeTab === 'saved' ? savedUploads : myUploads;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !session?.access_token) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadAvatarFile(session.access_token, file);
      setAvatarDraft(url);
      if (!editingProfile) {
        const res = await updateProfile({ displayName, bio, avatarUrl: url });
        showToast(
          res.schemaMissing
            ? 'Avatar updated on account. Run the chat SQL migration to share it in chat.'
            : 'Avatar updated.',
          'success'
        );
      } else {
        showToast('Avatar uploaded. Click Save Profile to apply.', 'info');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Avatar upload failed.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await updateProfile({
        displayName: nameDraft,
        bio: bioDraft,
        avatarUrl: avatarDraft,
      });
      setEditingProfile(false);
      showToast(
        res.schemaMissing
          ? 'Profile saved to your account. Run the chat SQL migration to publish it to groups and chat.'
          : 'Profile updated.',
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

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
      showToast(nowLiked ? 'Added to liked uploads.' : 'Removed like.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update like.', 'error');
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
      showToast(nowSaved ? 'Saved to your profile.' : 'Removed from saved uploads.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update saved list.', 'error');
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

  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-36 rounded-sm border border-slate-200 bg-slate-50" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-sm border border-slate-200 bg-white p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-sm bg-zinc-950 text-white flex items-center justify-center mx-auto">
            <UserIcon className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl font-bold text-zinc-950">Member Profile</h1>
            <p className="text-sm text-slate-600">
              Sign in to customize your avatar and bio, join group chats, and manage your liked, saved, and published uploads.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('signup')}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-sm border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors"
            >
              <span>Create Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <section className="rounded-sm border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            <div className="relative group shrink-0">
              <UserAvatar
                name={editingProfile ? nameDraft || displayName : displayName}
                src={editingProfile ? avatarDraft : avatarUrl}
                sizeClass="w-16 h-16 sm:w-20 sm:h-20 text-xl rounded-sm"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="absolute inset-0 bg-zinc-950/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-[10px] font-semibold rounded-sm"
                title="Upload avatar image"
                aria-label="Upload avatar image"
              >
                <Camera className="w-4 h-4" />
                <span>{uploadingAvatar ? 'Uploading' : 'Change'}</span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarUpload(e)}
                className="hidden"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 truncate">
                  {displayName}
                </h1>
                {!editingProfile && (
                  <button
                    type="button"
                    onClick={() => setEditingProfile(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Edit profile</span>
                  </button>
                )}
              </div>

              <p className="text-xs text-slate-600 truncate">
                {email}
                {isAdmin && (
                  <>
                    {' · '}
                    <span className="text-zinc-950 font-semibold">Admin</span>
                  </>
                )}
              </p>

              <p className="text-sm text-slate-700 max-w-2xl leading-relaxed">
                {bio ? bio : <span className="text-slate-400 italic">No bio yet. Add a short introduction for groups and chat.</span>}
              </p>

              <p className="text-[11px] font-mono text-slate-400 tabular-nums pt-0.5">
                Member since {new Date(user.created_at).toLocaleDateString()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chat &amp; Groups</span>
              </button>
            )}
            {isAdmin && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-zinc-900 bg-white hover:bg-zinc-950 hover:text-white text-zinc-950 text-xs font-semibold transition-colors"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Manage Hub</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Publish Upload</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {editingProfile && (
          <form onSubmit={handleSaveProfile} className="pt-5 border-t border-slate-200 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-900 block">Display Name</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-900 block">
                  Avatar URL <span className="font-normal text-slate-500">(or upload image on avatar)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={avatarDraft}
                    onChange={(e) => setAvatarDraft(e.target.value)}
                    placeholder="https://... or upload from device"
                    className="flex-1 min-h-[40px] px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="min-h-[40px] px-3 rounded-sm border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-zinc-900 whitespace-nowrap"
                  >
                    {uploadingAvatar ? 'Uploading...' : 'Upload'}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-900">Bio</label>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {bioDraft.length}/300
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={300}
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                placeholder="Tell the community what you build, play, or share..."
                className="w-full px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700 resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingProfile(false);
                  setNameDraft(displayName);
                  setBioDraft(bio);
                  setAvatarDraft(avatarUrl);
                }}
                className="min-h-[38px] inline-flex items-center gap-1 px-4 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-5 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="grid grid-cols-3 gap-3 sm:gap-5">
        <button
          type="button"
          onClick={() => setActiveTab('liked')}
          className={`p-4 rounded-sm border text-left transition-colors ${
            activeTab === 'liked'
              ? 'border-zinc-950 bg-slate-50'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-600" />
            <span>Liked</span>
          </p>
          <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-1">
            {likedUploads.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('saved')}
          className={`p-4 rounded-sm border text-left transition-colors ${
            activeTab === 'saved'
              ? 'border-zinc-950 bg-slate-50'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-blue-700" />
            <span>Saved</span>
          </p>
          <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-1">
            {savedUploads.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('uploads')}
          className={`p-4 rounded-sm border text-left transition-colors ${
            activeTab === 'uploads'
              ? 'border-zinc-950 bg-slate-50'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-zinc-800" />
            <span>My Uploads</span>
          </p>
          <p className="font-mono text-2xl font-bold text-zinc-950 tabular-nums mt-1">
            {myUploads.length}
          </p>
        </button>
      </section>

      {schemaMissing && (
        <div className="p-4 rounded-sm border border-amber-200 bg-amber-50 text-xs text-amber-900">
          Run <code className="font-mono">20261218000004_community_uploads.sql</code> in a blank Supabase SQL Editor tab to activate public uploads, likes, and saved items.
        </div>
      )}

      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
          <div className="flex items-center gap-6">
            {[
              { id: 'liked' as const, label: `Liked (${likedUploads.length})` },
              { id: 'saved' as const, label: `Saved (${savedUploads.length})` },
              { id: 'uploads' as const, label: `My Uploads (${myUploads.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`pb-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap tabular-nums border-b-2 -mb-px ${
                  activeTab === tab.id
                    ? 'border-blue-700 text-zinc-950'
                    : 'border-transparent text-slate-500 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 pb-2">
            <button
              type="button"
              onClick={() => void loadUserUploads()}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-zinc-950"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('uploads')}
                className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Browse Public Uploads
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-72 rounded-sm border border-slate-200 bg-slate-50" />
            ))}
          </div>
        ) : visibleList.length === 0 ? (
          <div className="p-10 rounded-sm border border-slate-200 bg-white text-center space-y-3">
            <Package className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-zinc-950">
              {activeTab === 'liked'
                ? 'No liked uploads yet'
                : activeTab === 'saved'
                ? 'No saved uploads yet'
                : 'You have not published any uploads yet'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {activeTab === 'uploads'
                ? 'Publish a mod, tool, APK, source archive, or file to manage it here.'
                : 'Browse Public Uploads and tap Like or Save to keep track of items in your profile.'}
            </p>
            <div className="pt-1">
              {activeTab === 'uploads' ? (
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publish Upload</span>
                </button>
              ) : (
                onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('uploads')}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    <span>Explore Uploads</span>
                  </button>
                )
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleList.map((upload) => (
              <UploadCard
                key={upload.id}
                upload={upload}
                canDelete={Boolean(isAdmin || upload.userId === user.id)}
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
      </section>

      <CreateUploadModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(created) => {
          setUploads((prev) => [created, ...prev]);
          setActiveTab('uploads');
        }}
      />

      <UploadDetailModal
        upload={selectedUpload}
        canDelete={Boolean(isAdmin || (selectedUpload && selectedUpload.userId === user.id))}
        busy={Boolean(selectedUpload && busyId === selectedUpload.id)}
        onClose={() => setSelectedUpload(null)}
        onToggleLike={handleToggleLike}
        onToggleSave={handleToggleSave}
        onDelete={setPendingDelete}
        onUploadUpdated={(uploadId, patch) => {
          setUploads((prev) => prev.map((u) => (u.id === uploadId ? { ...u, ...patch } : u)));
        }}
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
            className="animate-modal-pop w-full max-w-sm rounded-sm bg-white border border-slate-200 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-zinc-950">Delete Public Upload?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove <strong className="text-zinc-950">{pendingDelete.title}</strong> from Supabase.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === pendingDelete.id}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[36px] px-4 py-1.5 rounded-sm bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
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
