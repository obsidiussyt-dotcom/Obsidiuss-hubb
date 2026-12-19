import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

interface RuntimePublicConfig {
  supabaseUrl?: string;
  supabasePublishableKey?: string;
}

declare global {
  interface Window {
    __OBSIDIUSS_PUBLIC_CONFIG__?: RuntimePublicConfig;
  }
}

const DEFAULT_SUPABASE_URL = 'https://zxgpwbprvkyvgfvdiqmk.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_lCmoIhAQIEnzfYFx0d7png_SrTqepJF';

function readInitialConfig(): { url: string; key: string } {
  const runtimeCfg =
    typeof window !== 'undefined' ? window.__OBSIDIUSS_PUBLIC_CONFIG__ : undefined;
  const envUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
  const envKey = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
  const runtimeUrl = normalizeSupabaseUrl(runtimeCfg?.supabaseUrl);
  const runtimeKey = String(runtimeCfg?.supabasePublishableKey || '').trim();
  return {
    url: envUrl || runtimeUrl || DEFAULT_SUPABASE_URL,
    key: envKey || runtimeKey || DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  };
}

function createBrowserSupabaseClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'obsidiuss_supabase_auth',
    },
  });
}

const initial = readInitialConfig();

export let SUPABASE_PROJECT_URL = initial.url;
export let isSupabaseConfigured = Boolean(initial.url && initial.key);
export let supabase: SupabaseClient | null = isSupabaseConfigured
  ? createBrowserSupabaseClient(initial.url, initial.key)
  : null;

const listeners = new Set<() => void>();
let hydratePromise: Promise<SupabaseClient | null> | null = null;

export function subscribeSupabaseConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyConfigListeners() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

/**
 * Ensures the browser Supabase client is initialized even on deployed builds
 * where VITE_* env vars were not baked in at build time.
 */
export async function ensureSupabaseClient(): Promise<SupabaseClient | null> {
  if (supabase) return supabase;
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    try {
      const res = await fetch('/api/config/public', { cache: 'no-store' });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        supabaseUrl?: string;
        supabasePublishableKey?: string;
      };
      const url = normalizeSupabaseUrl(json?.supabaseUrl);
      const key = String(json?.supabasePublishableKey || '').trim();
      if (!url || !key) return null;

      SUPABASE_PROJECT_URL = url;
      isSupabaseConfigured = true;
      supabase = createBrowserSupabaseClient(url, key);
      notifyConfigListeners();
      return supabase;
    } catch {
      return null;
    } finally {
      hydratePromise = null;
    }
  })();

  return hydratePromise;
}
