import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo, ReactNode } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  increment,
  query,
  orderBy,
  where,
  limit,
  onSnapshot,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { db, storage, handleFirestoreError, OperationType } from '../firebase';
import { normalizeOptionalHexHash } from '../utils/hashUtils';
import {
  Resource,
  ResourceRating,
  Project,
  Announcement,
  Discussion,
  Comment,
  CategoryItem,
  UserProfile,
  PublicProfile,
  ChatChannelId,
  ChatMessage,
  DMThread,
  DMMessage,
  Reel,
  ReelComment,
  FeedbackMessage,
  ModerationReport,
  AdminRecord,
  AdminAuditLog,
} from '../types';
import { useAuth, ADMIN_EMAIL } from './AuthContext';

interface DataContextType {
  resources: Resource[];
  projects: Project[];
  announcements: Announcement[];
  discussions: Discussion[];
  categories: CategoryItem[];
  reels: Reel[];
  publicProfiles: PublicProfile[];
  dmThreads: DMThread[];
  siteVisits: number;
  loading: boolean;

  // Admin-only collections
  usersList: UserProfile[];
  feedbackList: FeedbackMessage[];
  reportsList: ModerationReport[];
  adminsList: AdminRecord[];
  adminLogs: AdminAuditLog[];

  // Per-user interaction state
  likedDiscussionIds: Set<string>;
  starredProjectIds: Set<string>;
  likedReelIds: Set<string>;

  // Resource operations
  addResource: (data: Omit<Resource, 'id' | 'createdAt' | 'downloadsCount' | 'rating' | 'ratingCount'>) => Promise<void>;
  updateResource: (id: string, data: Partial<Resource>) => Promise<void>;
  deleteResource: (id: string) => Promise<void>;
  incrementDownload: (id: string) => Promise<void>;
  getResourceRatings: (resourceId: string, callback: (ratings: ResourceRating[]) => void) => () => void;
  rateResource: (resourceId: string, stars: number, review?: string) => Promise<void>;
  deleteResourceRating: (resourceId: string, ratingUserId: string) => Promise<void>;
  getAllResourceRatings: () => Promise<(ResourceRating & { resourceTitle: string })[]>;
  getUserActivityComments: (userId: string) => Promise<{ comment: Comment; discussionTitle: string }[]>;
  getUserActivityReviews: (userId: string) => Promise<(ResourceRating & { resourceTitle: string })[]>;

  // Project operations
  addProject: (data: Omit<Project, 'id' | 'createdAt' | 'stars'>) => Promise<void>;
  updateProject: (id: string, data: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  toggleProjectStar: (projectId: string) => Promise<boolean>;

  // Announcement operations
  addAnnouncement: (data: Omit<Announcement, 'id' | 'createdAt'>) => Promise<void>;
  updateAnnouncement: (id: string, data: Partial<Announcement>) => Promise<void>;
  deleteAnnouncement: (id: string) => Promise<void>;

  // Category operations
  addCategory: (data: { name: string; slug: string; description?: string }) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;

  // Discussion & Comment operations
  addDiscussion: (data: { title: string; content: string; category: Discussion['category']; tags: string[] }) => Promise<string>;
  updateDiscussion: (id: string, data: Partial<Discussion>) => Promise<void>;
  toggleDiscussionLike: (id: string) => Promise<boolean>;
  deleteDiscussion: (id: string) => Promise<void>;
  getCommentsForDiscussion: (discussionId: string, callback: (comments: Comment[]) => void) => () => void;
  addComment: (discussionId: string, content: string) => Promise<void>;
  deleteComment: (discussionId: string, commentId: string) => Promise<void>;

  // Live Chat Channels
  subscribeChannelMessages: (
    channelId: ChatChannelId,
    callback: (messages: ChatMessage[]) => void,
    onError?: (err: Error) => void
  ) => () => void;
  sendChannelMessage: (channelId: ChatChannelId, content: string, replyTo?: { id: string; preview: string }) => Promise<void>;
  deleteChannelMessage: (channelId: ChatChannelId, messageId: string) => Promise<void>;

  // Direct Messages (DMs)
  startOrGetDMThread: (target: { uid: string; displayName: string; photoURL?: string }) => Promise<string>;
  subscribeDMMessages: (
    threadId: string,
    callback: (messages: DMMessage[]) => void,
    onError?: (err: Error) => void
  ) => () => void;
  sendDMMessage: (threadId: string, content: string) => Promise<void>;
  deleteDMMessage: (threadId: string, messageId: string) => Promise<void>;

  // Reels
  createReel: (data: { title: string; caption?: string; category: Reel['category']; videoUrl: string; thumbnailUrl?: string }) => Promise<string>;
  deleteReel: (reelId: string) => Promise<void>;
  toggleReelLike: (reelId: string) => Promise<boolean>;
  incrementReelView: (reelId: string) => Promise<void>;
  subscribeReelComments: (reelId: string, callback: (comments: ReelComment[]) => void) => () => void;
  addReelComment: (reelId: string, content: string) => Promise<void>;
  deleteReelComment: (reelId: string, commentId: string) => Promise<void>;

  // Feedback & Moderation Reports
  submitFeedback: (data: { name: string; email: string; subject: string; message: string }) => Promise<void>;
  updateFeedbackStatus: (id: string, status: FeedbackMessage['status']) => Promise<void>;
  deleteFeedback: (id: string) => Promise<void>;
  submitReport: (data: { targetType: ModerationReport['targetType']; targetId: string; reason: string; details?: string }) => Promise<void>;
  updateReportStatus: (id: string, status: ModerationReport['status']) => Promise<void>;
  deleteReport: (id: string) => Promise<void>;

  // User Role & Admin Registry management
  updateUserRole: (uid: string, role: UserProfile['role']) => Promise<void>;
  grantAdminAccess: (uid: string, email: string) => Promise<void>;
  revokeAdminAccess: (uid: string, email?: string) => Promise<void>;
  logAdminAction: (entry: {
    action: string;
    targetType: AdminAuditLog['targetType'];
    targetId?: string;
    details?: string;
  }) => Promise<void>;

  // File Upload (Firebase Storage + fast client-side compression & progress)
  uploadFile: (file: File, folder: string, options?: UploadFileOptions) => Promise<string>;
}

export interface UploadProgressInfo {
  percent: number;
  transferredBytes: number;
  totalBytes: number;
  stage: 'compressing' | 'uploading' | 'finalizing';
}

export interface UploadFileOptions {
  onProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
  compressImage?: boolean;
  allowDataUrlFallback?: boolean;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

const generateId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 8)}`;

export const buildDMThreadId = (uidA: string, uidB: string) => {
  const [first, second] = [uidA, uidB].sort();
  return `${first}_${second}`;
};

function assertSafeHttpUrl(rawUrl: string, label: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid https:// or http:// URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${label} must use https:// or http:// protocol.`);
  }
  return trimmed;
}

function assertSafeOptionalUrlOrImage(rawUrl: string | undefined, label: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return assertSafeHttpUrl(trimmed, label);
}

const PUB_CACHE_KEY = 'obsidiuss_pub_cache_v1';

interface PublicCachePayload {
  resources?: Resource[];
  projects?: Project[];
  announcements?: Announcement[];
  categories?: CategoryItem[];
  reels?: Reel[];
  updatedAt?: number;
}

function readPublicCache(): PublicCachePayload | null {
  try {
    const raw = localStorage.getItem(PUB_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicCachePayload;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writePublicCache(patch: Partial<PublicCachePayload>) {
  try {
    const existing = readPublicCache() || {};
    const next: PublicCachePayload = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    localStorage.setItem(PUB_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { user, profile, isAdmin, isCreator } = useAuth();
  const [initialCache] = useState<PublicCachePayload | null>(() => readPublicCache());

  const [resources, setResources] = useState<Resource[]>(() => initialCache?.resources || []);
  const [projects, setProjects] = useState<Project[]>(() => initialCache?.projects || []);
  const [announcements, setAnnouncements] = useState<Announcement[]>(
    () => initialCache?.announcements || []
  );
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>(
    () => initialCache?.categories || []
  );
  const [reels, setReels] = useState<Reel[]>(() => initialCache?.reels || []);
  const [rawPublicProfiles, setRawPublicProfiles] = useState<PublicProfile[]>([]);
  const [dmThreads, setDmThreads] = useState<DMThread[]>([]);
  const [siteVisits, setSiteVisits] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(
    () => !(initialCache && (initialCache.resources?.length || initialCache.projects?.length))
  );

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackMessage[]>([]);
  const [reportsList, setReportsList] = useState<ModerationReport[]>([]);
  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminAuditLog[]>([]);

  const [likedDiscussionIds, setLikedDiscussionIds] = useState<Set<string>>(new Set());
  const [starredProjectIds, setStarredProjectIds] = useState<Set<string>>(new Set());
  const [likedReelIds, setLikedReelIds] = useState<Set<string>>(new Set());

  // Record 1 real site visit per browser session (deferred so first paint isn't delayed)
  const checkedLikesRef = useRef<{ uid: string | null; ids: Set<string> }>({
    uid: null,
    ids: new Set(),
  });
  const backfilledPublicUidsRef = useRef<Set<string>>(new Set());

  // Track 1 site visit per browser session & read counter once (no live onSnapshot broadcast storm)
  useEffect(() => {
    let cancelled = false;
    const siteRef = doc(db, 'analytics', 'site');

    const loadAndTrackVisit = async () => {
      try {
        const snap = await getDoc(siteRef);
        const existingVisits =
          snap.exists() && typeof snap.data().totalVisits === 'number'
            ? snap.data().totalVisits
            : 0;
        if (!cancelled) setSiteVisits(existingVisits);

        if (sessionStorage.getItem('obsidiuss_visit_tracked')) return;
        sessionStorage.setItem('obsidiuss_visit_tracked', '1');

        const now = new Date().toISOString();
        if (snap.exists()) {
          await updateDoc(siteRef, {
            totalVisits: increment(1),
            updatedAt: now,
          });
          if (!cancelled) setSiteVisits(existingVisits + 1);
        } else {
          await setDoc(siteRef, {
            totalVisits: 1,
            updatedAt: now,
          });
          if (!cancelled) setSiteVisits(1);
        }
      } catch (err) {
        console.warn('Could not record site visit:', err);
      }
    };

    const timer = window.setTimeout(() => {
      void loadAndTrackVisit();
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Subscribe to bounded public Firestore collections (instant cache + live sync)
  useEffect(() => {
    let resolvedCount = 0;
    const markResolved = () => {
      resolvedCount += 1;
      if (resolvedCount >= 3) {
        setLoading(false);
      }
    };

    const unsubResources = onSnapshot(
      query(collection(db, 'resources'), orderBy('createdAt', 'desc'), limit(100)),
      (snapshot) => {
        const list: Resource[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Resource),
          id: docSnap.id,
        }));
        setResources(list);
        writePublicCache({ resources: list.slice(0, 30) });
        markResolved();
      },
      (err) => {
        markResolved();
        handleFirestoreError(err, OperationType.LIST, 'resources');
      }
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), orderBy('createdAt', 'desc'), limit(60)),
      (snapshot) => {
        const list: Project[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Project),
          id: docSnap.id,
        }));
        setProjects(list);
        writePublicCache({ projects: list.slice(0, 20) });
        markResolved();
      },
      (err) => {
        markResolved();
        handleFirestoreError(err, OperationType.LIST, 'projects');
      }
    );

    const unsubAnnouncements = onSnapshot(
      query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(40)),
      (snapshot) => {
        const list: Announcement[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Announcement),
          id: docSnap.id,
        }));
        setAnnouncements(list);
        writePublicCache({ announcements: list.slice(0, 15) });
        markResolved();
      },
      (err) => {
        markResolved();
        handleFirestoreError(err, OperationType.LIST, 'announcements');
      }
    );

    const unsubDiscussions = onSnapshot(
      query(collection(db, 'discussions'), orderBy('createdAt', 'desc'), limit(50)),
      (snapshot) => {
        const list: Discussion[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Discussion),
          id: docSnap.id,
        }));
        setDiscussions(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'discussions');
      }
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), orderBy('createdAt', 'asc'), limit(50)),
      (snapshot) => {
        const list: CategoryItem[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as CategoryItem),
          id: docSnap.id,
        }));
        setCategories(list);
        writePublicCache({ categories: list });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'categories');
      }
    );

    const unsubReels = onSnapshot(
      query(collection(db, 'reels'), orderBy('createdAt', 'desc'), limit(30)),
      (snapshot) => {
        const list: Reel[] = snapshot.docs.map((docSnap) => ({
          ...(docSnap.data() as Reel),
          id: docSnap.id,
        }));
        setReels(list);
        writePublicCache({ reels: list.slice(0, 15) });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reels');
      }
    );

    return () => {
      unsubResources();
      unsubProjects();
      unsubAnnouncements();
      unsubDiscussions();
      unsubCategories();
      unsubReels();
    };
  }, []);

  // Authenticated-only listeners: Public member directory (non-PII) & user's private DM threads
  useEffect(() => {
    if (!user) {
      setRawPublicProfiles([]);
      setDmThreads([]);
      return;
    }

    const unsubPublicProfiles = onSnapshot(
      query(collection(db, 'publicProfiles'), limit(200)),
      (snapshot) => {
        const list: PublicProfile[] = snapshot.docs.map((d) => ({
          ...(d.data() as PublicProfile),
          uid: d.id,
        }));
        setRawPublicProfiles(list);
      },
      (err) => {
        console.warn('Public profiles listener error:', err);
      }
    );

    const unsubDMThreads = onSnapshot(
      query(
        collection(db, 'dmThreads'),
        where('participantIds', 'array-contains', user.uid),
        limit(50)
      ),
      (snapshot) => {
        const list: DMThread[] = snapshot.docs
          .map((d) => ({
            ...(d.data() as DMThread),
            id: d.id,
          }))
          .sort((a, b) => {
            const ta = new Date(a.lastMessageAt || a.createdAt).getTime();
            const tb = new Date(b.lastMessageAt || b.createdAt).getTime();
            return tb - ta;
          });
        setDmThreads(list);
      },
      (err) => {
        console.error('DM threads listener error:', err);
      }
    );

    return () => {
      unsubPublicProfiles();
      unsubDMThreads();
    };
  }, [user]);

  // Admin backfill: ensure legacy `users` accounts also have a non-PII `publicProfiles` entry for DMs
  useEffect(() => {
    if (!isAdmin || usersList.length === 0) return;

    const existingIds = new Set(rawPublicProfiles.map((p) => p.uid));
    const missing = usersList.filter(
      (u) => u.uid && !existingIds.has(u.uid) && !backfilledPublicUidsRef.current.has(u.uid)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    const backfill = async () => {
      for (const u of missing.slice(0, 25)) {
        if (cancelled) break;
        backfilledPublicUidsRef.current.add(u.uid);
        try {
          const payload: Record<string, unknown> = {
            uid: u.uid,
            displayName: (u.displayName || 'Community Member').slice(0, 80),
            photoURL: u.photoURL || '',
            role: u.role || 'Member',
            updatedAt: new Date().toISOString(),
          };
          if (u.bio) payload.bio = u.bio.slice(0, 500);
          if (u.discordHandle) payload.discordHandle = u.discordHandle.slice(0, 80);
          if (u.youtubeHandle) payload.youtubeHandle = u.youtubeHandle.slice(0, 120);
          await setDoc(doc(db, 'publicProfiles', u.uid), payload, { merge: true });
        } catch (err) {
          console.warn(`Could not backfill public profile for ${u.uid}:`, err);
        }
      }
    };

    void backfill();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, usersList, rawPublicProfiles]);

  // Merged non-PII member directory
  const publicProfiles = useMemo<PublicProfile[]>(() => {
    const byUid = new Map<string, PublicProfile>();
    rawPublicProfiles.forEach((p) => {
      if (p.uid) byUid.set(p.uid, p);
    });

    if (isAdmin && usersList.length > 0) {
      usersList.forEach((u) => {
        if (u.uid && !byUid.has(u.uid)) {
          byUid.set(u.uid, {
            uid: u.uid,
            displayName: u.displayName || 'Community Member',
            photoURL: u.photoURL || '',
            role: u.role || 'Member',
            bio: u.bio || '',
            discordHandle: u.discordHandle || '',
            youtubeHandle: u.youtubeHandle || '',
            updatedAt: u.updatedAt || u.joinedAt,
          });
        }
      });
    }

    if (user && profile && !byUid.has(user.uid)) {
      byUid.set(user.uid, {
        uid: user.uid,
        displayName: profile.displayName || user.displayName || 'Community Member',
        photoURL: profile.photoURL || user.photoURL || '',
        role: profile.role || 'Member',
        bio: profile.bio || '',
        discordHandle: profile.discordHandle || '',
        youtubeHandle: profile.youtubeHandle || '',
        updatedAt: profile.updatedAt || profile.joinedAt,
      });
    }

    return Array.from(byUid.values()).sort((a, b) =>
      (a.displayName || '').localeCompare(b.displayName || '')
    );
  }, [rawPublicProfiles, isAdmin, usersList, user, profile]);

  // Admin-only listeners (Users, Feedback, Moderation Reports, Admins, Audit Logs)
  useEffect(() => {
    if (!isAdmin) {
      setUsersList([]);
      setFeedbackList([]);
      setReportsList([]);
      setAdminsList([]);
      setAdminLogs([]);
      return;
    }

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snapshot) => {
        const list: UserProfile[] = snapshot.docs.map((d) => ({
          ...(d.data() as UserProfile),
          uid: d.id,
        }));
        setUsersList(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      }
    );

    const unsubFeedback = onSnapshot(
      query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(100)),
      (snapshot) => {
        const list: FeedbackMessage[] = snapshot.docs.map((d) => ({
          ...(d.data() as FeedbackMessage),
          id: d.id,
        }));
        setFeedbackList(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'feedback');
      }
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(100)),
      (snapshot) => {
        const list: ModerationReport[] = snapshot.docs.map((d) => ({
          ...(d.data() as ModerationReport),
          id: d.id,
        }));
        setReportsList(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reports');
      }
    );

    const unsubAdmins = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snapshot) => {
        const list: AdminRecord[] = snapshot.docs
          .map((d) => ({
            ...(d.data() as AdminRecord),
            uid: d.id,
          }))
          .sort((a, b) => {
            if (a.role === 'Creator' && b.role !== 'Creator') return -1;
            if (b.role === 'Creator' && a.role !== 'Creator') return 1;
            return (a.email || '').localeCompare(b.email || '');
          });
        setAdminsList(list);
      },
      (err) => {
        console.warn('Admins listener warning:', err);
      }
    );

    const unsubAdminLogs = onSnapshot(
      query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(100)),
      (snapshot) => {
        const list: AdminAuditLog[] = snapshot.docs.map((d) => ({
          ...(d.data() as AdminAuditLog),
          id: d.id,
        }));
        setAdminLogs(list);
      },
      (err) => {
        console.warn('Admin audit logs listener warning:', err);
      }
    );

    return () => {
      unsubUsers();
      unsubFeedback();
      unsubReports();
      unsubAdmins();
      unsubAdminLogs();
    };
  }, [isAdmin]);

  // Load current user's liked discussions, starred projects & liked reels (cached & delta-checked only when count > 0)
  useEffect(() => {
    if (!user) {
      checkedLikesRef.current = { uid: null, ids: new Set() };
      setLikedDiscussionIds(new Set());
      setStarredProjectIds(new Set());
      setLikedReelIds(new Set());
      return;
    }

    const uid = user.uid;
    if (checkedLikesRef.current.uid !== uid) {
      checkedLikesRef.current = { uid, ids: new Set() };
      try {
        const raw = localStorage.getItem(`obsidiuss_reactions_${uid}`);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            discussions?: string[];
            projects?: string[];
            reels?: string[];
          };
          setLikedDiscussionIds(new Set(parsed.discussions || []));
          setStarredProjectIds(new Set(parsed.projects || []));
          setLikedReelIds(new Set(parsed.reels || []));
        }
      } catch {
        // ignore storage errors
      }
    }

    const uncheckedDiscs = discussions
      .slice(0, 30)
      .filter((d) => (d.likesCount || 0) > 0 && !checkedLikesRef.current.ids.has(`d:${d.id}`));
    const uncheckedProjs = projects
      .slice(0, 20)
      .filter((p) => (p.stars || 0) > 0 && !checkedLikesRef.current.ids.has(`p:${p.id}`));
    const uncheckedReels = reels
      .slice(0, 20)
      .filter((r) => (r.likesCount || 0) > 0 && !checkedLikesRef.current.ids.has(`r:${r.id}`));

    if (
      uncheckedDiscs.length === 0 &&
      uncheckedProjs.length === 0 &&
      uncheckedReels.length === 0
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const [likedEntries, starredEntries, likedReelEntries] = await Promise.all([
          Promise.all(
            uncheckedDiscs.map(async (disc) => {
              checkedLikesRef.current.ids.add(`d:${disc.id}`);
              const snap = await getDoc(doc(db, 'discussions', disc.id, 'likes', uid));
              return { id: disc.id, liked: snap.exists() };
            })
          ),
          Promise.all(
            uncheckedProjs.map(async (proj) => {
              checkedLikesRef.current.ids.add(`p:${proj.id}`);
              const snap = await getDoc(doc(db, 'projects', proj.id, 'stars', uid));
              return { id: proj.id, starred: snap.exists() };
            })
          ),
          Promise.all(
            uncheckedReels.map(async (reel) => {
              checkedLikesRef.current.ids.add(`r:${reel.id}`);
              const snap = await getDoc(doc(db, 'reels', reel.id, 'likes', uid));
              return { id: reel.id, liked: snap.exists() };
            })
          ),
        ]);

        if (!cancelled) {
          let nextDiscs: string[] = [];
          let nextProjs: string[] = [];
          let nextReels: string[] = [];

          setLikedDiscussionIds((prev) => {
            const next = new Set(prev);
            likedEntries.forEach(({ id, liked }) => {
              if (liked) next.add(id);
              else next.delete(id);
            });
            nextDiscs = Array.from(next);
            return next;
          });
          setStarredProjectIds((prev) => {
            const next = new Set(prev);
            starredEntries.forEach(({ id, starred }) => {
              if (starred) next.add(id);
              else next.delete(id);
            });
            nextProjs = Array.from(next);
            return next;
          });
          setLikedReelIds((prev) => {
            const next = new Set(prev);
            likedReelEntries.forEach(({ id, liked }) => {
              if (liked) next.add(id);
              else next.delete(id);
            });
            nextReels = Array.from(next);
            return next;
          });

          try {
            localStorage.setItem(
              `obsidiuss_reactions_${uid}`,
              JSON.stringify({
                discussions: nextDiscs,
                projects: nextProjs,
                reels: nextReels,
              })
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Ignore non-critical hydration failure
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user, discussions, projects, reels]);

  // --- Admin Audit Logger ---
  const logAdminAction = useCallback(
    async (entry: {
      action: string;
      targetType: AdminAuditLog['targetType'];
      targetId?: string;
      details?: string;
    }) => {
      if (!user || !isAdmin) return;
      const id = generateId('log');
      const payload: Record<string, unknown> = {
        id,
        actorId: user.uid,
        actorEmail: (user.email || profile?.email || 'admin@obsidiuss.hub').slice(0, 150),
        actorName: (profile?.displayName || user.displayName || 'Admin').slice(0, 100),
        action: entry.action.trim().slice(0, 80),
        targetType: entry.targetType,
        createdAt: new Date().toISOString(),
      };
      if (entry.targetId) payload.targetId = entry.targetId.slice(0, 128);
      if (entry.details) payload.details = entry.details.slice(0, 500);

      try {
        await setDoc(doc(db, 'adminLogs', id), payload);
      } catch (err) {
        console.warn('Admin audit log write skipped:', err);
      }
    },
    [user, profile?.displayName, profile?.email, isAdmin]
  );

  // --- Resource Operations ---
  const addResource = async (
    data: Omit<Resource, 'id' | 'createdAt' | 'downloadsCount' | 'rating' | 'ratingCount'>
  ) => {
    const safeDownloadUrl = assertSafeHttpUrl(data.downloadUrl, 'Download URL');
    if (!safeDownloadUrl) throw new Error('Download URL is required.');
    const safeMirrorUrl = data.mirrorUrl ? assertSafeHttpUrl(data.mirrorUrl, 'Mirror URL') : undefined;
    const safeThumbUrl = assertSafeOptionalUrlOrImage(data.thumbnailUrl, 'Thumbnail URL');
    const safeSha256 = normalizeOptionalHexHash(data.sha256, 64);
    const safeMd5 = normalizeOptionalHexHash(data.md5, 32);

    const id = generateId('res');
    const newResource: Resource = {
      ...data,
      downloadUrl: safeDownloadUrl,
      mirrorUrl: safeMirrorUrl,
      thumbnailUrl: safeThumbUrl,
      sha256: safeSha256 || undefined,
      md5: safeMd5 || undefined,
      id,
      downloadsCount: 0,
      rating: 0,
      ratingCount: 0,
      createdAt: new Date().toISOString(),
    };
    const cleanPayload = Object.fromEntries(
      Object.entries(newResource).filter(([, v]) => v !== undefined)
    );

    try {
      await setDoc(doc(db, 'resources', id), cleanPayload);
      await logAdminAction({
        action: 'create_resource',
        targetType: 'resource',
        targetId: id,
        details: `Published ${data.title} (${data.version})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `resources/${id}`);
    }
  };

  const updateResource = async (id: string, data: Partial<Resource>) => {
    const sanitized: Partial<Resource> = { ...data };
    if (sanitized.downloadUrl !== undefined) {
      const safe = assertSafeHttpUrl(sanitized.downloadUrl, 'Download URL');
      if (!safe) throw new Error('Download URL is required.');
      sanitized.downloadUrl = safe;
    }
    if (sanitized.mirrorUrl !== undefined) {
      sanitized.mirrorUrl = sanitized.mirrorUrl
        ? assertSafeHttpUrl(sanitized.mirrorUrl, 'Mirror URL')
        : '';
    }
    if (sanitized.thumbnailUrl !== undefined) {
      sanitized.thumbnailUrl = assertSafeOptionalUrlOrImage(
        sanitized.thumbnailUrl,
        'Thumbnail URL'
      );
    }
    if (sanitized.sha256 !== undefined) {
      sanitized.sha256 = normalizeOptionalHexHash(sanitized.sha256, 64);
    }
    if (sanitized.md5 !== undefined) {
      sanitized.md5 = normalizeOptionalHexHash(sanitized.md5, 32);
    }

    const cleanPayload = Object.fromEntries(
      Object.entries({ ...sanitized, updatedAt: new Date().toISOString() }).filter(
        ([, v]) => v !== undefined
      )
    );
    try {
      await updateDoc(doc(db, 'resources', id), cleanPayload);
      await logAdminAction({
        action: 'update_resource',
        targetType: 'resource',
        targetId: id,
        details: data.title ? `Updated ${data.title}` : 'Updated resource metadata',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `resources/${id}`);
    }
  };

  const deleteResource = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'resources', id));
      await logAdminAction({
        action: 'delete_resource',
        targetType: 'resource',
        targetId: id,
        details: `Deleted resource ${id}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `resources/${id}`);
    }
  };

  const incrementDownload = async (id: string) => {
    try {
      await updateDoc(doc(db, 'resources', id), {
        downloadsCount: increment(1),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `resources/${id}`);
    }
  };

  const getResourceRatings = useCallback(
    (resourceId: string, callback: (ratings: ResourceRating[]) => void) => {
      const q = query(collection(db, 'resources', resourceId, 'ratings'), orderBy('createdAt', 'desc'));
      return onSnapshot(
        q,
        (snap) => {
          const list: ResourceRating[] = snap.docs.map((d) => ({
            ...(d.data() as ResourceRating),
            id: d.id,
          }));
          callback(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, `resources/${resourceId}/ratings`);
        }
      );
    },
    []
  );

  const rateResource = async (resourceId: string, stars: number, review?: string) => {
    if (!user || !profile) {
      throw new Error('Authentication required to rate resources.');
    }

    const clampedStars = Math.max(1, Math.min(5, Math.round(stars)));
    const ratingRef = doc(db, 'resources', resourceId, 'ratings', user.uid);
    const now = new Date().toISOString();
    const existingSnap = await getDoc(ratingRef);

    const payload: Record<string, unknown> = {
      resourceId,
      userId: user.uid,
      userName: profile.displayName,
      stars: clampedStars,
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : now,
      updatedAt: now,
    };
    if (profile.photoURL) {
      payload.userAvatar = profile.photoURL;
    }
    if (review && review.trim()) {
      payload.review = review.trim().slice(0, 500);
    }

    try {
      await setDoc(ratingRef, payload);

      const ratingsSnap = await getDocs(collection(db, 'resources', resourceId, 'ratings'));
      const total = ratingsSnap.docs.reduce((sum, d) => sum + Number(d.data().stars || 0), 0);
      const count = ratingsSnap.size;
      const avg = count > 0 ? Number((total / count).toFixed(2)) : 0;

      await updateDoc(doc(db, 'resources', resourceId), {
        rating: avg,
        ratingCount: count,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `resources/${resourceId}/ratings/${user.uid}`);
    }
  };

  const deleteResourceRating = async (resourceId: string, ratingUserId: string) => {
    if (!user) throw new Error('Authentication required.');
    if (!isAdmin && user.uid !== ratingUserId) {
      throw new Error('Not authorized to delete this review.');
    }

    try {
      await deleteDoc(doc(db, 'resources', resourceId, 'ratings', ratingUserId));

      const ratingsSnap = await getDocs(collection(db, 'resources', resourceId, 'ratings'));
      const total = ratingsSnap.docs.reduce((sum, d) => sum + Number(d.data().stars || 0), 0);
      const count = ratingsSnap.size;
      const avg = count > 0 ? Number((total / count).toFixed(2)) : 0;

      await updateDoc(doc(db, 'resources', resourceId), {
        rating: avg,
        ratingCount: count,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `resources/${resourceId}/ratings/${ratingUserId}`);
    }
  };

  const getAllResourceRatings = useCallback(async (): Promise<(ResourceRating & { resourceTitle: string })[]> => {
    const allRatings: (ResourceRating & { resourceTitle: string })[] = [];
    const ratedResources = resources.filter((r) => (r.ratingCount || 0) > 0);
    await Promise.all(
      ratedResources.map(async (res) => {
        try {
          const snap = await getDocs(
            query(collection(db, 'resources', res.id, 'ratings'), limit(50))
          );
          snap.docs.forEach((d) => {
            allRatings.push({
              ...(d.data() as ResourceRating),
              id: d.id,
              resourceTitle: res.title,
            });
          });
        } catch {
          // ignore
        }
      })
    );
    return allRatings.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [resources]);

  const getUserActivityComments = useCallback(async (userId: string): Promise<{ comment: Comment; discussionTitle: string }[]> => {
    const userComments: { comment: Comment; discussionTitle: string }[] = [];
    const activeDiscussions = discussions.filter((d) => (d.repliesCount || 0) > 0);
    await Promise.all(
      activeDiscussions.map(async (disc) => {
        try {
          const snap = await getDocs(
            query(
              collection(db, 'discussions', disc.id, 'comments'),
              where('authorId', '==', userId),
              limit(25)
            )
          );
          snap.docs.forEach((d) => {
            const data = d.data() as Comment;
            userComments.push({
              comment: { ...data, id: d.id },
              discussionTitle: disc.title,
            });
          });
        } catch {
          // ignore
        }
      })
    );
    return userComments.sort(
      (a, b) => new Date(b.comment.createdAt).getTime() - new Date(a.comment.createdAt).getTime()
    );
  }, [discussions]);

  const getUserActivityReviews = useCallback(async (userId: string): Promise<(ResourceRating & { resourceTitle: string })[]> => {
    const userReviews: (ResourceRating & { resourceTitle: string })[] = [];
    const ratedResources = resources.filter((r) => (r.ratingCount || 0) > 0);
    await Promise.all(
      ratedResources.map(async (res) => {
        try {
          const snap = await getDoc(doc(db, 'resources', res.id, 'ratings', userId));
          if (snap.exists()) {
            userReviews.push({
              ...(snap.data() as ResourceRating),
              id: snap.id,
              resourceTitle: res.title,
            });
          }
        } catch {
          // ignore
        }
      })
    );
    return userReviews.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [resources]);

  // --- Project Operations ---
  const addProject = async (data: Omit<Project, 'id' | 'createdAt' | 'stars'>) => {
    const sanitized = {
      ...data,
      bannerUrl: assertSafeOptionalUrlOrImage(data.bannerUrl, 'Banner URL'),
      demoUrl: data.demoUrl ? assertSafeHttpUrl(data.demoUrl, 'Demo URL') : undefined,
      githubUrl: data.githubUrl ? assertSafeHttpUrl(data.githubUrl, 'GitHub URL') : undefined,
      downloadUrl: data.downloadUrl ? assertSafeHttpUrl(data.downloadUrl, 'Download URL') : undefined,
    };

    const id = generateId('proj');
    const payload = Object.fromEntries(
      Object.entries({
        ...sanitized,
        id,
        stars: 0,
        createdAt: new Date().toISOString(),
      }).filter(([, v]) => v !== undefined)
    );

    try {
      await setDoc(doc(db, 'projects', id), payload);
      await logAdminAction({
        action: 'create_project',
        targetType: 'project',
        targetId: id,
        details: `Published project ${data.title}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
    }
  };

  const updateProject = async (id: string, data: Partial<Project>) => {
    const sanitized: Partial<Project> = { ...data };
    if (sanitized.bannerUrl !== undefined) {
      sanitized.bannerUrl = assertSafeOptionalUrlOrImage(sanitized.bannerUrl, 'Banner URL');
    }
    if (sanitized.demoUrl !== undefined) {
      sanitized.demoUrl = sanitized.demoUrl ? assertSafeHttpUrl(sanitized.demoUrl, 'Demo URL') : '';
    }
    if (sanitized.githubUrl !== undefined) {
      sanitized.githubUrl = sanitized.githubUrl ? assertSafeHttpUrl(sanitized.githubUrl, 'GitHub URL') : '';
    }
    if (sanitized.downloadUrl !== undefined) {
      sanitized.downloadUrl = sanitized.downloadUrl ? assertSafeHttpUrl(sanitized.downloadUrl, 'Download URL') : '';
    }

    const payload = Object.fromEntries(
      Object.entries({ ...sanitized, updatedAt: new Date().toISOString() }).filter(
        ([, v]) => v !== undefined
      )
    );
    try {
      await updateDoc(doc(db, 'projects', id), payload);
      await logAdminAction({
        action: 'update_project',
        targetType: 'project',
        targetId: id,
        details: data.title ? `Updated project ${data.title}` : 'Updated project details',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
    }
  };

  const deleteProject = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'projects', id));
      await logAdminAction({
        action: 'delete_project',
        targetType: 'project',
        targetId: id,
        details: `Deleted project ${id}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${id}`);
    }
  };

  const toggleProjectStar = async (projectId: string): Promise<boolean> => {
    if (!user) throw new Error('Sign in required to star projects.');
    const starRef = doc(db, 'projects', projectId, 'stars', user.uid);
    const projectRef = doc(db, 'projects', projectId);

    try {
      const snap = await getDoc(starRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(starRef);
        batch.update(projectRef, { stars: increment(-1) });
        await batch.commit();
        setStarredProjectIds((prev) => {
          const next = new Set(prev);
          next.delete(projectId);
          return next;
        });
        return false;
      } else {
        batch.set(starRef, { userId: user.uid, createdAt: new Date().toISOString() });
        batch.update(projectRef, { stars: increment(1) });
        await batch.commit();
        setStarredProjectIds((prev) => new Set(prev).add(projectId));
        return true;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `projects/${projectId}/stars/${user.uid}`);
    }
  };

  // --- Announcement Operations ---
  const addAnnouncement = async (data: Omit<Announcement, 'id' | 'createdAt'>) => {
    const id = generateId('ann');
    const payload = Object.fromEntries(
      Object.entries({
        ...data,
        id,
        createdAt: new Date().toISOString(),
      }).filter(([, v]) => v !== undefined)
    );
    try {
      await setDoc(doc(db, 'announcements', id), payload);
      await logAdminAction({
        action: 'create_announcement',
        targetType: 'announcement',
        targetId: id,
        details: data.title,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
    }
  };

  const updateAnnouncement = async (id: string, data: Partial<Announcement>) => {
    const payload = Object.fromEntries(
      Object.entries({ ...data, updatedAt: new Date().toISOString() }).filter(([, v]) => v !== undefined)
    );
    try {
      await updateDoc(doc(db, 'announcements', id), payload);
      await logAdminAction({
        action: 'update_announcement',
        targetType: 'announcement',
        targetId: id,
        details: data.title || 'Updated announcement',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `announcements/${id}`);
    }
  };

  const deleteAnnouncement = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'announcements', id));
      await logAdminAction({
        action: 'delete_announcement',
        targetType: 'announcement',
        targetId: id,
        details: `Deleted announcement ${id}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${id}`);
    }
  };

  // --- Category Operations ---
  const addCategory = async (data: { name: string; slug: string; description?: string }) => {
    const cleanSlug = data.slug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    if (!cleanSlug) throw new Error('Invalid category slug.');

    const payload: CategoryItem = {
      id: cleanSlug,
      slug: cleanSlug,
      name: data.name.trim(),
      description: data.description?.trim() || '',
      createdAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'categories', cleanSlug), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${cleanSlug}`);
    }
  };

  const deleteCategory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'categories', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
    }
  };

  // --- Discussion & Comment Operations ---
  const addDiscussion = async (data: {
    title: string;
    content: string;
    category: Discussion['category'];
    tags: string[];
  }): Promise<string> => {
    if (!user || !profile) {
      throw new Error('Authentication required to create discussions.');
    }
    const id = generateId('disc');
    const newDisc: Discussion = {
      id,
      title: data.title,
      content: data.content,
      category: data.category,
      tags: data.tags,
      authorId: user.uid,
      authorName: profile.displayName,
      authorAvatar: profile.photoURL || '',
      authorRole: profile.role || 'Member',
      likesCount: 0,
      repliesCount: 0,
      pinned: false,
      locked: false,
      createdAt: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'discussions', id), newDisc);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `discussions/${id}`);
    }

    return id;
  };

  const updateDiscussion = async (id: string, data: Partial<Discussion>) => {
    const payload = Object.fromEntries(
      Object.entries({ ...data, updatedAt: new Date().toISOString() }).filter(([, v]) => v !== undefined)
    );
    try {
      await updateDoc(doc(db, 'discussions', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `discussions/${id}`);
    }
  };

  const toggleDiscussionLike = async (id: string): Promise<boolean> => {
    if (!user) throw new Error('Sign in required to like discussions.');
    const likeRef = doc(db, 'discussions', id, 'likes', user.uid);
    const discRef = doc(db, 'discussions', id);

    try {
      const snap = await getDoc(likeRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(likeRef);
        batch.update(discRef, { likesCount: increment(-1) });
        await batch.commit();
        setLikedDiscussionIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        return false;
      } else {
        batch.set(likeRef, { userId: user.uid, createdAt: new Date().toISOString() });
        batch.update(discRef, { likesCount: increment(1) });
        await batch.commit();
        setLikedDiscussionIds((prev) => new Set(prev).add(id));
        return true;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `discussions/${id}/likes/${user.uid}`);
    }
  };

  const deleteDiscussion = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'discussions', id));
      if (isAdmin) {
        await logAdminAction({
          action: 'delete_discussion',
          targetType: 'moderation',
          targetId: id,
          details: `Removed forum discussion ${id}`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `discussions/${id}`);
    }
  };

  const getCommentsForDiscussion = useCallback(
    (discussionId: string, callback: (comments: Comment[]) => void) => {
      const q = query(
        collection(db, 'discussions', discussionId, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(100)
      );
      return onSnapshot(
        q,
        (snap) => {
          const list: Comment[] = snap.docs.map((d) => ({
            ...(d.data() as Comment),
            id: d.id,
          }));
          callback(list);
        },
        (err) => {
          callback([]);
          handleFirestoreError(err, OperationType.LIST, `discussions/${discussionId}/comments`);
        }
      );
    },
    []
  );

  const addComment = async (discussionId: string, content: string) => {
    if (!user || !profile) {
      throw new Error('Authentication required to post comments.');
    }
    const id = generateId('cmt');
    const now = new Date().toISOString();
    const newComment: Comment = {
      id,
      discussionId,
      authorId: user.uid,
      authorName: profile.displayName,
      authorAvatar: profile.photoURL || '',
      authorRole: profile.role || 'Member',
      content,
      likesCount: 0,
      createdAt: now,
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'discussions', discussionId, 'comments', id), newComment);
      batch.update(doc(db, 'discussions', discussionId), {
        repliesCount: increment(1),
        updatedAt: now,
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `discussions/${discussionId}/comments/${id}`);
    }
  };

  const deleteComment = async (discussionId: string, commentId: string) => {
    try {
      const targetDisc = discussions.find((d) => d.id === discussionId);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'discussions', discussionId, 'comments', commentId));
      if (!targetDisc || (targetDisc.repliesCount || 0) > 0) {
        batch.update(doc(db, 'discussions', discussionId), {
          repliesCount: increment(-1),
          updatedAt: new Date().toISOString(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `discussions/${discussionId}/comments/${commentId}`);
    }
  };

  // --- Live Chat Channels ---
  const subscribeChannelMessages = useCallback(
    (
      channelId: ChatChannelId,
      callback: (messages: ChatMessage[]) => void,
      onError?: (err: Error) => void
    ) => {
      const q = query(
        collection(db, 'chatChannels', channelId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(150)
      );
      return onSnapshot(
        q,
        (snap) => {
          const list: ChatMessage[] = snap.docs
            .map((d) => ({
              ...(d.data() as ChatMessage),
              id: d.id,
            }))
            .reverse();
          callback(list);
        },
        (err) => {
          console.error(`Chat channel listener error (${channelId}):`, err);
          callback([]);
          onError?.(err);
        }
      );
    },
    []
  );

  const sendChannelMessage = async (
    channelId: ChatChannelId,
    content: string,
    replyTo?: { id: string; preview: string }
  ) => {
    if (!user || !profile) throw new Error('Sign in required to send messages.');
    const trimmed = content.trim().slice(0, 1000);
    if (!trimmed) return;

    const id = generateId('msg');
    const payload: Record<string, unknown> = {
      id,
      channelId,
      senderId: user.uid,
      senderName: profile.displayName.slice(0, 80),
      senderAvatar: profile.photoURL || '',
      senderRole: profile.role || 'Member',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    if (replyTo) {
      payload.replyToId = replyTo.id;
      payload.replyToPreview = replyTo.preview.slice(0, 160);
    }

    try {
      await setDoc(doc(db, 'chatChannels', channelId, 'messages', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `chatChannels/${channelId}/messages/${id}`);
    }
  };

  const deleteChannelMessage = async (channelId: string, messageId: string) => {
    try {
      await deleteDoc(doc(db, 'chatChannels', channelId, 'messages', messageId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `chatChannels/${channelId}/messages/${messageId}`);
    }
  };

  // --- Private Direct Messages ---
  const startOrGetDMThread = async (target: {
    uid: string;
    displayName: string;
    photoURL?: string;
  }): Promise<string> => {
    if (!user || !profile) throw new Error('Sign in required for direct messages.');
    if (target.uid === user.uid) throw new Error('Cannot start a direct message with yourself.');

    const threadId = buildDMThreadId(user.uid, target.uid);
    const threadRef = doc(db, 'dmThreads', threadId);
    const existing = dmThreads.find((t) => t.id === threadId);

    if (existing) {
      const needsSync =
        existing.participantNames?.[target.uid] !== target.displayName.slice(0, 80) ||
        existing.participantNames?.[user.uid] !== profile.displayName.slice(0, 80);
      if (needsSync) {
        try {
          await updateDoc(threadRef, {
            [`participantNames.${user.uid}`]: profile.displayName.slice(0, 80),
            [`participantNames.${target.uid}`]: target.displayName.slice(0, 80),
            [`participantAvatars.${user.uid}`]: profile.photoURL || '',
            [`participantAvatars.${target.uid}`]: target.photoURL || '',
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Non-critical metadata refresh
        }
      }
      return existing.id;
    }

    const snap = await getDoc(threadRef);
    if (snap.exists()) {
      return threadId;
    }

    const now = new Date().toISOString();
    const newThread: DMThread = {
      id: threadId,
      participantIds: [user.uid, target.uid].sort(),
      participantNames: {
        [user.uid]: profile.displayName.slice(0, 80),
        [target.uid]: target.displayName.slice(0, 80),
      },
      participantAvatars: {
        [user.uid]: profile.photoURL || '',
        [target.uid]: target.photoURL || '',
      },
      lastMessage: '',
      lastSenderId: '',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await setDoc(threadRef, newThread);
      return threadId;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `dmThreads/${threadId}`);
    }
  };

  const subscribeDMMessages = useCallback(
    (
      threadId: string,
      callback: (messages: DMMessage[]) => void,
      onError?: (err: Error) => void
    ) => {
      const q = query(
        collection(db, 'dmThreads', threadId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(200)
      );
      return onSnapshot(
        q,
        (snap) => {
          const list: DMMessage[] = snap.docs
            .map((d) => ({
              ...(d.data() as DMMessage),
              id: d.id,
            }))
            .reverse();
          callback(list);
        },
        (err) => {
          console.error(`DM listener error (${threadId}):`, err);
          callback([]);
          onError?.(err);
        }
      );
    },
    []
  );

  const sendDMMessage = async (threadId: string, content: string) => {
    if (!user || !profile) throw new Error('Sign in required to send direct messages.');
    const trimmed = content.trim().slice(0, 2000);
    if (!trimmed) return;

    const id = generateId('dm');
    const now = new Date().toISOString();
    const msgPayload: DMMessage = {
      id,
      threadId,
      senderId: user.uid,
      senderName: profile.displayName.slice(0, 80),
      content: trimmed,
      createdAt: now,
    };

    const threadRef = doc(db, 'dmThreads', threadId);
    try {
      const threadSnap = await getDoc(threadRef);
      const batch = writeBatch(db);
      batch.set(doc(db, 'dmThreads', threadId, 'messages', id), msgPayload);

      if (threadSnap.exists()) {
        batch.update(threadRef, {
          lastMessage: trimmed.slice(0, 400),
          lastSenderId: user.uid,
          lastMessageAt: now,
          updatedAt: now,
        });
      } else {
        const parts = threadId.split('_');
        const partnerUid = parts.find((p) => p !== user.uid) || '';
        const partnerMatch = publicProfiles.find((p) => p.uid === partnerUid);
        const participantIds = partnerUid ? [user.uid, partnerUid].sort() : [user.uid];
        batch.set(threadRef, {
          id: threadId,
          participantIds,
          participantNames: {
            [user.uid]: profile.displayName.slice(0, 80),
            ...(partnerUid ? { [partnerUid]: (partnerMatch?.displayName || 'Member').slice(0, 80) } : {}),
          },
          participantAvatars: {
            [user.uid]: profile.photoURL || '',
            ...(partnerUid ? { [partnerUid]: partnerMatch?.photoURL || '' } : {}),
          },
          lastMessage: trimmed.slice(0, 400),
          lastSenderId: user.uid,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `dmThreads/${threadId}/messages/${id}`);
    }
  };

  const deleteDMMessage = async (threadId: string, messageId: string) => {
    try {
      await deleteDoc(doc(db, 'dmThreads', threadId, 'messages', messageId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `dmThreads/${threadId}/messages/${messageId}`);
    }
  };

  // --- Reels Operations ---
  const createReel = async (data: {
    title: string;
    caption?: string;
    category: Reel['category'];
    videoUrl: string;
    thumbnailUrl?: string;
  }): Promise<string> => {
    if (!user || !profile) throw new Error('Sign in required to publish a reel.');
    const safeVideoUrl = assertSafeHttpUrl(data.videoUrl, 'Video URL');
    if (!safeVideoUrl) throw new Error('Video URL is required.');
    const safeThumbUrl = assertSafeOptionalUrlOrImage(data.thumbnailUrl, 'Thumbnail URL');

    const id = generateId('reel');
    const payload: Record<string, unknown> = {
      id,
      title: data.title.trim().slice(0, 120),
      caption: data.caption?.trim().slice(0, 500) || '',
      category: data.category.trim().slice(0, 40) || 'Showcase',
      videoUrl: safeVideoUrl.slice(0, 1500),
      thumbnailUrl: safeThumbUrl.slice(0, 1500),
      authorId: user.uid,
      authorName: profile.displayName.slice(0, 100),
      authorAvatar: profile.photoURL || '',
      authorRole: profile.role || 'Member',
      likesCount: 0,
      commentsCount: 0,
      viewsCount: 0,
      featured: false,
      createdAt: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'reels', id), payload);
      if (isAdmin) {
        await logAdminAction({
          action: 'create_reel',
          targetType: 'reel',
          targetId: id,
          details: `Published reel ${data.title}`,
        });
      }
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reels/${id}`);
    }
  };

  const deleteReel = async (reelId: string) => {
    try {
      await deleteDoc(doc(db, 'reels', reelId));
      if (isAdmin) {
        await logAdminAction({
          action: 'delete_reel',
          targetType: 'reel',
          targetId: reelId,
          details: `Deleted reel ${reelId}`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reels/${reelId}`);
    }
  };

  const toggleReelLike = async (reelId: string): Promise<boolean> => {
    if (!user) throw new Error('Sign in required to like reels.');
    const likeRef = doc(db, 'reels', reelId, 'likes', user.uid);
    const reelRef = doc(db, 'reels', reelId);

    try {
      const snap = await getDoc(likeRef);
      const batch = writeBatch(db);
      if (snap.exists()) {
        batch.delete(likeRef);
        batch.update(reelRef, { likesCount: increment(-1) });
        await batch.commit();
        setLikedReelIds((prev) => {
          const next = new Set(prev);
          next.delete(reelId);
          return next;
        });
        return false;
      } else {
        batch.set(likeRef, { userId: user.uid, createdAt: new Date().toISOString() });
        batch.update(reelRef, { likesCount: increment(1) });
        await batch.commit();
        setLikedReelIds((prev) => new Set(prev).add(reelId));
        return true;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `reels/${reelId}/likes/${user.uid}`);
    }
  };

  const incrementReelView = async (reelId: string) => {
    try {
      await updateDoc(doc(db, 'reels', reelId), {
        viewsCount: increment(1),
      });
    } catch {
      // Non-critical view counter
    }
  };

  const subscribeReelComments = useCallback(
    (reelId: string, callback: (comments: ReelComment[]) => void) => {
      const q = query(
        collection(db, 'reels', reelId, 'comments'),
        orderBy('createdAt', 'asc'),
        limit(100)
      );
      return onSnapshot(
        q,
        (snap) => {
          const list: ReelComment[] = snap.docs.map((d) => ({
            ...(d.data() as ReelComment),
            id: d.id,
          }));
          callback(list);
        },
        (err) => {
          callback([]);
          handleFirestoreError(err, OperationType.LIST, `reels/${reelId}/comments`);
        }
      );
    },
    []
  );

  const addReelComment = async (reelId: string, content: string) => {
    if (!user || !profile) throw new Error('Sign in required to comment on reels.');
    const trimmed = content.trim().slice(0, 500);
    if (!trimmed) return;

    const id = generateId('rcmt');
    const payload: ReelComment = {
      id,
      reelId,
      authorId: user.uid,
      authorName: profile.displayName.slice(0, 100),
      authorAvatar: profile.photoURL || '',
      authorRole: profile.role || 'Member',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'reels', reelId, 'comments', id), payload);
      batch.update(doc(db, 'reels', reelId), {
        commentsCount: increment(1),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reels/${reelId}/comments/${id}`);
    }
  };

  const deleteReelComment = async (reelId: string, commentId: string) => {
    try {
      const targetReel = reels.find((r) => r.id === reelId);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'reels', reelId, 'comments', commentId));
      if (!targetReel || (targetReel.commentsCount || 0) > 0) {
        batch.update(doc(db, 'reels', reelId), {
          commentsCount: increment(-1),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reels/${reelId}/comments/${commentId}`);
    }
  };

  // --- Feedback & Reports ---
  const submitFeedback = async (data: {
    name: string;
    email: string;
    subject: string;
    message: string;
  }) => {
    const id = generateId('fb');
    const payload: FeedbackMessage = {
      ...data,
      id,
      status: 'new',
      createdAt: new Date().toISOString(),
    };

    try {
      await setDoc(doc(db, 'feedback', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `feedback/${id}`);
    }
  };

  const updateFeedbackStatus = async (id: string, status: FeedbackMessage['status']) => {
    try {
      await updateDoc(doc(db, 'feedback', id), {
        status,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `feedback/${id}`);
    }
  };

  const deleteFeedback = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'feedback', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `feedback/${id}`);
    }
  };

  const submitReport = async (data: {
    targetType: ModerationReport['targetType'];
    targetId: string;
    reason: string;
    details?: string;
  }) => {
    if (!user) {
      throw new Error('Authentication required to submit reports.');
    }
    const id = generateId('rep');
    const payload = Object.fromEntries(
      Object.entries({
        ...data,
        id,
        reporterId: user.uid,
        status: 'pending',
        createdAt: new Date().toISOString(),
      }).filter(([, v]) => v !== undefined)
    );

    try {
      await setDoc(doc(db, 'reports', id), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
    }
  };

  const updateReportStatus = async (id: string, status: ModerationReport['status']) => {
    try {
      await updateDoc(doc(db, 'reports', id), {
        status,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${id}`);
    }
  };

  const deleteReport = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'reports', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reports/${id}`);
    }
  };

  // --- User Role & Admin Whitelist Management ---
  const updateUserRole = async (uid: string, role: UserProfile['role']) => {
    if (!isAdmin) throw new Error('Verified admin access required.');
    if (role === 'Creator' || role === 'Admin') {
      throw new Error('Use the Security Center Admin Whitelist to manage Admin privileges.');
    }
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'users', uid), {
        role,
        updatedAt: now,
      });
      try {
        await updateDoc(doc(db, 'publicProfiles', uid), {
          role,
          updatedAt: now,
        });
      } catch {
        // Ignore if publicProfile doc hasn't been initialized yet
      }
      await logAdminAction({
        action: 'update_user_role',
        targetType: 'user',
        targetId: uid,
        details: `Set member role to ${role}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const grantAdminAccess = async (targetUid: string, targetEmail: string) => {
    if (!user || !isCreator) {
      throw new Error('Only the verified Primary Creator can grant admin access.');
    }
    const cleanUid = targetUid.trim();
    const cleanEmail = targetEmail.trim();
    if (!cleanUid || !cleanEmail) {
      throw new Error('Valid user UID and email are required.');
    }
    const now = new Date().toISOString();
    const nextRole: UserProfile['role'] =
      cleanEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? 'Creator' : 'Admin';
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        email: cleanEmail,
        role: nextRole,
        active: true,
        addedBy: user.uid,
        addedAt: now,
        updatedAt: now,
      });
      try {
        await updateDoc(doc(db, 'users', cleanUid), { role: nextRole, updatedAt: now });
      } catch {
        // Ignore if user doc doesn't exist
      }
      try {
        await updateDoc(doc(db, 'publicProfiles', cleanUid), { role: nextRole, updatedAt: now });
      } catch {
        // Ignore if publicProfile doesn't exist yet
      }
      await logAdminAction({
        action: 'grant_admin',
        targetType: 'admin',
        targetId: cleanUid,
        details: `Granted Admin panel access to ${cleanEmail}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${cleanUid}`);
    }
  };

  const revokeAdminAccess = async (targetUid: string, targetEmail?: string) => {
    if (!user || !isCreator) {
      throw new Error('Only the verified Primary Creator can revoke admin access.');
    }
    const cleanUid = targetUid.trim();
    if (!cleanUid || cleanUid === user.uid) {
      throw new Error('Cannot revoke Primary Creator access.');
    }
    if (targetEmail && targetEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      throw new Error('Cannot revoke Primary Creator access.');
    }
    const now = new Date().toISOString();
    try {
      await deleteDoc(doc(db, 'admins', cleanUid));
      try {
        await updateDoc(doc(db, 'users', cleanUid), { role: 'Member', updatedAt: now });
      } catch {
        // Ignore if missing
      }
      try {
        await updateDoc(doc(db, 'publicProfiles', cleanUid), { role: 'Member', updatedAt: now });
      } catch {
        // Ignore if missing
      }
      await logAdminAction({
        action: 'revoke_admin',
        targetType: 'admin',
        targetId: cleanUid,
        details: `Revoked Admin panel access${targetEmail ? ` from ${targetEmail}` : ''}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${cleanUid}`);
    }
  };

  const compressImageFile = (file: File, maxDim = 1280, quality = 0.82): Promise<File> => {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.size < 120 * 1024) {
        resolve(file);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => resolve(file);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(file);
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(file);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size >= file.size) {
                resolve(file);
                return;
              }
              const baseName = file.name.replace(/\.[^.]+$/, '');
              resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
            },
            'image/jpeg',
            quality
          );
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  };

  const compressImageToDataUrl = (file: File, maxDim = 800): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          if (dataUrl.length > 175000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.62);
          }
          if (dataUrl.length > 185000) {
            reject(new Error('Image too large after compression'));
            return;
          }
          resolve(dataUrl);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  };

  // --- Fast Resumable File Upload (with compression, live progress & stall guard) ---
  const uploadFile = async (
    file: File,
    folder: string,
    options: UploadFileOptions = {}
  ): Promise<string> => {
    const {
      onProgress,
      signal,
      compressImage = true,
      allowDataUrlFallback = folder === 'images',
    } = options;

    if (signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }

    let targetFile = file;
    if (compressImage && file.type.startsWith('image/')) {
      onProgress?.({
        percent: 5,
        transferredBytes: 0,
        totalBytes: file.size,
        stage: 'compressing',
      });
      targetFile = await compressImageFile(file);
    }

    if (signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }

    const safeName = targetFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);

    try {
      const url = await new Promise<string>((resolve, reject) => {
        const task = uploadBytesResumable(fileRef, targetFile, {
          contentType: targetFile.type || 'application/octet-stream',
          cacheControl: 'public,max-age=31536000',
        });

        let settled = false;
        let lastTransferred = 0;

        const cleanup = () => {
          clearInterval(stallCheck);
          if (signal && onAbort) {
            signal.removeEventListener('abort', onAbort);
          }
        };

        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          task.cancel();
          reject(new DOMException('Upload cancelled', 'AbortError'));
        };

        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true });
        }

        // Fail fast if Storage makes zero byte progress for 7s (e.g. Storage bucket not enabled or CORS blocked)
        let stalledTicks = 0;
        const stallCheck = window.setInterval(() => {
          if (settled) return;
          const cur = task.snapshot.bytesTransferred;
          if (cur > lastTransferred) {
            lastTransferred = cur;
            stalledTicks = 0;
          } else {
            stalledTicks += 1;
            if (stalledTicks >= 7) {
              settled = true;
              cleanup();
              task.cancel();
              reject(new Error('STORAGE_STALLED'));
            }
          }
        }, 1000);

        task.on(
          'state_changed',
          (snapshot) => {
            const total = snapshot.totalBytes || targetFile.size || 1;
            const pct = Math.min(99, Math.round((snapshot.bytesTransferred / total) * 100));
            onProgress?.({
              percent: pct,
              transferredBytes: snapshot.bytesTransferred,
              totalBytes: total,
              stage: 'uploading',
            });
          },
          (error) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(error);
          },
          async () => {
            if (settled) return;
            settled = true;
            cleanup();
            onProgress?.({
              percent: 99,
              transferredBytes: targetFile.size,
              totalBytes: targetFile.size,
              stage: 'finalizing',
            });
            try {
              const downloadUrl = await getDownloadURL(task.snapshot.ref);
              onProgress?.({
                percent: 100,
                transferredBytes: targetFile.size,
                totalBytes: targetFile.size,
                stage: 'finalizing',
              });
              resolve(downloadUrl);
            } catch (err) {
              reject(err);
            }
          }
        );
      });

      return url;
    } catch (err: any) {
      if (err?.name === 'AbortError' || err?.code === 'storage/canceled') {
        throw err;
      }
      if (allowDataUrlFallback && file.type.startsWith('image/')) {
        return compressImageToDataUrl(file, 800);
      }
      throw err;
    }
  };

  return (
    <DataContext.Provider
      value={{
        resources,
        projects,
        announcements,
        discussions,
        categories,
        reels,
        publicProfiles,
        dmThreads,
        siteVisits,
        loading,
        usersList,
        feedbackList,
        reportsList,
        adminsList,
        adminLogs,
        likedDiscussionIds,
        starredProjectIds,
        likedReelIds,
        addResource,
        updateResource,
        deleteResource,
        incrementDownload,
        getResourceRatings,
        rateResource,
        deleteResourceRating,
        getAllResourceRatings,
        getUserActivityComments,
        getUserActivityReviews,
        addProject,
        updateProject,
        deleteProject,
        toggleProjectStar,
        addAnnouncement,
        updateAnnouncement,
        deleteAnnouncement,
        addCategory,
        deleteCategory,
        addDiscussion,
        updateDiscussion,
        toggleDiscussionLike,
        deleteDiscussion,
        getCommentsForDiscussion,
        addComment,
        deleteComment,
        subscribeChannelMessages,
        sendChannelMessage,
        deleteChannelMessage,
        startOrGetDMThread,
        subscribeDMMessages,
        sendDMMessage,
        deleteDMMessage,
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
        updateUserRole,
        grantAdminAccess,
        revokeAdminAccess,
        logAdminAction,
        uploadFile,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};
