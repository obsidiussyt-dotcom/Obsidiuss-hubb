import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import {
  Resource,
  ResourceRating,
  Project,
  Announcement,
  Discussion,
  Comment,
  CategoryItem,
  FeedbackMessage,
  ModerationReport,
  Reel,
  ReelComment,
  PublicCertificateRecord,
  StoredFileItem,
  HubBackupData,
} from '../types';
import { useLocalPrefs } from './LocalPrefsContext';
import { useAuth } from './AuthContext';
import {
  uploadFileToLocalStorage,
  listBrowserStoredFiles,
  deleteBrowserStoredFile,
  type UploadFileOptions,
} from '../utils/localFileStore';
import { supabase, ensureSupabaseClient } from '../utils/supabaseClient';

const OWNER_ADMIN_EMAIL = 'obsidiussyt@gmail.com';
const LOCAL_HUB_CACHE_KEY = 'obsidiuss_hub_data_v1';

const EMPTY_HUB_DATA: HubBackupData = {
  resources: [],
  projects: [],
  announcements: [],
  discussions: [],
  comments: {},
  categories: [],
  reels: [],
  reelComments: {},
  ratings: {},
  feedback: [],
  reports: [],
  certificates: {},
  siteVisits: 1,
};

function readLocalCache(): HubBackupData {
  try {
    const raw = localStorage.getItem(LOCAL_HUB_CACHE_KEY);
    if (!raw) return EMPTY_HUB_DATA;
    const parsed = JSON.parse(raw) as Partial<HubBackupData>;
    return {
      resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      discussions: Array.isArray(parsed.discussions) ? parsed.discussions : [],
      comments: parsed.comments && typeof parsed.comments === 'object' ? parsed.comments : {},
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      reels: Array.isArray(parsed.reels) ? parsed.reels : [],
      reelComments:
        parsed.reelComments && typeof parsed.reelComments === 'object' ? parsed.reelComments : {},
      ratings: parsed.ratings && typeof parsed.ratings === 'object' ? parsed.ratings : {},
      feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      certificates:
        parsed.certificates && typeof parsed.certificates === 'object' ? parsed.certificates : {},
      siteVisits: typeof parsed.siteVisits === 'number' ? parsed.siteVisits : 1,
    };
  } catch {
    return EMPTY_HUB_DATA;
  }
}

function writeLocalCache(data: HubBackupData) {
  try {
    localStorage.setItem(LOCAL_HUB_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function localId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface SupabaseSyncStatus {
  connected: boolean;
  projectUrl: string;
  projectRef: string;
  hasPublishableKey: boolean;
  hasSecretKey: boolean;
  schemaReady: boolean;
  bucketReady: boolean;
  syncMode: 'full' | 'jwt-rls' | 'read-only' | 'needs-schema' | 'unconfigured';
  message?: string;
}

interface DataContextType {
  resources: Resource[];
  projects: Project[];
  announcements: Announcement[];
  discussions: Discussion[];
  categories: CategoryItem[];
  reels: Reel[];
  siteVisits: number;
  loading: boolean;
  feedbackList: FeedbackMessage[];
  reportsList: ModerationReport[];
  storedFiles: StoredFileItem[];
  storageMode: 'disk' | 'browser';
  likedDiscussionIds: Set<string>;
  starredProjectIds: Set<string>;
  likedReelIds: Set<string>;
  isAdmin: boolean;
  adminAuthSource: 'passcode' | 'supabase' | null;
  adminEmail: string;
  adminConfigured: boolean;
  adminEnvManaged: boolean;
  adminLoading: boolean;
  adminLockedUntil: number;
  adminSyncError: string | null;
  clearAdminSyncError: () => void;
  getAdminHeaders: () => Record<string, string>;
  supabaseStatus: SupabaseSyncStatus | null;

  setupAdminPasscode: (passcode: string) => Promise<void>;
  loginAdmin: (passcode: string) => Promise<void>;
  logoutAdmin: () => Promise<void>;
  changeAdminPasscode: (currentPasscode: string, newPasscode: string) => Promise<void>;
  refreshAdminStatus: (tokenOverride?: string) => Promise<void>;
  refreshSupabaseStatus: () => Promise<void>;
  pushHubToSupabase: () => Promise<void>;
  refreshStoredFiles: () => Promise<void>;
  uploadFile: (
    file: File,
    folder?: 'resources' | 'images' | 'reels' | 'vault' | string,
    options?: UploadFileOptions
  ) => Promise<string>;
  uploadFileDetailed: (
    file: File,
    folder?: 'resources' | 'images' | 'reels' | 'vault' | string,
    options?: UploadFileOptions
  ) => Promise<StoredFileItem>;
  deleteStoredFile: (file: StoredFileItem) => Promise<void>;

  exportHubBackup: () => HubBackupData;
  importHubBackup: (incoming: Partial<HubBackupData>) => Promise<void>;

  addResource: (
    data: Omit<Resource, 'id' | 'downloadsCount' | 'rating' | 'ratingCount' | 'createdAt'>
  ) => Promise<string>;
  updateResource: (id: string, updates: Partial<Resource>) => Promise<void>;
  deleteResource: (id: string) => Promise<void>;
  incrementDownload: (id: string) => Promise<void>;

  getResourceRatings: (
    resourceId: string,
    callback: (ratings: ResourceRating[]) => void
  ) => () => void;
  getAllResourceRatings: () => Promise<(ResourceRating & { resourceTitle: string })[]>;
  rateResource: (resourceId: string, stars: number, review?: string) => Promise<void>;
  deleteResourceRating: (resourceId: string, ratingUserId: string) => Promise<void>;

  addProject: (data: Omit<Project, 'id' | 'stars' | 'createdAt'>) => Promise<string>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  toggleProjectStar: (projectId: string) => Promise<boolean>;

  addAnnouncement: (data: Omit<Announcement, 'id' | 'createdAt'>) => Promise<string>;
  updateAnnouncement: (id: string, updates: Partial<Announcement>) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;

  addDiscussion: (data: {
    title: string;
    content: string;
    category: Discussion['category'];
    tags: string[];
    authorName?: string;
  }) => Promise<string>;
  updateDiscussion: (id: string, updates: Partial<Discussion>) => Promise<void>;
  deleteDiscussion: (id: string) => Promise<void>;
  toggleDiscussionLike: (id: string) => Promise<boolean>;

  getCommentsForDiscussion: (
    discussionId: string,
    callback: (comments: Comment[]) => void
  ) => () => void;
  addComment: (discussionId: string, content: string, authorName?: string) => Promise<void>;
  deleteComment: (discussionId: string, commentId: string) => Promise<void>;

  addCategory: (data: { name: string; slug: string; description?: string }) => Promise<string>;
  deleteCategory: (id: string) => Promise<void>;

  createReel: (data: {
    title: string;
    caption?: string;
    category: Reel['category'];
    videoUrl: string;
    thumbnailUrl?: string;
    authorName?: string;
  }) => Promise<string>;
  deleteReel: (id: string) => Promise<void>;
  toggleReelLike: (reelId: string) => Promise<boolean>;
  incrementReelView: (reelId: string) => Promise<void>;
  subscribeReelComments: (
    reelId: string,
    callback: (comments: ReelComment[]) => void
  ) => () => void;
  addReelComment: (reelId: string, content: string, authorName?: string) => Promise<void>;
  deleteReelComment: (reelId: string, commentId: string) => Promise<void>;

  submitFeedback: (
    data: Omit<FeedbackMessage, 'id' | 'status' | 'createdAt'>
  ) => Promise<void>;
  updateFeedbackStatus: (id: string, status: FeedbackMessage['status']) => Promise<void>;
  deleteFeedback: (id: string) => Promise<void>;

  submitReport: (
    data: Omit<ModerationReport, 'id' | 'reporterId' | 'status' | 'createdAt'>
  ) => Promise<void>;
  updateReportStatus: (id: string, status: ModerationReport['status']) => Promise<void>;
  deleteReport: (id: string) => Promise<void>;

  publishCertificate: (
    cert: Omit<PublicCertificateRecord, 'issuerId'>
  ) => Promise<{ certId: string; status: 'published' | 'updated' | 'already-registered' }>;
  lookupCertificate: (query: string) => Promise<PublicCertificateRecord | null>;
  verifyCertificateLookup: (query: string) => Promise<PublicCertificateRecord[]>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    displayName,
    likedDiscussionIds,
    markDiscussionLiked,
    likedReelIds,
    markReelLiked,
    starredProjectIds,
    markProjectStarred,
  } = useLocalPrefs();

  const { session, loading: authLoading } = useAuth();
  const [hub, setHub] = useState<HubBackupData>(() => readLocalCache());
  const [loading, setLoading] = useState<boolean>(true);
  const [storedFiles, setStoredFiles] = useState<StoredFileItem[]>([]);
  const [storageMode, setStorageMode] = useState<'disk' | 'browser'>('disk');
  const [adminToken, setAdminToken] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminAuthSource, setAdminAuthSource] = useState<'passcode' | 'supabase' | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [adminEnvManaged, setAdminEnvManaged] = useState<boolean>(false);
  const [adminLoading, setAdminLoading] = useState<boolean>(true);
  const [adminLockedUntil, setAdminLockedUntil] = useState<number>(0);
  const [adminSyncError, setAdminSyncError] = useState<string | null>(null);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseSyncStatus | null>(null);

  const hubRef = useRef<HubBackupData>(hub);
  hubRef.current = hub;
  const adminTokenRef = useRef<string>(adminToken);
  adminTokenRef.current = adminToken;
  const supabaseTokenRef = useRef<string>(session?.access_token || '');
  supabaseTokenRef.current = session?.access_token || '';

  const persistAdminToken = useCallback((token: string) => {
    adminTokenRef.current = token;
    setAdminToken(token);
  }, []);

  const authHeaders = useCallback((tokenOverride?: string): Record<string, string> => {
    const t = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
    const supaJwt = supabaseTokenRef.current;
    return {
      'X-Requested-With': 'XMLHttpRequest',
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...(supaJwt ? { 'x-supabase-token': supaJwt } : {}),
    };
  }, []);

  const commitHub = useCallback((next: HubBackupData) => {
    hubRef.current = next;
    setHub(next);
    writeLocalCache(next);
  }, []);

  const getAdminHeaders = useCallback((): Record<string, string> => authHeaders(), [authHeaders]);
  const clearAdminSyncError = useCallback(() => setAdminSyncError(null), []);

  const refreshHubState = useCallback(
    async (tokenOverride?: string) => {
      try {
        const res = await fetch('/api/hub/state', {
          credentials: 'same-origin',
          headers: authHeaders(tokenOverride),
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || !ct.includes('application/json')) return;
        const json = await res.json();
        if (json?.ok && json.data) {
          const incoming = json.data as HubBackupData;
          // Preserve loaded admin feedback/reports if a transient unauthed response arrives
          const prev = hubRef.current;
          const keepPrivate =
            adminAuthSource !== null &&
            incoming.feedback.length === 0 &&
            incoming.reports.length === 0 &&
            (prev.feedback.length > 0 || prev.reports.length > 0);
          commitHub(
            keepPrivate
              ? { ...incoming, feedback: prev.feedback, reports: prev.reports }
              : incoming
          );
          setStorageMode('disk');
        }
      } catch {
        // Keep current state intact on transient network glitches
      }
    },
    [authHeaders, commitHub, adminAuthSource]
  );

  const refreshAdminStatus = useCallback(
    async (tokenOverride?: string) => {
      const supaJwt =
        tokenOverride && tokenOverride.split('.').length === 3
          ? tokenOverride
          : supabaseTokenRef.current;

      const tryDirectSupabaseOwnerCheck = async (): Promise<boolean> => {
        const client = await ensureSupabaseClient();
        if (!client) return false;
        let activeJwt = supaJwt;
        if (!activeJwt) {
          try {
            const { data: sd } = await client.auth.getSession();
            activeJwt = sd.session?.access_token || '';
          } catch {
            // ignore
          }
        }
        if (!activeJwt) return false;
        try {
          const { data: uData, error: uErr } = await client.auth.getUser(activeJwt);
          if (uErr || !uData?.user) return false;
          const email = (uData.user.email || '').trim().toLowerCase();
          const confirmed = Boolean(
            uData.user.email_confirmed_at ||
              (uData.user as { confirmed_at?: string }).confirmed_at
          );
          if (!confirmed || email !== OWNER_ADMIN_EMAIL) return false;
          setAdminConfigured(true);
          setIsAdmin(true);
          setAdminAuthSource('supabase');
          setAdminEmail(email);
          setAdminLockedUntil(0);
          setAdminSyncError(null);
          return true;
        } catch {
          return false;
        }
      };

      try {
        const headers = authHeaders(tokenOverride);
        if (supaJwt) {
          headers['x-supabase-token'] = supaJwt;
        }
        const res = await fetch('/api/admin/status', {
          credentials: 'same-origin',
          headers,
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const json = await res.json();
          const serverAuthed = Boolean(json?.authenticated);
          setAdminConfigured(Boolean(json?.configured));
          setAdminEnvManaged(Boolean(json?.envManaged));
          setAdminLockedUntil(typeof json?.lockedUntil === 'number' ? json.lockedUntil : 0);

          if (serverAuthed) {
            setIsAdmin(true);
            setAdminAuthSource(
              json?.authSource === 'supabase' || json?.authSource === 'passcode'
                ? json.authSource
                : 'passcode'
            );
            setAdminEmail(typeof json?.adminEmail === 'string' ? json.adminEmail : '');
            setAdminSyncError(null);
            return;
          }

          if (adminTokenRef.current && json?.authSource !== 'passcode') {
            persistAdminToken('');
          }

          const unlockedDirect = await tryDirectSupabaseOwnerCheck();
          if (!unlockedDirect) {
            setIsAdmin(false);
            setAdminAuthSource(null);
            setAdminEmail('');
          }
        } else {
          const unlocked = await tryDirectSupabaseOwnerCheck();
          if (!unlocked && !adminTokenRef.current) {
            setIsAdmin(false);
            setAdminAuthSource(null);
            setAdminEmail('');
          }
        }
      } catch {
        const unlocked = await tryDirectSupabaseOwnerCheck();
        if (!unlocked && !adminTokenRef.current) {
          setIsAdmin(false);
          setAdminAuthSource(null);
          setAdminEmail('');
        }
      } finally {
        if (!authLoading) {
          setAdminLoading(false);
        }
      }
    },
    [authHeaders, authLoading, persistAdminToken]
  );

  useEffect(() => {
    supabaseTokenRef.current = session?.access_token || '';
    if (authLoading) return;
    void refreshAdminStatus(session?.access_token || undefined).then(() => {
      void refreshHubState();
    });
  }, [authLoading, session?.access_token, refreshAdminStatus, refreshHubState]);

  const setupAdminPasscode = useCallback(
    async (passcode: string) => {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message || 'Unable to set up admin passcode.');
      }
      const token = String(json.token || '');
      persistAdminToken(token);
      setAdminConfigured(true);
      setIsAdmin(true);
      setAdminLockedUntil(0);
      await refreshHubState(token);
    },
    [persistAdminToken, refreshHubState]
  );

  const loginAdmin = useCallback(
    async (passcode: string) => {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ passcode }),
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        throw new Error(
          `Admin passcode login unavailable on this host (${res.status}). Sign in with your owner Supabase account (${OWNER_ADMIN_EMAIL}) instead.`
        );
      }
      const json = await res.json().catch(() => ({}));
      if (typeof json?.lockedUntil === 'number') {
        setAdminLockedUntil(json.lockedUntil);
      }
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message || 'Incorrect admin passcode.');
      }
      const token = String(json.token || '');
      persistAdminToken(token);
      setAdminConfigured(true);
      setIsAdmin(true);
      setAdminLockedUntil(0);
      await refreshHubState(token);
    },
    [persistAdminToken, refreshHubState]
  );

  const logoutAdmin = useCallback(async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // ignore
    }
    persistAdminToken('');
    setIsAdmin(false);
    setAdminAuthSource(null);
    setAdminEmail('');
    commitHub({
      ...hubRef.current,
      feedback: [],
      reports: [],
    });
  }, [commitHub, persistAdminToken]);

  const changeAdminPasscode = useCallback(
    async (currentPasscode: string, newPasscode: string) => {
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
        },
        body: JSON.stringify({ currentPasscode, newPasscode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message || 'Failed to update admin passcode.');
      }
      if (json.token) {
        persistAdminToken(String(json.token));
      }
    },
    [authHeaders, persistAdminToken]
  );

  const refreshStoredFiles = useCallback(async () => {
    const browserFiles = await listBrowserStoredFiles();
    try {
      const res = await fetch('/api/files');
      if (res.ok) {
        const json = await res.json();
        const diskFiles = Array.isArray(json?.files) ? (json.files as StoredFileItem[]) : [];
        setStorageMode('disk');
        setStoredFiles([...diskFiles, ...browserFiles]);
        return;
      }
    } catch {
      // static fallback
    }
    setStorageMode('browser');
    setStoredFiles(browserFiles);
  }, []);

  const refreshSupabaseStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/supabase/status', {
        credentials: 'same-origin',
        headers: authHeaders(),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.ok) {
          setSupabaseStatus({
            connected: Boolean(json.connected),
            projectUrl: String(json.projectUrl || ''),
            projectRef: String(json.projectRef || ''),
            hasPublishableKey: Boolean(json.hasPublishableKey),
            hasSecretKey: Boolean(json.hasSecretKey),
            schemaReady: Boolean(json.schemaReady),
            bucketReady: Boolean(json.bucketReady),
            syncMode: json.syncMode || 'unconfigured',
            message: json.message ? String(json.message) : undefined,
          });
        }
      }
    } catch {
      // ignore status check failure
    }
  }, [authHeaders]);

  const pushHubToSupabase = useCallback(async () => {
    const res = await fetch('/api/supabase/sync', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ok) {
      throw new Error(json?.message || 'Unable to sync to Supabase.');
    }
    await refreshSupabaseStatus();
  }, [authHeaders, refreshSupabaseStatus]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        await refreshSupabaseStatus();
        const res = await fetch('/api/hub/state', {
          credentials: 'same-origin',
          headers: authHeaders(),
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          const json = await res.json();
          if (active && json?.ok && json.data) {
            const incoming = json.data as HubBackupData;
            const prev = hubRef.current;
            const keepPrivate =
              incoming.feedback.length === 0 &&
              incoming.reports.length === 0 &&
              (prev.feedback.length > 0 || prev.reports.length > 0);
            commitHub(
              keepPrivate
                ? { ...incoming, feedback: prev.feedback, reports: prev.reports }
                : incoming
            );
            setStorageMode('disk');
          }
          try {
            const visitRes = await fetch('/api/hub/visit', { method: 'POST' });
            const vct = (visitRes.headers.get('content-type') || '').toLowerCase();
            if (visitRes.ok && vct.includes('application/json')) {
              const visitJson = await visitRes.json();
              if (active && typeof visitJson?.totalVisits === 'number') {
                commitHub({
                  ...hubRef.current,
                  siteVisits: visitJson.totalVisits,
                });
              }
            }
          } catch {
            // ignore visit counter failure
          }
        } else {
          if (active) setStorageMode('browser');
        }
      } catch {
        if (active) setStorageMode('browser');
      } finally {
        if (active) setLoading(false);
      }
    };

    void init();
    void refreshStoredFiles();

    return () => {
      active = false;
    };
  }, [authHeaders, commitHub, refreshStoredFiles, refreshSupabaseStatus]);

  const ADMIN_ONLY_ACTIONS = useRef(
    new Set([
      'addResource',
      'updateResource',
      'deleteResource',
      'addProject',
      'updateProject',
      'deleteProject',
      'addAnnouncement',
      'updateAnnouncement',
      'deleteAnnouncement',
      'addCategory',
      'deleteCategory',
      'updateDiscussion',
      'deleteDiscussion',
      'deleteComment',
      'deleteReel',
      'deleteReelComment',
      'updateFeedbackStatus',
      'deleteFeedback',
      'updateReportStatus',
      'deleteReport',
      'deleteResourceRating',
    ])
  ).current;

  const mutateServer = useCallback(
    async (
      action: string,
      payload: Record<string, unknown>,
      localFallback: (prev: HubBackupData) => { next: HubBackupData; id?: string; extra?: any }
    ): Promise<{ id?: string; extra?: any }> => {
      const isPrivilegedAction = ADMIN_ONLY_ACTIONS.has(action);
      const sendAttempt = async (jwtOverride?: string): Promise<Response> => {
        let supaJwt = jwtOverride || supabaseTokenRef.current;
        if (!supaJwt && supabase) {
          try {
            const { data: sessionData } = await supabase.auth.getSession();
            supaJwt = sessionData.session?.access_token || '';
            if (supaJwt) supabaseTokenRef.current = supaJwt;
          } catch {
            // ignore
          }
        }
        return fetch('/api/hub/mutate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders(),
            ...(supaJwt ? { 'x-supabase-token': supaJwt } : {}),
          },
          body: JSON.stringify({ action, payload }),
        });
      };

      let res: Response;
      try {
        res = await sendAttempt();
      } catch {
        if (isPrivilegedAction) {
          const msg = 'Network error while saving admin change. Your change was not synced to Supabase.';
          setAdminSyncError(msg);
          throw new Error(msg);
        }
        const applied = localFallback(hubRef.current);
        commitHub(applied.next);
        setStorageMode('browser');
        return { id: applied.id, extra: applied.extra };
      }

      // On 401/403, try refreshing the Supabase session token once before failing
      if ((res.status === 401 || res.status === 403) && supabase) {
        try {
          const { data: refreshed } = await supabase.auth.refreshSession();
          const newToken = refreshed?.session?.access_token || '';
          if (newToken) {
            supabaseTokenRef.current = newToken;
            res = await sendAttempt(newToken);
          }
        } catch {
          // fall through to handling error below
        }
      }

      const ct = (res.headers.get('content-type') || '').toLowerCase();

      if (res.status === 401 || res.status === 403) {
        const errJson = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
        const message =
          errJson?.message ||
          'Admin session expired or missing permission. Refresh access or sign in again.';
        setAdminSyncError(message);
        if (adminAuthSource === 'passcode' && !supabaseTokenRef.current) {
          setIsAdmin(false);
          persistAdminToken('');
        }
        throw new Error(message);
      }

      if (res.ok && ct.includes('application/json')) {
        const json = await res.json();
        if (json?.ok && json.data) {
          setAdminSyncError(null);
          commitHub(json.data as HubBackupData);
          setStorageMode('disk');
          return { id: json.id, extra: json };
        }
      }

      if (isPrivilegedAction) {
        const message = ct.includes('text/html')
          ? `Server returned an unexpected HTML page (${res.status}). Reload the app or refresh admin access to save to Supabase.`
          : `Unable to save change (${res.status}). Please retry.`;
        setAdminSyncError(message);
        throw new Error(message);
      }

      const applied = localFallback(hubRef.current);
      commitHub(applied.next);
      return { id: applied.id, extra: applied.extra };
    },
    [ADMIN_ONLY_ACTIONS, adminAuthSource, authHeaders, commitHub, persistAdminToken]
  );

  const uploadFileDetailed = useCallback(
    async (
      file: File,
      folder: 'resources' | 'images' | 'reels' | 'vault' | string = 'vault',
      options?: UploadFileOptions
    ): Promise<StoredFileItem> => {
      let headers: Record<string, string> = {
        ...authHeaders(),
        ...(options?.authHeaders || {}),
      };
      if (!headers['x-supabase-token'] && supabase) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const freshToken = sessionData.session?.access_token || '';
          if (freshToken) {
            supabaseTokenRef.current = freshToken;
            headers = { ...headers, 'x-supabase-token': freshToken };
          }
        } catch {
          // ignore session lookup failure
        }
      }
      const saved = await uploadFileToLocalStorage(file, folder, {
        ...options,
        authHeaders: headers,
      });
      await refreshStoredFiles();
      return saved;
    },
    [authHeaders, refreshStoredFiles]
  );

  const uploadFile = useCallback(
    async (
      file: File,
      folder: 'resources' | 'images' | 'reels' | 'vault' | string = 'vault',
      options?: UploadFileOptions
    ): Promise<string> => {
      const saved = await uploadFileDetailed(file, folder, options);
      return saved.url;
    },
    [uploadFileDetailed]
  );

  const deleteStoredFile = useCallback(
    async (file: StoredFileItem) => {
      if (file.source === 'browser') {
        await deleteBrowserStoredFile(file.folder, file.name);
      } else {
        const res = await fetch(
          `/api/files/${encodeURIComponent(file.folder)}/${encodeURIComponent(file.name)}`,
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: authHeaders(),
          }
        );
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json?.message || 'Admin passcode required to delete server files.');
        }
      }
      await refreshStoredFiles();
    },
    [authHeaders, refreshStoredFiles]
  );

  const exportHubBackup = useCallback((): HubBackupData => {
    return hubRef.current;
  }, []);

  const importHubBackup = useCallback(
    async (incoming: Partial<HubBackupData>) => {
      const merged: HubBackupData = {
        resources: Array.isArray(incoming.resources) ? incoming.resources : hubRef.current.resources,
        projects: Array.isArray(incoming.projects) ? incoming.projects : hubRef.current.projects,
        announcements: Array.isArray(incoming.announcements)
          ? incoming.announcements
          : hubRef.current.announcements,
        discussions: Array.isArray(incoming.discussions)
          ? incoming.discussions
          : hubRef.current.discussions,
        comments:
          incoming.comments && typeof incoming.comments === 'object'
            ? incoming.comments
            : hubRef.current.comments,
        categories: Array.isArray(incoming.categories)
          ? incoming.categories
          : hubRef.current.categories,
        reels: Array.isArray(incoming.reels) ? incoming.reels : hubRef.current.reels,
        reelComments:
          incoming.reelComments && typeof incoming.reelComments === 'object'
            ? incoming.reelComments
            : hubRef.current.reelComments,
        ratings:
          incoming.ratings && typeof incoming.ratings === 'object'
            ? incoming.ratings
            : hubRef.current.ratings,
        feedback: Array.isArray(incoming.feedback) ? incoming.feedback : hubRef.current.feedback,
        reports: Array.isArray(incoming.reports) ? incoming.reports : hubRef.current.reports,
        certificates:
          incoming.certificates && typeof incoming.certificates === 'object'
            ? incoming.certificates
            : hubRef.current.certificates,
        siteVisits:
          typeof incoming.siteVisits === 'number' ? incoming.siteVisits : hubRef.current.siteVisits,
      };

      let res: Response | null = null;
      try {
        res = await fetch('/api/hub/state', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders(),
          },
          body: JSON.stringify({ data: merged }),
        });
      } catch {
        commitHub(merged);
        return;
      }

      if (res.status === 401) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Admin passcode required to restore backups.');
      }

      if (res.ok) {
        const json = await res.json();
        if (json?.ok && json.data) {
          commitHub(json.data as HubBackupData);
          return;
        }
      }
      commitHub(merged);
    },
    [authHeaders, commitHub]
  );

  // Resources
  const addResource = useCallback(
    async (
      data: Omit<Resource, 'id' | 'downloadsCount' | 'rating' | 'ratingCount' | 'createdAt'>
    ) => {
      const result = await mutateServer('addResource', data as Record<string, unknown>, (prev) => {
        const id = localId('res');
        return {
          id,
          next: {
            ...prev,
            resources: [
              {
                ...data,
                id,
                downloadsCount: 0,
                rating: 0,
                ratingCount: 0,
                createdAt: new Date().toISOString(),
              },
              ...prev.resources,
            ],
          },
        };
      });
      return result.id || localId('res');
    },
    [mutateServer]
  );

  const updateResource = useCallback(
    async (id: string, updates: Partial<Resource>) => {
      await mutateServer('updateResource', { id, updates }, (prev) => ({
        next: {
          ...prev,
          resources: prev.resources.map((r) =>
            r.id === id ? { ...r, ...updates, updatedAt: new Date().toISOString() } : r
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteResource = useCallback(
    async (id: string) => {
      await mutateServer('deleteResource', { id }, (prev) => {
        const nextRatings = { ...prev.ratings };
        delete nextRatings[id];
        return {
          next: {
            ...prev,
            resources: prev.resources.filter((r) => r.id !== id),
            ratings: nextRatings,
          },
        };
      });
    },
    [mutateServer]
  );

  const incrementDownload = useCallback(
    async (id: string) => {
      await mutateServer('incrementDownload', { id }, (prev) => ({
        next: {
          ...prev,
          resources: prev.resources.map((r) =>
            r.id === id ? { ...r, downloadsCount: (r.downloadsCount || 0) + 1 } : r
          ),
        },
      }));
    },
    [mutateServer]
  );

  // Ratings
  const getResourceRatings = useCallback(
    (resourceId: string, callback: (ratings: ResourceRating[]) => void) => {
      callback(hub.ratings[resourceId] || []);
      return () => {};
    },
    [hub.ratings]
  );

  const getAllResourceRatings = useCallback(async () => {
    const out: (ResourceRating & { resourceTitle: string })[] = [];
    for (const [resId, list] of Object.entries(hubRef.current.ratings)) {
      const resObj = hubRef.current.resources.find((r) => r.id === resId);
      const resourceTitle = resObj?.title || 'Resource';
      for (const item of list) {
        out.push({ ...item, resourceTitle });
      }
    }
    return out.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, []);

  const rateResource = useCallback(
    async (resourceId: string, stars: number, review = '') => {
      const author = displayName || 'Guest';
      const userId = `local_${author.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'guest'}`;
      await mutateServer(
        'rateResource',
        { resourceId, userId, userName: author, stars, review: review.trim() },
        (prev) => {
          const existing = prev.ratings[resourceId] || [];
          const now = new Date().toISOString();
          const idx = existing.findIndex((r) => r.userId === userId);
          const entry: ResourceRating = {
            id: userId,
            resourceId,
            userId,
            userName: author,
            stars,
            review: review.trim(),
            createdAt: idx >= 0 ? existing[idx].createdAt : now,
            updatedAt: now,
          };
          const nextList =
            idx >= 0 ? existing.map((r, i) => (i === idx ? entry : r)) : [entry, ...existing];
          const avg = nextList.reduce((sum, r) => sum + r.stars, 0) / nextList.length;
          return {
            next: {
              ...prev,
              ratings: { ...prev.ratings, [resourceId]: nextList },
              resources: prev.resources.map((r) =>
                r.id === resourceId ? { ...r, rating: avg, ratingCount: nextList.length } : r
              ),
            },
          };
        }
      );
    },
    [displayName, mutateServer]
  );

  const deleteResourceRating = useCallback(
    async (resourceId: string, ratingUserId: string) => {
      await mutateServer('deleteRating', { resourceId, userId: ratingUserId }, (prev) => {
        const nextList = (prev.ratings[resourceId] || []).filter(
          (r) => r.userId !== ratingUserId && r.id !== ratingUserId
        );
        const avg =
          nextList.length > 0
            ? nextList.reduce((sum, r) => sum + r.stars, 0) / nextList.length
            : 0;
        return {
          next: {
            ...prev,
            ratings: { ...prev.ratings, [resourceId]: nextList },
            resources: prev.resources.map((r) =>
              r.id === resourceId ? { ...r, rating: avg, ratingCount: nextList.length } : r
            ),
          },
        };
      });
    },
    [mutateServer]
  );

  // Projects
  const addProject = useCallback(
    async (data: Omit<Project, 'id' | 'stars' | 'createdAt'>) => {
      const result = await mutateServer('addProject', data as Record<string, unknown>, (prev) => {
        const id = localId('proj');
        return {
          id,
          next: {
            ...prev,
            projects: [
              { ...data, id, stars: 0, createdAt: new Date().toISOString() },
              ...prev.projects,
            ],
          },
        };
      });
      return result.id || localId('proj');
    },
    [mutateServer]
  );

  const updateProject = useCallback(
    async (id: string, updates: Partial<Project>) => {
      await mutateServer('updateProject', { id, updates }, (prev) => ({
        next: {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      await mutateServer('deleteProject', { id }, (prev) => ({
        next: {
          ...prev,
          projects: prev.projects.filter((p) => p.id !== id),
        },
      }));
    },
    [mutateServer]
  );

  const toggleProjectStar = useCallback(
    async (projectId: string) => {
      const nextStarred = !starredProjectIds.has(projectId);
      markProjectStarred(projectId, nextStarred);
      await mutateServer('toggleProjectStar', { id: projectId, starred: nextStarred }, (prev) => ({
        next: {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? { ...p, stars: Math.max(0, (p.stars || 0) + (nextStarred ? 1 : -1)) }
              : p
          ),
        },
      }));
      return nextStarred;
    },
    [starredProjectIds, markProjectStarred, mutateServer]
  );

  // Announcements
  const addAnnouncement = useCallback(
    async (data: Omit<Announcement, 'id' | 'createdAt'>) => {
      const result = await mutateServer('addAnnouncement', data as Record<string, unknown>, (prev) => {
        const id = localId('ann');
        return {
          id,
          next: {
            ...prev,
            announcements: [
              { ...data, id, createdAt: new Date().toISOString() },
              ...prev.announcements,
            ],
          },
        };
      });
      return result.id || localId('ann');
    },
    [mutateServer]
  );

  const updateAnnouncement = useCallback(
    async (id: string, updates: Partial<Announcement>) => {
      await mutateServer('updateAnnouncement', { id, updates }, (prev) => ({
        next: {
          ...prev,
          announcements: prev.announcements.map((a) =>
            a.id === id ? { ...a, ...updates, updatedAt: new Date().toISOString() } : a
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteAnnouncement = useCallback(
    async (id: string) => {
      await mutateServer('deleteAnnouncement', { id }, (prev) => ({
        next: {
          ...prev,
          announcements: prev.announcements.filter((a) => a.id !== id),
        },
      }));
    },
    [mutateServer]
  );

  // Discussions
  const addDiscussion = useCallback(
    async (data: {
      title: string;
      content: string;
      category: Discussion['category'];
      tags: string[];
      authorName?: string;
    }) => {
      const payload: Omit<Discussion, 'id' | 'likesCount' | 'repliesCount' | 'pinned' | 'locked' | 'createdAt'> = {
        title: data.title,
        content: data.content,
        category: data.category,
        tags: data.tags,
        authorId: 'local_member',
        authorName: data.authorName?.trim() || displayName || 'Guest',
        authorRole: 'Member',
      };
      const result = await mutateServer('addDiscussion', payload as Record<string, unknown>, (prev) => {
        const id = localId('disc');
        return {
          id,
          next: {
            ...prev,
            discussions: [
              {
                ...payload,
                id,
                likesCount: 0,
                repliesCount: 0,
                pinned: false,
                locked: false,
                createdAt: new Date().toISOString(),
              },
              ...prev.discussions,
            ],
          },
        };
      });
      return result.id || localId('disc');
    },
    [displayName, mutateServer]
  );

  const updateDiscussion = useCallback(
    async (id: string, updates: Partial<Discussion>) => {
      await mutateServer('updateDiscussion', { id, updates }, (prev) => ({
        next: {
          ...prev,
          discussions: prev.discussions.map((d) =>
            d.id === id ? { ...d, ...updates, updatedAt: new Date().toISOString() } : d
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteDiscussion = useCallback(
    async (id: string) => {
      await mutateServer('deleteDiscussion', { id }, (prev) => {
        const nextComments = { ...prev.comments };
        delete nextComments[id];
        return {
          next: {
            ...prev,
            discussions: prev.discussions.filter((d) => d.id !== id),
            comments: nextComments,
          },
        };
      });
    },
    [mutateServer]
  );

  const toggleDiscussionLike = useCallback(
    async (id: string) => {
      const liked = !likedDiscussionIds.has(id);
      markDiscussionLiked(id, liked);
      await mutateServer('toggleDiscussionLike', { id, liked }, (prev) => ({
        next: {
          ...prev,
          discussions: prev.discussions.map((d) =>
            d.id === id
              ? { ...d, likesCount: Math.max(0, (d.likesCount || 0) + (liked ? 1 : -1)) }
              : d
          ),
        },
      }));
      return liked;
    },
    [likedDiscussionIds, markDiscussionLiked, mutateServer]
  );

  const getCommentsForDiscussion = useCallback(
    (discussionId: string, callback: (comments: Comment[]) => void) => {
      callback(hub.comments[discussionId] || []);
      return () => {};
    },
    [hub.comments]
  );

  const addComment = useCallback(
    async (discussionId: string, content: string, authorName?: string) => {
      const commentPayload = {
        authorId: 'local_member',
        authorName: authorName?.trim() || displayName || 'Guest',
        authorRole: 'Member' as const,
        content: content.trim(),
      };
      await mutateServer('addComment', { discussionId, comment: commentPayload }, (prev) => {
        const id = localId('cmt');
        const list = [
          ...(prev.comments[discussionId] || []),
          {
            ...commentPayload,
            id,
            discussionId,
            likesCount: 0,
            createdAt: new Date().toISOString(),
          },
        ];
        return {
          id,
          next: {
            ...prev,
            comments: { ...prev.comments, [discussionId]: list },
            discussions: prev.discussions.map((d) =>
              d.id === discussionId ? { ...d, repliesCount: list.length } : d
            ),
          },
        };
      });
    },
    [displayName, mutateServer]
  );

  const deleteComment = useCallback(
    async (discussionId: string, commentId: string) => {
      await mutateServer('deleteComment', { discussionId, commentId }, (prev) => {
        const list = (prev.comments[discussionId] || []).filter((c) => c.id !== commentId);
        return {
          next: {
            ...prev,
            comments: { ...prev.comments, [discussionId]: list },
            discussions: prev.discussions.map((d) =>
              d.id === discussionId ? { ...d, repliesCount: list.length } : d
            ),
          },
        };
      });
    },
    [mutateServer]
  );

  // Categories
  const addCategory = useCallback(
    async (data: { name: string; slug: string; description?: string }) => {
      const result = await mutateServer('addCategory', data as Record<string, unknown>, (prev) => {
        const id = localId('cat');
        return {
          id,
          next: {
            ...prev,
            categories: [
              ...prev.categories,
              { ...data, id, createdAt: new Date().toISOString() },
            ],
          },
        };
      });
      return result.id || localId('cat');
    },
    [mutateServer]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      await mutateServer('deleteCategory', { id }, (prev) => ({
        next: {
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        },
      }));
    },
    [mutateServer]
  );

  // Reels
  const createReel = useCallback(
    async (data: {
      title: string;
      caption?: string;
      category: Reel['category'];
      videoUrl: string;
      thumbnailUrl?: string;
      authorName?: string;
    }) => {
      const payload = {
        title: data.title.trim(),
        caption: data.caption?.trim() || '',
        category: data.category,
        videoUrl: data.videoUrl.trim(),
        thumbnailUrl: data.thumbnailUrl?.trim() || '',
        authorId: 'local_creator',
        authorName: data.authorName?.trim() || displayName || 'Creator',
        authorRole: 'Creator' as const,
      };
      const result = await mutateServer('createReel', payload, (prev) => {
        const id = localId('reel');
        return {
          id,
          next: {
            ...prev,
            reels: [
              {
                ...payload,
                id,
                likesCount: 0,
                commentsCount: 0,
                viewsCount: 0,
                createdAt: new Date().toISOString(),
              },
              ...prev.reels,
            ],
          },
        };
      });
      return result.id || localId('reel');
    },
    [displayName, mutateServer]
  );

  const deleteReel = useCallback(
    async (id: string) => {
      await mutateServer('deleteReel', { id }, (prev) => {
        const nextReelComments = { ...prev.reelComments };
        delete nextReelComments[id];
        return {
          next: {
            ...prev,
            reels: prev.reels.filter((r) => r.id !== id),
            reelComments: nextReelComments,
          },
        };
      });
    },
    [mutateServer]
  );

  const toggleReelLike = useCallback(
    async (reelId: string) => {
      const liked = !likedReelIds.has(reelId);
      markReelLiked(reelId, liked);
      await mutateServer('toggleReelLike', { id: reelId, liked }, (prev) => ({
        next: {
          ...prev,
          reels: prev.reels.map((r) =>
            r.id === reelId
              ? { ...r, likesCount: Math.max(0, (r.likesCount || 0) + (liked ? 1 : -1)) }
              : r
          ),
        },
      }));
      return liked;
    },
    [likedReelIds, markReelLiked, mutateServer]
  );

  const incrementReelView = useCallback(
    async (reelId: string) => {
      await mutateServer('incrementReelView', { id: reelId }, (prev) => ({
        next: {
          ...prev,
          reels: prev.reels.map((r) =>
            r.id === reelId ? { ...r, viewsCount: (r.viewsCount || 0) + 1 } : r
          ),
        },
      }));
    },
    [mutateServer]
  );

  const subscribeReelComments = useCallback(
    (reelId: string, callback: (comments: ReelComment[]) => void) => {
      callback(hub.reelComments[reelId] || []);
      return () => {};
    },
    [hub.reelComments]
  );

  const addReelComment = useCallback(
    async (reelId: string, content: string, authorName?: string) => {
      const commentPayload = {
        authorId: 'local_member',
        authorName: authorName?.trim() || displayName || 'Guest',
        authorRole: 'Member' as const,
        content: content.trim(),
      };
      await mutateServer('addReelComment', { reelId, comment: commentPayload }, (prev) => {
        const id = localId('rcmt');
        const list = [
          ...(prev.reelComments[reelId] || []),
          { ...commentPayload, id, reelId, createdAt: new Date().toISOString() },
        ];
        return {
          id,
          next: {
            ...prev,
            reelComments: { ...prev.reelComments, [reelId]: list },
            reels: prev.reels.map((r) =>
              r.id === reelId ? { ...r, commentsCount: list.length } : r
            ),
          },
        };
      });
    },
    [displayName, mutateServer]
  );

  const deleteReelComment = useCallback(
    async (reelId: string, commentId: string) => {
      await mutateServer('deleteReelComment', { reelId, commentId }, (prev) => {
        const list = (prev.reelComments[reelId] || []).filter((c) => c.id !== commentId);
        return {
          next: {
            ...prev,
            reelComments: { ...prev.reelComments, [reelId]: list },
            reels: prev.reels.map((r) =>
              r.id === reelId ? { ...r, commentsCount: list.length } : r
            ),
          },
        };
      });
    },
    [mutateServer]
  );

  // Feedback / Inquiries
  const submitFeedback = useCallback(
    async (data: Omit<FeedbackMessage, 'id' | 'status' | 'createdAt'>) => {
      await mutateServer('submitFeedback', data as Record<string, unknown>, (prev) => {
        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : localId('fb');
        if (supabase) {
          void Promise.resolve(
            supabase.from('inquiries').insert({
              id,
              name: data.name,
              email: data.email,
              subject: data.subject,
              message: data.message,
              status: 'new',
            })
          ).catch(() => {});
        }
        return {
          id,
          next: {
            ...prev,
            feedback: [
              {
                ...data,
                id,
                status: 'new' as const,
                createdAt: new Date().toISOString(),
              },
              ...prev.feedback,
            ],
          },
        };
      });
    },
    [mutateServer]
  );

  const updateFeedbackStatus = useCallback(
    async (id: string, status: FeedbackMessage['status']) => {
      await mutateServer('updateFeedbackStatus', { id, status }, (prev) => ({
        next: {
          ...prev,
          feedback: prev.feedback.map((f) =>
            f.id === id ? { ...f, status, updatedAt: new Date().toISOString() } : f
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteFeedback = useCallback(
    async (id: string) => {
      await mutateServer('deleteFeedback', { id }, (prev) => ({
        next: {
          ...prev,
          feedback: prev.feedback.filter((f) => f.id !== id),
        },
      }));
    },
    [mutateServer]
  );

  // Reports
  const submitReport = useCallback(
    async (data: Omit<ModerationReport, 'id' | 'reporterId' | 'status' | 'createdAt'>) => {
      const payload = { ...data, reporterId: displayName || 'Guest' };
      await mutateServer('submitReport', payload, (prev) => {
        const id = localId('rep');
        return {
          id,
          next: {
            ...prev,
            reports: [
              {
                ...payload,
                id,
                status: 'pending' as const,
                createdAt: new Date().toISOString(),
              },
              ...prev.reports,
            ],
          },
        };
      });
    },
    [displayName, mutateServer]
  );

  const updateReportStatus = useCallback(
    async (id: string, status: ModerationReport['status']) => {
      await mutateServer('updateReportStatus', { id, status }, (prev) => ({
        next: {
          ...prev,
          reports: prev.reports.map((r) =>
            r.id === id ? { ...r, status, updatedAt: new Date().toISOString() } : r
          ),
        },
      }));
    },
    [mutateServer]
  );

  const deleteReport = useCallback(
    async (id: string) => {
      await mutateServer('deleteReport', { id }, (prev) => ({
        next: {
          ...prev,
          reports: prev.reports.filter((r) => r.id !== id),
        },
      }));
    },
    [mutateServer]
  );

  // Certificates
  const publishCertificate = useCallback(
    async (
      cert: Omit<PublicCertificateRecord, 'issuerId'>
    ): Promise<{ certId: string; status: 'published' | 'updated' | 'already-registered' }> => {
      const record: PublicCertificateRecord = { ...cert, issuerId: 'local' };
      const result = await mutateServer(
        'publishCertificate',
        record as unknown as Record<string, unknown>,
        (prev) => ({
          id: cert.certId,
          extra: { status: prev.certificates[cert.certId] ? 'updated' : 'published' },
          next: {
            ...prev,
            certificates: { ...prev.certificates, [cert.certId]: record },
          },
        })
      );
      return {
        certId: cert.certId,
        status: (result.extra?.status as 'published' | 'updated') || 'published',
      };
    },
    [mutateServer]
  );

  const verifyCertificateLookup = useCallback(
    async (query: string): Promise<PublicCertificateRecord[]> => {
      const clean = query.trim();
      if (!clean) return [];
      const lower = clean.toLowerCase();
      const upper = clean.toUpperCase();
      const certs = Object.values(hubRef.current.certificates);
      return certs.filter(
        (c) =>
          c.certId.toUpperCase() === upper ||
          c.sha256.toLowerCase() === lower ||
          c.md5.toLowerCase() === lower
      );
    },
    []
  );

  const lookupCertificate = useCallback(
    async (query: string): Promise<PublicCertificateRecord | null> => {
      const matches = await verifyCertificateLookup(query);
      return matches[0] || null;
    },
    [verifyCertificateLookup]
  );

  return (
    <DataContext.Provider
      value={{
        resources: hub.resources,
        projects: hub.projects,
        announcements: hub.announcements,
        discussions: hub.discussions,
        categories: hub.categories,
        reels: hub.reels,
        siteVisits: hub.siteVisits,
        loading,
        feedbackList: hub.feedback,
        reportsList: hub.reports,
        storedFiles,
        storageMode,
        likedDiscussionIds,
        starredProjectIds,
        likedReelIds,
        isAdmin,
        adminAuthSource,
        adminEmail,
        adminConfigured,
        adminEnvManaged,
        adminLoading,
        adminLockedUntil,
        adminSyncError,
        clearAdminSyncError,
        getAdminHeaders,
        supabaseStatus,
        setupAdminPasscode,
        loginAdmin,
        logoutAdmin,
        changeAdminPasscode,
        refreshAdminStatus,
        refreshSupabaseStatus,
        pushHubToSupabase,
        refreshStoredFiles,
        uploadFile,
        uploadFileDetailed,
        deleteStoredFile,
        exportHubBackup,
        importHubBackup,
        addResource,
        updateResource,
        deleteResource,
        incrementDownload,
        getResourceRatings,
        getAllResourceRatings,
        rateResource,
        deleteResourceRating,
        addProject,
        updateProject,
        deleteProject,
        toggleProjectStar,
        addAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        addDiscussion,
        updateDiscussion,
        deleteDiscussion,
        toggleDiscussionLike,
        getCommentsForDiscussion,
        addComment,
        deleteComment,
        addCategory,
        deleteCategory,
        createReel,
        deleteReel,
        toggleReelLike,
        incrementReelView,
        subscribeReelComments,
        addReelComment,
        deleteReelComment,
        submitFeedback,
        updateFeedbackStatus,
        deleteFeedback,
        submitReport,
        updateReportStatus,
        deleteReport,
        publishCertificate,
        lookupCertificate,
        verifyCertificateLookup,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
