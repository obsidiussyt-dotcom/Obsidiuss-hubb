/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { ArrowUp } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider, useData } from './context/DataContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineBanner } from './components/PWAControls';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileBottomNav } from './components/MobileBottomNav';
import { BannerAd728x90 } from './components/BannerAd728x90';
import { BannerAd320x50 } from './components/BannerAd320x50';
import { SmartLinkAd } from './components/SmartLinkAd';
import { NativeBannerAd } from './components/NativeBannerAd';
import { PopunderAd } from './components/PopunderAd';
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
const ChatView = lazy(() =>
  import('./views/ChatView').then((m) => ({ default: m.ChatView }))
);
const SignInView = lazy(() =>
  import('./views/SignInView').then((m) => ({ default: m.SignInView }))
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
const UserDashboardView = lazy(() =>
  import('./views/UserDashboardView').then((m) => ({ default: m.UserDashboardView }))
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

const DownloadModal = lazy(() =>
  import('./components/DownloadModal').then((m) => ({ default: m.DownloadModal }))
);
const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({ default: m.GlobalSearchModal }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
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
  dmThreadId?: string;
}

const VALID_TABS = new Set([
  'home',
  'resources',
  'projects',
  'reels',
  'chat',
  'dms',
  'community',
  'announcements',
  'about',
  'contact',
  'dashboard',
  'admin',
  'signin',
  'scanner',
]);

const TAB_META: Record<string, { title: string; description: string }> = {
  home: {
    title: 'OBSIDIUSS HUB: Software & Systems Portfolio',
    description:
      'Verified downloads for Minecraft packages, JVM optimizations, Android utilities, open source software, and developer tools by Obsidiuss.',
  },
  resources: {
    title: 'Software Releases & Downloads | OBSIDIUSS',
    description:
      'Download Minecraft mods, clients, Android apps, PC software, source code, and developer guides by Obsidiuss.',
  },
  projects: {
    title: 'Projects | OBSIDIUSS',
    description:
      'Standalone game clients, native Android utilities, and open source applications developed by Obsidiuss.',
  },
  reels: {
    title: 'Reels & Dev Clips | OBSIDIUSS',
    description:
      'Short developer demos, benchmarks, mod previews, and walkthroughs from Obsidiuss.',
  },
  chat: {
    title: 'Live Chat | OBSIDIUSS',
    description:
      'Real-time community chat channels across Minecraft development, Android, and technical help.',
  },
  dms: {
    title: 'Direct Messages | OBSIDIUSS',
    description:
      'Private real-time messaging between registered OBSIDIUSS HUB members.',
  },
  community: {
    title: 'Community Forum | OBSIDIUSS',
    description:
      'Join community discussions, ask for mod setup support, and share feedback with members.',
  },
  announcements: {
    title: 'Devlogs & Updates | OBSIDIUSS',
    description:
      'Technical devlogs, release notes, and architecture updates from Obsidiuss.',
  },
  about: {
    title: 'About Obsidiuss: Developer & Maintainer',
    description:
      'Learn about Obsidiuss, development principles, verified downloads, and project links.',
  },
  contact: {
    title: 'Contact | OBSIDIUSS',
    description:
      'Direct bug reports, feature suggestions, and project inquiries for Obsidiuss.',
  },
  dashboard: {
    title: 'Member Dashboard | OBSIDIUSS',
    description:
      'Manage profile settings, bookmarked resources, download history, and forum topics.',
  },
  admin: {
    title: 'Admin Panel | OBSIDIUSS',
    description: 'Manage resources, projects, announcements, users, and moderation.',
  },
  signin: {
    title: 'Sign In | OBSIDIUSS HUB',
    description:
      'Sign in to OBSIDIUSS HUB with Google or Email OTP to use Direct Messages, Live Chat, Reels, and Downloads.',
  },
  scanner: {
    title: 'Malware Scanner & Decompiler | OBSIDIUSS HUB',
    description:
      'Inspect archives, Minecraft mods, APKs, and Windows .NET binaries for silent RATs, token stealers, and obfuscation.',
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
  if (options.dmThreadId) params.set('dm', options.dmThreadId);
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function getTabFromPath(pathname: string): string {
  const clean = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!clean) return 'home';
  if (VALID_TABS.has(clean)) return clean;
  return '404';
}

function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    category: (params.get('category') as ResourceCategory) || 'all',
    search: params.get('q') || '',
    resourceId: params.get('resource') || null,
    threadId: params.get('thread') || null,
    reelId: params.get('reel') || null,
    dmThreadId: params.get('dm') || null,
  };
}

function MainApp() {
  const { resources, startOrGetDMThread } = useData();
  const { user, isAdmin, isVip, loading: authLoading, pendingEmailLinkPrompt } = useAuth();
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
  const [activeDmThreadId, setActiveDmThreadId] = useState<string | null>(
    initialParams.dmThreadId
  );

  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [reportState, setReportState] = useState<{
    isOpen: boolean;
    targetId: string;
    targetTitle: string;
    targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel' | 'chat';
  }>({
    isOpen: false,
    targetId: '',
    targetTitle: '',
    targetType: 'resource',
  });

  const navigateTo = useCallback((tab: string, options?: NavigateOptions) => {
    setCurrentTabState(tab);

    if (tab === 'resources') {
      setResourceCategory(options?.category ?? 'all');
      setResourceSearch(options?.search ?? '');
      if (options?.resourceId) {
        setPendingResourceId(options.resourceId);
      }
    } else if (tab === 'community') {
      setCommunityThreadId(options?.threadId ?? null);
    } else if (tab === 'reels') {
      setPendingReelId(options?.reelId ?? null);
    } else if (tab === 'dms' || tab === 'chat') {
      if (options?.dmThreadId !== undefined) {
        setActiveDmThreadId(options.dmThreadId ?? null);
      }
    }

    const targetUrl = buildHref(tab, options);
    const currentUrl = window.location.pathname + window.location.search;
    if (currentUrl !== targetUrl) {
      window.history.pushState({ tab, options }, '', targetUrl);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const setCurrentTab = useCallback(
    (tab: string) => {
      navigateTo(tab);
    },
    [navigateTo]
  );

  // Sync deep-linked ?resource=<id> once Firestore resources arrive
  useEffect(() => {
    if (pendingResourceId && resources.length > 0) {
      const match = resources.find((r) => r.id === pendingResourceId);
      if (match) {
        setSelectedResource(match);
      }
      setPendingResourceId(null);
    }
  }, [pendingResourceId, resources]);

  // Handle browser Back / Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const nextTab = getTabFromPath(window.location.pathname);
      const params = readUrlParams();
      setCurrentTabState(nextTab);
      setResourceCategory(params.category);
      setResourceSearch(params.search);
      setCommunityThreadId(params.threadId);
      setPendingReelId(params.reelId);
      setActiveDmThreadId(params.dmThreadId);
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

  // Dynamic Page Title, Meta Description & Canonical URL per route
  useEffect(() => {
    const meta =
      currentTab === 'admin' && !isAdmin
        ? { title: 'Restricted Area | OBSIDIUSS HUB', description: 'Restricted area on OBSIDIUSS HUB.' }
        : TAB_META[currentTab] || TAB_META['404'];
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
  }, [currentTab, selectedResource, isAdmin]);

  // Scroll-to-Top visibility listener
  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Automatically open sign-in modal if an Email OTP link lands outside /signin
  useEffect(() => {
    if (pendingEmailLinkPrompt && currentTab !== 'signin') {
      setIsAuthOpen(true);
    }
  }, [pendingEmailLinkPrompt, currentTab]);

  // Global keyboard shortcut for Quick Search (Cmd+K / Ctrl+K)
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
      if (currentTab === 'community') {
        const nextUrl = buildHref('community', threadId ? { threadId } : undefined);
        if (window.location.pathname + window.location.search !== nextUrl) {
          window.history.pushState({ tab: 'community', threadId }, '', nextUrl);
        }
      }
    },
    [currentTab]
  );

  const handleStartDMWithUser = useCallback(
    async (target: { uid: string; displayName: string; photoURL?: string }) => {
      try {
        const threadId = await startOrGetDMThread(target);
        navigateTo('dms', { dmThreadId: threadId });
      } catch {
        setIsAuthOpen(true);
      }
    },
    [startOrGetDMThread, navigateTo]
  );

  const openReport = (
    targetId: string,
    targetTitle: string,
    targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel' | 'chat' = 'resource'
  ) => {
    if (!user) {
      setIsAuthOpen(true);
      return;
    }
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

  const showAds = !authLoading && !isVip && currentTab !== 'signin' && currentTab !== 'admin';

  return (
    <div className="min-h-screen bg-white text-zinc-950 flex flex-col selection:bg-blue-700/15 selection:text-blue-900">
      <PopunderAd enabled={showAds} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-blue-700 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        openSearch={() => setIsSearchOpen(true)}
        openAuth={() => setIsAuthOpen(true)}
        onOpenRules={() => {
          if (isAdmin) setIsRulesOpen(true);
        }}
      />


      <main id="main-content" className="flex-1">
        {currentTab === 'home' && (
          <HomeView
            setCurrentTab={setCurrentTab}
            onNavigate={navigateTo}
            onSelectResource={handleSelectResource}
            openAuth={() => setIsAuthOpen(true)}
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
              openAuth={() => setIsAuthOpen(true)}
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
            <ProjectsView
              setCurrentTab={setCurrentTab}
              onNavigate={navigateTo}
              openAuth={() => setIsAuthOpen(true)}
            />
          )}

          {currentTab === 'reels' && (
            <ReelsView
              openAuth={() => setIsAuthOpen(true)}
              initialReelId={pendingReelId}
              onStartDMWithUser={handleStartDMWithUser}
              onOpenReport={openReport}
            />
          )}

          {(currentTab === 'chat' || currentTab === 'dms') && (
            <ChatView
              initialMode={currentTab === 'dms' ? 'dms' : 'chat'}
              initialDmThreadId={activeDmThreadId}
              openAuth={() => setIsAuthOpen(true)}
              onOpenReport={openReport}
              onModeChange={(nextMode) => {
                const targetTab = nextMode === 'dms' ? 'dms' : 'chat';
                if (currentTab !== targetTab) {
                  navigateTo(targetTab);
                }
              }}
            />
          )}

          {currentTab === 'community' && (
            <CommunityView
              openAuth={() => setIsAuthOpen(true)}
              onOpenReport={openReport}
              onOpenRules={isAdmin ? () => setIsRulesOpen(true) : () => {}}
              selectedThreadId={communityThreadId}
              onThreadChange={handleThreadChange}
              onNavigate={navigateTo}
            />
          )}

          {currentTab === 'announcements' && <AnnouncementsView onNavigate={navigateTo} />}

          {currentTab === 'about' && (
            <AboutView onNavigate={navigateTo} onOpenRules={isAdmin ? () => setIsRulesOpen(true) : undefined} />
          )}

          {currentTab === 'contact' && (
            <ContactView onNavigate={navigateTo} onOpenRules={isAdmin ? () => setIsRulesOpen(true) : undefined} />
          )}

          {currentTab === 'dashboard' && (
            <UserDashboardView
              onSelectResource={handleSelectResource}
              setCurrentTab={setCurrentTab}
              onNavigate={navigateTo}
              openAuth={() => setIsAuthOpen(true)}
            />
          )}

          {currentTab === 'admin' && (
            <AdminDashboardView
              openAuth={() => setIsAuthOpen(true)}
              setCurrentTab={setCurrentTab}
            />
          )}

          {currentTab === 'signin' && (
            <SignInView
              onNavigate={navigateTo}
            />
          )}

          {currentTab === 'scanner' && <ScannerView />}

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
        onOpenRules={isAdmin ? () => setIsRulesOpen(true) : undefined}
      />

      <MobileBottomNav currentTab={currentTab} setCurrentTab={setCurrentTab} />

      {showScrollTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-40 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md bg-white hover:bg-zinc-950 text-zinc-900 hover:text-white border border-slate-300 hover:border-zinc-950 transition-colors"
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
            openAuth={() => setIsAuthOpen(true)}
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

        {isAuthOpen && (
          <AuthModal
            isOpen={isAuthOpen}
            onClose={() => setIsAuthOpen(false)}
            onOpenFullPage={() => navigateTo('signin')}
          />
        )}

        {isRulesOpen && isAdmin && (
          <CommunityRulesModal
            isOpen={isRulesOpen}
            onClose={() => setIsRulesOpen(false)}
          />
        )}

        {reportState.isOpen && (
          <ReportModal
            isOpen={reportState.isOpen}
            onClose={closeReport}
            targetId={reportState.targetId}
            targetTitle={reportState.targetTitle}
            targetType={reportState.targetType}
            openAuth={() => setIsAuthOpen(true)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DataProvider>
          <ToastProvider>
            <MainApp />
          </ToastProvider>
        </DataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
