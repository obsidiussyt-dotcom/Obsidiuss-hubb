import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Bell,
  ShieldAlert,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  ChevronDown,
  BookOpen,
  CheckCheck,
  Pin,
  Mail,
  MessageSquare,
  Film,
  FolderGit2,
  Download,
  Users,
  LayoutGrid,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { UserAvatar } from './UserAvatar';
import { BrandLogo } from './BrandLogo';
import { RoleBadge } from './RoleBadge';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  openSearch: () => void;
  openAuth: () => void;
  onOpenRules: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  openSearch,
  openAuth,
  onOpenRules,
}) => {
  const { user, profile, isAdmin, signOut } = useAuth();
  const { announcements, dmThreads } = useData();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('obsidiuss_read_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('obsidiuss_read_notifications', JSON.stringify(readIds));
    } catch {
      // ignore storage quota errors
    }
  }, [readIds]);

  const recentAnnouncements = useMemo(() => announcements.slice(0, 5), [announcements]);
  const unreadCount = useMemo(
    () => recentAnnouncements.filter((a) => !readIds.includes(a.id)).length,
    [recentAnnouncements, readIds]
  );

  const markAllRead = () => {
    setReadIds(recentAnnouncements.map((a) => a.id));
  };

  const navItems = [
    { id: 'home', label: 'Overview', icon: LayoutGrid },
    { id: 'projects', label: 'Projects', icon: FolderGit2 },
    { id: 'resources', label: 'Downloads', icon: Download },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'community', label: 'Forum', icon: Users },
  ];

  const handleNavClick = (tabId: string) => {
    setCurrentTab(tabId);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setUserDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('home');
          }}
          className="flex items-center gap-2.5 group text-left focus:outline-none whitespace-nowrap shrink-0"
        >
          <BrandLogo size={32} />
          <span className="text-base sm:text-lg font-bold tracking-tight text-zinc-950 group-hover:text-blue-700 transition-colors whitespace-nowrap">
            OBSIDIUSS
          </span>
        </a>

        {/* Zone 2: Clean Typographic Navigation Links */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-6">
          {navItems.map((item) => {
            const active =
              currentTab === item.id || (item.id === 'chat' && currentTab === 'dms');
            const href = item.id === 'home' ? '/' : `/${item.id}`;
            return (
              <a
                key={item.id}
                href={href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavClick(item.id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-blue-700" />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Actions & User Account */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openSearch}
            className="min-h-[36px] flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 text-zinc-800 border border-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            title="Search hub (Cmd+K)"
          >
            <Search className="w-3.5 h-3.5 text-slate-600" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-xs font-mono bg-white border border-slate-200 rounded text-slate-500">
              ⌘K
            </kbd>
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(!notifOpen);
                setUserDropdownOpen(false);
              }}
              className="relative min-h-[36px] min-w-[36px] flex items-center justify-center p-2 rounded-md bg-slate-50 hover:bg-slate-100 text-zinc-800 border border-slate-200 transition-colors"
              title="Devlogs and Alerts"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded bg-blue-700 text-white text-xs font-semibold tabular-nums flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-modal-pop absolute right-0 mt-2 w-80 rounded-lg border border-slate-200 bg-white shadow-lg p-3 z-50">
                <div className="flex items-center justify-between px-2 pb-2 mb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-zinc-950">Devlogs &amp; Alerts</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark read
                    </button>
                  )}
                </div>

                {recentAnnouncements.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No announcements published yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto">
                    {recentAnnouncements.map((ann) => {
                      const isUnread = !readIds.includes(ann.id);
                      return (
                        <button
                          key={ann.id}
                          type="button"
                          onClick={() => {
                            if (isUnread) setReadIds((prev) => [...prev, ann.id]);
                            handleNavClick('announcements');
                          }}
                          className={`w-full text-left p-2.5 rounded-md transition-colors border ${
                            isUnread
                              ? 'bg-blue-50 border-blue-200 hover:bg-blue-100/70'
                              : 'bg-slate-50 border-slate-200/70 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="text-xs font-medium text-blue-700 flex items-center gap-1">
                              {ann.pinned && <Pin className="w-3 h-3 text-zinc-900" />}
                              {ann.category}
                            </span>
                            <span className="text-xs text-slate-400 font-mono tabular-nums">
                              {new Date(ann.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-zinc-950 line-clamp-1">
                            {ann.title}
                          </p>
                          <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                            {ann.excerpt}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Admin Panel Shortcut */}
          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNavClick('admin')}
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                currentTab === 'admin'
                  ? 'bg-zinc-950 border-zinc-950 text-white'
                  : 'bg-white hover:bg-zinc-950 border-zinc-900 text-zinc-950 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}

          {/* Account Menu */}
          {user || profile ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserDropdownOpen(!userDropdownOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 p-1 sm:px-2.5 sm:py-1 min-h-[36px] rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <UserAvatar
                  src={profile?.photoURL || user?.photoURL || undefined}
                  name={profile?.displayName || user?.displayName || user?.email || 'User'}
                  sizeClass="w-7 h-7 text-xs"
                  className="rounded"
                />
                <span className="hidden sm:inline text-xs font-medium text-zinc-950 max-w-[100px] truncate">
                  {profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Member'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
              </button>

              {userDropdownOpen && (
                <div
                  className="animate-modal-pop absolute right-0 mt-2 w-60 rounded-lg border border-slate-200 bg-white shadow-lg p-2 z-50"
                  onClick={() => setUserDropdownOpen(false)}
                >
                  <div className="px-3 py-2 border-b border-slate-100 mb-1">
                    <p className="text-xs font-semibold text-zinc-950 truncate">
                      {profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Member'}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{profile?.email || user?.email}</p>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <RoleBadge role={profile?.role || (isAdmin ? 'Creator' : 'Member')} size="xs" />
                      {Boolean(profile && profile.downloadsCount > 0) && (
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          · {profile?.downloadsCount} dl
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavClick('dashboard')}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 rounded-md transition-colors text-left"
                  >
                    <UserIcon className="w-4 h-4 text-slate-500" />
                    My Profile &amp; Activity
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavClick('dms')}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 rounded-md transition-colors text-left"
                  >
                    <span className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-slate-500" />
                      Direct Messages
                    </span>
                    {dmThreads.length > 0 && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {dmThreads.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onOpenRules}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-800 hover:text-zinc-950 hover:bg-slate-50 rounded-md transition-colors text-left"
                  >
                    <BookOpen className="w-4 h-4 text-slate-500" />
                    Community Rules
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('admin')}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-slate-100 rounded-md transition-colors text-left"
                    >
                      <ShieldAlert className="w-4 h-4 text-blue-700" />
                      Admin Control Panel
                    </button>
                  )}

                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => signOut()}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-md transition-colors text-left"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => handleNavClick('signin')}
              className="flex items-center gap-2 px-4 py-2 min-h-[36px] rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {/* Mobile Menu Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden min-h-[36px] min-w-[36px] flex items-center justify-center p-2 rounded-md bg-slate-50 text-zinc-800 hover:text-blue-700 border border-slate-200 transition-colors"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="animate-fade-up lg:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-6 space-y-2 shadow-lg">
          <div className="grid grid-cols-2 gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex items-center gap-2.5 p-3 rounded-md text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-700 text-white font-semibold'
                      : 'bg-slate-50 text-zinc-800 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => handleNavClick('dms')}
              className={`flex items-center gap-2.5 p-3 rounded-md text-xs font-medium transition-colors ${
                currentTab === 'dms'
                  ? 'bg-blue-700 text-white font-semibold'
                  : 'bg-slate-50 text-zinc-800 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Mail className="w-4 h-4" />
              Direct Messages
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('announcements')}
              className={`flex items-center gap-2.5 p-3 rounded-md text-xs font-medium transition-colors ${
                currentTab === 'announcements'
                  ? 'bg-blue-700 text-white font-semibold'
                  : 'bg-slate-50 text-zinc-800 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Bell className="w-4 h-4" />
              Devlogs
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenRules();
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-md bg-slate-50 border border-slate-200 text-zinc-800 text-xs font-semibold transition-colors"
          >
            <BookOpen className="w-4 h-4 text-slate-600" />
            <span>Community Guidelines &amp; Rules</span>
          </button>

          {!user && !profile && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openAuth();
              }}
              className="w-full py-2.5 px-3 rounded-md bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Quick Sign In
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => handleNavClick('admin')}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-md bg-zinc-950 text-white text-xs font-semibold transition-colors"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Admin Management Dashboard</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
};
