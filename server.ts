import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import { attachChatService } from './server/chatService.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const STORAGE_ROOT = path.resolve(__dirname, 'storage');
const FILES_ROOT = path.join(STORAGE_ROOT, 'files');
const DATA_FILE = path.join(STORAGE_ROOT, 'hub-data.json');
const ADMIN_AUTH_FILE = path.join(STORAGE_ROOT, 'admin-auth.json');
const ADMIN_SESSION_COOKIE = 'obsidiuss_admin_session';
const ALLOWED_FOLDERS = new Set(['resources', 'images', 'reels', 'vault']);
const ADMIN_MUTATION_ACTIONS = new Set([
  'addResource',
  'updateResource',
  'deleteResource',
  'deleteRating',
  'addProject',
  'updateProject',
  'deleteProject',
  'addAnnouncement',
  'updateAnnouncement',
  'deleteAnnouncement',
  'updateDiscussion',
  'deleteDiscussion',
  'deleteComment',
  'addCategory',
  'deleteCategory',
  'deleteReel',
  'deleteReelComment',
  'updateFeedbackStatus',
  'deleteFeedback',
  'updateReportStatus',
  'deleteReport',
]);

interface HubDataFile {
  resources: Array<Record<string, any>>;
  projects: Array<Record<string, any>>;
  announcements: Array<Record<string, any>>;
  discussions: Array<Record<string, any>>;
  comments: Record<string, Array<Record<string, any>>>;
  categories: Array<Record<string, any>>;
  reels: Array<Record<string, any>>;
  reelComments: Record<string, Array<Record<string, any>>>;
  ratings: Record<string, Array<Record<string, any>>>;
  feedback: Array<Record<string, any>>;
  reports: Array<Record<string, any>>;
  certificates: Record<string, Record<string, any>>;
  siteVisits: number;
}

const DEFAULT_HUB_DATA: HubDataFile = {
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

const SUPABASE_BUCKET = 'obsidiuss-files';

function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

function extractSupabaseProjectRef(url: string): string {
  const match = /^https?:\/\/([a-z0-9-]+)\.supabase\.co/i.exec(url);
  return match ? match[1] : '';
}

const DEFAULT_SUPABASE_URL = 'https://zxgpwbprvkyvgfvdiqmk.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_lCmoIhAQIEnzfYFx0d7png_SrTqepJF';

function getSupabaseConfig() {
  const url = normalizeSupabaseUrl(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL
  );
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  ).trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  return {
    url,
    projectRef: extractSupabaseProjectRef(url),
    publishableKey,
    secretKey,
  };
}

let cachedPublicClientKey = '';
let cachedPublicClient: SupabaseClient | null = null;
let cachedAdminClientKey = '';
let cachedAdminClient: SupabaseClient | null = null;

function getSupabasePublicClient(): SupabaseClient | null {
  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey) return null;
  const sig = `${url}|${publishableKey}`;
  if (!cachedPublicClient || cachedPublicClientKey !== sig) {
    cachedPublicClientKey = sig;
    cachedPublicClient = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedPublicClient;
}

function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, secretKey } = getSupabaseConfig();
  if (!url || !secretKey) return null;
  const sig = `${url}|${secretKey}`;
  if (!cachedAdminClient || cachedAdminClientKey !== sig) {
    cachedAdminClientKey = sig;
    cachedAdminClient = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return cachedAdminClient;
}

function createUserScopedClient(token: string): SupabaseClient | null {
  const { url, publishableKey } = getSupabaseConfig();
  if (!url || !publishableKey || !token) return null;
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

function normalizeHubObject(parsed: Partial<HubDataFile>): HubDataFile {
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
}

let writeChain: Promise<void> = Promise.resolve();

async function ensureStorageDirs() {
  await fsp.mkdir(FILES_ROOT, { recursive: true });
  for (const folder of ALLOWED_FOLDERS) {
    await fsp.mkdir(path.join(FILES_ROOT, folder), { recursive: true });
  }
}

async function hydrateFromSupabaseIfAvailable(): Promise<HubDataFile | null> {
  const client = getSupabaseAdminClient() || getSupabasePublicClient();
  if (!client) return null;
  try {
    const { data: pubRow, error: pubErr } = await client
      .from('hub_public_state')
      .select('data')
      .eq('id', 'main')
      .maybeSingle();
    if (pubErr || !pubRow?.data) return null;

    const merged: Partial<HubDataFile> = {
      ...(pubRow.data as Partial<HubDataFile>),
    };

    const adminClient = getSupabaseAdminClient();
    if (adminClient) {
      const { data: privRow } = await adminClient
        .from('hub_private_state')
        .select('feedback, reports')
        .eq('id', 'main')
        .maybeSingle();
      if (privRow) {
        merged.feedback = Array.isArray(privRow.feedback) ? privRow.feedback : [];
        merged.reports = Array.isArray(privRow.reports) ? privRow.reports : [];
      }
    }
    return normalizeHubObject(merged);
  } catch {
    return null;
  }
}

async function syncHubStateToSupabase(
  nextData: HubDataFile,
  userToken?: string
): Promise<{ synced: boolean; error?: string }> {
  const adminClient = getSupabaseAdminClient();
  const scopedClient = !adminClient && userToken ? createUserScopedClient(userToken) : null;
  const writeClient = adminClient || scopedClient;
  if (!writeClient) {
    return {
      synced: false,
      error:
        'Sign in with your admin Supabase account (obsidiussyt@gmail.com) or add SUPABASE_SECRET_KEY to sync to Supabase.',
    };
  }
  const now = new Date().toISOString();
  const publicPayload: Omit<HubDataFile, 'feedback' | 'reports'> & {
    feedback?: never;
    reports?: never;
  } = {
    resources: nextData.resources,
    projects: nextData.projects,
    announcements: nextData.announcements,
    discussions: nextData.discussions,
    comments: nextData.comments,
    categories: nextData.categories,
    reels: nextData.reels,
    reelComments: nextData.reelComments,
    ratings: nextData.ratings,
    certificates: nextData.certificates,
    siteVisits: nextData.siteVisits,
  };

  try {
    const { error: pubErr } = await writeClient
      .from('hub_public_state')
      .upsert({ id: 'main', data: publicPayload, updated_at: now }, { onConflict: 'id' });
    if (pubErr) {
      return { synced: false, error: pubErr.message };
    }

    const { error: privErr } = await writeClient.from('hub_private_state').upsert(
      {
        id: 'main',
        feedback: nextData.feedback,
        reports: nextData.reports,
        updated_at: now,
      },
      { onConflict: 'id' }
    );
    if (privErr) {
      return { synced: false, error: privErr.message };
    }
    return { synced: true };
  } catch (err: unknown) {
    return {
      synced: false,
      error: err instanceof Error ? err.message : 'Supabase sync failed.',
    };
  }
}

async function checkSupabaseStatus(userToken?: string) {
  const cfg = getSupabaseConfig();
  const publicClient = getSupabasePublicClient();
  const adminClient = getSupabaseAdminClient();
  const scopedClient = !adminClient && userToken ? createUserScopedClient(userToken) : null;
  const client = adminClient || scopedClient || publicClient;

  let connected = false;
  let schemaReady = false;
  let bucketReady = false;
  let statusError: string | undefined;

  if (client && cfg.url) {
    try {
      const { error: tableErr } = await client
        .from('hub_public_state')
        .select('id')
        .limit(1);
      if (!tableErr) {
        connected = true;
        schemaReady = true;
      } else if (tableErr.code === 'PGRST205' || tableErr.code === '42P01') {
        connected = true;
        schemaReady = false;
      } else if (tableErr.message) {
        statusError = tableErr.message;
      }

      const { data: buckets, error: bucketErr } = await client.storage.listBuckets();
      if (!bucketErr && Array.isArray(buckets)) {
        connected = true;
        bucketReady = buckets.some((b) => b.id === SUPABASE_BUCKET || b.name === SUPABASE_BUCKET);
      }
      if (!bucketReady) {
        const { error: listErr } = await client.storage.from(SUPABASE_BUCKET).list('', { limit: 1 });
        if (!listErr) {
          connected = true;
          bucketReady = true;
        }
      }
    } catch (err: unknown) {
      statusError = err instanceof Error ? err.message : 'Unable to reach Supabase.';
    }
  }

  let syncMode: 'full' | 'jwt-rls' | 'read-only' | 'needs-schema' | 'unconfigured' = 'unconfigured';
  if (!cfg.url || (!cfg.publishableKey && !cfg.secretKey)) {
    syncMode = 'unconfigured';
  } else if (!schemaReady) {
    syncMode = 'needs-schema';
  } else if (adminClient) {
    syncMode = 'full';
  } else if (cfg.publishableKey) {
    syncMode = 'jwt-rls';
  } else {
    syncMode = 'read-only';
  }

  return {
    ok: true,
    connected,
    projectUrl: cfg.url,
    projectRef: cfg.projectRef,
    hasPublishableKey: Boolean(cfg.publishableKey),
    hasSecretKey: Boolean(cfg.secretKey),
    schemaReady,
    bucketReady,
    syncMode,
    ...(statusError ? { message: statusError } : {}),
  };
}

async function readHubData(): Promise<HubDataFile> {
  await ensureStorageDirs();
  try {
    const raw = await fsp.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<HubDataFile>;
    const localData = normalizeHubObject(parsed);
    const hasLocalContent =
      localData.resources.length > 0 ||
      localData.projects.length > 0 ||
      localData.announcements.length > 0 ||
      localData.discussions.length > 0;
    if (!hasLocalContent) {
      const remoteData = await hydrateFromSupabaseIfAvailable();
      if (remoteData) return remoteData;
    }
    return localData;
  } catch {
    const remoteData = await hydrateFromSupabaseIfAvailable();
    if (remoteData) return remoteData;
    return { ...DEFAULT_HUB_DATA };
  }
}

function writeHubData(
  nextData: HubDataFile,
  userToken?: string
): Promise<{ synced: boolean; error?: string }> {
  const run = writeChain.then(async () => {
    await ensureStorageDirs();
    const tmpPath = `${DATA_FILE}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(nextData, null, 2), 'utf8');
    await fsp.rename(tmpPath, DATA_FILE);
    return await syncHubStateToSupabase(nextData, userToken).catch((err: unknown) => ({
      synced: false,
      error: err instanceof Error ? err.message : 'Supabase sync failed.',
    }));
  });
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function sanitizeFolder(raw: unknown): string {
  const candidate = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return ALLOWED_FOLDERS.has(candidate) ? candidate : 'vault';
}

function sanitizeFileName(rawName: unknown): string {
  let decoded = typeof rawName === 'string' ? rawName : 'file.bin';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // keep raw if malformed percent-encoding
  }
  const base = path.basename(decoded).replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return (base || 'upload.bin').slice(0, 120);
}

function getSafeFilePath(folderParam: string, nameParam: string): { folder: string; fileName: string; fullPath: string } | null {
  if (!ALLOWED_FOLDERS.has(folderParam)) return null;
  const cleanName = path.basename(nameParam);
  if (!cleanName || cleanName !== nameParam || cleanName.includes('..') || cleanName.includes('/') || cleanName.includes('\\')) {
    return null;
  }
  const folderDir = path.resolve(FILES_ROOT, folderParam);
  const fullPath = path.resolve(folderDir, cleanName);
  if (!fullPath.startsWith(folderDir + path.sep)) return null;
  return { folder: folderParam, fileName: cleanName, fullPath };
}

function getMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.mov':
      return 'video/quicktime';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.json':
      return 'application/json';
    case '.txt':
    case '.md':
    case '.log':
      return 'text/plain; charset=utf-8';
    case '.zip':
      return 'application/zip';
    case '.jar':
      return 'application/java-archive';
    case '.apk':
      return 'application/vnd.android.package-archive';
    default:
      return 'application/octet-stream';
  }
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

interface AdminAuthState {
  salt?: string;
  hash?: string;
  sessionSecret: string;
  failedAttempts?: number;
  lockedUntil?: number;
  updatedAt: string;
}

const ipLoginAttempts = new Map<string, { count: number; lockedUntil: number }>();

const WEAK_PASSCODE_PATTERNS = [
  'password',
  'passcode',
  '123456',
  '12345678',
  'qwerty',
  'admin123',
  'letmein',
  'welcome',
  'obsidiuss',
  '000000',
  '111111',
  'abcdef',
];

function validatePasscodeStrength(passcode: string): string | null {
  if (passcode.length < 12) {
    return 'Admin passcode must be at least 12 characters long.';
  }
  const lower = passcode.toLowerCase();
  if (WEAK_PASSCODE_PATTERNS.some((p) => lower.includes(p))) {
    return 'Passcode contains a common guessable word or sequence. Use a random key or passphrase.';
  }
  if (/^(.)\1+$/.test(passcode)) {
    return 'Passcode cannot consist of a single repeated character.';
  }
  let classes = 0;
  if (/[a-z]/.test(passcode)) classes += 1;
  if (/[A-Z]/.test(passcode)) classes += 1;
  if (/[0-9]/.test(passcode)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(passcode)) classes += 1;
  if (passcode.length < 20 && classes < 3) {
    return 'Include at least 3 of: uppercase, lowercase, numbers, or symbols (or use a 20+ character passphrase).';
  }
  return null;
}

function computeLockoutMs(failedAttempts: number): number {
  if (failedAttempts >= 12) return 24 * 60 * 60 * 1000;
  if (failedAttempts >= 10) return 2 * 60 * 60 * 1000;
  if (failedAttempts >= 8) return 30 * 60 * 1000;
  if (failedAttempts >= 5) return 5 * 60 * 1000;
  if (failedAttempts >= 3) return 30 * 1000;
  return 0;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.ceil(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.ceil(mins / 60);
  return `${hrs}h`;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

async function readAdminAuthState(): Promise<AdminAuthState> {
  await ensureStorageDirs();
  try {
    const raw = await fsp.readFile(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminAuthState>;
    if (typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32) {
      return {
        salt: typeof parsed.salt === 'string' ? parsed.salt : undefined,
        hash: typeof parsed.hash === 'string' ? parsed.hash : undefined,
        sessionSecret: parsed.sessionSecret,
        failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
        lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // initialize fresh secret below
  }

  const initial: AdminAuthState = {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    failedAttempts: 0,
    lockedUntil: 0,
    updatedAt: new Date().toISOString(),
  };
  await writeAdminAuthState(initial);
  return initial;
}

async function writeAdminAuthState(state: AdminAuthState): Promise<void> {
  await ensureStorageDirs();
  const tmpPath = `${ADMIN_AUTH_FILE}.tmp`;
  await fsp.writeFile(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  await fsp.rename(tmpPath, ADMIN_AUTH_FILE);
}

function isAdminConfigured(state: AdminAuthState): boolean {
  return Boolean(getEnvAdminPasscode() || (state.salt && state.hash));
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function verifyPasscode(candidate: string, state: AdminAuthState): boolean {
  const envCode = getEnvAdminPasscode();
  if (envCode) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envCode).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (!state.salt || !state.hash) return false;
  const candidateBuf = Buffer.from(hashPasscode(candidate, state.salt), 'hex');
  const storedBuf = Buffer.from(state.hash, 'hex');
  if (candidateBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

function createAdminSessionToken(sessionSecret: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminSessionToken(token: string, sessionSecret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function extractBearerToken(req: ExpressRequest): string {
  const authHeader = req.header('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function extractCookieToken(req: ExpressRequest): string {
  const cookieHeader = req.header('cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === ADMIN_SESSION_COOKIE) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return '';
}

function isSameOriginOrXhr(req: ExpressRequest): boolean {
  if (req.header('x-requested-with') === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.header('origin');
  const expectedHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0]?.trim();
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

const DEFAULT_ADMIN_EMAILS = ['obsidiussyt@gmail.com'];
const supabaseAdminCache = new Map<string, { isAdmin: boolean; email: string; expiresAt: number }>();

function getAdminEmailAllowlist(): Set<string> {
  const fromEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(fromEnv.length > 0 ? fromEnv : DEFAULT_ADMIN_EMAILS);
}

function extractSupabaseToken(req: ExpressRequest): string {
  const headerToken = (req.header('x-supabase-token') || '').trim();
  if (headerToken) return headerToken;
  const bearer = extractBearerToken(req);
  if (bearer && bearer.split('.').length === 3) {
    return bearer;
  }
  return '';
}

async function verifySupabaseAdminFromRequest(
  req: ExpressRequest
): Promise<{ isAdmin: boolean; email: string }> {
  const token = extractSupabaseToken(req);
  if (!token) return { isAdmin: false, email: '' };

  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const cached = supabaseAdminCache.get(cacheKey);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return { isAdmin: cached.isAdmin, email: cached.email };
  }

  const client = getSupabaseAdminClient() || getSupabasePublicClient();
  if (!client) return { isAdmin: false, email: '' };

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      if (error && (error.status === 401 || error.status === 403)) {
        supabaseAdminCache.set(cacheKey, { isAdmin: false, email: '', expiresAt: now + 5_000 });
      }
      return { isAdmin: false, email: '' };
    }
    const email = (data.user.email || '').trim().toLowerCase();
    const isVerified = Boolean(
      data.user.email_confirmed_at || (data.user as { confirmed_at?: string }).confirmed_at
    );
    const allowed = Boolean(email && isVerified && getAdminEmailAllowlist().has(email));
    supabaseAdminCache.set(cacheKey, {
      isAdmin: allowed,
      email: allowed ? email : '',
      expiresAt: now + 30_000,
    });
    if (supabaseAdminCache.size > 500) {
      for (const [k, v] of supabaseAdminCache.entries()) {
        if (v.expiresAt <= now) supabaseAdminCache.delete(k);
      }
    }
    return { isAdmin: allowed, email: allowed ? email : '' };
  } catch {
    return { isAdmin: false, email: '' };
  }
}

async function verifySupabaseUserFromRequest(
  req: ExpressRequest
): Promise<{ authenticated: boolean; userId: string; email: string; token: string }> {
  const token = extractSupabaseToken(req);
  if (!token) return { authenticated: false, userId: '', email: '', token: '' };
  const client = getSupabaseAdminClient() || getSupabasePublicClient();
  if (!client) return { authenticated: false, userId: '', email: '', token: '' };
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      return { authenticated: false, userId: '', email: '', token: '' };
    }
    return {
      authenticated: true,
      userId: data.user.id,
      email: (data.user.email || '').trim().toLowerCase(),
      token,
    };
  } catch {
    return { authenticated: false, userId: '', email: '', token: '' };
  }
}

function isAdminAuthenticatedRequest(req: ExpressRequest, auth: AdminAuthState, requireCsrfCheck = false): boolean {
  if (!isAdminConfigured(auth)) return false;
  const bearer = extractBearerToken(req);
  if (bearer && verifyAdminSessionToken(bearer, auth.sessionSecret)) {
    return true;
  }
  const cookieToken = extractCookieToken(req);
  if (cookieToken && verifyAdminSessionToken(cookieToken, auth.sessionSecret)) {
    if (!requireCsrfCheck) return true;
    return isSameOriginOrXhr(req);
  }
  return false;
}

async function resolveAdminSession(
  req: ExpressRequest,
  auth: AdminAuthState,
  requireCsrfCheck = false
): Promise<{ isAdmin: boolean; authSource: 'passcode' | 'supabase' | null; adminEmail: string }> {
  if (isAdminAuthenticatedRequest(req, auth, requireCsrfCheck)) {
    return { isAdmin: true, authSource: 'passcode', adminEmail: '' };
  }
  const supa = await verifySupabaseAdminFromRequest(req);
  if (supa.isAdmin) {
    return { isAdmin: true, authSource: 'supabase', adminEmail: supa.email };
  }
  return { isAdmin: false, authSource: null, adminEmail: '' };
}

function setAdminSessionCookie(req: ExpressRequest, res: ExpressResponse, token: string) {
  const forwardedProto = req.header('x-forwarded-proto') || '';
  const isHttps = req.secure || forwardedProto.includes('https');
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAdminSessionCookie(req: ExpressRequest, res: ExpressResponse) {
  const forwardedProto = req.header('x-forwarded-proto') || '';
  const isHttps = req.secure || forwardedProto.includes('https');
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function sanitizeHubForViewer(data: HubDataFile, isAdmin: boolean): HubDataFile {
  if (isAdmin) return data;
  return {
    ...data,
    feedback: [],
    reports: [],
  };
}

async function startServer() {
  await ensureStorageDirs();
  const app = express();
  app.set('trust proxy', 1);

  app.post(
    '/api/files/upload',
    express.raw({ type: '*/*', limit: '100mb' }),
    async (req: ExpressRequest, res: ExpressResponse) => {
      try {
        const auth = await readAdminAuthState();
        const adminSession = await resolveAdminSession(req, auth, true);
        const supaUser = adminSession.isAdmin
          ? { authenticated: false, userId: '', email: adminSession.adminEmail, token: extractSupabaseToken(req) }
          : await verifySupabaseUserFromRequest(req);

        if (!adminSession.isAdmin && !supaUser.authenticated) {
          return res.status(401).json({
            ok: false,
            message: 'Sign in required to upload files.',
          });
        }

        const folder = sanitizeFolder(req.header('x-folder'));
        if (!adminSession.isAdmin && folder !== 'resources' && folder !== 'images') {
          return res.status(403).json({
            ok: false,
            message: 'Admin authentication required to upload into this folder.',
          });
        }

        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          return res.status(400).json({ ok: false, message: 'No file payload received.' });
        }

        const originalName = sanitizeFileName(req.header('x-file-name'));
        const storedName = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}_${originalName}`;
        const safeTarget = getSafeFilePath(folder, storedName);
        if (!safeTarget) {
          return res.status(400).json({ ok: false, message: 'Invalid storage target path.' });
        }

        const adminClient = getSupabaseAdminClient();
        const userToken = supaUser.token || extractSupabaseToken(req);
        const storageClient = adminClient || (userToken ? createUserScopedClient(userToken) : null);

        if (!storageClient) {
          return res.status(503).json({
            ok: false,
            message:
              'Supabase Storage is required for uploads. Sign in with your admin account or check SUPABASE_SECRET_KEY.',
          });
        }

        const sha256 = crypto.createHash('sha256').update(body).digest('hex');
        const md5 = crypto.createHash('md5').update(body).digest('hex');
        const mimeType = req.header('content-type') || getMimeType(safeTarget.fileName);
        const createdAt = new Date().toISOString();
        const storagePath = `${safeTarget.folder}/${safeTarget.fileName}`;

        const { error: upErr } = await storageClient.storage
          .from(SUPABASE_BUCKET)
          .upload(storagePath, body, {
            contentType: mimeType,
            upsert: true,
          });
        if (upErr) {
          return res.status(400).json({
            ok: false,
            message: `Supabase Storage upload failed: ${upErr.message}`,
          });
        }

        const { data: pubData } = storageClient.storage
          .from(SUPABASE_BUCKET)
          .getPublicUrl(storagePath);
        const finalUrl = pubData?.publicUrl || '';
        if (!finalUrl) {
          return res.status(500).json({
            ok: false,
            message: 'File uploaded to Supabase Storage, but public URL could not be generated.',
          });
        }

        let supabaseError: string | undefined;
        try {
          const { error: metaErr } = await storageClient.from('hub_files').upsert(
            {
              folder: safeTarget.folder,
              file_name: safeTarget.fileName,
              original_name: originalName,
              storage_path: storagePath,
              public_url: finalUrl,
              size_bytes: body.length,
              sha256,
              md5,
              mime_type: mimeType,
              created_at: createdAt,
            },
            { onConflict: 'storage_path' }
          );
          if (metaErr) {
            supabaseError = metaErr.message;
          }
        } catch (err: unknown) {
          supabaseError = err instanceof Error ? err.message : 'Unable to save file metadata.';
        }

        return res.status(201).json({
          ok: true,
          file: {
            name: safeTarget.fileName,
            originalName,
            folder: safeTarget.folder,
            url: finalUrl,
            size: body.length,
            sha256,
            md5,
            createdAt,
            source: 'disk',
            storageBackend: 'supabase',
            ...(supabaseError ? { supabaseError } : {}),
          },
        });
      } catch (err: unknown) {
        return res.status(500).json({
          ok: false,
          message: err instanceof Error ? err.message : 'Failed to upload file to Supabase Storage.',
        });
      }
    }
  );

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/supabase/status', async (req: ExpressRequest, res: ExpressResponse) => {
    const status = await checkSupabaseStatus(extractSupabaseToken(req) || undefined);
    return res.json(status);
  });

  app.get('/api/auth/me', async (req: ExpressRequest, res: ExpressResponse) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ ok: false, message: 'Missing bearer token.' });
    }
    const client = getSupabaseAdminClient() || getSupabasePublicClient();
    if (!client) {
      return res.status(503).json({ ok: false, message: 'Supabase is not configured.' });
    }
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ ok: false, message: error?.message || 'Invalid session token.' });
    }
    const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
    const displayName =
      (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (data.user.email ? data.user.email.split('@')[0] : 'Member');
    return res.json({
      ok: true,
      user: {
        id: data.user.id,
        email: data.user.email || '',
        displayName,
        avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : '',
        isAdmin: Boolean(
          data.user.email &&
            (data.user.email_confirmed_at ||
              (data.user as { confirmed_at?: string }).confirmed_at) &&
            getAdminEmailAllowlist().has(data.user.email.trim().toLowerCase())
        ),
      },
    });
  });

  app.post('/api/supabase/sync', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = await readAdminAuthState();
      const adminSession = await resolveAdminSession(req, auth, true);
      if (!adminSession.isAdmin) {
        return res.status(401).json({ ok: false, message: 'Admin authentication required.' });
      }
      const data = await readHubData();
      const result = await syncHubStateToSupabase(data, extractSupabaseToken(req) || undefined);
      if (!result.synced) {
        return res.status(400).json({ ok: false, message: result.error || 'Supabase sync failed.' });
      }
      return res.json({ ok: true, message: 'Hub state pushed to Supabase.' });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Supabase sync failed.',
      });
    }
  });

  app.get('/api/files', async (_req: ExpressRequest, res: ExpressResponse) => {
    try {
      const itemsMap = new Map<string, Record<string, unknown>>();
      const client = getSupabaseAdminClient() || getSupabasePublicClient();
      if (client) {
        try {
          const { data: remoteFiles } = await client
            .from('hub_files')
            .select('folder, file_name, original_name, storage_path, public_url, size_bytes, sha256, md5, created_at')
            .order('created_at', { ascending: false })
            .limit(200);
          if (Array.isArray(remoteFiles)) {
            for (const row of remoteFiles) {
              const key = String(row.storage_path || `${row.folder}/${row.file_name}`);
              itemsMap.set(key, {
                name: String(row.file_name),
                originalName: String(row.original_name || row.file_name),
                folder: String(row.folder || 'vault'),
                url: String(row.public_url),
                size: Number(row.size_bytes || 0),
                sha256: row.sha256 || undefined,
                md5: row.md5 || undefined,
                createdAt: String(row.created_at || new Date().toISOString()),
                source: 'disk',
                storageBackend: 'supabase',
              });
            }
          }
        } catch {
          // ignore if hub_files table isn't created yet
        }

        // Also include objects stored directly in obsidiuss-files (e.g., avatars/uploads without hub_files row)
        for (const folder of ALLOWED_FOLDERS) {
          try {
            const { data: objs } = await client.storage
              .from(SUPABASE_BUCKET)
              .list(folder, { limit: 100 });
            if (Array.isArray(objs)) {
              for (const obj of objs) {
                if (!obj.name || obj.id === null) continue;
                const key = `${folder}/${obj.name}`;
                if (itemsMap.has(key)) continue;
                const { data: pubData } = client.storage
                  .from(SUPABASE_BUCKET)
                  .getPublicUrl(key);
                const underscoreIdx = obj.name.indexOf('_');
                itemsMap.set(key, {
                  name: obj.name,
                  originalName: underscoreIdx >= 0 ? obj.name.slice(underscoreIdx + 1) : obj.name,
                  folder,
                  url: pubData?.publicUrl || '',
                  size: Number((obj.metadata as { size?: number } | null)?.size || 0),
                  createdAt: String(obj.created_at || obj.updated_at || new Date().toISOString()),
                  source: 'disk',
                  storageBackend: 'supabase',
                });
              }
            }
          } catch {
            // ignore empty/unreadable folder
          }
        }
      }

      const items = Array.from(itemsMap.values());
      items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return res.json({ ok: true, files: items });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to list Supabase files.',
      });
    }
  });

  app.delete('/api/files/:folder/:filename', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = await readAdminAuthState();
      const adminSession = await resolveAdminSession(req, auth, true);
      if (!adminSession.isAdmin) {
        return res.status(401).json({ ok: false, message: 'Admin authentication required to delete files.' });
      }
      const target = getSafeFilePath(req.params.folder || '', req.params.filename || '');
      if (!target) {
        return res.status(400).json({ ok: false, message: 'Invalid file path.' });
      }

      let deletedSomething = false;

      const adminClient = getSupabaseAdminClient();
      const supaToken = extractSupabaseToken(req);
      const storageClient = adminClient || (supaToken ? createUserScopedClient(supaToken) : null);
      if (storageClient) {
        const storagePath = `${target.folder}/${target.fileName}`;
        try {
          const { error: rmErr } = await storageClient.storage.from(SUPABASE_BUCKET).remove([storagePath]);
          if (!rmErr) deletedSomething = true;
          await storageClient.from('hub_files').delete().eq('storage_path', storagePath);
        } catch {
          // ignore remote delete errors if bucket/table doesn't exist
        }
      }

      if (!deletedSomething) {
        return res.status(404).json({ ok: false, message: 'File not found.' });
      }
      return res.json({ ok: true });
    } catch (err: unknown) {
      return res.status(404).json({
        ok: false,
        message: err instanceof Error ? err.message : 'File not found.',
      });
    }
  });

  app.get('/files/:folder/:filename', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const target = getSafeFilePath(req.params.folder || '', req.params.filename || '');
      if (!target) {
        return res.status(400).send('Invalid file path');
      }
      const stat = await fsp.stat(target.fullPath);
      if (!stat.isFile()) {
        return res.status(404).send('Not found');
      }

      const mimeType = getMimeType(target.fileName);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');

      if (req.query.download === '1') {
        const underscoreIdx = target.fileName.indexOf('_');
        const downloadName =
          underscoreIdx >= 0 ? target.fileName.slice(underscoreIdx + 1) : target.fileName;
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader && stat.size > 0) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
          if (start >= 0 && start <= end && end < stat.size) {
            res.status(206);
            res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
            res.setHeader('Content-Length', String(end - start + 1));
            fs.createReadStream(target.fullPath, { start, end }).pipe(res);
            return;
          }
        }
      }

      res.setHeader('Content-Length', String(stat.size));
      fs.createReadStream(target.fullPath).pipe(res);
    } catch {
      const target = getSafeFilePath(req.params.folder || '', req.params.filename || '');
      const client = target ? getSupabaseAdminClient() || getSupabasePublicClient() : null;
      if (target && client) {
        try {
          const storagePath = `${target.folder}/${target.fileName}`;
          const { data: pubData } = client.storage
            .from(SUPABASE_BUCKET)
            .getPublicUrl(storagePath);
          const publicUrl = pubData?.publicUrl || '';
          if (publicUrl) {
            const headRes = await fetch(publicUrl, { method: 'HEAD' });
            if (headRes.ok) {
              return res.redirect(302, publicUrl);
            }
          }
        } catch {
          // fall through to 404
        }
      }
      res.status(404).send('File not found');
    }
  });

  app.get('/api/admin/status', async (req: ExpressRequest, res: ExpressResponse) => {
    const auth = await readAdminAuthState();
    const now = Date.now();
    const ip = req.ip || 'local';
    const ipState = ipLoginAttempts.get(ip);
    const lockedUntil = Math.max(auth.lockedUntil || 0, ipState?.lockedUntil || 0);
    const remainingSeconds = lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;
    const adminSession = await resolveAdminSession(req, auth, false);
    res.json({
      ok: true,
      configured: isAdminConfigured(auth),
      envManaged: Boolean(getEnvAdminPasscode()),
      authenticated: adminSession.isAdmin,
      authSource: adminSession.authSource,
      adminEmail: adminSession.adminEmail || undefined,
      lockedUntil: remainingSeconds > 0 ? lockedUntil : 0,
      remainingSeconds,
    });
  });

  app.post('/api/admin/setup', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = await readAdminAuthState();
      if (isAdminConfigured(auth)) {
        return res.status(403).json({ ok: false, message: 'Admin passcode is already configured.' });
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      const strengthError = validatePasscodeStrength(passcode);
      if (strengthError) {
        return res.status(400).json({ ok: false, message: strengthError });
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const nextAuth: AdminAuthState = {
        salt,
        hash: hashPasscode(passcode, salt),
        sessionSecret: auth.sessionSecret,
        failedAttempts: 0,
        lockedUntil: 0,
        updatedAt: new Date().toISOString(),
      };
      await writeAdminAuthState(nextAuth);
      const token = createAdminSessionToken(nextAuth.sessionSecret);
      setAdminSessionCookie(req, res, token);
      return res.json({ ok: true, configured: true, authenticated: true, token });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to configure admin passcode.',
      });
    }
  });

  app.post('/api/admin/login', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const ip = req.ip || 'local';
      const now = Date.now();
      const auth = await readAdminAuthState();
      const ipState = ipLoginAttempts.get(ip);
      const activeLockUntil = Math.max(auth.lockedUntil || 0, ipState?.lockedUntil || 0);

      if (activeLockUntil > now) {
        const remainingSeconds = Math.ceil((activeLockUntil - now) / 1000);
        res.setHeader('Retry-After', String(remainingSeconds));
        return res.status(429).json({
          ok: false,
          lockedUntil: activeLockUntil,
          remainingSeconds,
          message: `Too many failed guesses. Login locked for ${formatDuration(remainingSeconds)}.`,
        });
      }

      if (!isAdminConfigured(auth)) {
        return res.status(400).json({ ok: false, message: 'Admin passcode has not been set up yet.' });
      }

      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (!passcode || !verifyPasscode(passcode, auth)) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        const nextFailed = (auth.failedAttempts || 0) + 1;
        const globalLockMs = computeLockoutMs(nextFailed);
        const nextGlobalLockUntil = globalLockMs > 0 ? Date.now() + globalLockMs : 0;

        const nextIpCount = (ipState?.count || 0) + 1;
        const ipLockMs = nextIpCount >= 5 ? 10 * 60 * 1000 : 0;
        const nextIpLockUntil = ipLockMs > 0 ? Date.now() + ipLockMs : 0;
        ipLoginAttempts.set(ip, { count: nextIpCount, lockedUntil: nextIpLockUntil });

        await writeAdminAuthState({
          ...auth,
          failedAttempts: nextFailed,
          lockedUntil: nextGlobalLockUntil,
          updatedAt: new Date().toISOString(),
        });

        const lockUntil = Math.max(nextGlobalLockUntil, nextIpLockUntil);
        if (lockUntil > Date.now()) {
          const remainingSeconds = Math.ceil((lockUntil - Date.now()) / 1000);
          res.setHeader('Retry-After', String(remainingSeconds));
          return res.status(429).json({
            ok: false,
            lockedUntil: lockUntil,
            remainingSeconds,
            message: `Too many failed attempts. Locked for ${formatDuration(remainingSeconds)}.`,
          });
        }

        const attemptsBeforeCooldown = Math.max(1, 3 - nextFailed);
        return res.status(401).json({
          ok: false,
          lockedUntil: 0,
          remainingSeconds: 0,
          message:
            nextFailed < 3
              ? `Incorrect admin passcode. ${attemptsBeforeCooldown} attempt${attemptsBeforeCooldown === 1 ? '' : 's'} left before cooldown.`
              : 'Incorrect admin passcode.',
        });
      }

      ipLoginAttempts.delete(ip);
      if ((auth.failedAttempts || 0) > 0 || (auth.lockedUntil || 0) > 0) {
        await writeAdminAuthState({
          ...auth,
          failedAttempts: 0,
          lockedUntil: 0,
          updatedAt: new Date().toISOString(),
        });
      }

      const token = createAdminSessionToken(auth.sessionSecret);
      setAdminSessionCookie(req, res, token);
      return res.json({ ok: true, configured: true, authenticated: true, token });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Login failed.',
      });
    }
  });

  app.post('/api/admin/logout', (req: ExpressRequest, res: ExpressResponse) => {
    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/admin/change-passcode', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = await readAdminAuthState();
      if (!isAdminAuthenticatedRequest(req, auth, true)) {
        return res.status(401).json({ ok: false, message: 'Admin session required.' });
      }
      if (getEnvAdminPasscode()) {
        return res.status(400).json({
          ok: false,
          message: 'Passcode is controlled by ADMIN_PASSCODE in server environment.',
        });
      }
      const currentPasscode =
        typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
      const newPasscode =
        typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
      if (!verifyPasscode(currentPasscode, auth)) {
        return res.status(401).json({ ok: false, message: 'Current passcode is incorrect.' });
      }
      const strengthError = validatePasscodeStrength(newPasscode);
      if (strengthError) {
        return res.status(400).json({ ok: false, message: strengthError });
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const nextSecret = crypto.randomBytes(32).toString('hex');
      await writeAdminAuthState({
        salt,
        hash: hashPasscode(newPasscode, salt),
        sessionSecret: nextSecret,
        failedAttempts: 0,
        lockedUntil: 0,
        updatedAt: new Date().toISOString(),
      });
      const nextToken = createAdminSessionToken(nextSecret);
      setAdminSessionCookie(req, res, nextToken);
      return res.json({ ok: true, token: nextToken });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to update passcode.',
      });
    }
  });

  app.get('/api/hub/state', async (req: ExpressRequest, res: ExpressResponse) => {
    const [data, auth] = await Promise.all([readHubData(), readAdminAuthState()]);
    const adminSession = await resolveAdminSession(req, auth, false);
    const isAdmin = adminSession.isAdmin;
    if (isAdmin) {
      const adminClient = getSupabaseAdminClient();
      if (adminClient) {
        try {
          const { data: rows } = await adminClient
            .from('inquiries')
            .select('id, name, email, subject, message, status, created_at, updated_at')
            .order('created_at', { ascending: false })
            .limit(200);
          if (Array.isArray(rows) && rows.length > 0) {
            const byId = new Map<string, Record<string, any>>();
            for (const item of data.feedback) {
              if (item?.id) byId.set(String(item.id), item);
            }
            for (const row of rows) {
              byId.set(String(row.id), {
                id: String(row.id),
                name: String(row.name || ''),
                email: String(row.email || ''),
                subject: String(row.subject || ''),
                message: String(row.message || ''),
                status: row.status || 'new',
                createdAt: String(row.created_at || new Date().toISOString()),
                updatedAt: row.updated_at ? String(row.updated_at) : undefined,
              });
            }
            data.feedback = Array.from(byId.values()).sort((a, b) =>
              String(b.createdAt).localeCompare(String(a.createdAt))
            );
          }
        } catch {
          // ignore if inquiries table not created yet
        }
      }
    }
    res.json({ ok: true, data: sanitizeHubForViewer(data, isAdmin) });
  });

  app.put('/api/hub/state', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const auth = await readAdminAuthState();
      const adminSession = await resolveAdminSession(req, auth, true);
      if (!adminSession.isAdmin) {
        return res.status(401).json({ ok: false, message: 'Admin authentication required to restore backups.' });
      }
      const incoming = req.body?.data;
      if (!incoming || typeof incoming !== 'object') {
        return res.status(400).json({ ok: false, message: 'Invalid backup state payload.' });
      }
      const nextData: HubDataFile = {
        resources: Array.isArray(incoming.resources) ? incoming.resources : [],
        projects: Array.isArray(incoming.projects) ? incoming.projects : [],
        announcements: Array.isArray(incoming.announcements) ? incoming.announcements : [],
        discussions: Array.isArray(incoming.discussions) ? incoming.discussions : [],
        comments:
          incoming.comments && typeof incoming.comments === 'object' ? incoming.comments : {},
        categories: Array.isArray(incoming.categories) ? incoming.categories : [],
        reels: Array.isArray(incoming.reels) ? incoming.reels : [],
        reelComments:
          incoming.reelComments && typeof incoming.reelComments === 'object'
            ? incoming.reelComments
            : {},
        ratings: incoming.ratings && typeof incoming.ratings === 'object' ? incoming.ratings : {},
        feedback: Array.isArray(incoming.feedback) ? incoming.feedback : [],
        reports: Array.isArray(incoming.reports) ? incoming.reports : [],
        certificates:
          incoming.certificates && typeof incoming.certificates === 'object'
            ? incoming.certificates
            : {},
        siteVisits: typeof incoming.siteVisits === 'number' ? incoming.siteVisits : 1,
      };
      const syncResult = await writeHubData(nextData, extractSupabaseToken(req) || undefined);
      return res.json({
        ok: true,
        data: nextData,
        supabaseSynced: syncResult.synced,
        ...(syncResult.error ? { supabaseError: syncResult.error } : {}),
      });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to save hub state.',
      });
    }
  });

  app.post('/api/hub/visit', async (_req: ExpressRequest, res: ExpressResponse) => {
    const data = await readHubData();
    data.siteVisits = (data.siteVisits || 0) + 1;
    await writeHubData(data);
    res.json({ ok: true, totalVisits: data.siteVisits });
  });

  app.post('/api/hub/mutate', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const action = typeof req.body?.action === 'string' ? req.body.action : '';
      const auth = await readAdminAuthState();
      const adminSession = await resolveAdminSession(req, auth, true);
      const isAdmin = adminSession.isAdmin;
      if (ADMIN_MUTATION_ACTIONS.has(action) && !isAdmin) {
        return res.status(401).json({
          ok: false,
          message: 'Admin authentication required for this action.',
        });
      }
      const payload = (req.body?.payload || {}) as Record<string, any>;
      const data = await readHubData();
      const now = new Date().toISOString();
      let createdId: string | undefined;
      let extra: Record<string, unknown> | undefined;

      switch (action) {
        case 'addResource': {
          createdId = generateId('res');
          data.resources.unshift({
            ...payload,
            id: createdId,
            authorId: 'local_admin',
            downloadsCount: 0,
            rating: 0,
            ratingCount: 0,
            createdAt: now,
          });
          break;
        }
        case 'updateResource': {
          data.resources = data.resources.map((r) =>
            r.id === payload.id ? { ...r, ...payload.updates, updatedAt: now } : r
          );
          break;
        }
        case 'deleteResource': {
          data.resources = data.resources.filter((r) => r.id !== payload.id);
          delete data.ratings[payload.id];
          break;
        }
        case 'incrementDownload': {
          data.resources = data.resources.map((r) =>
            r.id === payload.id ? { ...r, downloadsCount: (r.downloadsCount || 0) + 1 } : r
          );
          break;
        }
        case 'rateResource': {
          const resourceId = String(payload.resourceId || '');
          const list = data.ratings[resourceId] || [];
          const userId = String(payload.userId || 'local');
          const idx = list.findIndex((item) => item.userId === userId || item.id === userId);
          const entry = {
            id: userId,
            resourceId,
            userId,
            userName: String(payload.userName || 'Guest'),
            userAvatar: String(payload.userAvatar || ''),
            stars: Math.max(1, Math.min(5, Math.round(Number(payload.stars) || 5))),
            review: String(payload.review || ''),
            createdAt: idx >= 0 ? list[idx].createdAt : now,
            updatedAt: now,
          };
          const nextList = idx >= 0 ? list.map((it, i) => (i === idx ? entry : it)) : [entry, ...list];
          data.ratings[resourceId] = nextList;
          const totalStars = nextList.reduce((sum, it) => sum + (Number(it.stars) || 0), 0);
          data.resources = data.resources.map((r) =>
            r.id === resourceId
              ? {
                  ...r,
                  rating: nextList.length > 0 ? totalStars / nextList.length : 0,
                  ratingCount: nextList.length,
                }
              : r
          );
          break;
        }
        case 'deleteRating': {
          const resourceId = String(payload.resourceId || '');
          const userId = String(payload.userId || '');
          const nextList = (data.ratings[resourceId] || []).filter(
            (item) => item.userId !== userId && item.id !== userId
          );
          data.ratings[resourceId] = nextList;
          const totalStars = nextList.reduce((sum, it) => sum + (Number(it.stars) || 0), 0);
          data.resources = data.resources.map((r) =>
            r.id === resourceId
              ? {
                  ...r,
                  rating: nextList.length > 0 ? totalStars / nextList.length : 0,
                  ratingCount: nextList.length,
                }
              : r
          );
          break;
        }
        case 'addProject': {
          createdId = generateId('proj');
          data.projects.unshift({
            ...payload,
            id: createdId,
            stars: 0,
            createdAt: now,
          });
          break;
        }
        case 'updateProject': {
          data.projects = data.projects.map((p) =>
            p.id === payload.id ? { ...p, ...payload.updates, updatedAt: now } : p
          );
          break;
        }
        case 'deleteProject': {
          data.projects = data.projects.filter((p) => p.id !== payload.id);
          break;
        }
        case 'toggleProjectStar': {
          const delta = payload.starred ? 1 : -1;
          data.projects = data.projects.map((p) =>
            p.id === payload.id ? { ...p, stars: Math.max(0, (p.stars || 0) + delta) } : p
          );
          break;
        }
        case 'addAnnouncement': {
          createdId = generateId('ann');
          data.announcements.unshift({
            ...payload,
            id: createdId,
            createdAt: now,
          });
          break;
        }
        case 'updateAnnouncement': {
          data.announcements = data.announcements.map((a) =>
            a.id === payload.id ? { ...a, ...payload.updates, updatedAt: now } : a
          );
          break;
        }
        case 'deleteAnnouncement': {
          data.announcements = data.announcements.filter((a) => a.id !== payload.id);
          break;
        }
        case 'addDiscussion': {
          createdId = generateId('disc');
          data.discussions.unshift({
            ...payload,
            id: createdId,
            likesCount: 0,
            repliesCount: 0,
            pinned: false,
            locked: false,
            createdAt: now,
          });
          break;
        }
        case 'updateDiscussion': {
          data.discussions = data.discussions.map((d) =>
            d.id === payload.id ? { ...d, ...payload.updates, updatedAt: now } : d
          );
          break;
        }
        case 'deleteDiscussion': {
          data.discussions = data.discussions.filter((d) => d.id !== payload.id);
          delete data.comments[payload.id];
          break;
        }
        case 'toggleDiscussionLike': {
          const delta = payload.liked ? 1 : -1;
          data.discussions = data.discussions.map((d) =>
            d.id === payload.id ? { ...d, likesCount: Math.max(0, (d.likesCount || 0) + delta) } : d
          );
          break;
        }
        case 'addComment': {
          const discussionId = String(payload.discussionId || '');
          createdId = generateId('cmt');
          const list = data.comments[discussionId] || [];
          list.push({
            ...payload.comment,
            id: createdId,
            discussionId,
            likesCount: 0,
            createdAt: now,
          });
          data.comments[discussionId] = list;
          data.discussions = data.discussions.map((d) =>
            d.id === discussionId ? { ...d, repliesCount: list.length } : d
          );
          break;
        }
        case 'deleteComment': {
          const discussionId = String(payload.discussionId || '');
          const list = (data.comments[discussionId] || []).filter((c) => c.id !== payload.commentId);
          data.comments[discussionId] = list;
          data.discussions = data.discussions.map((d) =>
            d.id === discussionId ? { ...d, repliesCount: list.length } : d
          );
          break;
        }
        case 'addCategory': {
          createdId = generateId('cat');
          data.categories.push({
            ...payload,
            id: createdId,
            createdAt: now,
          });
          break;
        }
        case 'deleteCategory': {
          data.categories = data.categories.filter((c) => c.id !== payload.id);
          break;
        }
        case 'createReel': {
          createdId = generateId('reel');
          data.reels.unshift({
            ...payload,
            id: createdId,
            likesCount: 0,
            commentsCount: 0,
            viewsCount: 0,
            createdAt: now,
          });
          break;
        }
        case 'deleteReel': {
          data.reels = data.reels.filter((r) => r.id !== payload.id);
          delete data.reelComments[payload.id];
          break;
        }
        case 'toggleReelLike': {
          const delta = payload.liked ? 1 : -1;
          data.reels = data.reels.map((r) =>
            r.id === payload.id ? { ...r, likesCount: Math.max(0, (r.likesCount || 0) + delta) } : r
          );
          break;
        }
        case 'incrementReelView': {
          data.reels = data.reels.map((r) =>
            r.id === payload.id ? { ...r, viewsCount: (r.viewsCount || 0) + 1 } : r
          );
          break;
        }
        case 'addReelComment': {
          const reelId = String(payload.reelId || '');
          createdId = generateId('rcmt');
          const list = data.reelComments[reelId] || [];
          list.push({
            ...payload.comment,
            id: createdId,
            reelId,
            createdAt: now,
          });
          data.reelComments[reelId] = list;
          data.reels = data.reels.map((r) =>
            r.id === reelId ? { ...r, commentsCount: list.length } : r
          );
          break;
        }
        case 'deleteReelComment': {
          const reelId = String(payload.reelId || '');
          const list = (data.reelComments[reelId] || []).filter((c) => c.id !== payload.commentId);
          data.reelComments[reelId] = list;
          data.reels = data.reels.map((r) =>
            r.id === reelId ? { ...r, commentsCount: list.length } : r
          );
          break;
        }
        case 'submitFeedback': {
          const name = typeof payload.name === 'string' ? payload.name.trim() : '';
          const email = typeof payload.email === 'string' ? payload.email.trim() : '';
          const subject = typeof payload.subject === 'string' ? payload.subject.trim() : '';
          const message = typeof payload.message === 'string' ? payload.message.trim() : '';
          if (!name || !email || !subject || !message) {
            return res.status(400).json({ ok: false, message: 'All inquiry fields are required.' });
          }

          createdId = crypto.randomUUID();
          const entry = {
            id: createdId,
            name: name.slice(0, 120),
            email: email.slice(0, 254),
            subject: subject.slice(0, 200),
            message: message.slice(0, 5000),
            status: 'new' as const,
            createdAt: now,
          };
          data.feedback.unshift(entry);

          const client = getSupabaseAdminClient() || getSupabasePublicClient();
          if (client) {
            let verifiedUserId: string | null = null;
            const supaJwt = (req.header('x-supabase-token') || '').trim();
            if (supaJwt) {
              try {
                const { data: userData } = await client.auth.getUser(supaJwt);
                if (userData?.user?.id) {
                  verifiedUserId = userData.user.id;
                }
              } catch {
                // ignore invalid optional user JWT
              }
            }
            try {
              await client.from('inquiries').insert({
                id: createdId,
                name: entry.name,
                email: entry.email,
                subject: entry.subject,
                message: entry.message,
                user_id: verifiedUserId,
                status: 'new',
                created_at: now,
                updated_at: now,
              });
            } catch {
              // ignore if inquiries SQL table has not been run yet
            }
          }
          break;
        }
        case 'updateFeedbackStatus': {
          data.feedback = data.feedback.map((f) =>
            f.id === payload.id ? { ...f, status: payload.status, updatedAt: now } : f
          );
          const adminClient = getSupabaseAdminClient();
          if (adminClient && typeof payload.id === 'string') {
            try {
              await adminClient
                .from('inquiries')
                .update({ status: String(payload.status || 'new'), updated_at: now })
                .eq('id', payload.id);
            } catch {
              // ignore if table not created yet
            }
          }
          break;
        }
        case 'deleteFeedback': {
          data.feedback = data.feedback.filter((f) => f.id !== payload.id);
          const adminClient = getSupabaseAdminClient();
          if (adminClient && typeof payload.id === 'string') {
            try {
              await adminClient.from('inquiries').delete().eq('id', payload.id);
            } catch {
              // ignore if table not created yet
            }
          }
          break;
        }
        case 'submitReport': {
          createdId = generateId('rep');
          data.reports.unshift({
            ...payload,
            id: createdId,
            status: 'pending',
            createdAt: now,
          });
          break;
        }
        case 'updateReportStatus': {
          data.reports = data.reports.map((r) =>
            r.id === payload.id ? { ...r, status: payload.status, updatedAt: now } : r
          );
          break;
        }
        case 'deleteReport': {
          data.reports = data.reports.filter((r) => r.id !== payload.id);
          break;
        }
        case 'publishCertificate': {
          const certId = String(payload.certId || '');
          if (!certId) {
            return res.status(400).json({ ok: false, message: 'Certificate ID required.' });
          }
          const existing = data.certificates[certId];
          data.certificates[certId] = { ...payload };
          extra = { status: existing ? 'updated' : 'published' };
          createdId = certId;
          break;
        }
        default:
          return res.status(400).json({ ok: false, message: `Unsupported action: ${action}` });
      }

      const syncResult = await writeHubData(
        data,
        isAdmin ? extractSupabaseToken(req) || undefined : undefined
      );
      return res.json({
        ok: true,
        id: createdId,
        ...(extra || {}),
        ...(isAdmin
          ? {
              supabaseSynced: syncResult.synced,
              ...(syncResult.error ? { supabaseError: syncResult.error } : {}),
            }
          : {}),
        data: sanitizeHubForViewer(data, isAdmin),
      });
    } catch (err: unknown) {
      return res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Mutation failed.',
      });
    }
  });

  const httpServer = http.createServer(app);
  attachChatService(httpServer, app, {
    filesRoot: FILES_ROOT,
    supabaseBucket: SUPABASE_BUCKET,
    getSupabaseConfig,
    getSupabasePublicClient,
    getSupabaseAdminClient,
    getAdminEmailAllowlist,
    isAdminPasscodeRequest: async (req) => {
      const auth = await readAdminAuthState();
      return isAdminAuthenticatedRequest(req, auth, true);
    },
  });

  app.get('/api/config/public', (_req: ExpressRequest, res: ExpressResponse) => {
    const cfg = getSupabaseConfig();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      supabaseUrl: cfg.url,
      supabasePublishableKey: cfg.publishableKey,
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req: ExpressRequest, res: ExpressResponse) => {
      try {
        const rawHtml = await fsp.readFile(indexHtmlPath, 'utf8');
        const cfg = getSupabaseConfig();
        const safePayload = JSON.stringify({
          supabaseUrl: cfg.url,
          supabasePublishableKey: cfg.publishableKey,
        }).replace(/</g, '\\u003c');
        const tag = `<script>window.__OBSIDIUSS_PUBLIC_CONFIG__=${safePayload};</script>`;

        const defaultOrigin = 'https://ais-pre-btt4o3gsdkb7ngnrrf5eqd-115486395813.asia-southeast1.run.app';
        const envOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
        const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
        const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
        const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        const safeHost = /^[a-zA-Z0-9.:-]+$/.test(rawHost) ? rawHost : '';
        const origin = envOrigin || (safeHost ? `${proto}://${safeHost}` : defaultOrigin);

        const safePath = /^\/[a-zA-Z0-9/_-]*$/.test(req.path || '/') ? req.path || '/' : '/';
        const pageUrl = `${origin}${safePath}`;
        const ogImageUrl = `${origin}/og-image.png`;

        let html = rawHtml
          .replace(/href="https:\/\/ais-pre-[^"]+\/"/g, `href="${pageUrl}"`)
          .replace(/content="https:\/\/ais-pre-[^"]+\/"/g, `content="${pageUrl}"`)
          .replace(/content="https:\/\/ais-pre-[^"]+\/og-image\.png"/g, `content="${ogImageUrl}"`)
          .replace(/"url":\s*"https:\/\/ais-pre-[^"]+\/"/g, `"url": "${origin}/"`)
          .replace(/"image":\s*"https:\/\/ais-pre-[^"]+\/og-image\.png"/g, `"image": "${ogImageUrl}"`);

        html = html.includes('</head>')
          ? html.replace('</head>', `    ${tag}\n  </head>`)
          : `${tag}${html}`;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(html);
      } catch {
        res.sendFile(indexHtmlPath);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`OBSIDIUSS HUB server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
