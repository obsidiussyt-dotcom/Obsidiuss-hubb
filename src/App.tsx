/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { ArrowUp } from 'lucide-react';
import { LocalPrefsProvider } from './context/LocalPrefsContext';
import { AuthProvider } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';
import { ToastProvider } from './context/ToastContext';
import { ChatAlertsProvider } from './context/ChatAlertsContext';
import { AdGateProvider } from './context/AdGateContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/PWAControls';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SupabaseAuthModal } from './components/SupabaseAuthModal';
import { BannerAd728x90 } from './components/BannerAd728x90';
import { BannerAd320x50 } from './components/BannerAd320x50';
import { SmartLinkAd } from './components/SmartLinkAd';
import { NativeBannerAd } from './components/NativeBannerAd';
import { HomeView } from './views/HomeView';
import { Resource, ResourceCategory } from './types';

const ResourcesView = lazy(() =>
  import('./views/ResourcesView').then((m) => ({ default: m.ResourcesView }))
);
const ProjectsView = lazy(() =>
  import('./views/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const CommunityView = lazy(() =>
  import('./views/CommunityView').then((m) => ({ default: m.CommunityView }))
);
const ReelsView = lazy(() =>
  import('./views/ReelsView').then((m) => ({ default: m.ReelsView }))
);
const AnnouncementsView = lazy(() =>
  import('./views/AnnouncementsView').then((m) => ({ default: m.AnnouncementsView }))
);
const AboutView = lazy(() =>
  import('./views/AboutView').then((m) => ({ default: m.AboutView }))
);
const ContactView = lazy(() =>
  import('./views/ContactView').then((m) => ({ default: m.ContactView }))
);
const VaultView = lazy(() =>
  import('./views/VaultView').then((m) => ({ default: m.VaultView }))
);
const AdminDashboardView = lazy(() =>
  import('./views/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView }))
);
const NotFoundView = lazy(() =>
  import('./views/NotFoundView').then((m) => ({ default: m.NotFoundView }))
);
const ScannerView = lazy(() =>
  import('./views/ScannerView').then((m) => ({ default: m.ScannerView }))
);
const UploadsView = lazy(() =>
  import('./views/UploadsView').then((m) => ({ default: m.UploadsView }))
);
const ProfileView = lazy(() =>
  import('./views/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const ChatView = lazy(() =>
  import('./views/ChatView').then((m) => ({ default: m.ChatView }))
);
const PublicProfileView = lazy(() =>
  import('./views/PublicProfileView').then((m) => ({ default: m.PublicProfileView }))
);

const DownloadModal = lazy(() =>
  import('./components/DownloadModal').then((m) => ({ default: m.DownloadModal }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);
const ReportModal = lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);
const CommunityRulesModal = lazy(() =>
  import('./components/CommunityRulesModal').then((m) => ({ default: m.CommunityRulesModal }))
);

export interface NavigateOptions {
  category?: ResourceCategory;
  search?: string;
  resourceId?: string;
  threadId?: string;
  reelId?: string;
  verifyCert?: string;
  scannerMode?: 'file' | 'paste' | 'verify';
  userId?: string;
  chatSection?: 'chat' | 'discussions';
}

const VALID_TABS = new Set([
  'home',
  'uploads',
  'chat',
  'profile',
  'user',
  'resources',
  'projects',
  'reels',
  'vault',
  'community',
  'announcements',
  'about',
  'contact',
  'admin',
  'scanner',
]);

const TAB_META: Record<string, { title: string; description: string }> = {
  home: {
    title: 'OBSIDIUSS HUB — Verified Software, Mods & Community Uploads',
    description:
      'Discover tested Minecraft builds, Android apps, PC tools, open-source projects, and community uploads. Scan files for safety, save favorites, and share releases on OBSIDIUSS HUB.',
  },
  resources: {
    title: 'Downloads | OBSIDIUSS HUB',
    description:
      'Official Minecraft mods, clients, Android apps, PC software, source code, and developer guides published by Obsidiuss.',
  },
  uploads: {
    title: 'Public Uploads | OBSIDIUSS HUB',
    description:
      'Browse and share community software, mods, APKs, scripts, and files linked to Supabase member accounts.',
  },
  profile: {
    title: 'Member Profile | OBSIDIUSS HUB',
    description:
      'Customize your avatar and bio, and manage your liked uploads, saved items, and public files on OBSIDIUSS HUB.',
  },
  chat: {
    title: 'Chat & Discussions | OBSIDIUSS HUB',
    description:
      'Join real-time community groups, browse forum discussions, message members directly, and explore avatars and bios on OBSIDIUSS HUB.',
  },
  user: {
    title: 'Member Profile | OBSIDIUSS HUB',
    description:
      'View a community member profile, bio, and public uploads on OBSIDIUSS HUB.',
  },
  projects: {
    title: 'Projects | OBSIDIUSS HUB',
    description:
      'Standalone game clients, native Android utilities, and open-source tools engineered by Obsidiuss.',
  },
  reels: {
    title: 'Reels & Dev Clips | OBSIDIUSS HUB',
    description:
      'Short developer demos, benchmarks, mod previews, and walkthroughs from Obsidiuss.',
  },
  vault: {
    title: 'File Vault | OBSIDIUSS HUB',
    description:
      'Direct file archive and backup exports for releases, images, and shared assets.',
  },
  community: {
    title: 'Community Forum | OBSIDIUSS HUB',
    description:
      'Join community discussions, ask for setup support, and share feedback.',
  },
  announcements: {
    title: 'Devlogs & Updates | OBSIDIUSS HUB',
    description:
      'Technical devlogs, release notes, and platform updates from Obsidiuss.',
  },
  about: {
    title: 'About Obsidiuss | OBSIDIUSS HUB',
    description:
      'Learn about Obsidiuss, development principles, verified builds, and official channels.',
  },
  contact: {
    title: 'Contact | OBSIDIUSS HUB',
    description:
      'Direct bug reports, feature suggestions, and project inquiries for Obsidiuss.',
  },
  admin: {
    title: 'Manage Hub | OBSIDIUSS HUB',
    description: 'Manage resources, projects, announcements, files, and community content.',
  },
  scanner: {
    title: 'Malware Scanner | OBSIDIUSS HUB',
    description:
      'Inspect archives, Minecraft mods, APKs, and Windows .NET binaries for suspicious code and obfuscation.',
  },
  '404': {
    title: 'Page Not Found | OBSIDIUSS HUB',
    description: 'The requested page could not be found on OBSIDIUSS HUB.',
  },
};

export function buildHref(tab: string, options?: NavigateOptions): string {
  const basePath = tab === 'home' ? '/' : `/${tab}`;
  if (!options) return basePath;
  const params = new URLSearchParams();
  if (options.category && options.category !== 'all') params.set('category', options.category);
  if (options.search?.trim()) params.set('q', options.search.trim());
  if (options.resourceId) params.set('resource', options.resourceId);
  if (options.threadId) params.set('thread', options.threadId);
  if (options.reelId) params.set('reel', options.reelId);
  if (options.verifyCert) params.set('cert', options.verifyCert);
  if (options.scannerMode) params.set('mode', options.scannerMode);
  if (options.userId) params.set('user', options.userId);
  if (options.chatSection === 'discussions') params.set('section', 'discussions');
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function getTabFromPath(pathname: string): string {
  const clean = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!clean) return 'home';
  if (clean === 'dashboard') return 'vault';
  if (clean === 'properties') return 'uploads';
  if (clean === 'community') return 'chat';
  if (clean.startsWith('u/') && clean.length > 2) return 'user';
  if (VALID_TABS.has(clean)) return clean;
  return '404';
}

function readUserIdFromPath(pathname: string): string | null {
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  if (clean.toLowerCase().startsWith('u/') && clean.length > 2) {
    return decodeURIComponent(clean.slice(2));
  }
  return null;
}

function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const scannerMode: 'file' | 'paste' | 'verify' | null =
    modeParam === 'file' || modeParam === 'paste' || modeParam === 'verify'
      ? modeParam
      : null;
  const pathIsCommunity = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase() === 'community';
  const chatSection: 'chat' | 'discussions' =
    pathIsCommunity || params.get('section') === 'discussions' ? 'discussions' : 'chat';
  return {
    category: (params.get('category') as ResourceCategory) || 'all',
    search: params.get('q') || '',
    resourceId: params.get('resource') || null,
    threadId: params.get('thread') || null,
    reelId: params.get('reel') || null,
    verifyCert: params.get('cert') || null,
    scannerMode,
    userId: params.get('user') || readUserIdFromPath(window.location.pathname) || null,
    chatSection,
  };
}

function MainApp() {
  const { resources } = useData();
  const initialParams = readUrlParams();

  const [currentTab, setCurrentTabState] = useState<string>(() =>
    getTabFromPath(window.location.pathname)
  );
  const [resourceCategory, setResourceCategory] = useState<ResourceCategory>(
    initialParams.category
  );
  const [resourceSearch, setResourceSearch] = useState<string>(initialParams.search);
  const [pendingResourceId, setPendingResourceId] = useState<string | null>(
    initialParams.resourceId
  );
  const [communityThreadId, setCommunityThreadId] = useState<string | null>(
    initialParams.threadId
  );
  const [pendingReelId, setPendingReelId] = useState<string | null>(initialParams.reelId);
  const [pendingVerifyCert, setPendingVerifyCert] = useState<string | null>(
    initialParams.verifyCert
  );
  const [scannerMode, setScannerMode] = useState<'file' | 'paste' | 'verify' | null>(
    initialParams.scannerMode
  );
  const [publicUserId, setPublicUserId] = useState<string | null>(initialParams.userId);
  const [chatSection, setChatSection] = useState<'chat' | 'discussions'>(initialParams.chatSection);

  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [reportState, setReportState] = useState<{
    isOpen: boolean;
    targetId: string;
    targetTitle: string;
    targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel';
  }>({
    isOpen: false,
    targetId: '',
    targetTitle: '',
    targetType: 'resource',
  });

  const navigateTo = useCallback((tab: string, options?: NavigateOptions) => {
    const resolvedTab =
      tab === 'dashboard'
        ? 'vault'
        : tab === 'properties'
        ? 'uploads'
        : tab === 'community'
        ? 'chat'
        : tab;
    setCurrentTabState(resolvedTab);

    const nextOptions: NavigateOptions | undefined =
      tab === 'community'
        ? { ...options, chatSection: 'discussions' }
        : options;

    if (resolvedTab === 'resources') {
      setResourceCategory(nextOptions?.category ?? 'all');
      setResourceSearch(nextOptions?.search ?? '');
      if (nextOptions?.resourceId) {
        setPendingResourceId(nextOptions.resourceId);
      }
    } else if (resolvedTab === 'chat') {
      setChatSection(nextOptions?.chatSection ?? (tab === 'community' ? 'discussions' : 'chat'));
      if (nextOptions?.threadId !== undefined) {
        setCommunityThreadId(nextOptions.threadId ?? null);
      }
    } else if (resolvedTab === 'user') {
      setPublicUserId(nextOptions?.userId ?? null);
    } else if (resolvedTab === 'reels') {
      setPendingReelId(nextOptions?.reelId ?? null);
    } else if (resolvedTab === 'scanner') {
      setPendingVerifyCert(nextOptions?.verifyCert ?? null);
      setScannerMode(nextOptions?.scannerMode ?? (nextOptions?.verifyCert ? 'verify' : null));
    }

    const targetUrl = buildHref(resolvedTab, nextOptions);
    const currentUrl = window.location.pathname + window.location.search;
    if (currentUrl !== targetUrl) {
      window.history.pushState({ tab: resolvedTab, options: nextOptions }, '', targetUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setCurrentTab = useCallback(
    (tab: string) => {
      navigateTo(tab);
    },
    [navigateTo]
  );

  useEffect(() => {
    if (pendingResourceId && resources.length > 0) {
      const match = resources.find((r) => r.id === pendingResourceId);
      if (match) {
        setSelectedResource(match);
      }
      setPendingResourceId(null);
    }
  }, [pendingResourceId, resources]);

  useEffect(() => {
    const handlePopState = () => {
      const nextTab = getTabFromPath(window.location.pathname);
      const params = readUrlParams();
      setCurrentTabState(nextTab);
      setResourceCategory(params.category);
      setResourceSearch(params.search);
      setCommunityThreadId(params.threadId);
      setPendingReelId(params.reelId);
      setPendingVerifyCert(params.verifyCert);
      setScannerMode(params.scannerMode);
      setPublicUserId(params.userId);
      setChatSection(params.chatSection);
      if (params.resourceId) {
        const match = resources.find((r) => r.id === params.resourceId);
        setSelectedResource(match || null);
      } else {
        setSelectedResource(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [resources]);

  useEffect(() => {
    const meta = TAB_META[currentTab] || TAB_META['404'];
    document.title = selectedResource
      ? `${selectedResource.title} (${selectedResource.version}) | OBSIDIUSS HUB`
      : meta.title;

    const descTag = document.querySelector('meta[name="description"]');
    if (descTag) {
      descTag.setAttribute(
        'content',
        selectedResource ? selectedResource.description.slice(0, 155) : meta.description
      );
    }

    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = window.location.origin + window.location.pathname;
  }, [currentTab, selectedResource]);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectResource = useCallback(
    (resource: Resource) => {
      setSelectedResource(resource);
      if (currentTab === 'resources') {
        const nextUrl = buildHref('resources', {
          category: resourceCategory !== 'all' ? resourceCategory : undefined,
          search: resourceSearch || undefined,
          resourceId: resource.id,
        });
        window.history.replaceState(null, '', nextUrl);
      }
    },
    [currentTab, resourceCategory, resourceSearch]
  );

  const handleCloseResourceModal = useCallback(() => {
    setSelectedResource(null);
    if (new URLSearchParams(window.location.search).has('resource')) {
      const cleanUrl =
        currentTab === 'resources'
          ? buildHref('resources', {
              category: resourceCategory !== 'all' ? resourceCategory : undefined,
              search: resourceSearch || undefined,
            })
          : buildHref(currentTab);
      window.history.replaceState(null, '', cleanUrl);
    }
  }, [currentTab, resourceCategory, resourceSearch]);

  const handleThreadChange = useCallback(
    (threadId: string | null) => {
      setCommunityThreadId(threadId);
      if (currentTab === 'chat') {
        const nextUrl = buildHref('chat', {
          chatSection: 'discussions',
          ...(threadId ? { threadId } : {}),
        });
        if (window.location.pathname + window.location.search !== nextUrl) {
          window.history.pushState({ tab: 'chat', chatSection: 'discussions', threadId }, '', nextUrl);
        }
      }
    },
    [currentTab]
  );

  const openReport = (
    targetId: string,
    targetTitle: string,
    targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel' = 'resource'
  ) => {
    setReportState({
      isOpen: true,
      targetId,
      targetTitle,
      targetType,
    });
  };

  const closeReport = () => {
    setReportState((prev) => ({ ...prev, isOpen: false }));
  };

  const showAds = !['admin', 'chat', 'profile', 'user'].includes(currentTab);

  return (
    <div className="min-h-screen bg-white text-zinc-950 flex flex-col selection:bg-blue-700/15 selection:text-blue-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-blue-700 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onNavigate={navigateTo}
        openSearch={() => setIsSearchOpen(true)}
        onOpenRules={() => setIsRulesOpen(true)}
      />

      <main id="main-content" className="flex-1">
        {currentTab === 'home' && (
          <HomeView
            setCurrentTab={setCurrentTab}
            onNavigate={navigateTo}
            onSelectResource={handleSelectResource}
          />
        )}

        <Suspense
          fallback={
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 min-h-[45vh]">
              <div className="h-6 w-40 bg-slate-100 rounded mb-6" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="h-44 border border-slate-200 rounded-md bg-slate-50" />
                <div className="h-44 border border-slate-200 rounded-md bg-slate-50" />
                <div className="h-44 border border-slate-200 rounded-md bg-slate-50" />
              </div>
            </div>
          }
        >
          {currentTab === 'resources' && (
            <ResourcesView
              onSelectResource={handleSelectResource}
              initialCategory={resourceCategory}
              initialSearch={resourceSearch}
              onFilterChange={(cat, q) => {
                setResourceCategory(cat);
                setResourceSearch(q);
                const nextUrl = buildHref('resources', {
                  category: cat !== 'all' ? cat : undefined,
                  search: q || undefined,
                });
                window.history.replaceState(null, '', nextUrl);
              }}
              onNavigate={navigateTo}
            />
          )}

          {currentTab === 'projects' && (
            <ProjectsView setCurrentTab={setCurrentTab} onNavigate={navigateTo} />
          )}

          {currentTab === 'reels' && (
            <ReelsView initialReelId={pendingReelId} onOpenReport={openReport} />
          )}

          {currentTab === 'vault' && (
            <VaultView onSelectResource={handleSelectResource} onNavigate={navigateTo} />
          )}

          {currentTab === 'community' && (
            <CommunityView
              onOpenReport={openReport}
              onOpenRules={() => setIsRulesOpen(true)}
              selectedThreadId={communityThreadId}
              onThreadChange={handleThreadChange}
              onNavigate={navigateTo}
            />
          )}

          {currentTab === 'announcements' && <AnnouncementsView onNavigate={navigateTo} />}

          {currentTab === 'about' && (
            <AboutView onNavigate={navigateTo} onOpenRules={() => setIsRulesOpen(true)} />
          )}

          {currentTab === 'contact' && (
            <ContactView onNavigate={navigateTo} onOpenRules={() => setIsRulesOpen(true)} />
          )}

          {currentTab === 'admin' && <AdminDashboardView setCurrentTab={setCurrentTab} />}

          {currentTab === 'scanner' && (
            <ScannerView initialVerifyQuery={pendingVerifyCert} initialMode={scannerMode} />
          )}

          {currentTab === 'uploads' && <UploadsView onNavigate={navigateTo} />}

          {currentTab === 'chat' && (
            <ChatView
              onNavigate={navigateTo}
              initialSection={chatSection}
              selectedThreadId={communityThreadId}
              onThreadChange={handleThreadChange}
              onOpenReport={openReport}
              onOpenRules={() => setIsRulesOpen(true)}
            />
          )}

          {currentTab === 'profile' && <ProfileView onNavigate={navigateTo} />}

          {currentTab === 'user' &&
            (publicUserId ? (
              <PublicProfileView userId={publicUserId} onNavigate={navigateTo} />
            ) : (
              <NotFoundView
                onNavigate={navigateTo}
                onGoHome={() => setCurrentTab('home')}
                onGoResources={() => setCurrentTab('resources')}
              />
            ))}

          {currentTab === '404' && (
            <NotFoundView
              onNavigate={navigateTo}
              onGoHome={() => setCurrentTab('home')}
              onGoResources={() => setCurrentTab('resources')}
            />
          )}
        </Suspense>

        {showAds && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-2 space-y-3">
            <NativeBannerAd />
            <SmartLinkAd />
            <BannerAd320x50 />
            <BannerAd728x90 />
          </div>
        )}
      </main>

      <Footer
        setCurrentTab={setCurrentTab}
        onNavigate={navigateTo}
        onOpenRules={() => setIsRulesOpen(true)}
      />

      <MobileBottomNav currentTab={currentTab} setCurrentTab={setCurrentTab} />

      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-16 md:bottom-6 right-4 sm:right-6 z-40 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md bg-white hover:bg-zinc-950 text-zinc-900 hover:text-white border border-slate-300 hover:border-zinc-950 transition-colors"
          aria-label="Scroll to top"
          title="Back to top"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
      )}

      <OfflineBanner />

      <Suspense fallback={null}>
        {selectedResource && (
          <DownloadModal
            resource={selectedResource}
            onClose={handleCloseResourceModal}
            onOpenReport={(id, title, type = 'resource') => openReport(id, title, type)}
            onNavigate={navigateTo}
          />
        )}

        {isSearchOpen && (
          <GlobalSearchModal
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            onSelectResource={handleSelectResource}
            onNavigateTab={navigateTo}
          />
        )}

        {isRulesOpen && (
          <CommunityRulesModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} />
        )}

        {reportState.isOpen && (
          <ReportModal
            isOpen={reportState.isOpen}
            onClose={closeReport}
            targetId={reportState.targetId}
            targetTitle={reportState.targetTitle}
            targetType={reportState.targetType}
          />
        )}
      </Suspense>

      <SupabaseAuthModal onOpenProfile={() => navigateTo('profile')} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LocalPrefsProvider>
        <AuthProvider>
          <DataProvider>
            <ToastProvider>
              <ChatAlertsProvider>
                <AdGateProvider>
                  <MainApp />
                </AdGateProvider>
              </ChatAlertsProvider>
            </ToastProvider>
          </DataProvider>
        </AuthProvider>
      </LocalPrefsProvider>
    </ErrorBoundary>
  );
}
