import type {
  ChatGroup,
  ChatGroupMember,
  ChatMessage,
  UserProfile,
} from '../types';

function buildHeaders(token?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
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
  const res = await fetch('/api/profiles', { headers: buildHeaders(token) });
  return parseJson(res);
}

export async function fetchProfileById(
  userId: string,
  token?: string | null
): Promise<{ profile: UserProfile | null; schemaMissing?: boolean }> {
  const res = await fetch(`/api/profiles/${encodeURIComponent(userId)}`, {
    headers: buildHeaders(token),
  });
  return parseJson(res);
}

export async function saveMyProfile(
  token: string,
  input: { displayName: string; bio: string; avatarUrl: string }
): Promise<{ profile: UserProfile; schemaMissing: boolean }> {
  const res = await fetch('/api/profiles/me', {
    method: 'PUT',
    headers: buildHeaders(token),
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function uploadAvatarFile(token: string, file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Avatar image must be 2 MB or smaller.');
  }
  const dataUrl = await fileToDataUrl(file);
  const res = await fetch('/api/chat/avatar', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ dataUrl, fileName: file.name }),
  });
  const data = await parseJson<{ url: string }>(res);
  return data.url;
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
