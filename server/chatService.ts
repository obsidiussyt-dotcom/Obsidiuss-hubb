import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { Server as HttpServer } from 'node:http';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Express, Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';

export interface ChatServiceDeps {
  filesRoot: string;
  supabaseBucket: string;
  getSupabaseConfig: () => {
    url: string;
    projectRef: string;
    publishableKey: string;
    secretKey: string;
  };
  getSupabasePublicClient: () => SupabaseClient | null;
  getSupabaseAdminClient: () => SupabaseClient | null;
  getAdminEmailAllowlist: () => Set<string>;
  isAdminPasscodeRequest?: (req: Request) => Promise<boolean>;
}

interface VerifiedUser {
  id: string;
  email: string;
  isAdmin: boolean;
  token: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: 'member' | 'admin';
  createdAt: string;
}

interface ProfileRecord {
  id: string;
  displayName: string;
  avatarUrl: string;
  bio: string;
  role: 'member' | 'admin';
  createdAt: string;
  updatedAt?: string;
}

interface ReactionSummary {
  emoji: string;
  count: number;
  userIds: string[];
}

interface ChatSocketState {
  socket: WebSocket;
  user: VerifiedUser | null;
  rooms: Set<string>;
  msgTimestamps: number[];
}

interface ChatMuteRecord {
  id: string;
  userId: string;
  groupId: string | null;
  reason: string;
  mutedBy: string;
  mutedUntil: string | null;
  createdAt: string;
}

const MUTES_STATE_ROW_ID = 'chat_mutes';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024;
const ALLOWED_EMOJIS = new Set(['👍', '❤️', '🔥', '😂', '🎉', '👀', '🚀', '✅']);

const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const ALLOWED_ATTACHMENT_EXTS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'pdf',
  'txt',
  'md',
  'zip',
  'json',
  'csv',
  'jar',
  'apk',
]);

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
    msg.includes('could not find') ||
    msg.includes('does not exist')
  );
}

function sanitizeSafeUrl(raw: unknown): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (value.startsWith('/files/')) return value;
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

function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'group'}-${suffix}`;
}

function makeInviteCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function extractToken(req: Request): string {
  const authHeader = (req.header('authorization') || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return (req.header('x-supabase-token') || '').trim();
}

function sanitizeFileBase(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'file'
  );
}

function parseDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const match = /^data:([a-zA-Z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  try {
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    return { mime, buffer };
  } catch {
    return null;
  }
}

function mapProfileRow(row: Record<string, unknown>): ProfileRecord {
  return {
    id: String(row.id || ''),
    displayName: String(row.display_name || 'Member').slice(0, 40),
    avatarUrl: sanitizeSafeUrl(row.avatar_url),
    bio: String(row.bio || '').slice(0, 300),
    role: row.role === 'admin' ? 'admin' : 'member',
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function aggregateReactions(
  rows: Array<{ message_id: string; user_id: string; emoji: string }>
): Map<string, ReactionSummary[]> {
  const byMsg = new Map<string, Map<string, string[]>>();
  for (const r of rows) {
    const mid = String(r.message_id || '');
    const emoji = String(r.emoji || '');
    const uid = String(r.user_id || '');
    if (!mid || !emoji || !uid) continue;
    let msgMap = byMsg.get(mid);
    if (!msgMap) {
      msgMap = new Map();
      byMsg.set(mid, msgMap);
    }
    const list = msgMap.get(emoji) || [];
    if (!list.includes(uid)) list.push(uid);
    msgMap.set(emoji, list);
  }
  const result = new Map<string, ReactionSummary[]>();
  for (const [mid, msgMap] of byMsg.entries()) {
    const summaries: ReactionSummary[] = [];
    for (const [emoji, userIds] of msgMap.entries()) {
      summaries.push({ emoji, count: userIds.length, userIds });
    }
    result.set(mid, summaries);
  }
  return result;
}

export function attachChatService(httpServer: HttpServer, app: Express, deps: ChatServiceDeps) {
  function createUserScopedClient(token: string): SupabaseClient | null {
    const { url, publishableKey } = deps.getSupabaseConfig();
    if (!url || !publishableKey) return null;
    return createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
  }

  function getReadClient(token?: string | null): SupabaseClient | null {
    const admin = deps.getSupabaseAdminClient();
    if (admin) return admin;
    if (token) return createUserScopedClient(token);
    return deps.getSupabasePublicClient();
  }

  async function verifyUserFromToken(token: string): Promise<VerifiedUser | null> {
    if (!token) return null;
    const verifier = deps.getSupabaseAdminClient() || deps.getSupabasePublicClient();
    if (!verifier) return null;
    const { data, error } = await verifier.auth.getUser(token);
    if (error || !data?.user) return null;

    const u = data.user;
    const email = (u.email || '').trim().toLowerCase();
    const isConfirmed = Boolean(u.email_confirmed_at || (u as { confirmed_at?: string }).confirmed_at);
    const isAdmin = Boolean(email && isConfirmed && deps.getAdminEmailAllowlist().has(email));
    const meta = (u.user_metadata || {}) as Record<string, unknown>;

    let displayName =
      (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (u.email ? u.email.split('@')[0] : 'Member');
    let avatarUrl = await resolveStoredAssetUrl(sanitizeSafeUrl(meta.avatar_url));
    let bio = typeof meta.bio === 'string' ? meta.bio.slice(0, 300) : '';

    const client = getReadClient(token);
    if (client) {
      try {
        const { data: prof } = await client
          .from('profiles')
          .select('id, display_name, avatar_url, bio, role')
          .eq('id', u.id)
          .maybeSingle();
        if (prof) {
          displayName = String(prof.display_name || displayName);
          avatarUrl = await resolveStoredAssetUrl(sanitizeSafeUrl(prof.avatar_url || avatarUrl));
          bio = String(prof.bio ?? bio);
        }
      } catch {
        // profiles table may not exist yet
      }
    }

    return {
      id: u.id,
      email: u.email || '',
      isAdmin,
      token,
      displayName: displayName.slice(0, 40),
      avatarUrl,
      bio: bio.slice(0, 300),
      role: isAdmin ? 'admin' : 'member',
      createdAt: u.created_at || new Date().toISOString(),
    };
  }

  async function ensureOwnProfileRow(user: VerifiedUser): Promise<ProfileRecord> {
    const fallback: ProfileRecord = {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      role: user.role,
      createdAt: user.createdAt,
    };
    const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(user.token);
    if (!writeClient) return fallback;
    try {
      const { data: existing, error: selErr } = await writeClient
        .from('profiles')
        .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
        .eq('id', user.id)
        .maybeSingle();
      if (selErr && isMissingSchemaError(selErr)) return fallback;
      if (existing) {
        return mapProfileRow(existing as Record<string, unknown>);
      }
      const { data: inserted } = await writeClient
        .from('profiles')
        .upsert(
          {
            id: user.id,
            display_name: user.displayName,
            avatar_url: user.avatarUrl,
            bio: user.bio,
            role: user.role,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        )
        .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
        .single();
      return inserted ? mapProfileRow(inserted as Record<string, unknown>) : fallback;
    } catch {
      return fallback;
    }
  }

  const assetUrlCache = new Map<string, { resolved: string; expiresAt: number }>();

  async function resolveStoredAssetUrl(rawUrl: string): Promise<string> {
    if (!rawUrl || !rawUrl.startsWith('/files/')) return rawUrl;
    const match = /^\/files\/([^/]+)\/([^/?#]+)$/.exec(rawUrl);
    if (!match) return '';
    let folder = '';
    let fileName = '';
    try {
      folder = decodeURIComponent(match[1]);
      fileName = decodeURIComponent(match[2]);
    } catch {
      return '';
    }
    if (!['images', 'resources', 'reels', 'vault'].includes(folder)) return '';
    const safeName = path.basename(fileName);
    if (!safeName || safeName !== fileName || safeName.includes('..')) return '';

    const rootResolved = path.resolve(deps.filesRoot);
    const fullPath = path.resolve(deps.filesRoot, folder, safeName);
    if (!fullPath.startsWith(rootResolved + path.sep)) return '';
    if (fs.existsSync(fullPath)) return rawUrl;

    const cacheKey = `${folder}/${safeName}`;
    const cached = assetUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.resolved;
    }

    let resolved = '';
    const storageClient = deps.getSupabaseAdminClient() || deps.getSupabasePublicClient();
    if (storageClient) {
      try {
        const { data } = storageClient.storage
          .from(deps.supabaseBucket)
          .getPublicUrl(cacheKey);
        const publicUrl = data?.publicUrl || '';
        if (publicUrl) {
          const headRes = await fetch(publicUrl, { method: 'HEAD' });
          if (headRes.ok) {
            resolved = publicUrl;
          }
        }
      } catch {
        resolved = '';
      }
    }

    assetUrlCache.set(cacheKey, { resolved, expiresAt: Date.now() + 60_000 });
    return resolved;
  }

  async function fetchProfilesMap(
    client: SupabaseClient,
    userIds: string[]
  ): Promise<Map<string, ProfileRecord>> {
    const unique = Array.from(new Set(userIds.filter(Boolean)));
    const map = new Map<string, ProfileRecord>();
    if (unique.length === 0) return map;
    try {
      const { data, error } = await client
        .from('profiles')
        .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
        .in('id', unique);
      if (!error && Array.isArray(data)) {
        await Promise.all(
          data.map(async (row) => {
            const p = mapProfileRow(row as Record<string, unknown>);
            p.avatarUrl = await resolveStoredAssetUrl(p.avatarUrl);
            map.set(p.id, p);
          })
        );
      }
    } catch {
      // ignore if table not ready
    }
    return map;
  }

  async function storeUploadedAsset(
    folder: 'images' | 'vault',
    fileName: string,
    buffer: Buffer,
    mimeType: string,
    userToken?: string
  ): Promise<{ url: string; storageBackend: 'supabase' }> {
    const admin = deps.getSupabaseAdminClient();
    const storageClient = admin || (userToken ? createUserScopedClient(userToken) : null);

    if (!storageClient) {
      throw new Error('Supabase Storage is not available. Please sign in and retry.');
    }

    const storagePath = `${folder}/${fileName}`;
    const { error } = await storageClient.storage
      .from(deps.supabaseBucket)
      .upload(storagePath, buffer, { contentType: mimeType, upsert: true });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    const { data } = storageClient.storage.from(deps.supabaseBucket).getPublicUrl(storagePath);
    if (!data?.publicUrl) {
      throw new Error('File uploaded to Supabase Storage, but public URL could not be generated.');
    }
    return { url: data.publicUrl, storageBackend: 'supabase' };
  }

  async function selectChatGroups(client: SupabaseClient, groupId?: string) {
    const fullCols =
      'id, name, slug, description, avatar_url, kind, visibility, invite_code, pinned_message_id, created_by, created_at, updated_at';
    const baseCols =
      'id, name, slug, description, avatar_url, kind, visibility, invite_code, created_by, created_at, updated_at';
    let q = client.from('chat_groups').select(fullCols);
    if (groupId) q = q.eq('id', groupId);
    else q = q.order('updated_at', { ascending: false }).limit(100);
    let res = await q;
    if (res.error && String(res.error.message || '').includes('pinned_message_id')) {
      let fallback = client.from('chat_groups').select(baseCols);
      if (groupId) fallback = fallback.eq('id', groupId);
      else fallback = fallback.order('updated_at', { ascending: false }).limit(100);
      res = (await fallback) as typeof res;
    }
    return res;
  }

  async function canAccessRoom(
    client: SupabaseClient,
    roomId: string,
    user: VerifiedUser | null
  ): Promise<{ allowed: boolean; group: Record<string, unknown> | null; isMember: boolean }> {
    const { data, error } = await selectChatGroups(client, roomId);
    const group = Array.isArray(data) ? data[0] : data;

    if (error || !group) {
      return { allowed: false, group: null, isMember: false };
    }

    const row = group as Record<string, unknown>;
    const isPublicGroup = row.kind === 'group' && row.visibility === 'public';

    let isMember = false;
    if (user) {
      const { data: mem } = await client
        .from('chat_group_members')
        .select('id')
        .eq('group_id', roomId)
        .eq('user_id', user.id)
        .maybeSingle();
      isMember = Boolean(mem);
    }

    if (isPublicGroup || isMember || user?.isAdmin || (user && row.created_by === user.id)) {
      return { allowed: true, group: row, isMember };
    }

    return { allowed: false, group: row, isMember: false };
  }

  // ---- WebSocket Server (/ws/chat) ----
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/chat' });
  const clients = new Set<ChatSocketState>();

  function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function getRoomPresenceUsers(roomId: string): Array<Omit<ProfileRecord, 'createdAt' | 'updatedAt'>> {
    const byUserId = new Map<string, Omit<ProfileRecord, 'createdAt' | 'updatedAt'>>();
    for (const c of clients) {
      if (c.user && c.rooms.has(roomId) && !byUserId.has(c.user.id)) {
        byUserId.set(c.user.id, {
          id: c.user.id,
          displayName: c.user.displayName,
          avatarUrl: c.user.avatarUrl,
          bio: c.user.bio,
          role: c.user.role,
        });
      }
    }
    return Array.from(byUserId.values());
  }

  function broadcastToRoom(roomId: string, payload: Record<string, unknown>, exclude?: WebSocket) {
    const raw = JSON.stringify(payload);
    for (const c of clients) {
      if (c.socket === exclude) continue;
      if (c.rooms.has(roomId) && c.socket.readyState === WebSocket.OPEN) {
        c.socket.send(raw);
      }
    }
  }

  function broadcastGlobal(payload: Record<string, unknown>) {
    const raw = JSON.stringify(payload);
    for (const c of clients) {
      if (c.socket.readyState === WebSocket.OPEN) {
        c.socket.send(raw);
      }
    }
  }

  function broadcastActivity(
    roomId: string,
    isPublicGroup: boolean,
    memberIds: Set<string>,
    payload: Record<string, unknown>
  ) {
    const raw = JSON.stringify(payload);
    for (const c of clients) {
      if (c.socket.readyState !== WebSocket.OPEN) continue;
      if (isPublicGroup || (c.user && (memberIds.has(c.user.id) || c.user.isAdmin))) {
        c.socket.send(raw);
      }
    }
  }

  function userStillInRoom(roomId: string, userId: string, excludeState: ChatSocketState): boolean {
    for (const c of clients) {
      if (c === excludeState) continue;
      if (c.user?.id === userId && c.rooms.has(roomId)) return true;
    }
    return false;
  }

  function broadcastMuteEvent(
    type: 'user:muted' | 'user:unmuted',
    payload: { mute?: ChatMuteRecord; userId: string; groupId: string | null }
  ) {
    for (const c of clients) {
      if (c.socket.readyState !== WebSocket.OPEN || !c.user) continue;
      if (type === 'user:unmuted') {
        c.socket.send(
          JSON.stringify({
            type,
            userId: payload.userId,
            groupId: payload.groupId,
          })
        );
        continue;
      }
      const isPrivileged = c.user.isAdmin || c.user.id === payload.userId;
      const muteToSend =
        isPrivileged || !payload.mute
          ? payload.mute
          : { ...payload.mute, reason: '' };
      c.socket.send(JSON.stringify({ type, mute: muteToSend }));
    }
  }

  // ---- Chat Mute Persistence (100% Supabase Cloud, zero local disk) ----
  let muteCache: { records: ChatMuteRecord[]; loadedAt: number } | null = null;

  function isMuteActive(m: ChatMuteRecord, nowMs = Date.now()): boolean {
    if (!m.mutedUntil) return true;
    const exp = Date.parse(m.mutedUntil);
    return Number.isFinite(exp) && exp > nowMs;
  }

  function normalizeMuteRecord(raw: Record<string, unknown>): ChatMuteRecord | null {
    const userId = String(raw.userId || raw.user_id || '').trim();
    if (!userId) return null;
    const groupRaw = raw.groupId ?? raw.group_id;
    const groupId = typeof groupRaw === 'string' && groupRaw.trim() ? groupRaw.trim() : null;
    const mutedUntilRaw = raw.mutedUntil ?? raw.muted_until;
    const mutedUntil =
      typeof mutedUntilRaw === 'string' && mutedUntilRaw.trim() ? mutedUntilRaw.trim() : null;
    return {
      id: String(raw.id || `mute_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`),
      userId,
      groupId,
      reason: String(raw.reason || '').trim().slice(0, 300),
      mutedBy: String(raw.mutedBy || raw.muted_by || 'admin').trim(),
      mutedUntil,
      createdAt: String(raw.createdAt || raw.created_at || new Date().toISOString()),
    };
  }

  async function loadActiveMutes(forceRefresh = false): Promise<ChatMuteRecord[]> {
    const now = Date.now();
    if (!forceRefresh && muteCache && now - muteCache.loadedAt < 10_000) {
      return muteCache.records.filter((m) => isMuteActive(m, now));
    }

    const adminClient = deps.getSupabaseAdminClient();
    const collected = new Map<string, ChatMuteRecord>();

    if (adminClient) {
      // Primary: dedicated row in hub_private_state (works without extra SQL migrations)
      try {
        const { data: privRow } = await adminClient
          .from('hub_private_state')
          .select('reports')
          .eq('id', MUTES_STATE_ROW_ID)
          .maybeSingle();
        if (privRow && Array.isArray(privRow.reports)) {
          for (const item of privRow.reports) {
            const norm = normalizeMuteRecord((item || {}) as Record<string, unknown>);
            if (norm && isMuteActive(norm, now)) {
              collected.set(`${norm.userId}::${norm.groupId || 'global'}`, norm);
            }
          }
        }
      } catch {
        // ignore transient read issue
      }

      // Optional mirror: public.chat_mutes table when migration has been applied
      try {
        const { data: rows, error } = await adminClient
          .from('chat_mutes')
          .select('id, user_id, group_id, reason, muted_by, muted_until, created_at');
        if (!error && Array.isArray(rows)) {
          for (const row of rows) {
            const norm = normalizeMuteRecord(row as Record<string, unknown>);
            if (norm && isMuteActive(norm, now)) {
              collected.set(`${norm.userId}::${norm.groupId || 'global'}`, norm);
            }
          }
        }
      } catch {
        // chat_mutes table optional
      }
    } else if (muteCache) {
      return muteCache.records.filter((m) => isMuteActive(m, now));
    }

    const active = Array.from(collected.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    muteCache = { records: active, loadedAt: now };
    return active;
  }

  async function persistMutes(nextRecords: ChatMuteRecord[]): Promise<{ ok: boolean; error?: string }> {
    const clean = nextRecords.filter((m) => isMuteActive(m));
    muteCache = { records: clean, loadedAt: Date.now() };
    const adminClient = deps.getSupabaseAdminClient();
    if (!adminClient) {
      return { ok: false, error: 'Supabase secret key is not configured on the server.' };
    }
    const { error } = await adminClient.from('hub_private_state').upsert(
      {
        id: MUTES_STATE_ROW_ID,
        feedback: [],
        reports: clean,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  async function getActiveMuteForUser(
    userId: string,
    roomId: string | null
  ): Promise<ChatMuteRecord | null> {
    const active = await loadActiveMutes(false);
    // Prefer global mute, then room-specific mute
    const globalMute = active.find((m) => m.userId === userId && !m.groupId);
    if (globalMute) return globalMute;
    if (roomId) {
      return active.find((m) => m.userId === userId && m.groupId === roomId) || null;
    }
    return null;
  }

  function formatMuteMessage(mute: ChatMuteRecord): string {
    const scope = mute.groupId ? 'in this room' : 'across chat';
    const untilText = mute.mutedUntil
      ? ` until ${new Date(mute.mutedUntil).toLocaleString()}`
      : ' indefinitely';
    const reasonText = mute.reason ? ` Reason: ${mute.reason}` : '';
    return `You are muted ${scope}${untilText}.${reasonText}`;
  }

  async function resolveAdminActor(
    req: Request
  ): Promise<{ isAdmin: boolean; userId: string; email: string; token: string }> {
    const token = extractToken(req);
    const verified = token ? await verifyUserFromToken(token) : null;
    if (verified?.isAdmin) {
      return { isAdmin: true, userId: verified.id, email: verified.email, token };
    }
    if (deps.isAdminPasscodeRequest) {
      const viaPasscode = await deps.isAdminPasscodeRequest(req);
      if (viaPasscode) {
        return { isAdmin: true, userId: verified?.id || 'passcode_admin', email: verified?.email || 'admin', token };
      }
    }
    return { isAdmin: false, userId: verified?.id || '', email: verified?.email || '', token };
  }

  wss.on('connection', (socket) => {
    const state: ChatSocketState = {
      socket,
      user: null,
      rooms: new Set(),
      msgTimestamps: [],
    };
    clients.add(state);

    sendJson(socket, { type: 'connected' });

    socket.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'ping') {
        sendJson(socket, { type: 'pong' });
        return;
      }

      if (type === 'auth') {
        const token = String(msg.token || '').trim();
        if (!token) {
          state.user = null;
          sendJson(socket, { type: 'auth:cleared' });
          return;
        }
        const verified = await verifyUserFromToken(token);
        if (!verified) {
          sendJson(socket, { type: 'auth:error', message: 'Invalid or expired session.' });
          return;
        }
        state.user = verified;
        const prof = await ensureOwnProfileRow(verified);
        state.user.displayName = prof.displayName;
        state.user.avatarUrl = prof.avatarUrl;
        state.user.bio = prof.bio;
        const activeMutes = (await loadActiveMutes(false)).filter(
          (m) => m.userId === state.user!.id
        );
        sendJson(socket, {
          type: 'auth:ok',
          user: {
            id: state.user.id,
            displayName: state.user.displayName,
            avatarUrl: state.user.avatarUrl,
            bio: state.user.bio,
            role: state.user.role,
          },
          activeMutes,
        });
        return;
      }

      if (type === 'profile:updated') {
        if (!state.user) return;
        const refreshed = await verifyUserFromToken(state.user.token);
        if (refreshed) {
          state.user = refreshed;
          for (const roomId of state.rooms) {
            broadcastToRoom(roomId, {
              type: 'presence:sync',
              roomId,
              users: getRoomPresenceUsers(roomId),
            });
          }
        }
        return;
      }

      if (type === 'room:join') {
        const roomId = String(msg.roomId || '').trim();
        if (!roomId) return;
        const client = getReadClient(state.user?.token || null);
        if (!client) {
          sendJson(socket, { type: 'error', message: 'Database unavailable.' });
          return;
        }
        try {
          const access = await canAccessRoom(client, roomId, state.user);
          if (!access.allowed) {
            sendJson(socket, { type: 'room:denied', roomId, message: 'Join this group to view messages.' });
            return;
          }
          const alreadyInRoom = state.user ? userStillInRoom(roomId, state.user.id, state) : false;
          state.rooms.add(roomId);
          sendJson(socket, {
            type: 'presence:sync',
            roomId,
            users: getRoomPresenceUsers(roomId),
          });
          if (state.user && !alreadyInRoom) {
            broadcastToRoom(
              roomId,
              {
                type: 'presence:join',
                roomId,
                user: {
                  id: state.user.id,
                  displayName: state.user.displayName,
                  avatarUrl: state.user.avatarUrl,
                  bio: state.user.bio,
                  role: state.user.role,
                },
              },
              socket
            );
          }
        } catch {
          sendJson(socket, { type: 'error', message: 'Unable to join room.' });
        }
        return;
      }

      if (type === 'room:leave') {
        const roomId = String(msg.roomId || '').trim();
        if (!roomId) return;
        state.rooms.delete(roomId);
        if (state.user && !userStillInRoom(roomId, state.user.id, state)) {
          broadcastToRoom(roomId, {
            type: 'presence:leave',
            roomId,
            userId: state.user.id,
          });
        }
        return;
      }

      if (type === 'typing') {
        if (!state.user) return;
        const roomId = String(msg.roomId || '').trim();
        if (!roomId || !state.rooms.has(roomId)) return;
        broadcastToRoom(
          roomId,
          {
            type: 'typing',
            roomId,
            userId: state.user.id,
            displayName: state.user.displayName,
            isTyping: Boolean(msg.isTyping),
          },
          socket
        );
        return;
      }

      if (type === 'message:send') {
        if (!state.user) {
          sendJson(socket, { type: 'error', message: 'Please sign in to send messages.' });
          return;
        }
        const nowMs = Date.now();
        state.msgTimestamps = state.msgTimestamps.filter((t) => nowMs - t < 10_000);
        if (state.msgTimestamps.length >= 15) {
          sendJson(socket, { type: 'error', message: 'Sending too fast. Please wait a moment.' });
          return;
        }
        state.msgTimestamps.push(nowMs);

        const roomId = String(msg.roomId || '').trim();
        const body = String(msg.body || '').trim().slice(0, 2000);
        const attachmentUrl = sanitizeSafeUrl(msg.attachmentUrl);
        const attachmentName = String(msg.attachmentName || '').trim().slice(0, 120);
        const replyToId = msg.replyToId ? String(msg.replyToId).trim() : null;
        const clientTempId = msg.clientTempId ? String(msg.clientTempId) : undefined;

        if (!roomId || (!body && !attachmentUrl)) {
          sendJson(socket, { type: 'error', message: 'Message cannot be empty.' });
          return;
        }

        const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(state.user.token);
        if (!writeClient) {
          sendJson(socket, { type: 'error', message: 'Database unavailable.' });
          return;
        }

        const access = await canAccessRoom(writeClient, roomId, state.user);
        if (!access.allowed || !access.group) {
          sendJson(socket, { type: 'error', message: 'You do not have access to this room.' });
          return;
        }

        if (!state.user.isAdmin) {
          const activeMute = await getActiveMuteForUser(state.user.id, roomId);
          if (activeMute) {
            sendJson(socket, {
              type: 'error',
              code: 'MUTED',
              message: formatMuteMessage(activeMute),
              mute: activeMute,
            });
            return;
          }
        }

        const { data: inserted, error: insErr } = await writeClient
          .from('chat_messages')
          .insert({
            group_id: roomId,
            user_id: state.user.id,
            body,
            attachment_url: attachmentUrl,
            attachment_name: attachmentName,
            reply_to_id: replyToId,
          })
          .select('id, group_id, user_id, body, attachment_url, attachment_name, reply_to_id, created_at, edited_at')
          .single();

        if (insErr || !inserted) {
          sendJson(socket, {
            type: 'error',
            message: isMissingSchemaError(insErr)
              ? 'Chat tables are not created yet. Run the chat SQL migration in Supabase.'
              : insErr?.message || 'Unable to send message.',
          });
          return;
        }

        try {
          await writeClient
            .from('chat_groups')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', roomId);
        } catch {
          // ignore if non-owner cannot update group timestamp under RLS
        }

        const messagePayload = {
          id: String(inserted.id),
          groupId: String(inserted.group_id),
          userId: String(inserted.user_id),
          body: String(inserted.body || ''),
          attachmentUrl: sanitizeSafeUrl(inserted.attachment_url),
          attachmentName: String(inserted.attachment_name || ''),
          replyToId: inserted.reply_to_id ? String(inserted.reply_to_id) : null,
          createdAt: String(inserted.created_at),
          editedAt: inserted.edited_at ? String(inserted.edited_at) : null,
          reactions: [] as ReactionSummary[],
          author: {
            id: state.user.id,
            displayName: state.user.displayName,
            avatarUrl: state.user.avatarUrl,
            bio: state.user.bio,
            role: state.user.role,
            createdAt: state.user.createdAt,
          },
        };

        broadcastToRoom(roomId, {
          type: 'message:created',
          roomId,
          message: messagePayload,
          clientTempId,
        });

        const isPublicGroup = access.group.kind === 'group' && access.group.visibility === 'public';
        const memberIds = new Set<string>();
        if (!isPublicGroup) {
          const { data: memRows } = await writeClient
            .from('chat_group_members')
            .select('user_id')
            .eq('group_id', roomId);
          for (const mr of memRows || []) memberIds.add(String(mr.user_id));
        }
        broadcastActivity(roomId, isPublicGroup, memberIds, {
          type: 'room:activity',
          roomId,
          roomName: String(access.group.name || 'Chat'),
          messageId: messagePayload.id,
          authorId: state.user.id,
          authorName: state.user.displayName,
          preview: body ? body.slice(0, 80) : attachmentName || 'Sent an attachment',
          createdAt: messagePayload.createdAt,
        });
        return;
      }

      if (type === 'message:edit') {
        if (!state.user) {
          sendJson(socket, { type: 'error', message: 'Sign in required.' });
          return;
        }
        const roomId = String(msg.roomId || '').trim();
        const messageId = String(msg.messageId || '').trim();
        const body = String(msg.body || '').trim().slice(0, 2000);
        if (!roomId || !messageId || !body) return;

        if (!state.user.isAdmin) {
          const activeMute = await getActiveMuteForUser(state.user.id, roomId);
          if (activeMute) {
            sendJson(socket, {
              type: 'error',
              code: 'MUTED',
              message: formatMuteMessage(activeMute),
              mute: activeMute,
            });
            return;
          }
        }

        const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(state.user.token);
        if (!writeClient) return;

        const editedAt = new Date().toISOString();
        let upd = writeClient
          .from('chat_messages')
          .update({ body, edited_at: editedAt })
          .eq('id', messageId)
          .eq('group_id', roomId);
        if (!state.user.isAdmin) {
          upd = upd.eq('user_id', state.user.id);
        }
        const { error: updErr } = await upd;
        if (updErr) {
          sendJson(socket, { type: 'error', message: updErr.message });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'message:edited',
          roomId,
          messageId,
          body,
          editedAt,
        });
        return;
      }

      if (type === 'reaction:toggle') {
        if (!state.user) {
          sendJson(socket, { type: 'error', message: 'Sign in to react to messages.' });
          return;
        }
        const roomId = String(msg.roomId || '').trim();
        const messageId = String(msg.messageId || '').trim();
        const emoji = String(msg.emoji || '').trim();
        if (!roomId || !messageId || !ALLOWED_EMOJIS.has(emoji)) return;

        if (!state.user.isAdmin) {
          const activeMute = await getActiveMuteForUser(state.user.id, roomId);
          if (activeMute) {
            sendJson(socket, {
              type: 'error',
              code: 'MUTED',
              message: formatMuteMessage(activeMute),
              mute: activeMute,
            });
            return;
          }
        }

        const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(state.user.token);
        if (!writeClient) return;

        const { data: existing, error: selErr } = await writeClient
          .from('chat_message_reactions')
          .select('id')
          .eq('message_id', messageId)
          .eq('user_id', state.user.id)
          .eq('emoji', emoji)
          .maybeSingle();

        if (selErr && isMissingSchemaError(selErr)) {
          sendJson(socket, {
            type: 'error',
            message: 'Run migration 20261218000006_chat_upgrades_and_scans.sql to enable reactions.',
          });
          return;
        }

        if (existing) {
          await writeClient.from('chat_message_reactions').delete().eq('id', existing.id);
        } else {
          await writeClient.from('chat_message_reactions').insert({
            message_id: messageId,
            user_id: state.user.id,
            emoji,
          });
        }

        const { data: allRows } = await writeClient
          .from('chat_message_reactions')
          .select('message_id, user_id, emoji')
          .eq('message_id', messageId);

        const aggregated = aggregateReactions(
          (allRows || []) as Array<{ message_id: string; user_id: string; emoji: string }>
        );
        broadcastToRoom(roomId, {
          type: 'reaction:updated',
          roomId,
          messageId,
          reactions: aggregated.get(messageId) || [],
        });
        return;
      }

      if (type === 'message:pin') {
        if (!state.user) return;
        const roomId = String(msg.roomId || '').trim();
        const messageId = msg.messageId ? String(msg.messageId).trim() : null;
        if (!roomId) return;

        const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(state.user.token);
        if (!writeClient) return;

        const access = await canAccessRoom(writeClient, roomId, state.user);
        if (!access.group) return;
        const isOwner = access.group.created_by === state.user.id;
        if (!state.user.isAdmin && !isOwner) {
          sendJson(socket, { type: 'error', message: 'Only the group owner or admin can pin messages.' });
          return;
        }

        const { error: pinErr } = await writeClient
          .from('chat_groups')
          .update({ pinned_message_id: messageId })
          .eq('id', roomId);

        if (pinErr) {
          sendJson(socket, {
            type: 'error',
            message: isMissingSchemaError(pinErr)
              ? 'Run migration 20261218000006_chat_upgrades_and_scans.sql to enable pinned messages.'
              : pinErr.message,
          });
          return;
        }

        broadcastToRoom(roomId, {
          type: 'room:pinned',
          roomId,
          pinnedMessageId: messageId,
        });
        return;
      }

      if (type === 'message:delete') {
        if (!state.user) {
          sendJson(socket, { type: 'error', message: 'Sign in required.' });
          return;
        }
        const roomId = String(msg.roomId || '').trim();
        const messageId = String(msg.messageId || '').trim();
        if (!roomId || !messageId) return;

        const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(state.user.token);
        if (!writeClient) return;

        let delQuery = writeClient.from('chat_messages').delete().eq('id', messageId).eq('group_id', roomId);
        if (!state.user.isAdmin) {
          delQuery = delQuery.eq('user_id', state.user.id);
        }
        const { error: delErr } = await delQuery;
        if (delErr) {
          sendJson(socket, { type: 'error', message: delErr.message });
          return;
        }
        broadcastToRoom(roomId, {
          type: 'message:deleted',
          roomId,
          messageId,
        });
      }
    });

    socket.on('close', () => {
      clients.delete(state);
      if (state.user) {
        for (const roomId of state.rooms) {
          if (!userStillInRoom(roomId, state.user.id, state)) {
            broadcastToRoom(roomId, {
              type: 'presence:leave',
              roomId,
              userId: state.user.id,
            });
          }
        }
      }
    });
  });

  // ---- REST Endpoints ----

  app.get('/api/profiles', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const client = getReadClient(token || null);
      if (!client) return res.json({ ok: true, profiles: [], schemaMissing: false });
      const { data, error } = await client
        .from('profiles')
        .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) {
        if (isMissingSchemaError(error)) {
          return res.json({ ok: true, profiles: [], schemaMissing: true });
        }
        return res.status(500).json({ ok: false, message: error.message });
      }
      const profiles = await Promise.all(
        (data || []).map(async (row) => {
          const mapped = mapProfileRow(row as Record<string, unknown>);
          mapped.avatarUrl = await resolveStoredAssetUrl(mapped.avatarUrl);
          return mapped;
        })
      );
      return res.json({ ok: true, profiles, schemaMissing: false });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Error loading profiles.' });
    }
  });

  app.get('/api/profiles/:id', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const client = getReadClient(token || null);
      if (!client) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });
      const { data, error } = await client
        .from('profiles')
        .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
        .eq('id', req.params.id)
        .maybeSingle();
      if (error) {
        if (isMissingSchemaError(error)) {
          return res.json({ ok: true, profile: null, schemaMissing: true });
        }
        return res.status(500).json({ ok: false, message: error.message });
      }
      let profile: ProfileRecord | null = null;
      if (data) {
        profile = mapProfileRow(data as Record<string, unknown>);
        profile.avatarUrl = await resolveStoredAssetUrl(profile.avatarUrl);
      }
      return res.json({ ok: true, profile });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Error loading profile.' });
    }
  });

  const handleSaveMyProfile = async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Please sign in first.' });

      const displayName = String(req.body?.displayName ?? user.displayName).trim().slice(0, 40);
      const bio = String(req.body?.bio ?? user.bio).trim().slice(0, 300);
      const rawAvatar = String(req.body?.avatarUrl ?? user.avatarUrl).trim();
      const avatarUrl = sanitizeSafeUrl(rawAvatar);

      if (!displayName) {
        return res.status(400).json({ ok: false, message: 'Display name cannot be empty.' });
      }
      if (rawAvatar && !avatarUrl) {
        return res.status(400).json({ ok: false, message: 'Avatar URL must start with http://, https://, or /files/.' });
      }

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      let schemaMissing = false;
      let savedProfile: ProfileRecord = {
        id: user.id,
        displayName,
        avatarUrl,
        bio,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: new Date().toISOString(),
      };

      if (writeClient) {
        const { data, error } = await writeClient
          .from('profiles')
          .upsert(
            {
              id: user.id,
              display_name: displayName,
              avatar_url: avatarUrl,
              bio,
              role: user.role,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' }
          )
          .select('id, display_name, avatar_url, bio, role, created_at, updated_at')
          .single();
        if (error) {
          if (isMissingSchemaError(error)) {
            schemaMissing = true;
          } else {
            return res.status(400).json({ ok: false, message: error.message });
          }
        } else if (data) {
          savedProfile = mapProfileRow(data as Record<string, unknown>);
        }
      }

      for (const c of clients) {
        if (c.user?.id === user.id) {
          c.user.displayName = savedProfile.displayName;
          c.user.avatarUrl = savedProfile.avatarUrl;
          c.user.bio = savedProfile.bio;
          for (const roomId of c.rooms) {
            broadcastToRoom(roomId, {
              type: 'presence:sync',
              roomId,
              users: getRoomPresenceUsers(roomId),
            });
          }
        }
      }

      return res.json({ ok: true, profile: savedProfile, schemaMissing });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to save profile.' });
    }
  };

  app.put('/api/profiles/me', handleSaveMyProfile);
  app.post('/api/profiles/me', handleSaveMyProfile);

  app.post('/api/chat/avatar', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const dataUrl = String(req.body?.dataUrl || '');
      const parsed = parseDataUrl(dataUrl);
      if (!parsed) return res.status(400).json({ ok: false, message: 'Invalid image payload.' });

      const ext = ALLOWED_IMAGE_MIME_TO_EXT[parsed.mime];
      if (!ext) {
        return res.status(400).json({ ok: false, message: 'Allowed image formats: PNG, JPEG, WEBP, GIF.' });
      }
      if (parsed.buffer.length > MAX_AVATAR_BYTES) {
        return res.status(400).json({ ok: false, message: 'Avatar must be 2 MB or smaller.' });
      }

      const fileName = `avatar_${user.id.slice(0, 8)}_${Date.now()}.${ext}`;
      const saved = await storeUploadedAsset('images', fileName, parsed.buffer, parsed.mime, token);
      return res.json({
        ok: true,
        url: saved.url,
        storageBackend: saved.storageBackend,
      });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Avatar upload failed.' });
    }
  });

  app.post('/api/chat/attachment', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const dataUrl = String(req.body?.dataUrl || '');
      const originalName = sanitizeFileBase(String(req.body?.fileName || 'attachment'));
      const parsed = parseDataUrl(dataUrl);
      if (!parsed) return res.status(400).json({ ok: false, message: 'Invalid file payload.' });

      if (parsed.buffer.length > MAX_ATTACHMENT_BYTES) {
        return res.status(400).json({ ok: false, message: 'Attachment must be 6 MB or smaller.' });
      }

      const ext = path.extname(originalName).replace('.', '').toLowerCase() || ALLOWED_IMAGE_MIME_TO_EXT[parsed.mime] || '';
      if (!ALLOWED_ATTACHMENT_EXTS.has(ext)) {
        return res.status(400).json({
          ok: false,
          message: 'Unsupported attachment type. Allowed: images, PDF, TXT, MD, JSON, CSV, ZIP, JAR, APK.',
        });
      }

      const isImage = Boolean(ALLOWED_IMAGE_MIME_TO_EXT[parsed.mime]);
      const finalName = `chat_${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${originalName}`;
      const saved = await storeUploadedAsset(
        isImage ? 'images' : 'vault',
        finalName,
        parsed.buffer,
        parsed.mime,
        token
      );
      return res.json({
        ok: true,
        url: saved.url,
        name: originalName,
        storageBackend: saved.storageBackend,
      });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Upload failed.' });
    }
  });

  app.get('/api/chat/rooms', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = token ? await verifyUserFromToken(token) : null;
      const client = getReadClient(user?.token || null);
      if (!client) return res.json({ ok: true, rooms: [], schemaMissing: false });

      const { data: groupRows, error: gErr } = await selectChatGroups(client);

      if (gErr) {
        if (isMissingSchemaError(gErr)) {
          return res.json({ ok: true, rooms: [], schemaMissing: true });
        }
        return res.status(500).json({ ok: false, message: gErr.message });
      }

      const rows = (groupRows || []) as Array<Record<string, unknown>>;
      const groupIds = rows.map((r) => String(r.id));

      let memberRows: Array<Record<string, unknown>> = [];
      if (groupIds.length > 0) {
        const { data: mData } = await client
          .from('chat_group_members')
          .select('group_id, user_id, role')
          .in('group_id', groupIds);
        memberRows = (mData || []) as Array<Record<string, unknown>>;
      }

      const memberCountByGroup = new Map<string, number>();
      const myRoleByGroup = new Map<string, 'owner' | 'moderator' | 'member'>();
      const dmPeerUserIds: string[] = [];
      const peerIdByGroup = new Map<string, string>();

      for (const m of memberRows) {
        const gid = String(m.group_id);
        const uid = String(m.user_id);
        memberCountByGroup.set(gid, (memberCountByGroup.get(gid) || 0) + 1);
        if (user && uid === user.id) {
          myRoleByGroup.set(gid, (m.role as 'owner' | 'moderator' | 'member') || 'member');
        }
      }

      if (user) {
        for (const r of rows) {
          if (r.kind !== 'dm') continue;
          const gid = String(r.id);
          const peer = memberRows.find((m) => String(m.group_id) === gid && String(m.user_id) !== user.id);
          if (peer) {
            const pid = String(peer.user_id);
            peerIdByGroup.set(gid, pid);
            dmPeerUserIds.push(pid);
          }
        }
      }

      const profilesMap = await fetchProfilesMap(client, dmPeerUserIds);

      const rooms = await Promise.all(
        rows.map(async (r) => {
          const id = String(r.id);
          const isMember = myRoleByGroup.has(id);
          const canSeeInvite = Boolean(
            user && (user.isAdmin || r.created_by === user.id || myRoleByGroup.get(id) === 'owner')
          );
          const peerId = peerIdByGroup.get(id);
          const dmPeer = peerId ? profilesMap.get(peerId) || null : null;
          const resolvedRoomAvatar =
            r.kind === 'dm' && dmPeer
              ? dmPeer.avatarUrl
              : await resolveStoredAssetUrl(sanitizeSafeUrl(r.avatar_url));
          return {
            id,
            name: r.kind === 'dm' && dmPeer ? dmPeer.displayName : String(r.name || 'Group'),
            slug: String(r.slug || id),
            description: String(r.description || ''),
            avatarUrl: resolvedRoomAvatar,
            kind: r.kind === 'dm' ? 'dm' : 'group',
            visibility: r.visibility === 'private' ? 'private' : 'public',
            inviteCode: canSeeInvite ? (r.invite_code ? String(r.invite_code) : null) : null,
            pinnedMessageId: r.pinned_message_id ? String(r.pinned_message_id) : null,
            createdBy: r.created_by ? String(r.created_by) : null,
            createdAt: String(r.created_at),
            updatedAt: r.updated_at ? String(r.updated_at) : undefined,
            memberCount: memberCountByGroup.get(id) || 0,
            isMember,
            myRole: myRoleByGroup.get(id) || null,
            dmPeer,
            lastMessage: null,
          };
        })
      );

      return res.json({ ok: true, rooms, schemaMissing: false });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to load rooms.' });
    }
  });

  app.post('/api/chat/groups', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required to create a group.' });

      await ensureOwnProfileRow(user);

      const name = String(req.body?.name || '').trim().slice(0, 60);
      const description = String(req.body?.description || '').trim().slice(0, 400);
      const visibility = req.body?.visibility === 'private' ? 'private' : 'public';
      const rawAvatar = String(req.body?.avatarUrl || '').trim();
      const avatarUrl = sanitizeSafeUrl(rawAvatar);

      if (name.length < 2) {
        return res.status(400).json({ ok: false, message: 'Group name must be at least 2 characters.' });
      }
      if (rawAvatar && !avatarUrl) {
        return res.status(400).json({ ok: false, message: 'Group avatar URL must start with http://, https://, or /files/.' });
      }

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const inviteCode = makeInviteCode();
      const { data: created, error } = await writeClient
        .from('chat_groups')
        .insert({
          name,
          slug: makeSlug(name),
          description,
          avatar_url: avatarUrl,
          kind: 'group',
          visibility,
          invite_code: inviteCode,
          created_by: user.id,
        })
        .select('id, name, slug, description, avatar_url, kind, visibility, invite_code, created_by, created_at, updated_at')
        .single();

      if (error || !created) {
        return res.status(400).json({
          ok: false,
          message: isMissingSchemaError(error)
            ? 'Run the chat SQL migration in Supabase first.'
            : error?.message || 'Unable to create group.',
        });
      }

      await writeClient.from('chat_group_members').upsert(
        {
          group_id: created.id,
          user_id: user.id,
          role: 'owner',
        },
        { onConflict: 'group_id,user_id' }
      );

      const roomPayload = {
        id: String(created.id),
        name: String(created.name),
        slug: String(created.slug),
        description: String(created.description || ''),
        avatarUrl: sanitizeSafeUrl(created.avatar_url),
        kind: 'group' as const,
        visibility: created.visibility === 'private' ? ('private' as const) : ('public' as const),
        inviteCode: String(created.invite_code || inviteCode),
        pinnedMessageId: null,
        createdBy: String(created.created_by),
        createdAt: String(created.created_at),
        updatedAt: created.updated_at ? String(created.updated_at) : undefined,
        memberCount: 1,
        isMember: true,
        myRole: 'owner' as const,
        dmPeer: null,
        lastMessage: null,
      };

      if (visibility === 'public') {
        broadcastGlobal({ type: 'room:created', room: { ...roomPayload, inviteCode: null, isMember: false, myRole: null } });
      }

      return res.json({ ok: true, room: roomPayload });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to create group.' });
    }
  });

  app.patch('/api/chat/groups/:id', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const access = await canAccessRoom(writeClient, req.params.id, user);
      if (!access.group) return res.status(404).json({ ok: false, message: 'Group not found.' });
      const isOwner = access.group.created_by === user.id;
      if (!user.isAdmin && !isOwner) {
        return res.status(403).json({ ok: false, message: 'Only the group owner or admin can edit settings.' });
      }

      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof req.body?.name === 'string') {
        const cleanName = req.body.name.trim().slice(0, 60);
        if (cleanName.length < 2) return res.status(400).json({ ok: false, message: 'Group name must be at least 2 characters.' });
        patch.name = cleanName;
      }
      if (typeof req.body?.description === 'string') {
        patch.description = req.body.description.trim().slice(0, 400);
      }
      if (typeof req.body?.avatarUrl === 'string') {
        const raw = req.body.avatarUrl.trim();
        const safe = sanitizeSafeUrl(raw);
        if (raw && !safe) return res.status(400).json({ ok: false, message: 'Avatar URL must start with http://, https://, or /files/.' });
        patch.avatar_url = safe;
      }
      if (req.body?.visibility === 'public' || req.body?.visibility === 'private') {
        patch.visibility = req.body.visibility;
      }
      if (req.body?.regenerateInviteCode === true) {
        patch.invite_code = makeInviteCode();
      }

      const { data: updated, error } = await writeClient
        .from('chat_groups')
        .update(patch)
        .eq('id', req.params.id)
        .select('id, name, description, avatar_url, visibility, invite_code')
        .single();

      if (error || !updated) {
        return res.status(400).json({ ok: false, message: error?.message || 'Unable to update group.' });
      }

      broadcastToRoom(req.params.id, {
        type: 'room:updated',
        roomId: req.params.id,
        patch: {
          name: String(updated.name),
          description: String(updated.description || ''),
          avatarUrl: sanitizeSafeUrl(updated.avatar_url),
          visibility: updated.visibility === 'private' ? 'private' : 'public',
        },
      });

      return res.json({
        ok: true,
        room: {
          id: String(updated.id),
          name: String(updated.name),
          description: String(updated.description || ''),
          avatarUrl: sanitizeSafeUrl(updated.avatar_url),
          visibility: updated.visibility === 'private' ? 'private' : 'public',
          inviteCode: updated.invite_code ? String(updated.invite_code) : null,
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to update group.' });
    }
  });

  app.post('/api/chat/groups/join-by-code', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const inviteCode = String(req.body?.inviteCode || '').trim().toUpperCase();
      if (!inviteCode) {
        return res.status(400).json({ ok: false, message: 'Enter an invite code.' });
      }

      const adminClient = deps.getSupabaseAdminClient();
      const writeClient = adminClient || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const { data: group, error: gErr } = await writeClient
        .from('chat_groups')
        .select('id, name, visibility, kind')
        .eq('invite_code', inviteCode)
        .eq('kind', 'group')
        .maybeSingle();

      if (gErr || !group) {
        return res.status(404).json({
          ok: false,
          message: adminClient
            ? 'No group found with that invite code.'
            : 'Invite lookup for private groups requires SUPABASE_SECRET_KEY on the server.',
        });
      }

      await writeClient.from('chat_group_members').upsert(
        {
          group_id: group.id,
          user_id: user.id,
          role: 'member',
        },
        { onConflict: 'group_id,user_id' }
      );

      return res.json({ ok: true, groupId: String(group.id), name: String(group.name) });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to join group.' });
    }
  });

  app.post('/api/chat/groups/:id/join', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      await ensureOwnProfileRow(user);

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const { data: group } = await writeClient
        .from('chat_groups')
        .select('id, kind, visibility, invite_code')
        .eq('id', req.params.id)
        .maybeSingle();

      if (!group) return res.status(404).json({ ok: false, message: 'Group not found.' });
      if (group.kind === 'dm') return res.status(400).json({ ok: false, message: 'Cannot join a DM directly.' });
      if (group.visibility === 'private') {
        const provided = String(req.body?.inviteCode || '').trim().toUpperCase();
        if (!provided || provided !== String(group.invite_code || '').toUpperCase()) {
          return res.status(403).json({ ok: false, message: 'Valid invite code required.' });
        }
      }

      const { error } = await writeClient.from('chat_group_members').upsert(
        {
          group_id: group.id,
          user_id: user.id,
          role: 'member',
        },
        { onConflict: 'group_id,user_id' }
      );
      if (error) return res.status(400).json({ ok: false, message: error.message });

      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to join group.' });
    }
  });

  app.post('/api/chat/groups/:id/leave', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const { error } = await writeClient
        .from('chat_group_members')
        .delete()
        .eq('group_id', req.params.id)
        .eq('user_id', user.id);

      if (error) return res.status(400).json({ ok: false, message: error.message });
      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to leave group.' });
    }
  });

  app.delete('/api/chat/groups/:id/members/:userId', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const groupId = req.params.id;
      const targetUserId = req.params.userId;

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const access = await canAccessRoom(writeClient, groupId, user);
      if (!access.group) return res.status(404).json({ ok: false, message: 'Group not found.' });
      const isOwner = access.group.created_by === user.id;
      if (!user.isAdmin && !isOwner) {
        return res.status(403).json({ ok: false, message: 'Only the group owner or admin can remove members.' });
      }
      if (targetUserId === access.group.created_by) {
        return res.status(400).json({ ok: false, message: 'Cannot remove the group owner.' });
      }

      const { error } = await writeClient
        .from('chat_group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', targetUserId);

      if (error) return res.status(400).json({ ok: false, message: error.message });

      // Remove kicked user's sockets from room and notify
      for (const c of clients) {
        if (c.user?.id === targetUserId && c.rooms.has(groupId)) {
          c.rooms.delete(groupId);
          sendJson(c.socket, { type: 'member:kicked', roomId: groupId, userId: targetUserId });
        }
      }
      broadcastToRoom(groupId, { type: 'presence:leave', roomId: groupId, userId: targetUserId });

      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to remove member.' });
    }
  });

  app.delete('/api/chat/groups/:id', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required.' });

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const { data: group } = await writeClient
        .from('chat_groups')
        .select('id, created_by, slug')
        .eq('id', req.params.id)
        .maybeSingle();

      if (!group) return res.status(404).json({ ok: false, message: 'Group not found.' });
      if (group.slug === 'general' && !user.isAdmin) {
        return res.status(403).json({ ok: false, message: 'The General group cannot be deleted.' });
      }
      if (!user.isAdmin && group.created_by !== user.id) {
        return res.status(403).json({ ok: false, message: 'Only the group owner or admin can delete it.' });
      }

      const { error } = await writeClient.from('chat_groups').delete().eq('id', req.params.id);
      if (error) return res.status(400).json({ ok: false, message: error.message });

      broadcastGlobal({ type: 'room:deleted', roomId: req.params.id });
      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to delete group.' });
    }
  });

  app.get('/api/chat/groups/:id/members', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = token ? await verifyUserFromToken(token) : null;
      const client = getReadClient(user?.token || null);
      if (!client) return res.json({ ok: true, members: [] });

      const access = await canAccessRoom(client, req.params.id, user);
      if (!access.allowed) return res.status(403).json({ ok: false, message: 'Access denied.' });

      const { data, error } = await client
        .from('chat_group_members')
        .select('group_id, user_id, role, joined_at')
        .eq('group_id', req.params.id)
        .order('joined_at', { ascending: true })
        .limit(200);

      if (error) return res.status(400).json({ ok: false, message: error.message });
      const rows = (data || []) as Array<Record<string, unknown>>;
      const profilesMap = await fetchProfilesMap(
        client,
        rows.map((r) => String(r.user_id))
      );

      const members = rows.map((r) => {
        const uid = String(r.user_id);
        return {
          groupId: String(r.group_id),
          userId: uid,
          role: (r.role as 'owner' | 'moderator' | 'member') || 'member',
          joinedAt: String(r.joined_at),
          profile: profilesMap.get(uid) || {
            id: uid,
            displayName: 'Member',
            avatarUrl: '',
            bio: '',
            role: 'member',
            createdAt: String(r.joined_at),
          },
        };
      });

      return res.json({ ok: true, members });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to load members.' });
    }
  });

  app.get('/api/chat/rooms/:id/messages', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = token ? await verifyUserFromToken(token) : null;
      const client = getReadClient(user?.token || null);
      if (!client) return res.json({ ok: true, messages: [] });

      const access = await canAccessRoom(client, req.params.id, user);
      if (!access.allowed) return res.status(403).json({ ok: false, message: 'Join this group to view messages.' });

      const limit = Math.min(100, Math.max(10, Number(req.query.limit) || 60));
      const searchQuery = String(req.query.q || '').trim().slice(0, 80);

      let query = client
        .from('chat_messages')
        .select('id, group_id, user_id, body, attachment_url, attachment_name, reply_to_id, created_at, edited_at')
        .eq('group_id', req.params.id)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (searchQuery) {
        query = query.ilike('body', `%${searchQuery.replace(/[%_]/g, '')}%`);
      }

      const { data, error } = await query;

      if (error) {
        if (isMissingSchemaError(error)) return res.json({ ok: true, messages: [], schemaMissing: true });
        return res.status(400).json({ ok: false, message: error.message });
      }

      const rows = ((data || []) as Array<Record<string, unknown>>).reverse();
      const messageIds = rows.map((r) => String(r.id));
      const profilesMap = await fetchProfilesMap(
        client,
        rows.map((r) => String(r.user_id))
      );

      let reactionMap = new Map<string, ReactionSummary[]>();
      if (messageIds.length > 0) {
        try {
          const { data: rRows, error: rErr } = await client
            .from('chat_message_reactions')
            .select('message_id, user_id, emoji')
            .in('message_id', messageIds);
          if (!rErr && Array.isArray(rRows)) {
            reactionMap = aggregateReactions(
              rRows as Array<{ message_id: string; user_id: string; emoji: string }>
            );
          }
        } catch {
          // reactions table optional before migration 000006
        }
      }

      const messages = await Promise.all(
        rows.map(async (r) => {
          const id = String(r.id);
          const uid = String(r.user_id);
          return {
            id,
            groupId: String(r.group_id),
            userId: uid,
            body: String(r.body || ''),
            attachmentUrl: await resolveStoredAssetUrl(sanitizeSafeUrl(r.attachment_url)),
            attachmentName: String(r.attachment_name || ''),
            replyToId: r.reply_to_id ? String(r.reply_to_id) : null,
            createdAt: String(r.created_at),
            editedAt: r.edited_at ? String(r.edited_at) : null,
            reactions: reactionMap.get(id) || [],
            author: profilesMap.get(uid) || {
              id: uid,
              displayName: 'Member',
              avatarUrl: '',
              bio: '',
              role: 'member',
              createdAt: String(r.created_at),
            },
          };
        })
      );

      return res.json({ ok: true, messages });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to load messages.' });
    }
  });

  app.post('/api/chat/dm', async (req: Request, res: Response) => {
    try {
      const token = extractToken(req);
      const user = await verifyUserFromToken(token);
      if (!user) return res.status(401).json({ ok: false, message: 'Sign in required for direct messages.' });

      const targetUserId = String(req.body?.targetUserId || '').trim();
      if (!targetUserId || targetUserId === user.id) {
        return res.status(400).json({ ok: false, message: 'Pick another member to message.' });
      }

      await ensureOwnProfileRow(user);

      const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(token);
      if (!writeClient) return res.status(503).json({ ok: false, message: 'Supabase unavailable.' });

      const dmKey = [user.id, targetUserId].sort().join(':');
      const { data: existing } = await writeClient
        .from('chat_groups')
        .select('id, name, slug, description, avatar_url, kind, visibility, created_by, created_at, updated_at')
        .eq('dm_key', dmKey)
        .maybeSingle();

      let dmRow = existing as Record<string, unknown> | null;
      if (!dmRow) {
        const { data: created, error: cErr } = await writeClient
          .from('chat_groups')
          .insert({
            name: 'Direct Message',
            slug: `dm-${crypto.randomBytes(6).toString('hex')}`,
            description: 'Private direct message',
            kind: 'dm',
            visibility: 'private',
            dm_key: dmKey,
            created_by: user.id,
          })
          .select('id, name, slug, description, avatar_url, kind, visibility, created_by, created_at, updated_at')
          .single();

        if (cErr || !created) {
          return res.status(400).json({ ok: false, message: cErr?.message || 'Unable to create DM.' });
        }
        dmRow = created as Record<string, unknown>;

        await writeClient.from('chat_group_members').upsert(
          [
            { group_id: created.id, user_id: user.id, role: 'member' },
            { group_id: created.id, user_id: targetUserId, role: 'member' },
          ],
          { onConflict: 'group_id,user_id' }
        );
      }

      const profilesMap = await fetchProfilesMap(writeClient, [targetUserId]);
      const dmPeer = profilesMap.get(targetUserId) || null;

      return res.json({
        ok: true,
        room: {
          id: String(dmRow.id),
          name: dmPeer?.displayName || 'Direct Message',
          slug: String(dmRow.slug),
          description: '',
          avatarUrl: dmPeer?.avatarUrl || '',
          kind: 'dm' as const,
          visibility: 'private' as const,
          inviteCode: null,
          pinnedMessageId: null,
          createdBy: String(dmRow.created_by || user.id),
          createdAt: String(dmRow.created_at),
          updatedAt: dmRow.updated_at ? String(dmRow.updated_at) : undefined,
          memberCount: 2,
          isMember: true,
          myRole: 'member' as const,
          dmPeer,
          lastMessage: null,
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to start DM.' });
    }
  });

  // Chat mutes: signed-in users see their own active mutes; admins see all active mutes
  app.get('/api/chat/mutes', async (req: Request, res: Response) => {
    try {
      const actor = await resolveAdminActor(req);
      const token = extractToken(req);
      const user = token ? await verifyUserFromToken(token) : null;
      if (!actor.isAdmin && !user) {
        return res.status(401).json({ ok: false, message: 'Sign in required.' });
      }
      const allActive = await loadActiveMutes(true);
      const visible = actor.isAdmin
        ? allActive
        : allActive.filter((m) => m.userId === user!.id);
      return res.json({ ok: true, mutes: visible });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to load mutes.',
      });
    }
  });

  // Admin: mute a member globally (groupId=null) or in a specific room
  app.post('/api/admin/mutes', async (req: Request, res: Response) => {
    try {
      const actor = await resolveAdminActor(req);
      if (!actor.isAdmin) {
        return res.status(403).json({ ok: false, message: 'Admin access required to mute members.' });
      }
      const targetUserId = String(req.body?.userId || '').trim();
      const rawGroupId = req.body?.groupId;
      const groupId = typeof rawGroupId === 'string' && rawGroupId.trim() ? rawGroupId.trim() : null;
      const reason = String(req.body?.reason || '').trim().slice(0, 300);
      const rawMinutes = req.body?.durationMinutes;
      const durationMinutes =
        rawMinutes === null || rawMinutes === undefined || rawMinutes === ''
          ? null
          : Number(rawMinutes);

      if (!targetUserId) {
        return res.status(400).json({ ok: false, message: 'Target userId is required.' });
      }
      if (actor.userId && targetUserId === actor.userId) {
        return res.status(400).json({ ok: false, message: 'You cannot mute your own admin account.' });
      }
      if (durationMinutes !== null && (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 525_600)) {
        return res.status(400).json({ ok: false, message: 'Duration must be between 1 minute and 1 year (or permanent).' });
      }

      const mutedUntil =
        durationMinutes !== null
          ? new Date(Date.now() + Math.round(durationMinutes) * 60_000).toISOString()
          : null;

      const record: ChatMuteRecord = {
        id: `mute_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        userId: targetUserId,
        groupId,
        reason,
        mutedBy: actor.userId || 'admin',
        mutedUntil,
        createdAt: new Date().toISOString(),
      };

      const existing = await loadActiveMutes(true);
      const filtered = existing.filter(
        (m) => !(m.userId === targetUserId && (m.groupId || null) === groupId)
      );
      const next = [record, ...filtered];
      const saved = await persistMutes(next);
      if (!saved.ok) {
        return res.status(503).json({ ok: false, message: saved.error || 'Unable to save mute in Supabase.' });
      }

      // Optional mirror to public.chat_mutes if migration applied
      const adminClient = deps.getSupabaseAdminClient();
      if (adminClient) {
        try {
          let delQ = adminClient.from('chat_mutes').delete().eq('user_id', targetUserId);
          delQ = groupId ? delQ.eq('group_id', groupId) : delQ.is('group_id', null);
          await delQ;
          await adminClient.from('chat_mutes').insert({
            user_id: targetUserId,
            group_id: groupId,
            reason,
            muted_by: /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
            muted_until: mutedUntil,
          });
        } catch {
          // chat_mutes table optional
        }
      }

      broadcastMuteEvent('user:muted', {
        mute: record,
        userId: targetUserId,
        groupId,
      });

      return res.json({ ok: true, mute: record, mutes: next });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to mute member.',
      });
    }
  });

  // Admin: unmute a member (optionally scoped to ?groupId=...)
  app.delete('/api/admin/mutes/:userId', async (req: Request, res: Response) => {
    try {
      const actor = await resolveAdminActor(req);
      if (!actor.isAdmin) {
        return res.status(403).json({ ok: false, message: 'Admin access required to unmute members.' });
      }
      const targetUserId = String(req.params.userId || '').trim();
      const rawGroupId = typeof req.query.groupId === 'string' ? req.query.groupId.trim() : '';
      if (!targetUserId) {
        return res.status(400).json({ ok: false, message: 'Target userId is required.' });
      }

      const existing = await loadActiveMutes(true);
      const next = existing.filter((m) => {
        if (m.userId !== targetUserId) return true;
        if (rawGroupId) return m.groupId !== rawGroupId;
        return false;
      });
      const saved = await persistMutes(next);
      if (!saved.ok) {
        return res.status(503).json({ ok: false, message: saved.error || 'Unable to update mutes in Supabase.' });
      }

      const adminClient = deps.getSupabaseAdminClient();
      if (adminClient) {
        try {
          let delQ = adminClient.from('chat_mutes').delete().eq('user_id', targetUserId);
          if (rawGroupId) delQ = delQ.eq('group_id', rawGroupId);
          await delQ;
        } catch {
          // chat_mutes table optional
        }
      }

      broadcastMuteEvent('user:unmuted', {
        userId: targetUserId,
        groupId: rawGroupId || null,
      });

      return res.json({ ok: true, mutes: next });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to unmute member.',
      });
    }
  });

  // Admin: update member role ('member' | 'admin') — supports both PATCH and POST
  const handleUpdateMemberRole = async (req: Request, res: Response) => {
    const actor = await resolveAdminActor(req);
    if (!actor.isAdmin) {
      return res.status(403).json({ ok: false, message: 'Admin access required.' });
    }

    const targetUserId = String(req.params.userId || '').trim();
    const nextRole = req.body?.role === 'admin' ? 'admin' : req.body?.role === 'member' ? 'member' : null;
    if (!targetUserId || !nextRole) {
      return res.status(400).json({ ok: false, message: 'Valid userId and role (member|admin) required.' });
    }

    if (actor.userId && targetUserId === actor.userId && nextRole !== 'admin') {
      return res.status(400).json({ ok: false, message: 'You cannot demote your own admin account.' });
    }

    const writeClient = deps.getSupabaseAdminClient() || createUserScopedClient(actor.token);
    if (!writeClient) return res.status(503).json({ ok: false, message: 'Database unavailable.' });

    try {
      const { data: updated, error } = await writeClient
        .from('profiles')
        .update({ role: nextRole, updated_at: new Date().toISOString() })
        .eq('id', targetUserId)
        .select('id, display_name, avatar_url, bio, role, created_at')
        .single();

      if (error || !updated) {
        return res.status(400).json({ ok: false, message: error?.message || 'Unable to update member role.' });
      }

      return res.json({
        ok: true,
        profile: {
          id: String(updated.id),
          displayName: String(updated.display_name || 'Member'),
          avatarUrl: sanitizeSafeUrl(updated.avatar_url),
          bio: String(updated.bio || ''),
          role: updated.role === 'admin' ? 'admin' : 'member',
          createdAt: String(updated.created_at),
        },
      });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to update role.' });
    }
  };
  app.patch('/api/admin/profiles/:userId/role', handleUpdateMemberRole);
  app.post('/api/admin/profiles/:userId/role', handleUpdateMemberRole);
}
