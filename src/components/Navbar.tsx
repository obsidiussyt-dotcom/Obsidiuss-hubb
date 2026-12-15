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
  ChevronRight,
  BookOpen,
  CheckCheck,
  Pin,
  Mail,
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
    { id: 'home', label: 'Overview' },
    { id: 'projects', label: 'Projects' },
    { id: 'resources', label: 'Downloads' },
    { id: 'scanner', label: 'Scanner' },
    { id: 'reels', label: 'Reels' },
    { id: 'chat', label: 'Chat' },
    { id: 'community', label: 'Forum' },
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
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-12 lg:h-16 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('home');
          }}
          className="flex items-center gap-2 sm:gap-2.5 group text-left focus:outline-none whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <BrandLogo size={26} className="lg:hidden" />
          <BrandLogo size={32} className="hidden lg:block" />
          <span className="font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-zinc-950 group-hover:text-blue-700 transition-colors whitespace-nowrap">
            OBSIDIUSS
          </span>
        </a>

        {/* Zone 2: Desktop Typographic Navigation */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-7">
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
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-blue-700 font-semibold' : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-blue-700" />
                )}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Actions & Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={openSearch}
            className="min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-0 flex items-center justify-center lg:gap-2 lg:px-3 lg:py-1.5 rounded-md bg-white lg:bg-slate-50 hover:bg-slate-100 text-zinc-900 border border-transparent lg:border-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            title="Search hub (Cmd+K)"
            aria-label="Search"
          >
            <Search className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-zinc-800 lg:text-slate-600" />
            <span className="hidden lg:inline">Search</span>
            <kbd className="hidden xl:inline-block px-1.5 py-0.5 text-xs font-mono bg-white border border-slate-200 rounded text-slate-500">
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
                setMobileMenuOpen(false);
              }}
              className="relative min-h-[44px] min-w-[44px] lg:min-h-[36px] lg:min-w-[36px] flex items-center justify-center rounded-md bg-white lg:bg-slate-50 hover:bg-slate-100 text-zinc-900 border border-transparent lg:border-slate-200 transition-colors"
              title="Devlogs and Alerts"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 lg:-top-1 lg:-right-1 min-w-[16px] h-[16px] px-1 rounded bg-blue-700 text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-modal-pop fixed lg:absolute left-3 right-3 lg:left-auto lg:right-0 mt-2 lg:w-80 rounded-md border border-slate-200 bg-white shadow-md p-3 z-50">
                <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-slate-200">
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
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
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
                          className={`w-full text-left py-2.5 px-2 transition-colors ${
                            isUnread ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50'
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
              className={`hidden lg:flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                currentTab === 'admin'
                  ? 'bg-zinc-950 border-zinc-950 text-white'
                  : 'bg-white hover:bg-zinc-950 border-zinc-900 text-zinc-950 hover:text-white'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          )}

          {/* Account Menu (Desktop & Tablet) */}
          {user || profile ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserDropdownOpen(!userDropdownOpen);
                  setNotifOpen(false);
                  setMobileMenuOpen(false);
                }}
                className="min-h-[44px] lg:min-h-[36px] flex items-center gap-2 px-1.5 lg:px-2.5 lg:py-1 rounded-md bg-white lg:bg-slate-50 hover:bg-slate-100 border border-transparent lg:border-slate-200 transition-colors whitespace-nowrap shrink-0"
                aria-label="Account menu"
              >
                <UserAvatar
                  src={profile?.photoURL || user?.photoURL || undefined}
                  name={profile?.displayName || user?.displayName || user?.email || 'User'}
                  sizeClass="w-7 h-7 text-xs"
                  className="rounded"
                />
                <span className="hidden lg:inline text-xs font-medium text-zinc-950 max-w-[100px] truncate">
                  {profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Member'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden lg:block" />
              </button>

              {userDropdownOpen && (
                <div
                  className="animate-modal-pop absolute right-0 mt-2 w-60 rounded-md border border-slate-200 bg-white shadow-md p-2 z-50"
                  onClick={() => setUserDropdownOpen(false)}
                >
                  <div className="px-3 py-2 border-b border-slate-200 mb-1">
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
                    className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 rounded transition-colors text-left"
                  >
                    <UserIcon className="w-4 h-4 text-slate-500" />
                    My Profile &amp; Activity
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavClick('dms')}
                    className="w-full min-h-[40px] flex items-center justify-between px-3 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 rounded transition-colors text-left"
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

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={onOpenRules}
                      className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-medium text-zinc-800 hover:text-zinc-950 hover:bg-slate-50 rounded transition-colors text-left"
                    >
                      <BookOpen className="w-4 h-4 text-slate-500" />
                      Community Rules
                    </button>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('admin')}
                      className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-slate-100 rounded transition-colors text-left"
                    >
                      <ShieldAlert className="w-4 h-4 text-blue-700" />
                      Admin Control Panel
                    </button>
                  )}

                  <div className="border-t border-slate-200 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => signOut()}
                      className="w-full min-h-[40px] flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded transition-colors text-left"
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
              className="hidden sm:flex items-center gap-2 px-4 py-1.5 min-h-[36px] rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {/* Mobile Menu Hamburger */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(!mobileMenuOpen);
              setNotifOpen(false);
              setUserDropdownOpen(false);
            }}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md bg-white hover:bg-slate-100 text-zinc-950 transition-colors"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Ultra-Classic Mobile Ruled Directory Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 pb-5 shadow-md">
          <nav aria-label="Mobile menu" className="divide-y divide-slate-200">
            {[
              ...navItems,
              { id: 'dms', label: 'Direct Messages' },
              { id: 'announcements', label: 'Devlogs' },
              { id: 'about', label: 'About' },
              { id: 'contact', label: 'Contact' },
            ].map((item) => {
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full min-h-[44px] flex items-center justify-between py-2.5 text-sm transition-colors text-left ${
                    active ? 'text-blue-700 font-semibold' : 'text-zinc-900 font-medium'
                  }`}
                >
                  <span>{item.label}</span>
                  <ChevronRight
                    className={`w-4 h-4 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="pt-3 mt-1 border-t border-slate-200 flex flex-col gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenRules();
                }}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white text-zinc-900 text-xs font-semibold"
              >
                <BookOpen className="w-4 h-4 text-slate-600" />
                <span>Community Guidelines &amp; Rules</span>
              </button>
            )}

            {!user && !profile && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuth();
                }}
                className="w-full min-h-[44px] rounded-md bg-blue-700 text-white text-xs font-semibold"
              >
                Sign In
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-md bg-zinc-950 text-white text-xs font-semibold"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Admin Control Panel</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
