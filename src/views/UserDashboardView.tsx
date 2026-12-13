import React, { useState, useEffect, useCallback } from 'react';
import {
  User as UserIcon,
  Bookmark,
  Download,
  MessageSquare,
  Edit3,
  Calendar,
  Save,
  Shield,
  Trash2,
  Camera,
  Star,
  Clock,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { Resource, Comment, ResourceRating, UserProfile } from '../types';
import { UserAvatar } from '../components/UserAvatar';
import { RoleBadge } from '../components/RoleBadge';
import type { NavigateOptions } from '../App';

interface UserDashboardViewProps {
  onSelectResource: (resource: Resource) => void;
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  openAuth: () => void;
}

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        if (dataUrl.length > 180000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (dataUrl.length > 190000) {
          reject(new Error('Image is still too large after compression.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const UserDashboardView: React.FC<UserDashboardViewProps> = ({
  onSelectResource,
  setCurrentTab,
  onNavigate,
  openAuth,
}) => {
  const { user, profile, loading: authLoading, updateProfileData, toggleBookmark, downloadHistory, isAdmin } = useAuth();
  const {
    resources,
    discussions,
    deleteDiscussion,
    deleteComment,
    deleteResourceRating,
    getUserActivityComments,
    getUserActivityReviews,
  } = useData();
  const { showToast } = useToast();

  const activeProfile = profile || (user ? ({
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Community Member',
    email: user.email || '',
    photoURL: user.photoURL || '',
    role: (isAdmin ? 'Creator' : 'Member') as UserProfile['role'],
    bio: '',
    discordHandle: '',
    youtubeHandle: '',
    downloadsCount: 0,
    joinedAt: new Date().toISOString(),
    bookmarks: [],
  } as UserProfile) : null);

  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState(activeProfile?.displayName || '');
  const [photoURL, setPhotoURL] = useState(activeProfile?.photoURL || '');
  const [bio, setBio] = useState(activeProfile?.bio || '');
  const [discordHandle, setDiscordHandle] = useState(activeProfile?.discordHandle || '');
  const [youtubeHandle, setYoutubeHandle] = useState(activeProfile?.youtubeHandle || '');
  const [processingAvatar, setProcessingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);

  const [activeTab, setActiveTab] = useState<'bookmarks' | 'history' | 'posts' | 'reviews'>('bookmarks');

  const [userComments, setUserComments] = useState<{ comment: Comment; discussionTitle: string }[]>([]);
  const [userReviews, setUserReviews] = useState<(ResourceRating & { resourceTitle: string })[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  useEffect(() => {
    if (activeProfile) {
      setDisplayName(activeProfile.displayName || '');
      setPhotoURL(activeProfile.photoURL || '');
      setBio(activeProfile.bio || '');
      setDiscordHandle(activeProfile.discordHandle || '');
      setYoutubeHandle(activeProfile.youtubeHandle || '');
    }
  }, [activeProfile?.displayName, activeProfile?.photoURL, activeProfile?.bio, activeProfile?.discordHandle, activeProfile?.youtubeHandle]);

  const loadUserActivity = useCallback(async () => {
    if (!activeProfile) return;
    setLoadingActivity(true);
    try {
      const [cmts, revs] = await Promise.all([
        getUserActivityComments(activeProfile.uid),
        getUserActivityReviews(activeProfile.uid),
      ]);
      setUserComments(cmts);
      setUserReviews(revs);
    } catch {
      // ignore non-critical
    } finally {
      setLoadingActivity(false);
    }
  }, [activeProfile?.uid, getUserActivityComments, getUserActivityReviews]);

  useEffect(() => {
    loadUserActivity();
  }, [loadUserActivity]);

  if (authLoading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center space-y-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-500 font-medium">Checking session...</p>
      </div>
    );
  }

  if (!activeProfile) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-14 h-14 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center mx-auto">
          <UserIcon className="w-7 h-7" />
        </div>
        <h2 className="font-display text-2xl font-bold text-zinc-950">Sign In to Access Your Profile</h2>
        <p className="text-xs text-slate-600 max-w-sm mx-auto">
          Customize your username, avatar, and bio, and view your bookmarks, download history, comments, and reviews.
        </p>
        <button
          onClick={openAuth}
          className="px-6 py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
        >
          Sign In
        </button>
      </div>
    );
  }

  const curProfile = profile || activeProfile;
  const bookmarkedResources = resources.filter((r) => curProfile.bookmarks?.includes(r.id));
  const userDiscussions = discussions.filter((d) => d.authorId === curProfile.uid);

  const persistedActivity = curProfile.downloadActivity || [];
  const persistedIds = new Set(persistedActivity.map((a: { resourceId: string }) => a.resourceId));
  const localOnlyDownloads = resources
    .filter((r) => downloadHistory.includes(r.id) && !persistedIds.has(r.id))
    .map((r) => ({
      resourceId: r.id,
      resourceTitle: r.title,
      resourceVersion: r.version,
      resourceCategory: r.category,
      downloadedAt: '',
    }));
  const combinedDownloadActivity = [...persistedActivity, ...localOnlyDownloads];

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP).', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('Image file must be under 8 MB.', 'error');
      return;
    }
    setProcessingAvatar(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      setPhotoURL(dataUrl);
      showToast('Profile picture ready. Click Save Profile to apply.', 'success');
    } catch {
      showToast('Could not process image. Try a smaller PNG or JPG.', 'error');
    } finally {
      setProcessingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      showToast('Username cannot be empty.', 'error');
      return;
    }
    setSaving(true);
    try {
      await updateProfileData({
        displayName: cleanName,
        photoURL: photoURL.trim(),
        bio: bio.trim(),
        discordHandle: discordHandle.trim(),
        youtubeHandle: youtubeHandle.trim(),
      });
      setIsEditing(false);
      showToast('Profile updated.', 'success');
    } catch {
      showToast('Could not save profile changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10 animate-fade-up">
      {/* Profile Overview Card */}
      <div className="rounded-lg border border-slate-200 p-6 sm:p-8 bg-white flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <div className="rounded-lg border border-slate-200 bg-white shrink-0 overflow-hidden">
            <UserAvatar
              src={curProfile.photoURL}
              name={curProfile.displayName}
              sizeClass="w-20 h-20 text-2xl"
              className="rounded-md bg-white"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950">
                {curProfile.displayName}
              </h1>
              <RoleBadge role={curProfile.role} size="sm" />
            </div>

            <p className="text-xs text-slate-600 max-w-lg leading-relaxed">
              {curProfile.bio || 'No bio added yet. Click Edit Profile to introduce yourself.'}
            </p>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1 tabular-nums">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-blue-700" /> Joined{' '}
                {new Date(curProfile.joinedAt).toLocaleDateString()}
              </span>
              {curProfile.discordHandle && (
                <span className="text-blue-700 font-medium">Discord: {curProfile.discordHandle}</span>
              )}
              {curProfile.youtubeHandle && (
                <span className="text-zinc-900 font-medium">YouTube: {curProfile.youtubeHandle}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 w-full md:w-auto">
          <button
            onClick={() => {
              setIsEditing(!isEditing);
              setDisplayName(curProfile.displayName);
              setPhotoURL(curProfile.photoURL || '');
              setBio(curProfile.bio || '');
              setDiscordHandle(curProfile.discordHandle || '');
              setYoutubeHandle(curProfile.youtubeHandle || '');
            }}
            className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-zinc-900 text-xs font-semibold transition-colors"
          >
            <Edit3 className="w-4 h-4 text-blue-700" />
            <span>{isEditing ? 'Cancel Edit' : 'Edit Profile'}</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => setCurrentTab('admin')}
              className="flex-1 md:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Shield className="w-4 h-4" />
              <span>Admin Panel</span>
            </button>
          )}
        </div>
      </div>

      {/* Edit Profile Form */}
      {isEditing && (
        <form
          onSubmit={handleSaveProfile}
          className="p-6 sm:p-7 rounded-lg bg-white border border-blue-200 space-y-5 animate-modal-pop"
        >
          <h3 className="font-display text-sm font-bold text-zinc-950 flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-blue-700" />
            <span>Customize Your Profile</span>
          </h3>

          {/* Avatar Upload Section */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <UserAvatar
              src={photoURL}
              name={displayName || curProfile.displayName}
              sizeClass="w-16 h-16 text-xl"
              className="rounded-lg border border-slate-200 shrink-0"
            />
            <div className="flex-1 space-y-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{processingAvatar ? 'Processing...' : 'Upload Profile Picture'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarFileChange}
                    disabled={processingAvatar}
                    className="hidden"
                  />
                </label>
                {photoURL && (
                  <button
                    type="button"
                    onClick={() => setPhotoURL('')}
                    className="px-3 py-2 rounded-md bg-white hover:bg-rose-50 border border-slate-200 text-slate-600 hover:text-rose-600 text-xs font-semibold transition-colors"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
              <input
                type="url"
                value={photoURL.startsWith('data:') ? '' : photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder={
                  photoURL.startsWith('data:')
                    ? 'Custom uploaded image selected (or paste an https:// image URL to replace)'
                    : 'Or paste an https:// avatar image URL'
                }
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Username / Display Name *
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                placeholder="Your community username"
                className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs focus:bg-white focus:outline-none focus:border-blue-700"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Discord Handle</label>
              <input
                type="text"
                value={discordHandle}
                onChange={(e) => setDiscordHandle(e.target.value)}
                maxLength={80}
                placeholder="@username"
                className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs focus:bg-white focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">YouTube Handle</label>
              <input
                type="text"
                value={youtubeHandle}
                onChange={(e) => setYoutubeHandle(e.target.value)}
                maxLength={80}
                placeholder="@channel"
                className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs focus:bg-white focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Short Bio</label>
              <span className="text-xs font-mono tabular-nums text-slate-400">{bio.length}/600</span>
            </div>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder="Write a short bio"
              className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="px-4 py-2 rounded-md text-xs font-semibold text-slate-500 hover:text-zinc-950"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || processingAvatar}
              className="flex items-center gap-1.5 px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Metric Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 tabular-nums">
        <div className="p-4 rounded-lg border border-slate-200 bg-white text-center">
          <span className="text-xs text-slate-500 font-medium">
            Saved Bookmarks
          </span>
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono mt-1">
            {curProfile.bookmarks?.length || 0}
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white text-center">
          <span className="text-xs text-slate-500 font-medium">
            Total Downloads
          </span>
          <div className="font-display text-2xl font-bold text-blue-700 font-mono mt-1">
            {curProfile.downloadsCount || 0}
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white text-center">
          <span className="text-xs text-slate-500 font-medium">
            Forum Topics
          </span>
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono mt-1">
            {userDiscussions.length + userComments.length}
          </div>
        </div>

        <div className="p-4 rounded-lg border border-slate-200 bg-white text-center">
          <span className="text-xs text-slate-500 font-medium">
            Resource Reviews
          </span>
          <div className="font-display text-2xl font-bold text-blue-700 font-mono mt-1">
            {userReviews.length}
          </div>
        </div>
      </div>

      {/* Activity Tabs */}
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('bookmarks')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'bookmarks'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-zinc-950 hover:bg-slate-100'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Bookmarks ({bookmarkedResources.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'history'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-zinc-950 hover:bg-slate-100'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Downloads ({combinedDownloadActivity.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('posts')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'posts'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-zinc-950 hover:bg-slate-100'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Topics &amp; Comments ({userDiscussions.length + userComments.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('reviews')}
              className={`flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                activeTab === 'reviews'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 hover:text-zinc-950 hover:bg-slate-100'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>My Reviews ({userReviews.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={loadUserActivity}
            disabled={loadingActivity}
            className="p-2 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-zinc-950 transition-colors shrink-0"
            title="Refresh activity"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingActivity ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {activeTab === 'bookmarks' && (
          <div>
            {bookmarkedResources.length === 0 ? (
              <div className="p-12 text-center rounded-lg bg-white border border-slate-200 space-y-3">
                <Bookmark className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-zinc-950">No bookmarked resources</p>
                <p className="text-xs text-slate-500">
                  Save tools and downloads to find them quickly here.
                </p>
                <button
                  onClick={() => setCurrentTab('resources')}
                  className="px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                >
                  Browse Resources
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {bookmarkedResources.map((res) => (
                  <div
                    key={res.id}
                    onClick={() => onSelectResource(res)}
                    className="group rounded-lg bg-white border border-slate-200 hover:border-zinc-400 overflow-hidden cursor-pointer flex flex-col justify-between transition-colors"
                  >
                    <div>
                      <div className="relative h-36 w-full bg-slate-100 overflow-hidden border-b border-slate-200">
                        {res.thumbnailUrl ? (
                          <img
                            src={res.thumbnailUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                            <Download className="w-8 h-8 text-blue-600" />
                          </div>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBookmark(res.id);
                          }}
                          className="absolute top-2 right-2 p-1.5 rounded-md bg-white text-blue-700 border border-slate-200"
                          title="Remove bookmark"
                        >
                          <Bookmark className="w-3.5 h-3.5 fill-current" />
                        </button>
                      </div>
                      <div className="p-4">
                        <h4 className="text-sm font-bold text-zinc-950 group-hover:text-blue-700 transition-colors truncate">
                          {res.title}
                        </h4>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {res.description}
                        </p>
                      </div>
                    </div>
                    <div className="p-4 pt-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectResource(res);
                        }}
                        className="w-full py-2 rounded-md bg-slate-100 hover:bg-blue-700 text-xs font-semibold text-zinc-900 hover:text-white transition-colors flex items-center justify-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <div>
            {combinedDownloadActivity.length === 0 ? (
              <div className="p-12 text-center rounded-lg bg-white border border-slate-200 space-y-3">
                <Download className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-zinc-950">No download activity yet</p>
                <p className="text-xs text-slate-500">
                  Packages you download while signed in will be logged to your account activity.
                </p>
                <button
                  onClick={() => setCurrentTab('resources')}
                  className="px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                >
                  Explore Releases
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {combinedDownloadActivity.map((item) => {
                  const res = resources.find((r) => r.id === item.resourceId);
                  return (
                    <div
                      key={item.resourceId}
                      onClick={() => res && onSelectResource(res)}
                      className={`p-4 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4 transition-colors ${
                        res ? 'hover:border-zinc-400 cursor-pointer' : 'opacity-80'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {res?.thumbnailUrl ? (
                          <img
                            src={res.thumbnailUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-md object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                            <Download className="w-4 h-4 text-blue-700" />
                          </div>
                        )}
                        <div>
                          <h4 className="text-xs font-bold text-zinc-950">
                            {res?.title || item.resourceTitle}
                          </h4>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                            {(res?.version || item.resourceVersion) && (
                              <span>{res?.version || item.resourceVersion}</span>
                            )}
                            {(res?.category || item.resourceCategory) && (
                              <span>· {res?.category || item.resourceCategory}</span>
                            )}
                            {item.downloadedAt && (
                              <span className="flex items-center gap-1 text-slate-400">
                                · <Clock className="w-3 h-3" />{' '}
                                {new Date(item.downloadedAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {res ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectResource(res);
                          }}
                          className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors shrink-0"
                        >
                          Open Package
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 font-mono">Archived</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'posts' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-600 tabular-nums">
                Your Forum Topics ({userDiscussions.length})
              </h3>
              {userDiscussions.length === 0 ? (
                <div className="p-8 text-center rounded-lg bg-white border border-slate-200 space-y-2">
                  <p className="text-xs text-slate-500">You have not created any forum topics yet.</p>
                  <button
                    onClick={() => setCurrentTab('community')}
                    className="px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                  >
                    Start a Discussion
                  </button>
                </div>
              ) : (
                userDiscussions.map((disc) => (
                  <div
                    key={disc.id}
                    className="p-4 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4"
                  >
                    <div
                      onClick={() =>
                        onNavigate
                          ? onNavigate('community', { threadId: disc.id })
                          : setCurrentTab('community')
                      }
                      className="cursor-pointer flex-1"
                    >
                      <h4 className="text-xs font-bold text-zinc-950 hover:text-blue-700 transition-colors">
                        {disc.title}
                      </h4>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {disc.category} · {disc.repliesCount || 0} replies · {disc.likesCount || 0} likes
                      </p>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteDiscussion(disc.id);
                        showToast('Topic deleted.', 'info');
                      }}
                      className="p-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
                      title="Delete topic"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-600 tabular-nums">
                Your Discussion Comments ({userComments.length})
              </h3>
              {loadingActivity ? (
                <div className="h-20 rounded-lg bg-slate-50 border border-slate-200" />
              ) : userComments.length === 0 ? (
                <div className="p-8 text-center rounded-lg border border-slate-200 bg-white text-xs text-slate-500">
                  No replies or comments posted in discussions yet.
                </div>
              ) : (
                userComments.map(({ comment, discussionTitle }) => (
                  <div
                    key={comment.id}
                    className="p-4 rounded-lg border border-slate-200 bg-white flex items-start justify-between gap-4"
                  >
                    <div
                      onClick={() =>
                        onNavigate
                          ? onNavigate('community', { threadId: comment.discussionId })
                          : setCurrentTab('community')
                      }
                      className="cursor-pointer flex-1 space-y-1"
                    >
                      <div className="flex items-center gap-2 text-xs text-blue-700 font-semibold">
                        <span>Replied in: {discussionTitle}</span>
                        <ExternalLink className="w-3 h-3" />
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{comment.content}</p>
                      <span className="text-xs text-slate-400 font-mono tabular-nums block">
                        {new Date(comment.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteComment(comment.discussionId, comment.id);
                        setUserComments((prev) =>
                          prev.filter((item) => item.comment.id !== comment.id)
                        );
                        showToast('Comment deleted.', 'info');
                      }}
                      className="p-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors shrink-0"
                      title="Delete comment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'reviews' && (
          <div className="space-y-3">
            {loadingActivity ? (
              <div className="h-20 rounded-lg bg-slate-50 border border-slate-200" />
            ) : userReviews.length === 0 ? (
              <div className="p-12 text-center rounded-lg border border-slate-200 bg-white space-y-3">
                <Star className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-zinc-950">No resource reviews yet</p>
                <p className="text-xs text-slate-500">
                  Open any resource and visit the Ratings tab to submit a star rating and review.
                </p>
                <button
                  onClick={() => setCurrentTab('resources')}
                  className="px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                >
                  Browse Resources
                </button>
              </div>
            ) : (
              userReviews.map((rev) => {
                const res = resources.find((r) => r.id === rev.resourceId);
                return (
                  <div
                    key={`${rev.resourceId}-${rev.userId}`}
                    className="p-4 rounded-lg bg-white border border-slate-200 flex items-start justify-between gap-4"
                  >
                    <div
                      onClick={() => res && onSelectResource(res)}
                      className={`flex-1 space-y-1.5 ${res ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-zinc-950 hover:text-blue-700 transition-colors">
                          {rev.resourceTitle}
                        </span>
                        <div className="flex items-center gap-0.5 text-blue-700">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3 h-3 ${s <= rev.stars ? 'fill-current' : 'text-slate-300'}`}
                            />
                          ))}
                        </div>
                      </div>
                      {rev.review ? (
                        <p className="text-xs text-slate-700 leading-relaxed">{rev.review}</p>
                      ) : (
                        <p className="text-xs text-slate-400 italic">Star rating only (no text)</p>
                      )}
                      <span className="text-xs text-slate-400 font-mono tabular-nums block">
                        Submitted {new Date(rev.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await deleteResourceRating(rev.resourceId, rev.userId);
                        setUserReviews((prev) =>
                          prev.filter((item) => item.resourceId !== rev.resourceId)
                        );
                        showToast('Review deleted.', 'info');
                      }}
                      className="p-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors shrink-0"
                      title="Delete review"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
