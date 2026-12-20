import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  supabase,
  isSupabaseConfigured,
  ensureSupabaseClient,
  subscribeSupabaseConfig,
} from '../utils/supabaseClient';
import { fetchProfileById, saveMyProfile } from '../utils/chatApi';
import type { UserProfile } from '../types';
import { useLocalPrefs } from './LocalPrefsContext';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  displayName: string;
  email: string;
  avatarUrl: string;
  bio: string;
  profileRevision: number;
  authModalOpen: boolean;
  openAuthModal: (initialTab?: 'signin' | 'signup' | 'magic') => void;
  closeAuthModal: () => void;
  authModalTab: 'signin' | 'signup' | 'magic';
  setAuthModalTab: (tab: 'signin' | 'signup' | 'magic') => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  sendMagicLink: (email: string) => Promise<void>;
  signInWithOAuth: (provider: 'google' | 'github') => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  updateProfile: (input: {
    displayName: string;
    bio: string;
    avatarUrl: string;
  }) => Promise<{ schemaMissing: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function extractDisplayName(user: User | null): string {
  if (!user) return 'Guest';
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const fromMeta =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    '';
  if (fromMeta) return fromMeta.slice(0, 40);
  if (user.email) return user.email.split('@')[0].slice(0, 40);
  return 'Member';
}

function extractAvatarUrl(user: User | null): string {
  if (!user) return '';
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  return typeof meta.avatar_url === 'string' ? meta.avatar_url : '';
}

function extractBio(user: User | null): string {
  if (!user) return '';
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  return typeof meta.bio === 'string' ? meta.bio.slice(0, 300) : '';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setDisplayName } = useLocalPrefs();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [configured, setConfigured] = useState<boolean>(isSupabaseConfigured);
  const [loading, setLoading] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [profileRevision, setProfileRevision] = useState(0);
  const [profileRow, setProfileRow] = useState<UserProfile | null>(null);

  const syncUserToLocalPrefs = useCallback(
    (nextUser: User | null) => {
      if (nextUser) {
        setDisplayName(extractDisplayName(nextUser));
      }
    },
    [setDisplayName]
  );

  // Keep avatar, bio, and display name synced with the authoritative public.profiles row
  useEffect(() => {
    if (!user?.id) {
      setProfileRow(null);
      return;
    }
    let cancelled = false;
    void fetchProfileById(user.id, session?.access_token || null)
      .then((res) => {
        if (cancelled) return;
        if (res.profile) {
          setProfileRow(res.profile);
          if (res.profile.displayName) {
            setDisplayName(res.profile.displayName);
          }
        }
      })
      .catch(() => {
        // Keep auth metadata fallback if profile fetch fails transiently
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, session?.access_token, profileRevision, setDisplayName]);

  useEffect(() => {
    let mounted = true;
    let unsubscribeAuth: (() => void) | null = null;

    const attachClient = () => {
      const client = supabase;
      if (!client || !mounted) return;
      setConfigured(true);

      client.auth
        .getSession()
        .then(({ data }) => {
          if (!mounted) return;
          setSession(data.session ?? null);
          setUser(data.session?.user ?? null);
          syncUserToLocalPrefs(data.session?.user ?? null);
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });

      const { data: sub } = client.auth.onAuthStateChange((_event, nextSession) => {
        if (!mounted) return;
        setSession(nextSession ?? null);
        setUser(nextSession?.user ?? null);
        syncUserToLocalPrefs(nextSession?.user ?? null);
        setLoading(false);
      });
      unsubscribeAuth = () => sub.subscription.unsubscribe();
    };

    const unsubConfig = subscribeSupabaseConfig(() => {
      if (!unsubscribeAuth && supabase) {
        attachClient();
      }
    });

    if (supabase) {
      attachClient();
    } else {
      void ensureSupabaseClient().then((client) => {
        if (!mounted) return;
        if (client && !unsubscribeAuth) {
          attachClient();
        } else if (!client) {
          setConfigured(false);
          setLoading(false);
        }
      });
    }

    return () => {
      mounted = false;
      unsubConfig();
      unsubscribeAuth?.();
    };
  }, [syncUserToLocalPrefs]);

  const openAuthModal = useCallback((initialTab: 'signin' | 'signup' | 'magic' = 'signin') => {
    setAuthModalTab(initialTab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase Auth is not configured.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data.session?.user) {
      setSession(data.session);
      setUser(data.session.user);
      syncUserToLocalPrefs(data.session.user);
    }
  }, [syncUserToLocalPrefs]);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, name?: string) => {
      if (!supabase) throw new Error('Supabase Auth is not configured.');
      const cleanName = (name || '').trim().slice(0, 40);
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: cleanName ? { display_name: cleanName } : undefined,
        },
      });
      if (error) throw new Error(error.message);
      if (data.session?.user) {
        setSession(data.session);
        setUser(data.session.user);
        syncUserToLocalPrefs(data.session.user);
        return { needsEmailConfirmation: false };
      }
      return { needsEmailConfirmation: true };
    },
    [syncUserToLocalPrefs]
  );

  const sendMagicLink = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Supabase Auth is not configured.');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const signInWithOAuth = useCallback(async (provider: 'google' | 'github') => {
    if (!supabase) throw new Error('Supabase Auth is not configured.');
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const updateProfile = useCallback(
    async (input: { displayName: string; bio: string; avatarUrl: string }) => {
      if (!supabase) throw new Error('Supabase Auth is not configured.');
      const cleanName = input.displayName.trim().slice(0, 40);
      const cleanBio = input.bio.trim().slice(0, 300);
      const cleanAvatar = input.avatarUrl.trim();
      if (!cleanName) throw new Error('Display name cannot be empty.');

      const { data, error } = await supabase.auth.updateUser({
        data: {
          display_name: cleanName,
          bio: cleanBio,
          avatar_url: cleanAvatar,
        },
      });
      if (error) throw new Error(error.message);

      let schemaMissing = false;
      const activeToken = session?.access_token;
      if (activeToken) {
        const res = await saveMyProfile(activeToken, {
          displayName: cleanName,
          bio: cleanBio,
          avatarUrl: cleanAvatar,
        });
        schemaMissing = res.schemaMissing;
        if (res.profile) {
          setProfileRow(res.profile);
        }
      }

      if (data.user) {
        setUser(data.user);
        setDisplayName(cleanName);
        setProfileRevision((r) => r + 1);
      }
      return { schemaMissing };
    },
    [session?.access_token, setDisplayName]
  );

  const effectiveDisplayName = profileRow?.displayName || extractDisplayName(user);
  const effectiveAvatarUrl = profileRow?.avatarUrl || extractAvatarUrl(user);
  const effectiveBio = profileRow?.bio !== undefined && profileRow.bio !== '' ? profileRow.bio : extractBio(user);

  const updateProfileName = useCallback(
    async (name: string) => {
      await updateProfile({
        displayName: name,
        bio: effectiveBio,
        avatarUrl: effectiveAvatarUrl,
      });
    },
    [updateProfile, effectiveBio, effectiveAvatarUrl]
  );

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
    setProfileRow(null);
    setDisplayName('Guest');
  }, [setDisplayName]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        loading,
        isConfigured: configured,
        isAuthenticated: Boolean(user),
        displayName: effectiveDisplayName,
        email: user?.email || '',
        avatarUrl: effectiveAvatarUrl,
        bio: effectiveBio,
        profileRevision,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        authModalTab,
        setAuthModalTab,
        signInWithEmail,
        signUpWithEmail,
        sendMagicLink,
        signInWithOAuth,
        updateProfileName,
        updateProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
