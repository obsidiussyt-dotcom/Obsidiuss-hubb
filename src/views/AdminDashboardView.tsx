import React, { useState } from 'react';
import {
  Shield,
  Plus,
  Trash2,
  Edit,
  Pin,
  Lock,
  Unlock,
  Download,
  Bell,
  BarChart3,
  Star,
  FolderGit2,
  Tag,
  Flag,
  Mail,
  Upload,
  Eye,
  EyeOff,
  KeyRound,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Film,
  Database,
  Search,
  FileDown,
  Activity,
  ExternalLink,
  Copy,
  X,
  ArrowUpDown,
  FolderArchive,
  Users,
} from 'lucide-react';
import { useLocalPrefs } from '../context/LocalPrefsContext';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  Resource,
  ResourceRating,
  Project,
  Announcement,
  Comment,
  ResourceCategory,
} from '../types';
import { UserAvatar } from '../components/UserAvatar';
import { computeFileHashes } from '../utils/hashUtils';
import { exportJsonBackupToFolder } from '../utils/localFileStore';
import { AdminUploadsPanel } from '../components/admin/AdminUploadsPanel';
import { AdminCommunityPanel } from '../components/admin/AdminCommunityPanel';

interface AdminDashboardViewProps {
  setCurrentTab: (tab: string) => void;
}

type AdminTab =
  | 'resources'
  | 'public-uploads'
  | 'community-admin'
  | 'projects'
  | 'reels'
  | 'announcements'
  | 'categories'
  | 'reviews'
  | 'moderation'
  | 'feedback'
  | 'analytics';

function formatEta(elapsedMs: number, transferredBytes: number, totalBytes: number): string {
  if (elapsedMs < 600 || transferredBytes <= 0 || totalBytes <= transferredBytes) {
    return 'Calculating ETA';
  }
  const bytesPerMs = transferredBytes / elapsedMs;
  if (bytesPerMs <= 0) return 'Calculating ETA';
  const remainingSec = Math.ceil((totalBytes - transferredBytes) / bytesPerMs / 1000);
  if (remainingSec < 60) return `~${remainingSec}s remaining`;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `~${mins}m ${secs}s remaining`;
}

function generateStrongAdminKey(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return pool[arr[0] % pool.length];
  };
  const chars: string[] = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
  ];
  while (chars.length < 24) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    const j = arr[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function validateStrongPasscodeClient(passcode: string): string | null {
  const trimmed = passcode.trim();
  if (trimmed.length < 12) {
    return 'Passcode must be at least 12 characters long.';
  }
  const lower = trimmed.toLowerCase();
  const weak = ['password', 'passcode', '123456', 'qwerty', 'admin123', 'letmein', 'obsidiuss'];
  if (weak.some((w) => lower.includes(w))) {
    return 'Avoid common words or sequences. Use a generated key or long passphrase.';
  }
  let classes = 0;
  if (/[a-z]/.test(trimmed)) classes += 1;
  if (/[A-Z]/.test(trimmed)) classes += 1;
  if (/[0-9]/.test(trimmed)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(trimmed)) classes += 1;
  if (trimmed.length < 20 && classes < 3) {
    return 'Include at least 3 of: uppercase, lowercase, numbers, or symbols (or 20+ chars).';
  }
  return null;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  setCurrentTab,
}) => {
  const { displayName } = useLocalPrefs();
  const { user, session, openAuthModal, signOut: signOutSupabase } = useAuth();
  const {
    isAdmin,
    adminAuthSource,
    adminEmail,
    adminConfigured,
    adminEnvManaged,
    adminLoading,
    adminLockedUntil,
    adminSyncError,
    clearAdminSyncError,
    supabaseStatus,
    setupAdminPasscode,
    loginAdmin,
    logoutAdmin,
    changeAdminPasscode,
    refreshAdminStatus,
    refreshSupabaseStatus,
    pushHubToSupabase,
    resources,
    projects,
    announcements,
    discussions,
    categories,
    siteVisits,
    feedbackList,
    reportsList,
    storedFiles,
    storageMode,
    exportHubBackup,
    addResource,
    updateResource,
    deleteResource,
    addProject,
    updateProject,
    deleteProject,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement,
    addCategory,
    deleteCategory,
    updateDiscussion,
    deleteDiscussion,
    getCommentsForDiscussion,
    deleteComment,
    updateFeedbackStatus,
    deleteFeedback,
    updateReportStatus,
    deleteReport,
    getAllResourceRatings,
    deleteResourceRating,
    reels,
    createReel,
    deleteReel,
    uploadFileDetailed,
  } = useData();
  const { showToast } = useToast();

  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('resources');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const uploadAbortRef = React.useRef<AbortController | null>(null);

  // Admin Passcode Gate State
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState('');
  const [showPasscodeText, setShowPasscodeText] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showChangePasscode, setShowChangePasscode] = useState(false);
  const [curPasscodeInput, setCurPasscodeInput] = useState('');
  const [nextPasscodeInput, setNextPasscodeInput] = useState('');
  const [showNextPasscodeText, setShowNextPasscodeText] = useState(false);
  const [lockNowMs, setLockNowMs] = useState(() => Date.now());
  const [showSupabaseSetup, setShowSupabaseSetup] = useState(false);
  const [syncingSupabase, setSyncingSupabase] = useState(false);

  // Resource Form State
  const [isAddingResource, setIsAddingResource] = useState(false);
  const [editingResourceId, setEditingResourceId] = useState<string | null>(null);
  const [resTitle, setResTitle] = useState('');
  const [resDesc, setResDesc] = useState('');
  const [resCategory, setResCategory] = useState<ResourceCategory>('minecraft');
  const [resVersion, setResVersion] = useState('');
  const [resDownloadUrl, setResDownloadUrl] = useState('');
  const [resMirrorUrl, setResMirrorUrl] = useState('');
  const [resThumbnailUrl, setResThumbnailUrl] = useState('');
  const [resFileSize, setResFileSize] = useState('');
  const [resFeatured, setResFeatured] = useState(false);
  const [resChangelog, setResChangelog] = useState('');
  const [resRequirements, setResRequirements] = useState('');
  const [resSha256, setResSha256] = useState('');
  const [resMd5, setResMd5] = useState('');
  const [resTags, setResTags] = useState('');
  const [uploadingField, setUploadingField] = useState<
    'package' | 'thumbnail' | 'projectBanner' | 'reelVideo' | null
  >(null);
  const [uploadStats, setUploadStats] = useState<{
    percent: number;
    transferredMB: string;
    totalMB: string;
    stage: string;
    eta: string;
  }>({
    percent: 0,
    transferredMB: '0',
    totalMB: '0',
    stage: 'uploading',
    eta: '',
  });
  const [dragTarget, setDragTarget] = useState<'package' | 'thumbnail' | 'projectBanner' | null>(null);

  // Project Form State
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projTitle, setProjTitle] = useState('');
  const [projTagline, setProjTagline] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projCategory, setProjCategory] = useState('Minecraft Client');
  const [projStatus, setProjStatus] = useState<Project['status']>('Active');
  const [projBannerUrl, setProjBannerUrl] = useState('');
  const [projDemoUrl, setProjDemoUrl] = useState('');
  const [projGithubUrl, setProjGithubUrl] = useState('');
  const [projDownloadUrl, setProjDownloadUrl] = useState('');
  const [projTags, setProjTags] = useState('');
  const [projFeatured, setProjFeatured] = useState(false);

  // Announcement Form State
  const [isAddingAnnouncement, setIsAddingAnnouncement] = useState(false);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annExcerpt, setAnnExcerpt] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annCategory, setAnnCategory] = useState<Announcement['category']>('Update');
  const [annPinned, setAnnPinned] = useState(false);

  // Category Form State
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Comment Inspector State for Moderation
  const [inspectingDiscussionId, setInspectingDiscussionId] = useState<string | null>(null);
  const [inspectedComments, setInspectedComments] = useState<Comment[]>([]);

  // Catalog & Admin Filters + Bulk Operations
  const [resourceSearch, setResourceSearch] = useState('');
  const [resourceCatFilter, setResourceCatFilter] = useState<string>('all');
  const [resourceSort, setResourceSort] = useState<'newest' | 'downloads' | 'rating'>('newest');
  const [selectedResourceIds, setSelectedResourceIds] = useState<Set<string>>(new Set());

  // Reels Tab & Admin Quick-Publish Reel
  const [reelSearch, setReelSearch] = useState('');
  const [reelCatFilter, setReelCatFilter] = useState<string>('All');
  const [isAddingReel, setIsAddingReel] = useState(false);
  const [reelTitle, setReelTitle] = useState('');
  const [reelCategory, setReelCategory] = useState<
    'Showcase' | 'Minecraft' | 'Android' | 'Devlog' | 'Tutorial'
  >('Showcase');
  const [reelVideoUrl, setReelVideoUrl] = useState('');
  const [reelThumbUrl, setReelThumbUrl] = useState('');
  const [reelCaption, setReelCaption] = useState('');

  // Moderation & Inbox Filters
  const [reportStatusFilter, setReportStatusFilter] = useState<
    'all' | 'pending' | 'resolved' | 'dismissed'
  >('all');
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<
    'all' | 'new' | 'reviewed' | 'resolved'
  >('all');

  // Reviews Moderation State
  const [allReviews, setAllReviews] = useState<(ResourceRating & { resourceTitle: string })[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewStarFilter, setReviewStarFilter] = useState<number | 'all'>('all');

  const loadAllReviews = React.useCallback(async () => {
    setLoadingReviews(true);
    try {
      const list = await getAllResourceRatings();
      setAllReviews(list);
    } catch {
      // ignore
    } finally {
      setLoadingReviews(false);
    }
  }, [getAllResourceRatings]);

  React.useEffect(() => {
    if (isAdmin && (activeAdminTab === 'reviews' || activeAdminTab === 'moderation')) {
      loadAllReviews();
    }
  }, [isAdmin, activeAdminTab, loadAllReviews]);

  React.useEffect(() => {
    if (!adminLockedUntil || adminLockedUntil <= Date.now()) return;
    setLockNowMs(Date.now());
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLockNowMs(now);
      if (now >= adminLockedUntil) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [adminLockedUntil]);

  React.useEffect(() => {
    if (!inspectingDiscussionId) {
      setInspectedComments([]);
      return;
    }
    const unsub = getCommentsForDiscussion(inspectingDiscussionId, setInspectedComments);
    return () => unsub();
  }, [inspectingDiscussionId, getCommentsForDiscussion]);

  // Resumable Upload Handler (file picker or drag & drop) with ETA tracking
  const uploadTargetFile = async (
    file: File,
    target: 'package' | 'thumbnail' | 'projectBanner' | 'reelVideo'
  ) => {
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    const startedAt = Date.now();
    setUploadingField(target);
    setUploadStats({
      percent: 2,
      transferredMB: '0.00',
      totalMB: (file.size / (1024 * 1024)).toFixed(2),
      stage: file.type.startsWith('image/') ? 'compressing' : 'uploading',
      eta: 'Starting upload',
    });

    try {
      const folder =
        target === 'package' ? 'resources' : target === 'reelVideo' ? 'reels' : 'images';

      if (target === 'package') {
        const mb = (file.size / (1024 * 1024)).toFixed(2);
        if (!resFileSize) setResFileSize(`${mb} MB`);
        if (!resTitle.trim()) {
          const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          setResTitle(cleanTitle.slice(0, 120));
        }
        try {
          const { sha256, md5 } = await computeFileHashes(file);
          setResSha256(sha256);
          setResMd5(md5);
        } catch {
          // Non-fatal if hashing fails on very large stream
        }
      }

      const saved = await uploadFileDetailed(file, folder, {
        signal: controller.signal,
        allowDataUrlFallback: true,
        onProgress: (info) => {
          setUploadStats({
            percent: info.percent,
            transferredMB: (info.transferredBytes / (1024 * 1024)).toFixed(2),
            totalMB: (info.totalBytes / (1024 * 1024)).toFixed(2),
            stage: info.stage,
            eta: formatEta(Date.now() - startedAt, info.transferredBytes, info.totalBytes),
          });
        },
      });
      const url = saved.url;

      if (target === 'package') {
        setResDownloadUrl(url);
      } else if (target === 'thumbnail') {
        setResThumbnailUrl(url);
      } else if (target === 'projectBanner') {
        setProjBannerUrl(url);
      } else {
        setReelVideoUrl(url);
      }

      showToast(
        saved.supabaseError
          ? `Uploaded to Supabase Storage (metadata note: ${saved.supabaseError})`
          : 'Uploaded to Supabase Storage.',
        saved.supabaseError ? 'info' : 'success'
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        showToast('Upload cancelled.', 'info');
      } else {
        showToast(
          err?.message || 'File upload failed. Check sign-in status or paste a direct URL.',
          'error'
        );
      }
    } finally {
      uploadAbortRef.current = null;
      setUploadingField(null);
      setUploadStats({ percent: 0, transferredMB: '0', totalMB: '0', stage: 'uploading', eta: '' });
    }
  };

  const handleStorageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'package' | 'thumbnail' | 'projectBanner' | 'reelVideo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadTargetFile(file, target);
    e.target.value = '';
  };

  const handleDropUpload = async (
    e: React.DragEvent,
    target: 'package' | 'thumbnail' | 'projectBanner'
  ) => {
    e.preventDefault();
    setDragTarget(null);
    if (uploadingField) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await uploadTargetFile(file, target);
  };

  // Resource Handlers
  const resetResourceForm = () => {
    setIsAddingResource(false);
    setEditingResourceId(null);
    setResTitle('');
    setResDesc('');
    setResCategory('minecraft');
    setResVersion('');
    setResDownloadUrl('');
    setResMirrorUrl('');
    setResThumbnailUrl('');
    setResFileSize('');
    setResFeatured(false);
    setResChangelog('');
    setResRequirements('');
    setResSha256('');
    setResMd5('');
    setResTags('');
  };

  const handleEditResourceClick = (r: Resource) => {
    setEditingResourceId(r.id);
    setResTitle(r.title);
    setResDesc(r.description);
    setResCategory(r.category);
    setResVersion(r.version);
    setResDownloadUrl(r.downloadUrl);
    setResMirrorUrl(r.mirrorUrl || '');
    setResThumbnailUrl(r.thumbnailUrl || '');
    setResFileSize(r.fileSize);
    setResFeatured(r.featured);
    setResChangelog(r.changelog || '');
    setResRequirements(r.requirements || '');
    setResSha256(r.sha256 || '');
    setResMd5(r.md5 || '');
    setResTags((r.tags || []).join(', '));
    setIsAddingResource(true);
  };

  const handleCloneResourceClick = (r: Resource) => {
    setEditingResourceId(null);
    setResTitle(r.title);
    setResDesc(r.description);
    setResCategory(r.category);
    setResVersion(`${r.version}-next`);
    setResDownloadUrl(r.downloadUrl);
    setResMirrorUrl(r.mirrorUrl || '');
    setResThumbnailUrl(r.thumbnailUrl || '');
    setResFileSize(r.fileSize);
    setResFeatured(r.featured);
    setResChangelog('');
    setResRequirements(r.requirements || '');
    setResSha256('');
    setResMd5('');
    setResTags((r.tags || []).join(', '));
    setIsAddingResource(true);
    showToast('Cloned package details. Update the version and download link.', 'info');
  };

  const handleSaveResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resDownloadUrl.trim() || !resVersion.trim()) {
      showToast('Title, version, and download URL are required.', 'error');
      return;
    }

    const tagsArray = resTags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    try {
      if (editingResourceId) {
        await updateResource(editingResourceId, {
          title: resTitle.trim(),
          description: resDesc.trim(),
          category: resCategory,
          version: resVersion.trim(),
          downloadUrl: resDownloadUrl.trim(),
          mirrorUrl: resMirrorUrl.trim() || '',
          thumbnailUrl: resThumbnailUrl.trim(),
          fileSize: resFileSize.trim() || 'N/A',
          featured: resFeatured,
          changelog: resChangelog.trim(),
          requirements: resRequirements.trim(),
          sha256: resSha256.trim(),
          md5: resMd5.trim(),
          tags: tagsArray,
        });
        showToast('Resource updated.', 'success');
      } else {
        await addResource({
          title: resTitle.trim(),
          description: resDesc.trim(),
          category: resCategory,
          version: resVersion.trim(),
          downloadUrl: resDownloadUrl.trim(),
          mirrorUrl: resMirrorUrl.trim() || undefined,
          thumbnailUrl: resThumbnailUrl.trim(),
          fileSize: resFileSize.trim() || 'N/A',
          featured: resFeatured,
          changelog: resChangelog.trim(),
          requirements: resRequirements.trim(),
          sha256: resSha256.trim() || undefined,
          md5: resMd5.trim() || undefined,
          tags: tagsArray,
          authorId: 'local_admin',
          authorName: displayName === 'Guest' ? 'Obsidiuss' : displayName,
        });
        showToast('Resource published.', 'success');
      }
      resetResourceForm();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save resource.', 'error');
    }
  };

  // Project Handlers
  const resetProjectForm = () => {
    setIsAddingProject(false);
    setEditingProjectId(null);
    setProjTitle('');
    setProjTagline('');
    setProjDesc('');
    setProjCategory('Minecraft Client');
    setProjStatus('Active');
    setProjBannerUrl('');
    setProjDemoUrl('');
    setProjGithubUrl('');
    setProjDownloadUrl('');
    setProjTags('');
    setProjFeatured(false);
  };

  const handleEditProjectClick = (p: Project) => {
    setEditingProjectId(p.id);
    setProjTitle(p.title);
    setProjTagline(p.tagline);
    setProjDesc(p.description);
    setProjCategory(p.category);
    setProjStatus(p.status);
    setProjBannerUrl(p.bannerUrl || '');
    setProjDemoUrl(p.demoUrl || '');
    setProjGithubUrl(p.githubUrl || '');
    setProjDownloadUrl(p.downloadUrl || '');
    setProjTags((p.tags || []).join(', '));
    setProjFeatured(p.featured);
    setIsAddingProject(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim() || !projTagline.trim()) {
      showToast('Project title and tagline are required.', 'error');
      return;
    }

    const tagsArray = projTags
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    try {
      if (editingProjectId) {
        await updateProject(editingProjectId, {
          title: projTitle.trim(),
          tagline: projTagline.trim(),
          description: projDesc.trim(),
          category: projCategory.trim() || 'Application',
          status: projStatus,
          bannerUrl: projBannerUrl.trim(),
          demoUrl: projDemoUrl.trim() || undefined,
          githubUrl: projGithubUrl.trim() || undefined,
          downloadUrl: projDownloadUrl.trim() || undefined,
          tags: tagsArray,
          featured: projFeatured,
        });
        showToast('Project updated.', 'success');
      } else {
        await addProject({
          title: projTitle.trim(),
          tagline: projTagline.trim(),
          description: projDesc.trim(),
          category: projCategory.trim() || 'Application',
          status: projStatus,
          bannerUrl: projBannerUrl.trim(),
          demoUrl: projDemoUrl.trim() || undefined,
          githubUrl: projGithubUrl.trim() || undefined,
          downloadUrl: projDownloadUrl.trim() || undefined,
          tags: tagsArray,
          featured: projFeatured,
        });
        showToast('Project published.', 'success');
      }
      resetProjectForm();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save project.', 'error');
    }
  };

  // Announcement Handlers
  const resetAnnouncementForm = () => {
    setIsAddingAnnouncement(false);
    setEditingAnnouncementId(null);
    setAnnTitle('');
    setAnnExcerpt('');
    setAnnContent('');
    setAnnCategory('Update');
    setAnnPinned(false);
  };

  const handleEditAnnouncementClick = (ann: Announcement) => {
    setEditingAnnouncementId(ann.id);
    setAnnTitle(ann.title);
    setAnnExcerpt(ann.excerpt);
    setAnnContent(ann.content);
    setAnnCategory(ann.category);
    setAnnPinned(ann.pinned);
    setIsAddingAnnouncement(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annContent.trim()) {
      showToast('Title and content are required.', 'error');
      return;
    }

    const excerpt = annExcerpt.trim() || annContent.trim().slice(0, 150);

    try {
      if (editingAnnouncementId) {
        await updateAnnouncement(editingAnnouncementId, {
          title: annTitle.trim(),
          excerpt,
          content: annContent.trim(),
          category: annCategory,
          pinned: annPinned,
        });
        showToast('Announcement updated.', 'success');
      } else {
        await addAnnouncement({
          title: annTitle.trim(),
          excerpt,
          content: annContent.trim(),
          category: annCategory,
          pinned: annPinned,
          authorId: 'local_admin',
          authorName: displayName === 'Guest' ? 'Obsidiuss' : displayName,
        });
        showToast('Announcement published.', 'success');
      }
      resetAnnouncementForm();
    } catch {
      showToast('Failed to save announcement.', 'error');
    }
  };

  // Category Handler
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const slug = catSlug.trim() || catName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try {
      await addCategory({ name: catName.trim(), slug, description: catDesc.trim() });
      setCatName('');
      setCatSlug('');
      setCatDesc('');
      showToast('Category created.', 'success');
    } catch {
      showToast('Failed to create category.', 'error');
    }
  };

  // Starter Data Seeder for fresh databases
  const [seeding, setSeeding] = useState(false);
  const handleSeedStarterData = async () => {
    setSeeding(true);
    try {
      showToast('Seeding starter content to OBSIDIUSS HUB.', 'info');

      if (categories.length === 0) {
        await addCategory({
          name: 'Minecraft Mods & Clients',
          slug: 'minecraft',
          description: 'Custom clients, FPS boosters, and QoL mods',
        });
        await addCategory({
          name: 'Android Apps & APKs',
          slug: 'android',
          description: 'Native utility APKs and launchers',
        });
        await addCategory({
          name: 'PC Software & Tools',
          slug: 'pc-software',
          description: 'Desktop performance tools and scripts',
        });
      }

      if (resources.length === 0) {
        await addResource({
          title: 'Obsidian Client v2.4 (Performance & PVP)',
          description:
            'High-performance Minecraft client with optimized JVM flags, fast chunk loading, built-in keystrokes, and customizable HUD.',
          category: 'minecraft',
          version: '2.4.0',
          downloadUrl:
            'https://github.com/obsidiuss/obsidian-client/releases/download/v2.4.0/ObsidianClient-v2.4.0.jar',
          thumbnailUrl: '',
          fileSize: '18.4 MB',
          featured: true,
          changelog:
            '- 30% reduction in memory overhead\n- Smooth 240Hz frame pacing\n- Updated keystrokes and ping display',
          requirements: 'Java 17+ or Java 21, Minecraft 1.20.x or 1.21.x',
          tags: ['PVP', 'FPS Booster', 'Client', 'Fabric'],
          authorId: 'local_admin',
          authorName: 'Obsidiuss',
        });
        await addResource({
          title: 'CraftForge Android Launcher v1.8',
          description:
            'Native Android application enabling high-FPS portable Minecraft with Fabric mod loader support and on-screen gesture controls.',
          category: 'android',
          version: '1.8.2',
          downloadUrl:
            'https://github.com/obsidiuss/craftforge-android/releases/download/v1.8.2/CraftForge-v1.8.2.apk',
          thumbnailUrl: '',
          fileSize: '32.1 MB',
          featured: true,
          changelog:
            '- Added Vulkan rendering support\n- Low latency touch mapping\n- Battery saver profile',
          requirements: 'Android 10.0+ (ARM64)',
          tags: ['Android', 'Launcher', 'APK', 'Fabric'],
          authorId: 'local_admin',
          authorName: 'Obsidiuss',
        });
      }

      if (projects.length === 0) {
        await addProject({
          title: 'Obsidian Core Modloader',
          tagline: 'Lightweight cross-platform JVM architecture for high-tickrate game engines.',
          description:
            'Open-source modular core engineered by Obsidiuss for high-performance client modding, zero-overhead mixins, and low-latency rendering.',
          category: 'Minecraft Client',
          status: 'Active',
          bannerUrl: '',
          demoUrl: 'https://youtube.com/@obsidiuss?feature=shared',
          githubUrl: 'https://github.com/obsidiuss',
          downloadUrl: 'https://github.com/obsidiuss',
          tags: ['Kotlin', 'JVM', 'C++', 'OpenGL'],
          featured: true,
        });
      }

      if (announcements.length === 0) {
        await addAnnouncement({
          title: 'OBSIDIUSS HUB: Official Release & File Vault',
          excerpt:
            'Central portal maintained by Obsidiuss for software releases, creator reels, technical forum threads, and direct filesystem storage.',
          content:
            'OBSIDIUSS HUB is our central portal for software releases, Minecraft clients, Android APKs, developer tools, and community discussions.\n\nPlatform Features:\n- Verified Downloads and User Reviews\n- Direct Disk File Storage & Folder Backups (No Database Required)\n- Short Vertical Reels with sound and comments\n- Technical Forum and Devlogs\n\nFollow updates on YouTube (@obsidiuss) and join our Discord server.',
          category: 'Release',
          pinned: true,
          authorId: 'local_admin',
          authorName: 'Obsidiuss',
        });
      }

      showToast('Starter content seeded.', 'success');
    } catch (err: any) {
      showToast('Seeding error: ' + (err?.message || err), 'error');
    } finally {
      setSeeding(false);
    }
  };

  // Analytics Totals
  const totalDownloads = resources.reduce((acc, r) => acc + (r.downloadsCount || 0), 0);
  const pendingReportsCount = reportsList.filter((r) => r.status === 'pending').length;
  const newFeedbackCount = feedbackList.filter((f) => f.status === 'new').length;
  const topResources = [...resources]
    .sort((a, b) => (b.downloadsCount || 0) - (a.downloadsCount || 0))
    .slice(0, 5);
  const maxDl = Math.max(1, ...topResources.map((r) => r.downloadsCount || 0));

  const filteredAdminResources = resources
    .filter((r) => {
      if (resourceCatFilter === 'featured' && !r.featured) return false;
      if (
        resourceCatFilter !== 'all' &&
        resourceCatFilter !== 'featured' &&
        r.category !== resourceCatFilter
      ) {
        return false;
      }
      const q = resourceSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.version.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (resourceSort === 'downloads') return (b.downloadsCount || 0) - (a.downloadsCount || 0);
      if (resourceSort === 'rating') return (b.rating || 0) - (a.rating || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const handleBulkResourceAction = async (action: 'feature' | 'unfeature' | 'delete') => {
    const ids = Array.from(selectedResourceIds);
    if (ids.length === 0) return;
    try {
      await Promise.all(
        ids.map((id) => {
          if (action === 'delete') return deleteResource(id);
          return updateResource(id, { featured: action === 'feature' });
        })
      );
      setSelectedResourceIds(new Set());
      showToast(
        action === 'delete'
          ? `Deleted ${ids.length} resources.`
          : `Updated ${ids.length} resources.`,
        'success'
      );
    } catch {
      showToast('Some bulk updates failed.', 'error');
    }
  };

  const handleAdminPublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reelTitle.trim() || !reelVideoUrl.trim()) {
      showToast('Reel title and video URL are required.', 'error');
      return;
    }
    try {
      await createReel({
        title: reelTitle.trim(),
        category: reelCategory,
        videoUrl: reelVideoUrl.trim(),
        thumbnailUrl: reelThumbUrl.trim() || undefined,
        caption: reelCaption.trim() || undefined,
      });
      setReelTitle('');
      setReelVideoUrl('');
      setReelThumbUrl('');
      setReelCaption('');
      setIsAddingReel(false);
      showToast('Reel published.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to publish reel.', 'error');
    }
  };

  const filteredAdminReels = reels.filter((reel) => {
    const matchesCat =
      reelCatFilter === 'All' || reel.category.toLowerCase() === reelCatFilter.toLowerCase();
    if (!matchesCat) return false;
    const q = reelSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      reel.title.toLowerCase().includes(q) ||
      reel.authorName.toLowerCase().includes(q) ||
      (reel.caption || '').toLowerCase().includes(q)
    );
  });

  const exportAnalyticsJson = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      storageMode,
      totals: {
        siteVisits,
        totalDownloads,
        resources: resources.length,
        projects: projects.length,
        reels: reels.length,
        discussions: discussions.length,
        savedFiles: storedFiles.length,
        pendingReports: pendingReportsCount,
        newFeedback: newFeedbackCount,
      },
      topResources: topResources.map((r) => ({
        id: r.id,
        title: r.title,
        category: r.category,
        version: r.version,
        downloadsCount: r.downloadsCount || 0,
        rating: r.rating || 0,
      })),
    };
    try {
      await exportJsonBackupToFolder(
        payload,
        `obsidiuss-analytics-${new Date().toISOString().slice(0, 10)}.json`
      );
      showToast('Exported hub analytics report JSON.', 'success');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showToast('Could not export analytics report.', 'error');
      }
    }
  };

  const handleExportFullBackup = async () => {
    try {
      const backup = exportHubBackup();
      const method = await exportJsonBackupToFolder(
        backup,
        `obsidiuss-hub-backup-${new Date().toISOString().slice(0, 10)}.json`
      );
      showToast(
        method === 'picker'
          ? 'Hub backup saved to your chosen folder.'
          : 'Hub backup JSON downloaded.',
        'success'
      );
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showToast('Failed to export backup.', 'error');
      }
    }
  };

  const renderDeleteButton = (key: string, onConfirm: () => Promise<void> | void) => {
    if (confirmDeleteKey === key) {
      return (
        <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-md px-2 py-1">
          <button
            type="button"
            onClick={async () => {
              await onConfirm();
              setConfirmDeleteKey(null);
            }}
            className="text-xs font-bold text-rose-700 hover:text-rose-900"
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteKey(null)}
            className="text-xs text-slate-600 hover:text-zinc-950"
          >
            Cancel
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => setConfirmDeleteKey(key)}
        className="p-1.5 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors"
        title="Delete"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    );
  };

  const inputCls =
    'w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700';

  const handleGenerateSetupKey = () => {
    const key = generateStrongAdminKey();
    setPasscodeInput(key);
    setConfirmPasscodeInput(key);
    setShowPasscodeText(true);
    setAuthError(null);
    navigator.clipboard?.writeText(key).then(
      () => showToast('Generated 24-character key & copied to clipboard. Save it safely!', 'success'),
      () => showToast('Generated 24-character key. Save it safely before continuing!', 'info')
    );
  };

  const handleGenerateNextKey = () => {
    const key = generateStrongAdminKey();
    setNextPasscodeInput(key);
    setShowNextPasscodeText(true);
    navigator.clipboard?.writeText(key).then(
      () => showToast('Generated new 24-character key & copied to clipboard.', 'success'),
      () => showToast('Generated new 24-character key.', 'info')
    );
  };

  const handleAdminSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const strengthErr = validateStrongPasscodeClient(passcodeInput);
    if (strengthErr) {
      setAuthError(strengthErr);
      return;
    }
    if (passcodeInput.trim() !== confirmPasscodeInput.trim()) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await setupAdminPasscode(passcodeInput.trim());
      setPasscodeInput('');
      setConfirmPasscodeInput('');
      setShowPasscodeText(false);
      showToast('Strong admin key saved and console unlocked.', 'success');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to save admin passcode.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcodeInput.trim()) {
      setAuthError('Enter your admin passcode.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await loginAdmin(passcodeInput.trim());
      setPasscodeInput('');
      setShowPasscodeText(false);
      showToast('Admin console unlocked.', 'success');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect admin passcode.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminPasscodeUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const strengthErr = validateStrongPasscodeClient(nextPasscodeInput);
    if (strengthErr) {
      showToast(strengthErr, 'error');
      return;
    }
    setAuthSubmitting(true);
    try {
      await changeAdminPasscode(curPasscodeInput.trim(), nextPasscodeInput.trim());
      setCurPasscodeInput('');
      setNextPasscodeInput('');
      setShowNextPasscodeText(false);
      setShowChangePasscode(false);
      showToast('Admin key updated.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update passcode.', 'error');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const lockRemainingSec =
    adminLockedUntil > lockNowMs ? Math.ceil((adminLockedUntil - lockNowMs) / 1000) : 0;

  if (adminLoading) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center space-y-3">
        <div className="w-10 h-10 rounded-md bg-zinc-950 text-white flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <p className="text-sm font-semibold text-zinc-950">Checking Admin Access...</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-md bg-zinc-950 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-zinc-950">
                {adminConfigured ? 'Admin Access Locked' : 'Set Strong Admin Key'}
              </h1>
              <p className="text-xs text-slate-500">
                {adminConfigured
                  ? 'Protected by progressive brute-force lockout.'
                  : 'Create an unguessable 12+ char key or generate a 24-char cryptographic key.'}
              </p>
            </div>
          </div>

          {lockRemainingSec > 0 && (
            <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
              Login temporarily locked after repeated failed guesses. Try again in{' '}
              <span className="font-mono font-bold">
                {lockRemainingSec >= 60
                  ? `${Math.floor(lockRemainingSec / 60)}m ${lockRemainingSec % 60}s`
                  : `${lockRemainingSec}s`}
              </span>
              .
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {authError}
            </div>
          )}

          {!adminConfigured ? (
            <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-slate-50 border border-slate-200">
                <span className="text-[11px] text-slate-600">
                  Want an unguessable key?
                </span>
                <button
                  type="button"
                  onClick={handleGenerateSetupKey}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-zinc-950 hover:bg-blue-700 text-white text-[11px] font-semibold transition-colors shrink-0"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Generate 24-Char Key</span>
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-zinc-900">
                    Admin Key / Passphrase (12+ chars)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasscodeText((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-zinc-950"
                  >
                    {showPasscodeText ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{showPasscodeText ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <input
                  type={showPasscodeText ? 'text' : 'password'}
                  required
                  minLength={12}
                  autoFocus
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Min 12 chars with upper, lower & number/symbol"
                  className={inputCls}
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-zinc-900">
                  Confirm Admin Key
                </label>
                <input
                  type={showPasscodeText ? 'text' : 'password'}
                  required
                  minLength={12}
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="Re-enter admin key"
                  className={inputCls}
                />
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Tip: Copy and store your key safely. For permanent lock across deploys, set{' '}
                <code className="font-mono text-zinc-900">ADMIN_PASSCODE</code> in Settings &rarr; Secrets.
              </p>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[40px] px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {authSubmitting ? 'Saving...' : 'Save Strong Key & Unlock'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-zinc-900">
                    Admin Key / Passcode
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasscodeText((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-zinc-950"
                  >
                    {showPasscodeText ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{showPasscodeText ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <input
                  type={showPasscodeText ? 'text' : 'password'}
                  required
                  autoFocus
                  disabled={lockRemainingSec > 0}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter owner admin key"
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting || lockRemainingSec > 0}
                className="w-full min-h-[40px] px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {lockRemainingSec > 0
                  ? `Locked (${lockRemainingSec}s)`
                  : authSubmitting
                  ? 'Verifying...'
                  : 'Unlock Manage Hub'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            {user?.email?.toLowerCase() === 'obsidiussyt@gmail.com' &&
            Boolean(user.email_confirmed_at || (user as { confirmed_at?: string }).confirmed_at) ? (
              <button
                type="button"
                disabled={authSubmitting}
                onClick={async () => {
                  setAuthError('');
                  setAuthSubmitting(true);
                  try {
                    await refreshAdminStatus(session?.access_token);
                  } finally {
                    setAuthSubmitting(false);
                  }
                }}
                className="w-full min-h-[38px] px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {authSubmitting ? 'Verifying...' : `Unlock as ${user.email}`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="w-full min-h-[38px] px-4 py-2 rounded-md border border-slate-200 bg-slate-50 hover:border-zinc-950 text-zinc-900 text-xs font-semibold transition-colors"
              >
                Owner? Sign in with Supabase Account
              </button>
            )}
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {adminEnvManaged ? 'Managed via ADMIN_PASSCODE env' : 'Scrypt hash + persisted lockout'}
              </span>
              <button
                type="button"
                onClick={() => setCurrentTab('home')}
                className="font-semibold text-blue-700 hover:underline"
              >
                Back to Hub
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {adminSyncError && (
        <div className="p-3.5 rounded-md border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs font-medium text-amber-900">{adminSyncError}</p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await refreshAdminStatus(session?.access_token);
                clearAdminSyncError();
              }}
              className="min-h-[32px] inline-flex items-center gap-1.5 px-3 rounded bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Refresh Access</span>
            </button>
            <button
              type="button"
              onClick={clearAdminSyncError}
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded border border-amber-300 text-amber-900 hover:bg-amber-100"
              aria-label="Dismiss warning"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-lg bg-white border border-slate-200">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-md bg-zinc-950 text-white flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight">
                Manage Hub
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3" />
                <span>
                  {supabaseStatus?.syncMode === 'full'
                    ? 'Supabase Cloud Sync'
                    : supabaseStatus?.connected
                    ? 'Supabase Connected'
                    : 'Supabase Not Connected'}
                </span>
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {adminAuthSource === 'supabase' && adminEmail ? (
                <>
                  Admin account <span className="font-mono text-zinc-900">{adminEmail}</span> ·{' '}
                </>
              ) : (
                <>Passcode protected · </>
              )}
              {supabaseStatus?.projectRef ? (
                <>
                  Supabase <span className="font-mono text-zinc-900">{supabaseStatus.projectRef}</span> ·{' '}
                </>
              ) : null}
              <span className="font-mono text-zinc-900">
                {supabaseStatus?.connected
                  ? 'Postgres + Storage bucket active'
                  : 'Waiting for Supabase connection'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resources.length === 0 && (
            <button
              type="button"
              onClick={handleSeedStarterData}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shrink-0 disabled:opacity-50"
            >
              <Database className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
              <span>{seeding ? 'Seeding' : 'Seed Starter Content'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExportFullBackup()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-blue-700 text-xs font-semibold transition-colors shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Save JSON Backup</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentTab('vault')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>Open File Vault</span>
          </button>
          {!adminEnvManaged && adminAuthSource !== 'supabase' && (
            <button
              type="button"
              onClick={() => setShowChangePasscode((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors shrink-0"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Passcode</span>
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              if (adminAuthSource === 'supabase') {
                await signOutSupabase();
              }
              await logoutAdmin();
              showToast('Admin console locked.', 'info');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition-colors shrink-0"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{adminAuthSource === 'supabase' ? 'Sign Out' : 'Lock'}</span>
          </button>
        </div>
      </div>

      {showChangePasscode && !adminEnvManaged && (
        <form
          onSubmit={handleAdminPasscodeUpdate}
          className="p-5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-end gap-3"
        >
          <div className="flex-1 space-y-1">
            <label className="block text-xs font-semibold text-slate-700">Current Admin Key</label>
            <input
              type="password"
              required
              value={curPasscodeInput}
              onChange={(e) => setCurPasscodeInput(e.target.value)}
              placeholder="Current key"
              className={inputCls}
            />
          </div>
          <div className="flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                New Key (min 12 chars)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNextPasscodeText((v) => !v)}
                  className="text-[11px] text-slate-500 hover:text-zinc-950"
                >
                  {showNextPasscodeText ? 'Hide' : 'Show'}
                </button>
                <button
                  type="button"
                  onClick={handleGenerateNextKey}
                  className="text-[11px] font-semibold text-blue-700 hover:underline"
                >
                  Generate 24-Char Key
                </button>
              </div>
            </div>
            <input
              type={showNextPasscodeText ? 'text' : 'password'}
              required
              minLength={12}
              value={nextPasscodeInput}
              onChange={(e) => setNextPasscodeInput(e.target.value)}
              placeholder="Min 12 chars with upper, lower & number/symbol"
              className={inputCls}
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={authSubmitting}
              className="px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              Update
            </button>
            <button
              type="button"
              onClick={() => setShowChangePasscode(false)}
              className="px-3 py-2 rounded-md text-xs text-slate-600 hover:text-zinc-950"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {supabaseStatus && (
        <div className="p-4 sm:p-5 rounded-lg bg-white border border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
                  supabaseStatus.syncMode === 'full'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : supabaseStatus.connected
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-zinc-950">
                    Supabase Project {supabaseStatus.projectRef ? `(${supabaseStatus.projectRef})` : ''}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                      supabaseStatus.syncMode === 'full'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : supabaseStatus.connected
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    {supabaseStatus.syncMode === 'full'
                      ? 'Full Cloud Sync Active'
                      : supabaseStatus.syncMode === 'jwt-rls'
                      ? 'Admin Account Sync Ready'
                      : supabaseStatus.syncMode === 'needs-schema'
                      ? 'Connected · Run SQL Schema'
                      : supabaseStatus.syncMode === 'read-only'
                      ? 'Schema Ready · Sign In to Sync'
                      : 'Not Configured'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {supabaseStatus.syncMode === 'full'
                    ? 'Resources, projects, community data, and new file uploads sync automatically to Supabase.'
                    : supabaseStatus.syncMode === 'jwt-rls'
                    ? 'Signed-in admin (obsidiussyt@gmail.com) writes directly to Supabase via RLS — no SUPABASE_SECRET_KEY required once SQL migration 000008 is applied.'
                    : supabaseStatus.syncMode === 'needs-schema'
                    ? 'Connected to Supabase API. Run the hub schema SQL once to enable cloud tables & storage bucket.'
                    : supabaseStatus.syncMode === 'read-only'
                    ? 'Tables detected. Sign in with your admin Supabase account or add SUPABASE_SECRET_KEY to enable writes.'
                    : 'Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in environment secrets.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await refreshSupabaseStatus();
                  showToast('Supabase status refreshed.', 'info');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check</span>
              </button>
              {supabaseStatus.syncMode === 'full' || supabaseStatus.syncMode === 'jwt-rls' ? (
                <>
                  <button
                    type="button"
                    disabled={syncingSupabase}
                    onClick={async () => {
                      setSyncingSupabase(true);
                      try {
                        await pushHubToSupabase();
                        showToast('Hub data synced to Supabase.', 'success');
                      } catch (err: unknown) {
                        showToast(err instanceof Error ? err.message : 'Sync failed.', 'error');
                      } finally {
                        setSyncingSupabase(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>{syncingSupabase ? 'Syncing...' : 'Sync Now'}</span>
                  </button>
                  {supabaseStatus.syncMode === 'jwt-rls' && (
                    <button
                      type="button"
                      onClick={() => setShowSupabaseSetup((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-zinc-900 text-xs font-semibold transition-colors"
                    >
                      <span>{showSupabaseSetup ? 'Hide SQL' : 'RLS SQL'}</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSupabaseSetup((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <span>{showSupabaseSetup ? 'Hide Setup' : 'Setup Cloud Sync'}</span>
                </button>
              )}
            </div>
          </div>

          {showSupabaseSetup && supabaseStatus.syncMode !== 'full' && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
              {!supabaseStatus.schemaReady && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md bg-slate-50 border border-slate-200">
                  <span>
                    1. Run the hub tables &amp; <code className="font-mono text-zinc-900">obsidiuss-files</code> bucket SQL in your Supabase SQL Editor.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const sql = `-- Run in Supabase SQL Editor (${supabaseStatus.projectRef || 'zxgpwbprvkyvgfvdiqmk'})
create table if not exists public.hub_public_state (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.hub_public_state enable row level security;
drop policy if exists "Allow public read of hub_public_state" on public.hub_public_state;
create policy "Allow public read of hub_public_state" on public.hub_public_state for select to anon, authenticated using (true);

create table if not exists public.hub_private_state (
  id text primary key,
  feedback jsonb not null default '[]'::jsonb,
  reports jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.hub_private_state enable row level security;

create table if not exists public.hub_files (
  id uuid primary key default gen_random_uuid(),
  folder text not null,
  file_name text not null,
  original_name text not null,
  storage_path text not null unique,
  public_url text not null,
  size_bytes bigint not null default 0,
  sha256 text,
  md5 text,
  mime_type text,
  created_at timestamptz not null default now()
);
alter table public.hub_files enable row level security;
drop policy if exists "Allow public read of hub_files" on public.hub_files;
create policy "Allow public read of hub_files" on public.hub_files for select to anon, authenticated using (true);

insert into storage.buckets (id, name, public) values ('obsidiuss-files', 'obsidiuss-files', true) on conflict (id) do nothing;
drop policy if exists "Public read access for obsidiuss-files" on storage.objects;
create policy "Public read access for obsidiuss-files" on storage.objects for select to anon, authenticated using (bucket_id = 'obsidiuss-files');

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null check (char_length(trim(email)) between 3 and 254),
  subject text not null check (char_length(trim(subject)) between 1 and 200),
  message text not null check (char_length(trim(message)) between 1 and 5000),
  user_id uuid references auth.users (id) on delete set null,
  status text not null default 'new' check (status in ('new', 'reviewed', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.inquiries enable row level security;
drop policy if exists "Anyone can submit an inquiry" on public.inquiries;
create policy "Anyone can submit an inquiry" on public.inquiries for insert to anon, authenticated with check (status = 'new');

create table if not exists public.public_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null check (char_length(trim(description)) between 1 and 5000),
  category text not null default 'pc-software' check (category in ('minecraft', 'android', 'pc-software', 'source-code', 'dev-tools', 'tutorials', 'files', 'other')),
  version text not null default '1.0.0' check (char_length(trim(version)) between 1 and 40),
  download_url text not null check (char_length(trim(download_url)) between 1 and 2048),
  thumbnail_url text not null default '',
  file_size text not null default '',
  sha256 text not null default '',
  tags text[] not null default '{}',
  owner_name text not null default 'Member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.public_uploads enable row level security;
drop policy if exists "Anyone can view public uploads" on public.public_uploads;
create policy "Anyone can view public uploads" on public.public_uploads for select to anon, authenticated using (true);
drop policy if exists "Authenticated users can publish uploads" on public.public_uploads;
create policy "Authenticated users can publish uploads" on public.public_uploads for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Owners or admin can update uploads" on public.public_uploads;
create policy "Owners or admin can update uploads" on public.public_uploads for update to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com') with check (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');
drop policy if exists "Owners or admin can delete uploads" on public.public_uploads;
create policy "Owners or admin can delete uploads" on public.public_uploads for delete to authenticated using (auth.uid() = user_id or lower(coalesce(auth.jwt() ->> 'email', '')) = 'obsidiussyt@gmail.com');

create table if not exists public.upload_likes (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (upload_id, user_id)
);
alter table public.upload_likes enable row level security;
drop policy if exists "Anyone can view upload likes" on public.upload_likes;
create policy "Anyone can view upload likes" on public.upload_likes for select to anon, authenticated using (true);
drop policy if exists "Authenticated users can like uploads" on public.upload_likes;
create policy "Authenticated users can like uploads" on public.upload_likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can unlike their own likes" on public.upload_likes;
create policy "Users can unlike their own likes" on public.upload_likes for delete to authenticated using (auth.uid() = user_id);

create table if not exists public.saved_uploads (
  id uuid primary key default gen_random_uuid(),
  upload_id uuid not null references public.public_uploads (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (upload_id, user_id)
);
alter table public.saved_uploads enable row level security;
drop policy if exists "Users can view their own saved uploads" on public.saved_uploads;
create policy "Users can view their own saved uploads" on public.saved_uploads for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Authenticated users can save uploads" on public.saved_uploads;
create policy "Authenticated users can save uploads" on public.saved_uploads for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users can remove their own saved uploads" on public.saved_uploads;
create policy "Users can remove their own saved uploads" on public.saved_uploads for delete to authenticated using (auth.uid() = user_id);`;
                        navigator.clipboard?.writeText(sql).then(
                          () => showToast('Supabase SQL copied to clipboard.', 'success'),
                          () => showToast('Copy failed; check supabase/migrations/20261218000001_obsidiuss_hub_storage.sql', 'info')
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-700 text-zinc-900 font-semibold"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy SQL</span>
                    </button>
                    <a
                      href={`https://supabase.com/dashboard/project/${supabaseStatus.projectRef || 'zxgpwbprvkyvgfvdiqmk'}/sql/new`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 text-white font-semibold hover:bg-blue-800"
                    >
                      <span>Open SQL Editor</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              {!supabaseStatus.hasSecretKey && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md bg-slate-50 border border-slate-200">
                  <span>
                    Optional: Run <code className="font-mono text-zinc-900">20261218000008_admin_rls_without_secret.sql</code> in a blank SQL Editor tab to upload &amp; sync via your signed-in admin account without needing <code className="font-mono text-zinc-900">SUPABASE_SECRET_KEY</code>.
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://supabase.com/dashboard/project/${supabaseStatus.projectRef || 'zxgpwbprvkyvgfvdiqmk'}/sql/new`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 text-white font-semibold hover:bg-blue-800"
                    >
                      <span>Open SQL Editor</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={`https://supabase.com/dashboard/project/${supabaseStatus.projectRef || 'zxgpwbprvkyvgfvdiqmk'}/settings/api-keys`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-slate-200 hover:border-blue-700 text-zinc-900 font-semibold"
                    >
                      <span>Secret Key (Optional)</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Overview KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Site Visits',
            value: siteVisits.toLocaleString(),
            icon: Activity,
            tab: 'analytics' as AdminTab,
          },
          {
            label: 'Downloads',
            value: totalDownloads.toLocaleString(),
            icon: Download,
            tab: 'resources' as AdminTab,
          },
          {
            label: 'Saved Files',
            value: storedFiles.length.toLocaleString(),
            icon: FolderArchive,
            tab: 'analytics' as AdminTab,
          },
          {
            label: 'Reels',
            value: reels.length.toLocaleString(),
            icon: Film,
            tab: 'reels' as AdminTab,
          },
          {
            label: 'Pending Reports',
            value: pendingReportsCount.toLocaleString(),
            icon: Flag,
            tab: 'moderation' as AdminTab,
            highlight: pendingReportsCount > 0,
          },
          {
            label: 'New Inbox',
            value: newFeedbackCount.toLocaleString(),
            icon: Mail,
            tab: 'feedback' as AdminTab,
            highlight: newFeedbackCount > 0,
          },
        ].map((kpi) => {
          const KpiIcon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => setActiveAdminTab(kpi.tab)}
              className={`p-3.5 rounded-lg border text-left transition-colors hover:border-blue-700 ${
                kpi.highlight
                  ? 'border-blue-300 bg-blue-50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>{kpi.label}</span>
                <KpiIcon className="w-3.5 h-3.5 text-blue-700" />
              </div>
              <div className="font-display text-xl font-bold text-zinc-950 font-mono tabular-nums mt-1">
                {kpi.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Management Navigation Tabs */}
      <div className="flex items-center gap-1.5 border-b border-slate-200 pb-3 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'resources', label: `Resources (${resources.length})`, icon: Download },
            { id: 'public-uploads', label: 'Public Uploads', icon: Upload },
            { id: 'community-admin', label: 'Groups & Members', icon: Users },
            { id: 'projects', label: `Projects (${projects.length})`, icon: FolderGit2 },
            { id: 'reels', label: `Reels (${reels.length})`, icon: Film },
            { id: 'announcements', label: `Updates (${announcements.length})`, icon: Bell },
            { id: 'categories', label: `Categories (${categories.length})`, icon: Tag },
            { id: 'reviews', label: `Reviews (${allReviews.length})`, icon: Star },
            {
              id: 'moderation',
              label: `Moderation (${discussions.length}${pendingReportsCount ? ` · ${pendingReportsCount}` : ''})`,
              icon: Flag,
            },
            {
              id: 'feedback',
              label: `Inbox (${feedbackList.length}${newFeedbackCount ? ` · ${newFeedbackCount}` : ''})`,
              icon: Mail,
            },
            { id: 'analytics', label: 'Analytics', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeAdminTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveAdminTab(tab.id)}
              className={`flex items-center gap-2 px-3 py-2 rounded-sm text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                active
                  ? 'bg-zinc-950 text-white'
                  : 'text-slate-600 hover:text-zinc-950 hover:bg-white border border-transparent hover:border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RESOURCES */}
      {activeAdminTab === 'resources' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Resource Catalogue &amp; Uploads
            </h2>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={resourceSearch}
                  onChange={(e) => setResourceSearch(e.target.value)}
                  placeholder="Filter resources"
                  className="pl-8 pr-3 py-2 rounded-md bg-white border border-slate-200 text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
                />
              </div>
              <button
                onClick={() => {
                  if (isAddingResource) resetResourceForm();
                  else setIsAddingResource(true);
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{isAddingResource ? 'Close Form' : 'Publish Resource'}</span>
              </button>
            </div>
          </div>

          {isAddingResource && (
            <form
              onSubmit={handleSaveResource}
              className="p-6 rounded-lg bg-white border border-blue-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-blue-700">
                {editingResourceId ? 'Edit Resource' : 'Publish New Resource'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Title *</label>
                  <input
                    type="text"
                    value={resTitle}
                    onChange={(e) => setResTitle(e.target.value)}
                    placeholder="e.g. Velocity Client"
                    maxLength={120}
                    required
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                  <select
                    value={resCategory}
                    onChange={(e) => setResCategory(e.target.value)}
                    className={inputCls}
                  >
                    <option value="minecraft">Minecraft</option>
                    <option value="android">Android</option>
                    <option value="pc-software">PC Software</option>
                    <option value="source-code">Source Code</option>
                    <option value="tutorials">Tutorials</option>
                    <option value="dev-tools">Dev Tools</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Version *</label>
                  <input
                    type="text"
                    value={resVersion}
                    onChange={(e) => setResVersion(e.target.value)}
                    placeholder="v1.0.0"
                    maxLength={30}
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">File Size</label>
                  <input
                    type="text"
                    value={resFileSize}
                    onChange={(e) => setResFileSize(e.target.value)}
                    placeholder="e.g. 12.4 MB"
                    maxLength={30}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={resTags}
                    onChange={(e) => setResTags(e.target.value)}
                    placeholder="Minecraft, Fabric, FPS"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTarget('package');
                  }}
                  onDragLeave={() => setDragTarget((prev) => (prev === 'package' ? null : prev))}
                  onDrop={(e) => handleDropUpload(e, 'package')}
                  className={`p-3 rounded-lg border transition-colors ${
                    dragTarget === 'package'
                      ? 'border-blue-700 bg-blue-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Direct Download URL *{' '}
                      <span className="text-xs font-normal text-slate-500">(or drop file)</span>
                    </label>
                    {uploadingField === 'package' ? (
                      <button
                        type="button"
                        onClick={() => uploadAbortRef.current?.abort()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 tabular-nums"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel ({uploadStats.percent}%)</span>
                      </button>
                    ) : (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => handleStorageUpload(e, 'package')}
                          disabled={uploadingField !== null}
                        />
                      </label>
                    )}
                  </div>
                  <input
                    type="text"
                    value={resDownloadUrl}
                    onChange={(e) => setResDownloadUrl(e.target.value)}
                    placeholder="https://github.com/user/repo/releases/file.jar or /files/resources/..."
                    required
                    className={inputCls}
                  />
                  {(resDownloadUrl.startsWith('/files/') || resDownloadUrl.startsWith('data:')) && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-700">
                      Uploaded file attached and ready to publish.
                    </p>
                  )}
                  {uploadingField === 'package' && (
                    <div className="mt-2 space-y-1">
                      <div className="w-full h-1.5 rounded bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-blue-700 transition-[width] duration-150"
                          style={{ width: `${Math.max(5, uploadStats.percent)}%` }}
                        />
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {uploadStats.percent}% · {uploadStats.transferredMB} / {uploadStats.totalMB} MB ·{' '}
                        {uploadStats.eta || 'Uploading'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mirror URL (Optional)
                  </label>
                  <input
                    type="text"
                    value={resMirrorUrl}
                    onChange={(e) => setResMirrorUrl(e.target.value)}
                    placeholder="Optional mirror URL"
                    className={inputCls}
                  />
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget('thumbnail');
                }}
                onDragLeave={() => setDragTarget((prev) => (prev === 'thumbnail' ? null : prev))}
                onDrop={(e) => handleDropUpload(e, 'thumbnail')}
                className={`p-3 rounded-lg border transition-colors ${
                  dragTarget === 'thumbnail'
                    ? 'border-blue-700 bg-blue-50'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Thumbnail Image URL{' '}
                    <span className="text-xs font-normal text-slate-500">
                      (auto-compressed or drop image)
                    </span>
                  </label>
                  {uploadingField === 'thumbnail' ? (
                    <button
                      type="button"
                      onClick={() => uploadAbortRef.current?.abort()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 tabular-nums"
                    >
                      <X className="w-3 h-3" />
                      <span>Cancel ({uploadStats.percent}%)</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      {resThumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => setResThumbnailUrl('')}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Clear
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-800 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>Upload Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleStorageUpload(e, 'thumbnail')}
                          disabled={uploadingField !== null}
                        />
                      </label>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {resThumbnailUrl && (
                    <img
                      src={resThumbnailUrl}
                      alt="Preview"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    value={resThumbnailUrl}
                    onChange={(e) => setResThumbnailUrl(e.target.value)}
                    placeholder="Image URL or upload/drop file"
                    className={inputCls}
                  />
                </div>
                {uploadingField === 'thumbnail' && (
                  <div className="mt-2 space-y-1">
                    <div className="w-full h-1.5 rounded bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-blue-700 transition-[width] duration-150"
                        style={{ width: `${Math.max(8, uploadStats.percent)}%` }}
                      />
                    </div>
                    <p className="text-xs font-mono text-slate-500 tabular-nums">
                      {uploadStats.percent}% · {uploadStats.eta || 'Processing'}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  value={resDesc}
                  onChange={(e) => setResDesc(e.target.value)}
                  rows={3}
                  maxLength={5000}
                  placeholder="Describe features and usage"
                  className={`${inputCls} resize-none`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Changelog</label>
                  <textarea
                    value={resChangelog}
                    onChange={(e) => setResChangelog(e.target.value)}
                    rows={2}
                    maxLength={3000}
                    placeholder="Release notes"
                    className={`${inputCls} resize-none font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Requirements</label>
                  <textarea
                    value={resRequirements}
                    onChange={(e) => setResRequirements(e.target.value)}
                    rows={2}
                    maxLength={1000}
                    placeholder="e.g. Fabric 1.20.4, Android 10+"
                    className={`${inputCls} resize-none`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    SHA-256 Hash (Optional)
                  </label>
                  <input
                    type="text"
                    value={resSha256}
                    onChange={(e) => setResSha256(e.target.value)}
                    placeholder="64-char hex (auto-computed on upload)"
                    maxLength={64}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    MD5 Checksum (Optional)
                  </label>
                  <input
                    type="text"
                    value={resMd5}
                    onChange={(e) => setResMd5(e.target.value)}
                    placeholder="32-char hex (auto-computed on upload)"
                    maxLength={32}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="featured-check"
                  checked={resFeatured}
                  onChange={(e) => setResFeatured(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <label htmlFor="featured-check" className="text-xs text-slate-700 cursor-pointer font-medium">
                  Feature on Homepage
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetResourceForm}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-slate-600 hover:text-zinc-950"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingField !== null}
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {uploadingField === 'package'
                    ? 'Uploading file...'
                    : editingResourceId
                    ? 'Update Resource'
                    : 'Publish Resource'}
                </button>
              </div>
            </form>
          )}

          {/* Resource Filter Bar & Bulk Selection Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'featured', label: 'Featured' },
                { id: 'minecraft', label: 'Minecraft' },
                { id: 'android', label: 'Android' },
                { id: 'pc-software', label: 'PC Software' },
                { id: 'source-code', label: 'Source Code' },
                { id: 'dev-tools', label: 'Dev Tools' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setResourceCatFilter(cat.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    resourceCatFilter === cat.id
                      ? 'bg-blue-700 text-white'
                      : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-blue-700" />
              <select
                value={resourceSort}
                onChange={(e) => setResourceSort(e.target.value as 'newest' | 'downloads' | 'rating')}
                className="px-3 py-1.5 rounded-md bg-white border border-slate-200 text-xs font-semibold text-zinc-950 focus:outline-none focus:border-blue-700"
              >
                <option value="newest">Newest</option>
                <option value="downloads">Most Downloaded</option>
                <option value="rating">Highest Rated</option>
              </select>
            </div>
          </div>

          {selectedResourceIds.size > 0 && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-bold text-blue-800 tabular-nums">
                {selectedResourceIds.size} selected
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleBulkResourceAction('feature')}
                  className="px-3 py-1.5 rounded-md bg-white border border-blue-200 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                >
                  Feature
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkResourceAction('unfeature')}
                  className="px-3 py-1.5 rounded-md bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Unfeature
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkResourceAction('delete')}
                  className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
                >
                  Delete Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedResourceIds(new Set())}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-zinc-950"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="rounded-lg bg-white border border-slate-200 overflow-hidden">
            {filteredAdminResources.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {resources.length === 0
                  ? 'No resources published yet. Click "Publish Resource" to add your first release.'
                  : 'No resources match your current filter.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold text-xs">
                    <tr>
                      <th className="p-4 w-8">
                        <input
                          type="checkbox"
                          checked={
                            filteredAdminResources.length > 0 &&
                            filteredAdminResources.every((r) => selectedResourceIds.has(r.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedResourceIds(new Set(filteredAdminResources.map((r) => r.id)));
                            } else {
                              setSelectedResourceIds(new Set());
                            }
                          }}
                          className="rounded border-slate-300 text-blue-700"
                        />
                      </th>
                      <th className="p-4">Resource</th>
                      <th className="p-4">Category</th>
                      <th className="p-4">Version</th>
                      <th className="p-4">Downloads</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredAdminResources.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-4">
                          <input
                            type="checkbox"
                            checked={selectedResourceIds.has(r.id)}
                            onChange={(e) => {
                              setSelectedResourceIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(r.id);
                                else next.delete(r.id);
                                return next;
                              });
                            }}
                            className="rounded border-slate-300 text-blue-700"
                          />
                        </td>
                        <td className="p-4 flex items-center gap-3">
                          {r.thumbnailUrl ? (
                            <img
                              src={r.thumbnailUrl}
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
                            <p className="font-bold text-zinc-950">{r.title}</p>
                            <p className="text-xs text-slate-500">{r.fileSize}</p>
                          </div>
                        </td>
                        <td className="p-4 text-xs font-semibold text-blue-700">
                          {r.category}
                        </td>
                        <td className="p-4 font-mono text-slate-700">{r.version}</td>
                        <td className="p-4 font-mono font-bold text-zinc-950 tabular-nums">
                          {(r.downloadsCount || 0).toLocaleString()}
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => updateResource(r.id, { featured: !r.featured })}
                              className={`p-1.5 rounded-md transition-colors ${
                                r.featured
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-slate-100 text-slate-500 hover:text-blue-700'
                              }`}
                              title={r.featured ? 'Remove from featured' : 'Feature on homepage'}
                            >
                              <Star className={`w-3.5 h-3.5 ${r.featured ? 'fill-current' : ''}`} />
                            </button>
                            <button
                              onClick={() => handleCloneResourceClick(r)}
                              className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                              title="Clone / Publish New Version"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleEditResourceClick(r)}
                              className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:text-zinc-950 hover:bg-slate-200 transition-colors"
                              title="Edit"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            {renderDeleteButton(`res-${r.id}`, async () => {
                              await deleteResource(r.id);
                              showToast('Resource deleted.', 'info');
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PROJECTS */}
      {activeAdminTab === 'projects' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-zinc-950">Projects Showcase Manager</h2>
            <button
              onClick={() => {
                if (isAddingProject) resetProjectForm();
                else setIsAddingProject(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{isAddingProject ? 'Close Form' : 'Add Project'}</span>
            </button>
          </div>

          {isAddingProject && (
            <form
              onSubmit={handleSaveProject}
              className="p-6 rounded-lg bg-white border border-blue-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-blue-700">
                {editingProjectId ? 'Edit Project' : 'Publish New Project'}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Project Title *</label>
                  <input
                    type="text"
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    maxLength={120}
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
                  <input
                    type="text"
                    value={projCategory}
                    onChange={(e) => setProjCategory(e.target.value)}
                    placeholder="e.g. Minecraft Client, Android App"
                    maxLength={50}
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={projStatus}
                    onChange={(e) => setProjStatus(e.target.value as Project['status'])}
                    className={inputCls}
                  >
                    <option value="Active">Active</option>
                    <option value="Beta">Beta</option>
                    <option value="In Development">In Development</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tagline *</label>
                <input
                  type="text"
                  value={projTagline}
                  onChange={(e) => setProjTagline(e.target.value)}
                  maxLength={200}
                  required
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  rows={3}
                  maxLength={5000}
                  className={`${inputCls} resize-none`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTarget('projectBanner');
                  }}
                  onDragLeave={() => setDragTarget((prev) => (prev === 'projectBanner' ? null : prev))}
                  onDrop={(e) => handleDropUpload(e, 'projectBanner')}
                  className={`p-3 rounded-lg border transition-colors ${
                    dragTarget === 'projectBanner'
                      ? 'border-blue-700 bg-blue-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700">
                      Banner Image URL{' '}
                      <span className="text-xs font-normal text-slate-500">(auto-compressed)</span>
                    </label>
                    {uploadingField === 'projectBanner' ? (
                      <button
                        type="button"
                        onClick={() => uploadAbortRef.current?.abort()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 tabular-nums"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel ({uploadStats.percent}%)</span>
                      </button>
                    ) : (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleStorageUpload(e, 'projectBanner')}
                          disabled={uploadingField !== null}
                        />
                      </label>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    {projBannerUrl && (
                      <img
                        src={projBannerUrl}
                        alt="Preview"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <input
                      type="text"
                      value={projBannerUrl}
                      onChange={(e) => setProjBannerUrl(e.target.value)}
                      placeholder="Image URL or upload/drop file"
                      className={inputCls}
                    />
                  </div>
                  {uploadingField === 'projectBanner' && (
                    <div className="mt-2 space-y-1">
                      <div className="w-full h-1.5 rounded bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-blue-700 transition-[width] duration-150"
                          style={{ width: `${Math.max(8, uploadStats.percent)}%` }}
                        />
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {uploadStats.percent}% · {uploadStats.eta || 'Processing'}
                      </p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tech Tags (comma separated)</label>
                  <input
                    type="text"
                    value={projTags}
                    onChange={(e) => setProjTags(e.target.value)}
                    placeholder="TypeScript, Java, Kotlin"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GitHub / Source URL</label>
                  <input
                    type="text"
                    value={projGithubUrl}
                    onChange={(e) => setProjGithubUrl(e.target.value)}
                    placeholder="https://github.com/user/repo"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Live Demo URL</label>
                  <input
                    type="text"
                    value={projDemoUrl}
                    onChange={(e) => setProjDemoUrl(e.target.value)}
                    placeholder="Optional demo URL"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Build Download URL</label>
                  <input
                    type="text"
                    value={projDownloadUrl}
                    onChange={(e) => setProjDownloadUrl(e.target.value)}
                    placeholder="Optional build URL"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="proj-featured"
                  checked={projFeatured}
                  onChange={(e) => setProjFeatured(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <label htmlFor="proj-featured" className="text-xs text-slate-700 cursor-pointer font-medium">
                  Mark as Featured Project
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetProjectForm}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-slate-600 hover:text-zinc-950"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  {editingProjectId ? 'Update Project' : 'Publish Project'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {projects.length === 0 ? (
              <div className="p-10 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                No projects published yet.
              </div>
            ) : (
              projects.map((p) => (
                <div
                  key={p.id}
                  className="p-5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                        {p.category}
                      </span>
                      <span className="text-xs text-slate-500">{p.status}</span>
                      <span className="text-xs font-bold text-zinc-950">{p.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">{p.tagline}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => updateProject(p.id, { featured: !p.featured })}
                      className={`p-1.5 rounded-md ${
                        p.featured ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-400'
                      }`}
                      title="Toggle featured"
                    >
                      <Star className={`w-3.5 h-3.5 ${p.featured ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      onClick={() => handleEditProjectClick(p)}
                      className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:text-zinc-950"
                      title="Edit"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    {renderDeleteButton(`proj-${p.id}`, async () => {
                      await deleteProject(p.id);
                      showToast('Project deleted.', 'info');
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2B: REELS MANAGER */}
      {activeAdminTab === 'reels' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Reels &amp; Short Clips Manager ({reels.length})
              </h2>
              <p className="text-xs text-slate-500">
                Monitor views, engagement, and remove inappropriate video reels.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={reelSearch}
                  onChange={(e) => setReelSearch(e.target.value)}
                  placeholder="Search reels or creators"
                  className="pl-8 pr-3 py-2 rounded-md bg-white border border-slate-200 text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsAddingReel(!isAddingReel)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAddingReel ? 'Close Form' : 'Publish Reel'}</span>
              </button>
              <button
                type="button"
                onClick={() => setCurrentTab('reels')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Reels</span>
              </button>
            </div>
          </div>

          {isAddingReel && (
            <form
              onSubmit={handleAdminPublishReel}
              className="p-5 rounded-lg bg-white border border-blue-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-blue-700">Quick Publish Reel</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Title *</label>
                  <input
                    type="text"
                    value={reelTitle}
                    onChange={(e) => setReelTitle(e.target.value)}
                    placeholder="e.g. Client HUD Showcase"
                    maxLength={120}
                    required
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={reelCategory}
                    onChange={(e) => setReelCategory(e.target.value as any)}
                    className={inputCls}
                  >
                    <option value="Showcase">Showcase</option>
                    <option value="Minecraft">Minecraft</option>
                    <option value="Android">Android</option>
                    <option value="Devlog">Devlog</option>
                    <option value="Tutorial">Tutorial</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">Video URL / YouTube Short *</label>
                    {uploadingField === 'reelVideo' ? (
                      <button
                        type="button"
                        onClick={() => uploadAbortRef.current?.abort()}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 tabular-nums"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel ({uploadStats.percent}%)</span>
                      </button>
                    ) : (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        <span>Upload Video</span>
                        <input
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime"
                          className="hidden"
                          onChange={(e) => handleStorageUpload(e, 'reelVideo')}
                          disabled={uploadingField !== null}
                        />
                      </label>
                    )}
                  </div>
                  <input
                    type="text"
                    value={reelVideoUrl}
                    onChange={(e) => setReelVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/shorts/id or /files/reels/clip.mp4"
                    required
                    className={inputCls}
                  />
                  {uploadingField === 'reelVideo' && (
                    <div className="mt-1.5 space-y-1">
                      <div className="w-full h-1.5 rounded bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-blue-700 transition-[width] duration-150"
                          style={{ width: `${Math.max(5, uploadStats.percent)}%` }}
                        />
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {uploadStats.percent}% · {uploadStats.transferredMB} / {uploadStats.totalMB} MB ·{' '}
                        {uploadStats.eta || 'Uploading'}
                      </p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Poster Thumbnail URL (Optional)</label>
                  <input
                    type="text"
                    value={reelThumbUrl}
                    onChange={(e) => setReelThumbUrl(e.target.value)}
                    placeholder="Optional poster image URL"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Caption (Optional)</label>
                <input
                  type="text"
                  value={reelCaption}
                  onChange={(e) => setReelCaption(e.target.value)}
                  maxLength={500}
                  placeholder="Short description"
                  className={inputCls}
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingReel(false)}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-slate-600 hover:text-zinc-950"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingField !== null}
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  Publish Reel
                </button>
              </div>
            </form>
          )}

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['All', 'Showcase', 'Minecraft', 'Android', 'Devlog', 'Tutorial'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setReelCatFilter(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  reelCatFilter === cat
                    ? 'bg-blue-700 text-white'
                    : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredAdminReels.length === 0 ? (
            <div className="p-10 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
              No reels match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAdminReels.map((reel) => (
                <div
                  key={reel.id}
                  className="p-4 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-14 rounded-md bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                      {reel.thumbnailUrl ? (
                        <img
                          src={reel.thumbnailUrl}
                          alt={reel.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Film className="w-5 h-5 text-blue-700" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                          {reel.category}
                        </span>
                        <span className="text-xs font-bold text-zinc-950 truncate">{reel.title}</span>
                      </div>
                      <p className="text-xs text-slate-500 truncate tabular-nums">
                        By {reel.authorName} · {reel.likesCount || 0} likes · {reel.commentsCount || 0} replies · {reel.viewsCount || 0} views
                      </p>
                    </div>
                  </div>

                  {renderDeleteButton(`admin-reel-${reel.id}`, async () => {
                    await deleteReel(reel.id);
                    showToast('Reel deleted.', 'info');
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ANNOUNCEMENTS */}
      {activeAdminTab === 'announcements' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-zinc-950">Changelogs &amp; Broadcasts</h2>
            <button
              onClick={() => {
                if (isAddingAnnouncement) resetAnnouncementForm();
                else setIsAddingAnnouncement(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{isAddingAnnouncement ? 'Close Form' : 'New Announcement'}</span>
            </button>
          </div>

          {isAddingAnnouncement && (
            <form
              onSubmit={handleSaveAnnouncement}
              className="p-6 rounded-lg bg-white border border-blue-200 space-y-4"
            >
              <h3 className="text-sm font-bold text-blue-700">
                {editingAnnouncementId ? 'Edit Announcement' : 'Publish Announcement'}
              </h3>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Title *</label>
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  maxLength={150}
                  required
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={annCategory}
                    onChange={(e) => setAnnCategory(e.target.value as Announcement['category'])}
                    className={inputCls}
                  >
                    <option value="Update">Update</option>
                    <option value="Release">Release</option>
                    <option value="Community">Community</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Important">Important</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Short Excerpt</label>
                  <input
                    type="text"
                    value={annExcerpt}
                    onChange={(e) => setAnnExcerpt(e.target.value)}
                    maxLength={300}
                    placeholder="Brief summary"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Content *</label>
                <textarea
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  rows={5}
                  maxLength={10000}
                  required
                  className={`${inputCls} resize-none`}
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="ann-pinned-check"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <label htmlFor="ann-pinned-check" className="text-xs text-slate-700 cursor-pointer font-medium">
                  Pin announcement to top of feed
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetAnnouncementForm}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-slate-600 hover:text-zinc-950"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  {editingAnnouncementId ? 'Update Announcement' : 'Publish Announcement'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {announcements.length === 0 ? (
              <div className="p-10 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                No announcements published yet.
              </div>
            ) : (
              announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      {ann.pinned && (
                        <span className="text-xs font-semibold bg-blue-50 text-blue-800 px-2 py-0.5 rounded">
                          Pinned
                        </span>
                      )}
                      <span className="text-xs font-bold text-zinc-950">{ann.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1">{ann.excerpt}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => updateAnnouncement(ann.id, { pinned: !ann.pinned })}
                      className={`p-1.5 rounded-md ${
                        ann.pinned ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-400'
                      }`}
                      title="Toggle pin"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleEditAnnouncementClick(ann)}
                      className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:text-zinc-950"
                      title="Edit"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    {renderDeleteButton(`ann-${ann.id}`, async () => {
                      await deleteAnnouncement(ann.id);
                      showToast('Announcement deleted.', 'info');
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CATEGORIES */}
      {activeAdminTab === 'categories' && (
        <div className="space-y-6">
          <h2 className="font-display text-lg font-bold text-zinc-950">Custom Resource Categories</h2>

          <form
            onSubmit={handleAddCategory}
            className="p-5 rounded-lg bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category Name *</label>
              <input
                type="text"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Resource Packs"
                maxLength={80}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Slug (Optional)</label>
              <input
                type="text"
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                placeholder="resource-packs"
                maxLength={50}
                className={`${inputCls} font-mono`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Short summary"
                maxLength={300}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
            >
              Add Category
            </button>
          </form>

          <div className="space-y-2">
            {categories.length === 0 ? (
              <p className="text-xs text-slate-500 p-6 rounded-lg bg-white border border-slate-200 text-center">
                No custom categories added yet. Built-in categories (Minecraft, Android, PC Software,
                Source Codes, Tutorials, Dev Tools) are always available.
              </p>
            ) : (
              categories.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-lg bg-white border border-slate-200 flex items-center justify-between"
                >
                  <div>
                    <span className="text-xs font-bold text-zinc-950">{c.name}</span>
                    <span className="ml-2 text-xs font-mono text-blue-700">/{c.slug}</span>
                    {c.description && <p className="text-xs text-slate-500 mt-0.5">{c.description}</p>}
                  </div>
                  {renderDeleteButton(`cat-${c.id}`, async () => {
                    await deleteCategory(c.id);
                    showToast('Category deleted.', 'info');
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4B: RESOURCE REVIEWS MODERATION */}
      {activeAdminTab === 'reviews' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Ratings &amp; Reviews Moderation ({allReviews.length})
              </h2>
              <p className="text-xs text-slate-600">
                Inspect and remove spam, abusive, or off-topic reviews across all published resources.
              </p>
            </div>
            <button
              type="button"
              onClick={loadAllReviews}
              disabled={loadingReviews}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingReviews ? 'animate-spin' : ''}`} />
              <span>Refresh Reviews</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              value={reviewSearch}
              onChange={(e) => setReviewSearch(e.target.value)}
              placeholder="Search by user, resource, or review text"
              className="flex-1 px-3.5 py-2 rounded-md bg-white border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:outline-none focus:border-blue-700"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['all', 5, 4, 3, 2, 1] as const).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setReviewStarFilter(val)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors whitespace-nowrap tabular-nums ${
                    reviewStarFilter === val
                      ? 'bg-blue-700 text-white'
                      : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
                  }`}
                >
                  {val === 'all' ? (
                    <span>All Stars</span>
                  ) : (
                    <>
                      <span>{val}</span>
                      <Star className="w-3 h-3 fill-current" />
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          {loadingReviews ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-lg bg-slate-100 border border-slate-200" />
              ))}
            </div>
          ) : (() => {
            const q = reviewSearch.trim().toLowerCase();
            const filteredReviews = allReviews.filter((rev) => {
              const matchesStar = reviewStarFilter === 'all' || Math.round(rev.stars) === reviewStarFilter;
              const matchesQuery =
                !q ||
                rev.userName.toLowerCase().includes(q) ||
                rev.resourceTitle.toLowerCase().includes(q) ||
                (rev.review || '').toLowerCase().includes(q);
              return matchesStar && matchesQuery;
            });

            if (filteredReviews.length === 0) {
              return (
                <div className="p-10 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                  {allReviews.length === 0
                    ? 'No community resource reviews have been submitted yet.'
                    : 'No reviews match your current search or star filter.'}
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {filteredReviews.map((rev) => (
                  <div
                    key={`${rev.resourceId}-${rev.userId}`}
                    className="p-4 sm:p-5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1">
                      <UserAvatar
                        src={rev.userAvatar}
                        name={rev.userName}
                        sizeClass="w-9 h-9 text-xs"
                        className="rounded-md shrink-0"
                      />
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-zinc-950">{rev.userName}</span>
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-semibold text-blue-700">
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
                          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                            {rev.review}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-500 italic">Star rating only (no written review)</p>
                        )}
                        <p className="text-xs font-mono text-slate-500 tabular-nums">
                          Submitted {new Date(rev.createdAt).toLocaleString()} · User ID: {rev.userId}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                      {renderDeleteButton(`rev-${rev.resourceId}-${rev.userId}`, async () => {
                        await deleteResourceRating(rev.resourceId, rev.userId);
                        setAllReviews((prev) =>
                          prev.filter(
                            (item) => !(item.resourceId === rev.resourceId && item.userId === rev.userId)
                          )
                        );
                        showToast('Review deleted and resource average updated.', 'info');
                      })}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 5: MODERATION & REPORTS */}
      {activeAdminTab === 'moderation' && (
        <div className="space-y-8">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-zinc-950">
                Reported Content Queue ({reportsList.length})
              </h2>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'pending', 'resolved', 'dismissed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                      reportStatusFilter === st
                        ? 'bg-blue-700 text-white'
                        : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            {reportsList.filter((r) => reportStatusFilter === 'all' || r.status === reportStatusFilter).length === 0 ? (
              <div className="p-8 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                No reports match this status.
              </div>
            ) : (
              reportsList
                .filter((r) => reportStatusFilter === 'all' || r.status === reportStatusFilter)
                .map((rep) => {
                  const isReviewReport = rep.targetType === 'review' && rep.targetId.includes(':');
                  const [repResId, repUserId] = isReviewReport ? rep.targetId.split(':') : ['', ''];
                  return (
                    <div
                      key={rep.id}
                      className="p-5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded text-xs font-semibold capitalize bg-rose-50 text-rose-700 border border-rose-200">
                            {rep.targetType}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                              rep.status === 'pending'
                                ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                : rep.status === 'resolved'
                                ? 'bg-zinc-950 text-white border border-zinc-950'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {rep.status}
                          </span>
                          <span className="text-xs font-bold text-zinc-950">{rep.reason}</span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono">
                          Target ID: {rep.targetId} · Reporter: {rep.reporterId}
                        </p>
                        {rep.details && <p className="text-xs text-slate-700">{rep.details}</p>}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {isReviewReport && repResId && repUserId && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteResourceRating(repResId, repUserId);
                                await updateReportStatus(rep.id, 'resolved');
                                setAllReviews((prev) =>
                                  prev.filter(
                                    (item) => !(item.resourceId === repResId && item.userId === repUserId)
                                  )
                                );
                                showToast('Flagged review deleted and report resolved.', 'success');
                              } catch {
                                showToast('Could not remove review (it may already be deleted).', 'info');
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
                          >
                            Remove Review
                          </button>
                        )}
                        {rep.targetType === 'reel' && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteReel(rep.targetId);
                                await updateReportStatus(rep.id, 'resolved');
                                showToast('Flagged reel deleted and report resolved.', 'success');
                              } catch {
                                showToast('Could not remove reel (it may already be deleted).', 'info');
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors"
                          >
                            Remove Reel
                          </button>
                        )}
                        <button
                          onClick={() => updateReportStatus(rep.id, 'resolved')}
                          className="p-1.5 rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100"
                          title="Mark resolved"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => updateReportStatus(rep.id, 'dismissed')}
                          className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:bg-slate-200"
                          title="Dismiss"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                        </button>
                        {renderDeleteButton(`rep-${rep.id}`, async () => {
                          await deleteReport(rep.id);
                          showToast('Report removed.', 'info');
                        })}
                      </div>
                    </div>
                  );
                })
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Forum Threads &amp; Comments ({discussions.length})
            </h2>
            {discussions.length === 0 ? (
              <div className="p-8 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                No forum discussions posted yet.
              </div>
            ) : (
              discussions.map((disc) => (
                <div
                  key={disc.id}
                  className="p-5 rounded-lg bg-white border border-slate-200 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                          {disc.category}
                        </span>
                        {disc.pinned && (
                          <span className="text-xs font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded">
                            Pinned
                          </span>
                        )}
                        {disc.locked && (
                          <span className="text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded">
                            Locked
                          </span>
                        )}
                        <span className="text-xs font-bold text-zinc-950">{disc.title}</span>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Author: {disc.authorName} ({disc.authorRole}) · {disc.repliesCount || 0} replies · {disc.likesCount || 0} likes
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() =>
                          setInspectingDiscussionId(
                            inspectingDiscussionId === disc.id ? null : disc.id
                          )
                        }
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5 text-blue-700" />
                        <span>Comments</span>
                      </button>
                      <button
                        onClick={() => updateDiscussion(disc.id, { pinned: !disc.pinned })}
                        className={`p-1.5 rounded-md ${
                          disc.pinned ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-400'
                        }`}
                        title="Pin/Unpin"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => updateDiscussion(disc.id, { locked: !disc.locked })}
                        className={`p-1.5 rounded-md ${
                          disc.locked ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-400'
                        }`}
                        title="Lock/Unlock"
                      >
                        {disc.locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </button>
                      {renderDeleteButton(`disc-${disc.id}`, async () => {
                        await deleteDiscussion(disc.id);
                        showToast('Discussion removed.', 'info');
                      })}
                    </div>
                  </div>

                  {inspectingDiscussionId === disc.id && (
                    <div className="pt-3 border-t border-slate-200 space-y-2">
                      <p className="text-xs font-semibold text-slate-600">
                        Replies ({inspectedComments.length})
                      </p>
                      {inspectedComments.length === 0 ? (
                        <p className="text-xs text-slate-500">No replies in this thread.</p>
                      ) : (
                        inspectedComments.map((c) => (
                          <div
                            key={c.id}
                            className="p-3 rounded-md bg-slate-50 border border-slate-200 flex items-start justify-between gap-3"
                          >
                            <div>
                              <span className="text-xs font-bold text-zinc-950">{c.authorName}</span>
                              <p className="text-xs text-slate-700 mt-0.5">{c.content}</p>
                            </div>
                            {renderDeleteButton(`cmt-${c.id}`, async () => {
                              await deleteComment(disc.id, c.id);
                              showToast('Comment removed.', 'info');
                            })}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-zinc-950 flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-700" />
              <span>Published Reels ({reels.length})</span>
            </h2>
            {reels.length === 0 ? (
              <div className="p-8 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
                No community reels published yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {reels.map((reel) => (
                  <div
                    key={reel.id}
                    className="p-4 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded">
                          {reel.category}
                        </span>
                        <span className="text-xs font-bold text-zinc-950 truncate">{reel.title}</span>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Creator: {reel.authorName} · {reel.likesCount || 0} likes · {reel.commentsCount || 0} comments · {reel.viewsCount || 0} views
                      </p>
                    </div>
                    {renderDeleteButton(`reel-${reel.id}`, async () => {
                      await deleteReel(reel.id);
                      showToast('Reel removed.', 'info');
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: FEEDBACK INBOX */}
      {activeAdminTab === 'feedback' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Contact &amp; Feedback Inbox ({feedbackList.length})
            </h2>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(['all', 'new', 'reviewed', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFeedbackStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    feedbackStatusFilter === st
                      ? 'bg-blue-700 text-white'
                      : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          {feedbackList.filter((fb) => feedbackStatusFilter === 'all' || fb.status === feedbackStatusFilter).length === 0 ? (
            <div className="p-10 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
              No messages match this status filter.
            </div>
          ) : (
            feedbackList
              .filter((fb) => feedbackStatusFilter === 'all' || fb.status === feedbackStatusFilter)
              .map((fb) => (
                <div
                  key={fb.id}
                  className="p-5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                          fb.status === 'new'
                            ? 'bg-blue-50 text-blue-800 border border-blue-200'
                            : fb.status === 'resolved'
                            ? 'bg-zinc-950 text-white border border-zinc-950'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {fb.status}
                      </span>
                      <span className="text-sm font-bold text-zinc-950">{fb.subject}</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      From <strong className="text-zinc-950">{fb.name}</strong> ({fb.email}) ·{' '}
                      <span className="tabular-nums">{new Date(fb.createdAt).toLocaleString()}</span>
                    </p>
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line pt-1">
                      {fb.message}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(fb.email);
                        showToast(`Copied ${fb.email}`, 'info');
                      }}
                      className="p-1.5 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 transition-colors"
                      title="Copy email"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {fb.id && (
                      <>
                        <button
                          onClick={() => updateFeedbackStatus(fb.id!, 'reviewed')}
                          className="px-2.5 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                        >
                          Mark Reviewed
                        </button>
                        <button
                          onClick={() => updateFeedbackStatus(fb.id!, 'resolved')}
                          className="px-2.5 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700"
                        >
                          Resolve
                        </button>
                        {renderDeleteButton(`fb-${fb.id}`, async () => {
                          await deleteFeedback(fb.id!);
                          showToast('Message deleted.', 'info');
                        })}
                      </>
                    )}
                  </div>
                </div>
              ))
          )}
        </div>
      )}

      {/* TAB: REAL ANALYTICS */}
      {activeAdminTab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => void exportAnalyticsJson()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 hover:text-blue-700 text-xs font-semibold transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export Analytics JSON</span>
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
            <div className="p-5 rounded-lg bg-white border border-slate-200">
              <span className="text-xs text-slate-600 font-semibold">Total Visits</span>
              <div className="font-display text-3xl font-bold text-zinc-950 font-mono mt-2">
                {siteVisits.toLocaleString()}
              </div>
            </div>
            <div className="p-5 rounded-lg bg-white border border-slate-200">
              <span className="text-xs text-slate-600 font-semibold">Total Downloads</span>
              <div className="font-display text-3xl font-bold text-blue-700 font-mono mt-2">
                {totalDownloads.toLocaleString()}
              </div>
            </div>
            <div className="p-5 rounded-lg bg-white border border-slate-200">
              <span className="text-xs text-slate-600 font-semibold">Saved Files</span>
              <div className="font-display text-3xl font-bold text-zinc-950 font-mono mt-2">
                {storedFiles.length.toLocaleString()}
              </div>
            </div>
            <div className="p-5 rounded-lg bg-white border border-slate-200">
              <span className="text-xs text-slate-600 font-semibold">Forum Threads</span>
              <div className="font-display text-3xl font-bold text-blue-700 font-mono mt-2">
                {discussions.length.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="p-6 rounded-lg bg-white border border-slate-200 space-y-4">
            <h3 className="font-display text-sm font-bold text-zinc-950">Top Downloaded Resources</h3>
            {topResources.length === 0 ? (
              <p className="text-xs text-slate-500">No resources published yet.</p>
            ) : (
              <div className="space-y-3">
                {topResources.map((r) => {
                  const pct = Math.round(((r.downloadsCount || 0) / maxDl) * 100);
                  return (
                    <div key={r.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-950">{r.title}</span>
                        <span className="font-mono font-semibold text-blue-700 tabular-nums">
                          {(r.downloadsCount || 0).toLocaleString()} downloads
                        </span>
                      </div>
                      <div className="w-full h-2 rounded bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded bg-blue-700"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Category Breakdown & Top Starred Projects */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-6 rounded-lg bg-white border border-slate-200 space-y-4">
              <h3 className="font-display text-sm font-bold text-zinc-950">
                Downloads by Category
              </h3>
              {resources.length === 0 ? (
                <p className="text-xs text-slate-500">No resource data yet.</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(
                    resources.reduce<Record<string, { count: number; downloads: number }>>((acc, r) => {
                      const k = r.category || 'other';
                      if (!acc[k]) acc[k] = { count: 0, downloads: 0 };
                      acc[k].count += 1;
                      acc[k].downloads += r.downloadsCount || 0;
                      return acc;
                    }, {})
                  )
                    .sort((a, b) => b[1].downloads - a[1].downloads)
                    .map(([cat, stat]) => (
                      <div
                        key={cat}
                        className="flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-b-0"
                      >
                        <span className="font-semibold text-zinc-950">{cat}</span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          {stat.count} builds · <strong className="text-blue-700">{stat.downloads.toLocaleString()}</strong> dl
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="p-6 rounded-lg bg-white border border-slate-200 space-y-4">
              <h3 className="font-display text-sm font-bold text-zinc-950">
                Top Starred Projects
              </h3>
              {projects.length === 0 ? (
                <p className="text-xs text-slate-500">No projects published yet.</p>
              ) : (
                <div className="space-y-3">
                  {[...projects]
                    .sort((a, b) => (b.stars || 0) - (a.stars || 0))
                    .slice(0, 5)
                    .map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between text-xs py-2 border-b border-slate-100 last:border-b-0"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="font-bold text-zinc-950 truncate">{p.title}</p>
                          <p className="text-xs text-slate-500">{p.category} · {p.status}</p>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono font-bold text-blue-700 tabular-nums shrink-0">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          {p.stars || 0}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeAdminTab === 'public-uploads' && <AdminUploadsPanel />}

      {activeAdminTab === 'community-admin' && <AdminCommunityPanel />}
    </div>
  );
};
