import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { DownloadActivityItem } from '../types';

const PREFS_KEY = 'obsidiuss_local_prefs_v1';

interface LocalPrefsState {
  displayName: string;
  bookmarks: string[];
  downloadActivity: DownloadActivityItem[];
  likedDiscussionIds: string[];
  likedReelIds: string[];
  starredProjectIds: string[];
}

const DEFAULT_PREFS: LocalPrefsState = {
  displayName: 'Guest',
  bookmarks: [],
  downloadActivity: [],
  likedDiscussionIds: [],
  likedReelIds: [],
  starredProjectIds: [],
};

function loadPrefs(): LocalPrefsState {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPrefsState>;
    return {
      displayName: typeof parsed.displayName === 'string' && parsed.displayName.trim() ? parsed.displayName : 'Guest',
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      downloadActivity: Array.isArray(parsed.downloadActivity) ? parsed.downloadActivity : [],
      likedDiscussionIds: Array.isArray(parsed.likedDiscussionIds) ? parsed.likedDiscussionIds : [],
      likedReelIds: Array.isArray(parsed.likedReelIds) ? parsed.likedReelIds : [],
      starredProjectIds: Array.isArray(parsed.starredProjectIds) ? parsed.starredProjectIds : [],
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

interface LocalPrefsContextType {
  displayName: string;
  setDisplayName: (name: string) => void;
  bookmarks: string[];
  toggleBookmark: (resourceId: string) => boolean;
  downloadActivity: DownloadActivityItem[];
  recordDownload: (
    resourceId: string,
    meta?: { title: string; version?: string; category?: string }
  ) => void;
  clearDownloadHistory: () => void;
  likedDiscussionIds: Set<string>;
  markDiscussionLiked: (id: string, liked: boolean) => void;
  likedReelIds: Set<string>;
  markReelLiked: (id: string, liked: boolean) => void;
  starredProjectIds: Set<string>;
  markProjectStarred: (id: string, starred: boolean) => void;
}

const LocalPrefsContext = createContext<LocalPrefsContextType | undefined>(undefined);

export const LocalPrefsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<LocalPrefsState>(() => loadPrefs());

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  const setDisplayName = useCallback((name: string) => {
    const clean = name.trim().slice(0, 40) || 'Guest';
    setPrefs((prev) => ({ ...prev, displayName: clean }));
  }, []);

  const toggleBookmark = useCallback(
    (resourceId: string): boolean => {
      const exists = prefs.bookmarks.includes(resourceId);
      setPrefs((prev) => ({
        ...prev,
        bookmarks: exists
          ? prev.bookmarks.filter((id) => id !== resourceId)
          : [resourceId, ...prev.bookmarks],
      }));
      return !exists;
    },
    [prefs.bookmarks]
  );

  const recordDownload = useCallback(
    (resourceId: string, meta?: { title: string; version?: string; category?: string }) => {
      const entry: DownloadActivityItem = {
        resourceId,
        resourceTitle: meta?.title || 'Resource',
        resourceVersion: meta?.version,
        resourceCategory: meta?.category,
        downloadedAt: new Date().toISOString(),
      };
      setPrefs((prev) => ({
        ...prev,
        downloadActivity: [
          entry,
          ...prev.downloadActivity.filter((item) => item.resourceId !== resourceId),
        ].slice(0, 50),
      }));
    },
    []
  );

  const clearDownloadHistory = useCallback(() => {
    setPrefs((prev) => ({ ...prev, downloadActivity: [] }));
  }, []);

  const markDiscussionLiked = useCallback((id: string, liked: boolean) => {
    setPrefs((prev) => ({
      ...prev,
      likedDiscussionIds: liked
        ? Array.from(new Set([...prev.likedDiscussionIds, id]))
        : prev.likedDiscussionIds.filter((item) => item !== id),
    }));
  }, []);

  const markReelLiked = useCallback((id: string, liked: boolean) => {
    setPrefs((prev) => ({
      ...prev,
      likedReelIds: liked
        ? Array.from(new Set([...prev.likedReelIds, id]))
        : prev.likedReelIds.filter((item) => item !== id),
    }));
  }, []);

  const markProjectStarred = useCallback((id: string, starred: boolean) => {
    setPrefs((prev) => ({
      ...prev,
      starredProjectIds: starred
        ? Array.from(new Set([...prev.starredProjectIds, id]))
        : prev.starredProjectIds.filter((item) => item !== id),
    }));
  }, []);

  return (
    <LocalPrefsContext.Provider
      value={{
        displayName: prefs.displayName,
        setDisplayName,
        bookmarks: prefs.bookmarks,
        toggleBookmark,
        downloadActivity: prefs.downloadActivity,
        recordDownload,
        clearDownloadHistory,
        likedDiscussionIds: new Set(prefs.likedDiscussionIds),
        markDiscussionLiked,
        likedReelIds: new Set(prefs.likedReelIds),
        markReelLiked,
        starredProjectIds: new Set(prefs.starredProjectIds),
        markProjectStarred,
      }}
    >
      {children}
    </LocalPrefsContext.Provider>
  );
};

export function useLocalPrefs() {
  const ctx = useContext(LocalPrefsContext);
  if (!ctx) throw new Error('useLocalPrefs must be used inside LocalPrefsProvider');
  return ctx;
}
