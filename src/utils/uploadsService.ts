import { supabase, isSupabaseConfigured } from './supabaseClient';
import type {
  CreateUploadInput,
  PublicUpload,
  UploadCategory,
  UploadComment,
  UploadStatus,
} from '../types';

export interface UploadsSnapshot {
  uploads: PublicUpload[];
  schemaMissing: boolean;
}

export const UPLOAD_CATEGORY_LABELS: Record<UploadCategory, string> = {
  minecraft: 'Minecraft',
  android: 'Android',
  'pc-software': 'PC Software',
  'source-code': 'Source Code',
  'dev-tools': 'Dev Tools',
  tutorials: 'Tutorials',
  files: 'Files & Assets',
  other: 'Other',
};

const VALID_CATEGORIES = new Set<UploadCategory>([
  'minecraft',
  'android',
  'pc-software',
  'source-code',
  'dev-tools',
  'tutorials',
  'files',
  'other',
]);

export function sanitizeUploadUrl(raw: string | undefined | null): string {
  const value = (raw || '').trim();
  if (!value) return '';
  if (value.startsWith('/files/')) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return code === '42703' || msg.includes('column') && msg.includes('does not exist');
}

function mapUploadRow(
  row: Record<string, unknown>,
  likesCount: number,
  likedByMe: boolean,
  savedByMe: boolean,
  ratingAvg = 0,
  ratingCount = 0,
  myRating: number | null = null
): PublicUpload {
  const rawCat = String(row.category || 'pc-software') as UploadCategory;
  const rawTags = Array.isArray(row.tags) ? row.tags : [];
  const rawVerdict = String(row.scan_verdict || '').toUpperCase();
  const scanVerdict: PublicUpload['scanVerdict'] =
    rawVerdict === 'CLEAN' ||
    rawVerdict === 'LOW_RISK' ||
    rawVerdict === 'SUSPICIOUS' ||
    rawVerdict === 'MALICIOUS'
      ? rawVerdict
      : null;
  const scanRiskScore =
    typeof row.scan_risk_score === 'number' && Number.isFinite(row.scan_risk_score)
      ? row.scan_risk_score
      : null;
  const rawStatus = String(row.status || 'approved').toLowerCase();
  const status: UploadStatus =
    rawStatus === 'pending' || rawStatus === 'rejected' ? rawStatus : 'approved';
  const downloadsCount =
    typeof row.downloads_count === 'number' && Number.isFinite(row.downloads_count)
      ? Math.max(0, Math.round(row.downloads_count))
      : 0;

  return {
    id: String(row.id || ''),
    userId: String(row.user_id || ''),
    title: String(row.title || 'Untitled Upload'),
    description: String(row.description || ''),
    category: VALID_CATEGORIES.has(rawCat) ? rawCat : 'other',
    version: String(row.version || '1.0.0'),
    downloadUrl: sanitizeUploadUrl(typeof row.download_url === 'string' ? row.download_url : ''),
    thumbnailUrl: sanitizeUploadUrl(typeof row.thumbnail_url === 'string' ? row.thumbnail_url : ''),
    fileSize: String(row.file_size || ''),
    sha256: String(row.sha256 || ''),
    tags: rawTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12),
    ownerName: String(row.owner_name || 'Member'),
    scanVerdict,
    scanRiskScore,
    downloadsCount,
    status,
    featured: Boolean(row.featured),
    verified: Boolean(row.verified),
    ratingAvg,
    ratingCount,
    myRating,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    likesCount,
    likedByMe,
    savedByMe,
  };
}

export async function fetchUploadsSnapshot(currentUserId?: string | null): Promise<UploadsSnapshot> {
  if (!isSupabaseConfigured || !supabase) {
    return { uploads: [], schemaMissing: false };
  }

  const fullSelect =
    'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, scan_verdict, scan_risk_score, downloads_count, status, featured, verified, created_at, updated_at';
  const scanOnlySelect =
    'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, scan_verdict, scan_risk_score, created_at, updated_at';
  const baseSelect =
    'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, created_at, updated_at';

  let { data: uploadRows, error: uploadError } = await supabase
    .from('public_uploads')
    .select(fullSelect)
    .order('created_at', { ascending: false })
    .limit(200);

  if (uploadError && isMissingColumnError(uploadError)) {
    const mid = await supabase
      .from('public_uploads')
      .select(scanOnlySelect)
      .order('created_at', { ascending: false })
      .limit(200);
    uploadRows = mid.data as typeof uploadRows;
    uploadError = mid.error;
  }

  if (uploadError && isMissingColumnError(uploadError)) {
    const fallback = await supabase
      .from('public_uploads')
      .select(baseSelect)
      .order('created_at', { ascending: false })
      .limit(200);
    uploadRows = fallback.data as typeof uploadRows;
    uploadError = fallback.error;
  }

  if (uploadError) {
    if (isMissingTableError(uploadError)) {
      return { uploads: [], schemaMissing: true };
    }
    throw new Error(uploadError.message);
  }

  const [{ data: likeRows, error: likeError }, ratingRes] = await Promise.all([
    supabase.from('upload_likes').select('upload_id, user_id'),
    supabase.from('upload_ratings').select('upload_id, user_id, stars'),
  ]);

  if (likeError && isMissingTableError(likeError)) {
    return { uploads: [], schemaMissing: true };
  }

  let savedRows: Array<{ upload_id: string }> = [];
  if (currentUserId) {
    const { data: savedData, error: savedError } = await supabase
      .from('saved_uploads')
      .select('upload_id')
      .eq('user_id', currentUserId);
    if (savedError && isMissingTableError(savedError)) {
      return { uploads: [], schemaMissing: true };
    }
    if (Array.isArray(savedData)) {
      savedRows = savedData as Array<{ upload_id: string }>;
    }
  }

  const likeCounts = new Map<string, number>();
  const likedSet = new Set<string>();
  for (const row of likeRows || []) {
    const uid = String(row.upload_id || '');
    if (!uid) continue;
    likeCounts.set(uid, (likeCounts.get(uid) || 0) + 1);
    if (currentUserId && String(row.user_id || '') === currentUserId) {
      likedSet.add(uid);
    }
  }

  const ratingSums = new Map<string, { sum: number; count: number; mine: number | null }>();
  if (!ratingRes.error && Array.isArray(ratingRes.data)) {
    for (const row of ratingRes.data) {
      const uid = String(row.upload_id || '');
      const stars = Number(row.stars || 0);
      if (!uid || stars < 1 || stars > 5) continue;
      const entry = ratingSums.get(uid) || { sum: 0, count: 0, mine: null };
      entry.sum += stars;
      entry.count += 1;
      if (currentUserId && String(row.user_id || '') === currentUserId) {
        entry.mine = stars;
      }
      ratingSums.set(uid, entry);
    }
  }

  const savedSet = new Set<string>();
  for (const row of savedRows) {
    if (row.upload_id) savedSet.add(String(row.upload_id));
  }

  const uploads = (uploadRows || []).map((row) => {
    const id = String((row as Record<string, unknown>).id || '');
    const stats = ratingSums.get(id);
    const avg = stats && stats.count > 0 ? Math.round((stats.sum / stats.count) * 10) / 10 : 0;
    return mapUploadRow(
      row as Record<string, unknown>,
      likeCounts.get(id) || 0,
      likedSet.has(id),
      savedSet.has(id),
      avg,
      stats?.count || 0,
      stats?.mine ?? null
    );
  });

  return { uploads, schemaMissing: false };
}

async function requireAuthenticatedUser() {
  if (!supabase || !isSupabaseConfigured) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    throw new Error('Please sign in with Supabase to continue.');
  }
  return data.user;
}

export async function createPublicUpload(
  input: CreateUploadInput,
  fallbackOwnerName?: string
): Promise<PublicUpload> {
  const user = await requireAuthenticatedUser();
  const title = input.title.trim();
  const description = input.description.trim();
  const rawDownload = input.downloadUrl.trim();
  const downloadUrl = sanitizeUploadUrl(rawDownload);

  if (!title || !description) {
    throw new Error('Title and description are required.');
  }
  if (!downloadUrl) {
    throw new Error('Provide a valid http(s) download link or upload a file from your device.');
  }

  const rawThumb = (input.thumbnailUrl || '').trim();
  const thumbnailUrl = sanitizeUploadUrl(rawThumb);
  if (rawThumb && !thumbnailUrl) {
    throw new Error('Thumbnail URL must start with http://, https://, or /files/.');
  }

  const category = VALID_CATEGORIES.has(input.category) ? input.category : 'other';
  const version = (input.version.trim() || '1.0.0').slice(0, 40);
  const fileSize = input.fileSize.trim().slice(0, 40);
  const sha256 = input.sha256.trim().replace(/[^a-fA-F0-9]/g, '').slice(0, 64).toLowerCase();
  const tags = input.tags
    .map((t) => t.trim().slice(0, 28))
    .filter(Boolean)
    .slice(0, 12);

  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const resolvedOwnerName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    fallbackOwnerName?.trim() ||
    (user.email ? user.email.split('@')[0] : 'Member');

  const baseInsert = {
    user_id: user.id,
    title: title.slice(0, 140),
    description: description.slice(0, 5000),
    category,
    version,
    download_url: downloadUrl,
    thumbnail_url: thumbnailUrl,
    file_size: fileSize,
    sha256,
    tags,
    owner_name: resolvedOwnerName.slice(0, 60),
  };

  const fullInsert = {
    ...baseInsert,
    ...(input.scanVerdict ? { scan_verdict: input.scanVerdict } : {}),
    ...(typeof input.scanRiskScore === 'number'
      ? { scan_risk_score: Math.round(input.scanRiskScore) }
      : {}),
  };

  let { data, error } = await supabase!
    .from('public_uploads')
    .insert(fullInsert)
    .select(
      'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, scan_verdict, scan_risk_score, downloads_count, status, featured, verified, created_at, updated_at'
    )
    .single();

  if (error && isMissingColumnError(error)) {
    const mid = await supabase!
      .from('public_uploads')
      .insert(fullInsert)
      .select(
        'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, scan_verdict, scan_risk_score, created_at, updated_at'
      )
      .single();
    data = mid.data as typeof data;
    error = mid.error;
  }

  if (error && isMissingColumnError(error)) {
    const fallback = await supabase!
      .from('public_uploads')
      .insert(baseInsert)
      .select(
        'id, user_id, title, description, category, version, download_url, thumbnail_url, file_size, sha256, tags, owner_name, created_at, updated_at'
      )
      .single();
    data = fallback.data as typeof data;
    error = fallback.error;
  }

  if (error || !data) {
    throw new Error(error?.message || 'Unable to publish upload.');
  }

  return mapUploadRow(data as Record<string, unknown>, 0, false, false);
}

export async function deletePublicUpload(uploadId: string, isAdmin = false): Promise<void> {
  const user = await requireAuthenticatedUser();
  let query = supabase!.from('public_uploads').delete().eq('id', uploadId);
  if (!isAdmin) {
    query = query.eq('user_id', user.id);
  }
  const { error } = await query;
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateUploadAdminMeta(
  uploadId: string,
  patch: { status?: UploadStatus; featured?: boolean; verified?: boolean }
): Promise<void> {
  await requireAuthenticatedUser();
  const payload: Record<string, unknown> = {};
  if (patch.status) payload.status = patch.status;
  if (typeof patch.featured === 'boolean') payload.featured = patch.featured;
  if (typeof patch.verified === 'boolean') payload.verified = patch.verified;
  if (Object.keys(payload).length === 0) return;

  const { error } = await supabase!
    .from('public_uploads')
    .update(payload)
    .eq('id', uploadId);

  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        'Run migration 20261218000007_upload_reviews_downloads_admin.sql in Supabase first.'
      );
    }
    throw new Error(error.message);
  }
}

export async function incrementUploadDownload(uploadId: string): Promise<number | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data, error } = await supabase.rpc('increment_upload_downloads', {
      target_upload_id: uploadId,
    });
    if (error) return null;
    return typeof data === 'number' ? data : null;
  } catch {
    return null;
  }
}

export async function toggleUploadLike(
  uploadId: string,
  currentlyLiked: boolean
): Promise<boolean> {
  const user = await requireAuthenticatedUser();
  if (currentlyLiked) {
    const { error } = await supabase!
      .from('upload_likes')
      .delete()
      .eq('upload_id', uploadId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
    return false;
  }

  const { error } = await supabase!
    .from('upload_likes')
    .insert({ upload_id: uploadId, user_id: user.id });

  if (error && error.code !== '23505') {
    throw new Error(error.message);
  }
  return true;
}

export async function toggleUploadSave(
  uploadId: string,
  currentlySaved: boolean
): Promise<boolean> {
  const user = await requireAuthenticatedUser();
  if (currentlySaved) {
    const { error } = await supabase!
      .from('saved_uploads')
      .delete()
      .eq('upload_id', uploadId)
      .eq('user_id', user.id);
    if (error) throw new Error(error.message);
    return false;
  }

  const { error } = await supabase!
    .from('saved_uploads')
    .insert({ upload_id: uploadId, user_id: user.id });

  if (error && error.code !== '23505') {
    throw new Error(error.message);
  }
  return true;
}

export async function setUploadRating(uploadId: string, stars: number): Promise<void> {
  const user = await requireAuthenticatedUser();
  const clamped = Math.max(1, Math.min(5, Math.round(stars)));
  const { error } = await supabase!
    .from('upload_ratings')
    .upsert(
      {
        upload_id: uploadId,
        user_id: user.id,
        stars: clamped,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'upload_id,user_id' }
    );
  if (error) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Run migration 20261218000007_upload_reviews_downloads_admin.sql in Supabase to enable ratings.'
      );
    }
    throw new Error(error.message);
  }
}

export async function fetchUploadComments(uploadId: string): Promise<{
  comments: UploadComment[];
  schemaMissing: boolean;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { comments: [], schemaMissing: false };
  }
  const { data, error } = await supabase
    .from('upload_comments')
    .select('id, upload_id, user_id, author_name, author_avatar, content, created_at')
    .eq('upload_id', uploadId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isMissingTableError(error)) {
      return { comments: [], schemaMissing: true };
    }
    throw new Error(error.message);
  }

  return {
    schemaMissing: false,
    comments: (data || []).map((row) => ({
      id: String(row.id),
      uploadId: String(row.upload_id),
      userId: String(row.user_id),
      authorName: String(row.author_name || 'Member'),
      authorAvatar: sanitizeUploadUrl(typeof row.author_avatar === 'string' ? row.author_avatar : ''),
      content: String(row.content || ''),
      createdAt: String(row.created_at),
    })),
  };
}

export async function addUploadComment(
  uploadId: string,
  content: string,
  authorName: string,
  authorAvatar = ''
): Promise<UploadComment> {
  const user = await requireAuthenticatedUser();
  const trimmed = content.trim();
  if (!trimmed) throw new Error('Comment cannot be empty.');

  const { data, error } = await supabase!
    .from('upload_comments')
    .insert({
      upload_id: uploadId,
      user_id: user.id,
      author_name: (authorName.trim() || 'Member').slice(0, 60),
      author_avatar: sanitizeUploadUrl(authorAvatar),
      content: trimmed.slice(0, 1500),
    })
    .select('id, upload_id, user_id, author_name, author_avatar, content, created_at')
    .single();

  if (error || !data) {
    if (isMissingTableError(error)) {
      throw new Error(
        'Run migration 20261218000007_upload_reviews_downloads_admin.sql in Supabase to enable comments.'
      );
    }
    throw new Error(error?.message || 'Unable to post comment.');
  }

  return {
    id: String(data.id),
    uploadId: String(data.upload_id),
    userId: String(data.user_id),
    authorName: String(data.author_name || 'Member'),
    authorAvatar: sanitizeUploadUrl(typeof data.author_avatar === 'string' ? data.author_avatar : ''),
    content: String(data.content || ''),
    createdAt: String(data.created_at),
  };
}

export async function deleteUploadComment(commentId: string, isAdmin = false): Promise<void> {
  const user = await requireAuthenticatedUser();
  let query = supabase!.from('upload_comments').delete().eq('id', commentId);
  if (!isAdmin) {
    query = query.eq('user_id', user.id);
  }
  const { error } = await query;
  if (error) throw new Error(error.message);
}
