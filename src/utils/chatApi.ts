import type {
  ChatGroup,
  ChatGroupMember,
  ChatMessage,
  ChatMuteRecord,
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
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    if (!res.ok) {
      throw new Error(`Request failed (${res.status})`);
    }
    throw new Error('Server returned an unexpected response.');
  }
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
  try {
    const res = await fetch('/api/chat/attachment', {
      method: 'POST',
      headers: buildHeaders(token),
      body: JSON.stringify({ dataUrl, fileName: file.name }),
    });
    if (!isBackendUnavailable(res)) {
      return parseJson(res);
    }
  } catch {
    // fall through to direct Supabase Storage upload
  }

  const client = await ensureSupabaseClient();
  if (!client) {
    throw new Error('Unable to reach server or Supabase Storage to upload attachment.');
  }
  const { data: authData, error: authErr } = await client.auth.getUser(token || undefined);
  if (authErr || !authData?.user) {
    throw new Error(authErr?.message || 'Sign in required to upload attachment.');
  }
  const safeBase = (file.name || 'attachment').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storagePath = `resources/chat_${authData.user.id.slice(0, 8)}_${Date.now()}_${safeBase}`;
  const { error: uploadErr } = await client.storage
    .from(SUPABASE_BUCKET)
    .upload(storagePath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
  if (uploadErr) {
    throw new Error(uploadErr.message);
  }
  const { data: pubData } = client.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath);
  if (!pubData?.publicUrl) {
    throw new Error('Attachment uploaded, but public URL could not be generated.');
  }
  return { url: pubData.publicUrl, name: file.name || safeBase };
}

export async function fetchChatRooms(token?: string | null): Promise<{
  rooms: ChatGroup[];
  schemaMissing: boolean;
}> {
  try {
    const res = await fetch('/api/chat/rooms', { headers: buildHeaders(token) });
    if (!isBackendUnavailable(res)) {
      const data = await parseJson<{ rooms?: ChatGroup[]; schemaMissing?: boolean }>(res);
      return {
        rooms: Array.isArray(data.rooms) ? data.rooms : [],
        schemaMissing: Boolean(data.schemaMissing),
      };
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) return { rooms: [], schemaMissing: false };
  const { data, error } = await client
    .from('chat_groups')
    .select('id, name, slug, description, avatar_url, kind, visibility, pinned_message_id, created_by, created_at, updated_at')
    .order('updated_at', { ascending: false })
    .limit(60);
  if (error) {
    if (isMissingSchemaError(error)) return { rooms: [], schemaMissing: true };
    return { rooms: [], schemaMissing: false };
  }
  const rows = Array.isArray(data) ? data : [];
  const rooms: ChatGroup[] = rows
    .filter((r) => r.kind !== 'dm')
    .map((r) => ({
      id: String(r.id),
      name: String(r.name || 'Group'),
      slug: String(r.slug || r.id),
      description: String(r.description || ''),
      avatarUrl: sanitizeClientAvatarUrl(r.avatar_url),
      kind: 'group',
      visibility: r.visibility === 'private' ? 'private' : 'public',
      inviteCode: null,
      pinnedMessageId: r.pinned_message_id ? String(r.pinned_message_id) : null,
      createdBy: r.created_by ? String(r.created_by) : null,
      createdAt: String(r.created_at || new Date().toISOString()),
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
      memberCount: 0,
      isMember: false,
      myRole: null,
      dmPeer: null,
      lastMessage: null,
    }));
  return { rooms, schemaMissing: false };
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
  try {
    const res = await fetch(`/api/chat/groups/${encodeURIComponent(groupId)}/members`, {
      headers: buildHeaders(token),
    });
    if (!isBackendUnavailable(res)) {
      const data = await parseJson<{ members?: ChatGroupMember[] }>(res);
      return Array.isArray(data.members) ? data.members : [];
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('chat_group_members')
    .select('group_id, user_id, role, joined_at')
    .eq('group_id', groupId)
    .limit(100);
  if (error || !Array.isArray(data)) return [];
  const uids = Array.from(new Set(data.map((r) => String(r.user_id || '')).filter(Boolean)));
  const profMap = new Map<string, UserProfile>();
  if (uids.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
      .in('id', uids);
    if (Array.isArray(profs)) {
      for (const p of profs) {
        const mapped = mapSupabaseProfileRow(p as Record<string, unknown>);
        profMap.set(mapped.id, mapped);
      }
    }
  }
  return data.map((r) => {
    const uid = String(r.user_id || '');
    return {
      groupId: String(r.group_id || groupId),
      userId: uid,
      role: (r.role as 'owner' | 'moderator' | 'member') || 'member',
      joinedAt: String(r.joined_at || new Date().toISOString()),
      profile: profMap.get(uid) || {
        id: uid,
        displayName: 'Member',
        avatarUrl: '',
        bio: '',
        role: 'member',
        createdAt: String(r.joined_at || new Date().toISOString()),
      },
    };
  });
}

export async function fetchRoomMessages(
  roomId: string,
  token?: string | null,
  limit = 60,
  searchQuery = ''
): Promise<{ messages: ChatMessage[]; schemaMissing?: boolean }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (searchQuery.trim()) params.set('q', searchQuery.trim());
  try {
    const res = await fetch(
      `/api/chat/rooms/${encodeURIComponent(roomId)}/messages?${params.toString()}`,
      { headers: buildHeaders(token) }
    );
    if (!isBackendUnavailable(res)) {
      const data = await parseJson<{ messages?: ChatMessage[]; schemaMissing?: boolean }>(res);
      return {
        messages: Array.isArray(data.messages) ? data.messages : [],
        schemaMissing: data.schemaMissing,
      };
    }
  } catch {
    // fall through to direct Supabase client
  }

  const client = await ensureSupabaseClient();
  if (!client) return { messages: [] };
  let query = client
    .from('chat_messages')
    .select('id, group_id, user_id, body, attachment_url, attachment_name, reply_to_id, created_at, edited_at')
    .eq('group_id', roomId)
    .order('created_at', { ascending: false })
    .limit(Math.min(100, Math.max(10, limit)));
  if (searchQuery.trim()) {
    query = query.ilike('body', `%${searchQuery.trim().replace(/[%_]/g, '')}%`);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingSchemaError(error)) return { messages: [], schemaMissing: true };
    return { messages: [] };
  }
  const rows = (Array.isArray(data) ? data : []).reverse();
  const uids = Array.from(new Set(rows.map((r) => String(r.user_id || '')).filter(Boolean)));
  const profMap = new Map<string, UserProfile>();
  if (uids.length > 0) {
    const { data: profs } = await client
      .from('profiles')
      .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
      .in('id', uids);
    if (Array.isArray(profs)) {
      for (const p of profs) {
        const mapped = mapSupabaseProfileRow(p as Record<string, unknown>);
        profMap.set(mapped.id, mapped);
      }
    }
  }
  const messages: ChatMessage[] = rows.map((r) => {
    const uid = String(r.user_id || '');
    return {
      id: String(r.id),
      groupId: String(r.group_id || roomId),
      userId: uid,
      body: String(r.body || ''),
      attachmentUrl: sanitizeClientAvatarUrl(r.attachment_url),
      attachmentName: String(r.attachment_name || ''),
      replyToId: r.reply_to_id ? String(r.reply_to_id) : null,
      createdAt: String(r.created_at || new Date().toISOString()),
      editedAt: r.edited_at ? String(r.edited_at) : null,
      reactions: [],
      author: profMap.get(uid) || {
        id: uid,
        displayName: 'Member',
        avatarUrl: '',
        bio: '',
        role: 'member',
        createdAt: String(r.created_at || new Date().toISOString()),
      },
    };
  });
  return { messages };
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
  token: string | null,
  userId: string,
  role: 'member' | 'admin',
  extraHeaders?: Record<string, string>
): Promise<UserProfile> {
  const res = await fetch(`/api/admin/profiles/${encodeURIComponent(userId)}/role`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: `Bearer ${token}`, 'x-supabase-token': token } : {}),
      ...(extraHeaders || {}),
    },
    body: JSON.stringify({ role }),
  });
  const data = await parseJson<{ profile: UserProfile }>(res);
  return data.profile;
}

export async function fetchChatMutes(
  token: string | null,
  extraHeaders?: Record<string, string>
): Promise<ChatMuteRecord[]> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(token ? { Authorization: `Bearer ${token}`, 'x-supabase-token': token } : {}),
    ...(extraHeaders || {}),
  };
  const res = await fetch('/api/chat/mutes', {
    credentials: 'same-origin',
    headers,
  });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || !ct.includes('application/json')) {
    return [];
  }
  const data = (await res.json().catch(() => ({}))) as { mutes?: ChatMuteRecord[] };
  return Array.isArray(data.mutes) ? data.mutes : [];
}

export async function muteMember(
  token: string | null,
  input: {
    userId: string;
    groupId?: string | null;
    durationMinutes?: number | null;
    reason?: string;
  },
  extraHeaders?: Record<string, string>
): Promise<{ mute: ChatMuteRecord; mutes: ChatMuteRecord[] }> {
  const res = await fetch('/api/admin/mutes', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: `Bearer ${token}`, 'x-supabase-token': token } : {}),
      ...(extraHeaders || {}),
    },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ mute: ChatMuteRecord; mutes: ChatMuteRecord[] }>(res);
  return {
    mute: data.mute,
    mutes: Array.isArray(data.mutes) ? data.mutes : [],
  };
}

export async function unmuteMember(
  token: string | null,
  userId: string,
  groupId?: string | null,
  extraHeaders?: Record<string, string>
): Promise<ChatMuteRecord[]> {
  const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : '';
  const res = await fetch(`/api/admin/mutes/${encodeURIComponent(userId)}${qs}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: `Bearer ${token}`, 'x-supabase-token': token } : {}),
      ...(extraHeaders || {}),
    },
  });
  const data = await parseJson<{ mutes: ChatMuteRecord[] }>(res);
  return Array.isArray(data.mutes) ? data.mutes : [];
}
