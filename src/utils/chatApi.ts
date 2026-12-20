import type {
  ChatGroup,
  ChatGroupMember,
  ChatMessage,
  UserProfile,
} from '../types';
import { ensureSupabaseClient } from './supabaseClient';

const SUPABASE_BUCKET = 'obsidiuss-files';
const AVATAR_MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function buildHeaders(token?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function isMissingSchemaError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42P01' ||
    code === '42703' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function isBackendUnavailable(res: Response): boolean {
  if (res.status === 404 || res.status === 405) return true;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return !ct.includes('application/json');
}

function sanitizeClientAvatarUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/files/') || val.startsWith('/assets/')) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}

function mapSupabaseProfileRow(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id || ''),
    displayName: String(row.display_name || 'Member').slice(0, 40),
    avatarUrl: sanitizeClientAvatarUrl(row.avatar_url),
    bio: String(row.bio || '').slice(0, 300),
    role: row.role === 'admin' ? 'admin' : 'member',
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

async function parseJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { ok?: boolean; message?: string };
  if (!res.ok || body.ok === false) {
    throw new Error(body.message || `Request failed (${res.status})`);
  }
  return body;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function fetchProfiles(token?: string | null): Promise<{
  profiles: UserProfile[];
  schemaMissing: boolean;
}> {
  try {
    const res = await fetch('/api/profiles', { headers: buildHeaders(token) });
    if (!isBackendUnavailable(res)) {
      return parseJson(res);
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) return { profiles: [], schemaMissing: false };
  const { data, error } = await client
    .from('profiles')
    .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) {
    if (isMissingSchemaError(error)) return { profiles: [], schemaMissing: true };
    throw new Error(error.message);
  }
  return {
    profiles: (data || []).map((row) => mapSupabaseProfileRow(row as Record<string, unknown>)),
    schemaMissing: false,
  };
}

export async function fetchProfileById(
  userId: string,
  token?: string | null
): Promise<{ profile: UserProfile | null; schemaMissing?: boolean }> {
  try {
    const res = await fetch(`/api/profiles/${encodeURIComponent(userId)}`, {
      headers: buildHeaders(token),
    });
    if (!isBackendUnavailable(res)) {
      return parseJson(res);
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) return { profile: null };
  const { data, error } = await client
    .from('profiles')
    .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) return { profile: null, schemaMissing: true };
    throw new Error(error.message);
  }
  return {
    profile: data ? mapSupabaseProfileRow(data as Record<string, unknown>) : null,
  };
}

export async function saveMyProfile(
  token: string,
  input: { displayName: string; bio: string; avatarUrl: string }
): Promise<{ profile: UserProfile; schemaMissing: boolean }> {
  try {
    const res = await fetch('/api/profiles/me', {
      method: 'POST',
      headers: buildHeaders(token),
      body: JSON.stringify(input),
    });
    if (!isBackendUnavailable(res)) {
      return parseJson(res);
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) {
    throw new Error('Unable to reach server or Supabase to save profile.');
  }
  const { data: authData, error: authErr } = await client.auth.getUser(token || undefined);
  if (authErr || !authData?.user) {
    throw new Error(authErr?.message || 'Please sign in first.');
  }
  const displayName = input.displayName.trim().slice(0, 40);
  const bio = input.bio.trim().slice(0, 300);
  const rawAvatar = input.avatarUrl.trim();
  const avatarUrl = sanitizeClientAvatarUrl(rawAvatar);
  if (!displayName) throw new Error('Display name cannot be empty.');
  if (rawAvatar && !avatarUrl) {
    throw new Error('Avatar URL must start with http://, https://, or /files/.');
  }

  const now = new Date().toISOString();
  const { data, error } = await client
    .from('profiles')
    .upsert(
      {
        id: authData.user.id,
        display_name: displayName,
        avatar_url: avatarUrl,
        bio,
        updated_at: now,
      },
      { onConflict: 'id' }
    )
    .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
    .single();

  if (error) {
    if (isMissingSchemaError(error)) {
      return {
        profile: {
          id: authData.user.id,
          displayName,
          avatarUrl,
          bio,
          role: 'member',
          createdAt: authData.user.created_at || now,
          updatedAt: now,
        },
        schemaMissing: true,
      };
    }
    throw new Error(error.message);
  }
  return {
    profile: mapSupabaseProfileRow(data as Record<string, unknown>),
    schemaMissing: false,
  };
}

export async function uploadAvatarFile(token: string, file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Avatar image must be 2 MB or smaller.');
  }
  const ext = AVATAR_MIME_TO_EXT[file.type.toLowerCase()];
  if (!ext) {
    throw new Error('Allowed image formats: PNG, JPEG, WEBP, GIF.');
  }

  const dataUrl = await fileToDataUrl(file);
  try {
    const res = await fetch('/api/chat/avatar', {
      method: 'POST',
      headers: buildHeaders(token),
      body: JSON.stringify({ dataUrl, fileName: file.name }),
    });
    if (!isBackendUnavailable(res)) {
      const data = await parseJson<{ url: string }>(res);
      return data.url;
    }
  } catch {
    // fall through to direct Supabase Storage upload
  }

  const client = await ensureSupabaseClient();
  if (!client) {
    throw new Error('Unable to reach server or Supabase Storage to upload avatar.');
  }
  const { data: authData, error: authErr } = await client.auth.getUser(token || undefined);
  if (authErr || !authData?.user) {
    throw new Error(authErr?.message || 'Sign in required to upload avatar.');
  }

  const storagePath = `images/avatar_${authData.user.id.slice(0, 8)}_${Date.now()}.${ext}`;
  const { error: uploadErr } = await client.storage
    .from(SUPABASE_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });
  if (uploadErr) {
    throw new Error(uploadErr.message);
  }
  const { data: pubData } = client.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath);
  if (!pubData?.publicUrl) {
    throw new Error('Avatar uploaded, but public URL could not be generated.');
  }
  return pubData.publicUrl;
}

export async function uploadChatAttachment(
  token: string,
  file: File
): Promise<{ url: string; name: string }> {
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Attachment must be 6 MB or smaller.');
  }
  const dataUrl = await fileToDataUrl(file);
  const res = await fetch('/api/chat/attachment', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ dataUrl, fileName: file.name }),
  });
  return parseJson(res);
}

export async function fetchChatRooms(token?: string | null): Promise<{
  rooms: ChatGroup[];
  schemaMissing: boolean;
}> {
  const res = await fetch('/api/chat/rooms', { headers: buildHeaders(token) });
  return parseJson(res);
}

export async function createChatGroup(
  token: string,
  input: { name: string; description: string; visibility: 'public' | 'private'; avatarUrl?: string }
): Promise<ChatGroup> {
  const res = await fetch('/api/chat/groups', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ room: ChatGroup }>(res);
  return data.room;
}

export async function updateChatGroup(
  token: string,
  groupId: string,
  patch: {
    name?: string;
    description?: string;
    avatarUrl?: string;
    visibility?: 'public' | 'private';
    regenerateInviteCode?: boolean;
  }
): Promise<{
  id: string;
  name: string;
  description: string;
  avatarUrl: string;
  visibility: 'public' | 'private';
  inviteCode: string | null;
}> {
  const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    headers: buildHeaders(token),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{
    room: {
      id: string;
      name: string;
      description: string;
      avatarUrl: string;
      visibility: 'public' | 'private';
      inviteCode: string | null;
    };
  }>(res);
  return data.room;
}

export async function joinChatGroup(
  token: string,
  groupId: string,
  inviteCode?: string
): Promise<void> {
  const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}/join`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ inviteCode: inviteCode || '' }),
  });
  await parseJson(res);
}

export async function joinGroupByCode(
  token: string,
  inviteCode: string
): Promise<{ groupId: string; name: string }> {
  const res = await fetch('/api/chat/groups/join-by-code', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ inviteCode }),
  });
  return parseJson(res);
}

export async function leaveChatGroup(token: string, groupId: string): Promise<void> {
  const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}/leave`, {
    method: 'POST',
    headers: buildHeaders(token),
  });
  await parseJson(res);
}

export async function kickGroupMember(
  token: string,
  groupId: string,
  targetUserId: string
): Promise<void> {
  const res = await fetch(
    `/api/chat/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(targetUserId)}`,
    {
      method: 'DELETE',
      headers: buildHeaders(token),
    }
  );
  await parseJson(res);
}

export async function deleteChatGroup(token: string, groupId: string): Promise<void> {
  const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}`, {
    method: 'DELETE',
    headers: buildHeaders(token),
  });
  await parseJson(res);
}

export async function fetchGroupMembers(
  groupId: string,
  token?: string | null
): Promise<ChatGroupMember[]> {
  const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}/members`, {
    headers: buildHeaders(token),
  });
  const data = await parseJson<{ members: ChatGroupMember[] }>(res);
  return data.members;
}

export async function fetchRoomMessages(
  roomId: string,
  token?: string | null,
  limit = 60,
  searchQuery = ''
): Promise<{ messages: ChatMessage[]; schemaMissing?: boolean }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (searchQuery.trim()) params.set('q', searchQuery.trim());
  const res = await fetch(
    `/api/chat/rooms/${encodeURIComponent(roomId)}/messages?${params.toString()}`,
    { headers: buildHeaders(token) }
  );
  return parseJson(res);
}

export async function openDirectMessage(
  token: string,
  targetUserId: string
): Promise<ChatGroup> {
  const res = await fetch('/api/chat/dm', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ targetUserId }),
  });
  const data = await parseJson<{ room: ChatGroup }>(res);
  return data.room;
}

export async function updateMemberRole(
  token: string,
  userId: string,
  role: 'member' | 'admin'
): Promise<UserProfile> {
  const res = await fetch(`/api/admin/profiles/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    headers: buildHeaders(token),
    body: JSON.stringify({ role }),
  });
  const data = await parseJson<{ profile: UserProfile }>(res);
  return data.profile;
}
