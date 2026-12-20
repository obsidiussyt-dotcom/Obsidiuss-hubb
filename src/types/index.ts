export type ResourceCategory =
  | 'all'
  | 'minecraft'
  | 'android'
  | 'pc-software'
  | 'source-code'
  | 'tutorials'
  | 'dev-tools'
  | string;

export interface Resource {
  id: string;
  title: string;
  description: string;
  category: ResourceCategory;
  version: string;
  downloadUrl: string;
  mirrorUrl?: string;
  thumbnailUrl: string;
  fileSize: string;
  downloadsCount: number;
  rating: number;
  ratingCount?: number;
  featured: boolean;
  changelog?: string;
  requirements?: string;
  sha256?: string;
  md5?: string;
  scanVerdict?: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'MALICIOUS';
  scanCertId?: string;
  scanRiskScore?: number;
  scanConfidence?: number;
  scanFindingsCount?: number;
  scanDetectedType?: string;
  scanFileName?: string;
  scanFileSizeBytes?: number;
  scannedAt?: string;
  tags: string[];
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicCertificateRecord {
  certId: string;
  fileName: string;
  fileSize: number;
  detectedType: string;
  verdict: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'MALICIOUS';
  riskScore: number;
  confidence: number;
  findingsCount: number;
  filesAnalyzed: number;
  sha256: string;
  md5: string;
  publisherName: string;
  issuerId?: string;
  issuedAt: string;
  resourceId?: string;
}

export interface ResourceRating {
  id: string;
  resourceId: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  stars: number;
  review?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Project {
  id: string;
  title: string;
  tagline: string;
  description: string;
  category: string;
  bannerUrl: string;
  demoUrl?: string;
  githubUrl?: string;
  downloadUrl?: string;
  featured: boolean;
  stars: number;
  status: 'Active' | 'Beta' | 'Completed' | 'In Development';
  tags: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  excerpt: string;
  category: 'Update' | 'Release' | 'Community' | 'Maintenance' | 'Important';
  pinned: boolean;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Discussion {
  id: string;
  title: string;
  content: string;
  category: 'General' | 'Minecraft' | 'Android' | 'PC Tools' | 'Support' | 'Suggestions';
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorRole: 'Admin' | 'Creator' | 'Developer' | 'VIP' | 'Moderator' | 'Member';
  likesCount: number;
  repliesCount: number;
  tags: string[];
  pinned?: boolean;
  locked?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface Comment {
  id: string;
  discussionId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorRole: 'Admin' | 'Creator' | 'Developer' | 'VIP' | 'Moderator' | 'Member';
  content: string;
  likesCount: number;
  createdAt: string;
  updatedAt?: string;
}

export interface CategoryItem {
  id: string;
  slug: string;
  name: string;
  description?: string;
  createdAt: string;
}

export interface DownloadActivityItem {
  resourceId: string;
  resourceTitle: string;
  resourceVersion?: string;
  resourceCategory?: string;
  downloadedAt: string;
}

export interface Reel {
  id: string;
  title: string;
  caption?: string;
  category: 'Showcase' | 'Minecraft' | 'Android' | 'Devlog' | 'Tutorial' | string;
  videoUrl: string;
  thumbnailUrl?: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorRole: 'Admin' | 'Creator' | 'Developer' | 'VIP' | 'Moderator' | 'Member';
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  featured?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface ReelComment {
  id: string;
  reelId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorRole: 'Admin' | 'Creator' | 'Developer' | 'VIP' | 'Moderator' | 'Member';
  content: string;
  createdAt: string;
}

export interface FeedbackMessage {
  id?: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'reviewed' | 'resolved';
  createdAt: string;
  updatedAt?: string;
}

export interface ModerationReport {
  id: string;
  targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel';
  targetId: string;
  reason: string;
  details?: string;
  reporterId: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: string;
  updatedAt?: string;
}

export interface StoredFileItem {
  name: string;
  originalName: string;
  folder: 'resources' | 'images' | 'reels' | 'vault' | string;
  url: string;
  size: number;
  sha256?: string;
  md5?: string;
  createdAt: string;
  source: 'disk' | 'browser';
  storageBackend?: 'disk' | 'supabase';
  supabaseError?: string;
}

export interface HubBackupData {
  resources: Resource[];
  projects: Project[];
  announcements: Announcement[];
  discussions: Discussion[];
  comments: Record<string, Comment[]>;
  categories: CategoryItem[];
  reels: Reel[];
  reelComments: Record<string, ReelComment[]>;
  ratings: Record<string, ResourceRating[]>;
  feedback: FeedbackMessage[];
  reports: ModerationReport[];
  certificates: Record<string, PublicCertificateRecord>;
  siteVisits: number;
}

export type UploadCategory =
  | 'minecraft'
  | 'android'
  | 'pc-software'
  | 'source-code'
  | 'dev-tools'
  | 'tutorials'
  | 'files'
  | 'other';

export type UploadStatus = 'pending' | 'approved' | 'rejected';

export interface PublicUpload {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: UploadCategory;
  version: string;
  downloadUrl: string;
  thumbnailUrl: string;
  fileSize: string;
  sha256: string;
  tags: string[];
  ownerName: string;
  scanVerdict?: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'MALICIOUS' | null;
  scanRiskScore?: number | null;
  downloadsCount: number;
  status: UploadStatus;
  featured: boolean;
  verified: boolean;
  ratingAvg: number;
  ratingCount: number;
  myRating: number | null;
  createdAt: string;
  updatedAt?: string;
  likesCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
}

export interface UploadComment {
  id: string;
  uploadId: string;
  userId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  createdAt: string;
}

export interface CreateUploadInput {
  title: string;
  description: string;
  category: UploadCategory;
  version: string;
  downloadUrl: string;
  thumbnailUrl: string;
  fileSize: string;
  sha256: string;
  tags: string[];
  scanVerdict?: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'MALICIOUS' | null;
  scanRiskScore?: number | null;
}

export interface UserProfile {
  id: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: 'member' | 'admin';
  createdAt: string;
  updatedAt?: string;
}

export interface ChatGroup {
  id: string;
  name: string;
  slug: string;
  description: string;
  avatarUrl: string;
  kind: 'group' | 'dm';
  visibility: 'public' | 'private';
  inviteCode?: string | null;
  pinnedMessageId?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt?: string;
  memberCount: number;
  isMember: boolean;
  myRole?: 'owner' | 'moderator' | 'member' | null;
  dmPeer?: UserProfile | null;
  lastMessage?: {
    id: string;
    body: string;
    authorName: string;
    createdAt: string;
  } | null;
}

export interface ChatGroupMember {
  groupId: string;
  userId: string;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: string;
  profile: UserProfile;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ChatMessage {
  id: string;
  groupId: string;
  userId: string;
  body: string;
  attachmentUrl: string;
  attachmentName: string;
  replyToId: string | null;
  createdAt: string;
  editedAt?: string | null;
  reactions?: ChatReactionSummary[];
  author: UserProfile;
}

export interface ChatPresenceUser {
  id: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: 'member' | 'admin';
}

export interface ChatMuteRecord {
  id: string;
  userId: string;
  groupId: string | null;
  reason: string;
  mutedBy: string;
  mutedUntil: string | null;
  createdAt: string;
}

