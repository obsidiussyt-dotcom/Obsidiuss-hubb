import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  BookOpen,
  CheckCheck,
  Pin,
  Newspaper,
  BadgeCheck,
  Info,
  MessageCircle,
  HardDrive,
  Sliders,
  LogIn,
  LogOut,
  User as UserIcon,
  MessageSquare,
  Film,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useChatAlerts } from '../context/ChatAlertsContext';
import { BrandLogo } from './BrandLogo';
import { UserAvatar } from './UserAvatar';
import type { NavigateOptions } from '../App';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  openSearch: () => void;
  onOpenRules: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  onNavigate,
  openSearch,
  onOpenRules,
}) => {
  const { announcements, storedFiles, isAdmin } = useData();
  const { user, displayName, email, avatarUrl, openAuthModal, signOut } = useAuth();
  const { totalUnread: chatUnread } = useChatAlerts();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('obsidiuss_read_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const notifMenuRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('obsidiuss_read_notifications', JSON.stringify(readIds));
    } catch {
      // ignore storage quota errors
    }
  }, [readIds]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreOpen && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreOpen(false);
      }
      if (notifOpen && notifMenuRef.current && !notifMenuRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (accountOpen && accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setNotifOpen(false);
        setAccountOpen(false);
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen, notifOpen, accountOpen]);

  const recentAnnouncements = useMemo(() => announcements.slice(0, 5), [announcements]);
  const unreadCount = useMemo(
    () => recentAnnouncements.filter((a) => !readIds.includes(a.id)).length,
    [recentAnnouncements, readIds]
  );

  const markAllRead = () => {
    setReadIds(recentAnnouncements.map((a) => a.id));
  };

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'resources', label: 'Downloads' },
    { id: 'uploads', label: 'Uploads' },
    { id: 'chat', label: 'Chat' },
    { id: 'projects', label: 'Projects' },
    { id: 'scanner', label: 'Scanner' },
  ];

  const isMoreActive = ['reels', 'vault', 'announcements', 'about', 'contact', 'admin'].includes(
    currentTab
  );

  const handleNavClick = (tabId: string, options?: NavigateOptions) => {
    if (onNavigate) {
      onNavigate(tabId, options);
    } else {
      setCurrentTab(tabId);
    }
    setMobileMenuOpen(false);
    setNotifOpen(false);
    setMoreOpen(false);
    setAccountOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-t-2 border-zinc-950 border-b border-b-slate-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-4">
        {/* Left: Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('home');
          }}
          className="flex items-center gap-2.5 group text-left focus:outline-none whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <BrandLogo size={28} />
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-zinc-950 group-hover:text-blue-700 transition-colors">
            OBSIDIUSS
          </span>
        </a>

        {/* Center: Classic Single-Line Navigation */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6 lg:gap-8 h-full">
          {navItems.map((item) => {
            const active = currentTab === item.id;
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
                className={`relative h-full inline-flex items-center gap-1.5 text-sm transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-zinc-950 font-semibold'
                    : 'text-slate-600 font-medium hover:text-zinc-950'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'chat' && chatUnread > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center">
                    {chatUnread > 99 ? '99+' : chatUnread}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-700" />
                )}
              </a>
            );
          })}

          {/* More Dropdown */}
          <div className="relative h-full flex items-center" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => {
                setMoreOpen((prev) => !prev);
                setNotifOpen(false);
                setAccountOpen(false);
              }}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              className={`relative h-full inline-flex items-center gap-1 text-sm transition-colors whitespace-nowrap shrink-0 ${
                isMoreActive || moreOpen
                  ? 'text-zinc-950 font-semibold'
                  : 'text-slate-600 font-medium hover:text-zinc-950'
              }`}
            >
              <span>More</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`}
              />
              {isMoreActive && (
                <span className="absolute inset-x-0 -bottom-px h-[2px] bg-blue-700" />
              )}
            </button>

            {moreOpen && (
              <div
                role="menu"
                className="animate-modal-pop absolute left-0 top-full mt-px w-60 border border-slate-300 bg-white shadow-sm py-1.5 z-50"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavClick('chat')}
                  className={`w-full min-h-[38px] flex items-center justify-between px-4 py-2 text-xs font-medium transition-colors text-left ${
                    currentTab === 'chat'
                      ? 'bg-slate-50 text-blue-700 font-semibold'
                      : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <MessageSquare className="w-4 h-4 text-slate-500" />
                    <span>Chat &amp; Discussions</span>
                  </span>
                  {chatUnread > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center">
                      {chatUnread > 99 ? '99+' : chatUnread}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavClick('reels')}
                  className={`w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium transition-colors text-left ${
                    currentTab === 'reels'
                      ? 'bg-slate-50 text-blue-700 font-semibold'
                      : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                  }`}
                >
                  <Film className="w-4 h-4 text-slate-500" />
                  <span>Reels</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavClick('vault')}
                  className={`w-full min-h-[38px] flex items-center justify-between px-4 py-2 text-xs font-medium transition-colors text-left ${
                    currentTab === 'vault'
                      ? 'bg-slate-50 text-blue-700 font-semibold'
                      : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <HardDrive className="w-4 h-4 text-slate-500" />
                    <span>File Vault</span>
                  </span>
                  {storedFiles.length > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {storedFiles.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavClick('announcements')}
                  className={`w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium transition-colors text-left ${
                    currentTab === 'announcements'
                      ? 'bg-slate-50 text-blue-700 font-semibold'
                      : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                  }`}
                >
                  <Newspaper className="w-4 h-4 text-slate-500" />
                  <span>Devlogs</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleNavClick('scanner', { scannerMode: 'verify' })}
                  className="w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 transition-colors text-left"
                >
                  <BadgeCheck className="w-4 h-4 text-emerald-700" />
                  <span>Verify Safety Certificate</span>
                </button>

                <div className="border-t border-slate-200 my-1 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('about')}
                    className={`w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium transition-colors text-left ${
                      currentTab === 'about'
                        ? 'bg-slate-50 text-blue-700 font-semibold'
                        : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                    }`}
                  >
                    <Info className="w-4 h-4 text-slate-500" />
                    <span>About</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('contact')}
                    className={`w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium transition-colors text-left ${
                      currentTab === 'contact'
                        ? 'bg-slate-50 text-blue-700 font-semibold'
                        : 'text-zinc-800 hover:text-blue-700 hover:bg-slate-50'
                    }`}
                  >
                    <MessageCircle className="w-4 h-4 text-slate-500" />
                    <span>Contact</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenRules();
                    }}
                    className="w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-zinc-800 hover:text-zinc-950 hover:bg-slate-50 transition-colors text-left"
                  >
                    <BookOpen className="w-4 h-4 text-slate-500" />
                    <span>Community Rules</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNavClick('admin')}
                      className="w-full min-h-[38px] flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-slate-100 transition-colors text-left border-t border-slate-200 mt-1"
                    >
                      <Sliders className="w-4 h-4 text-blue-700" />
                      <span>Manage Hub</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Right: Minimal Classic Actions */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={openSearch}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-700 hover:text-zinc-950 hover:bg-slate-100 rounded transition-colors"
            title="Search hub (Cmd+K)"
            aria-label="Search"
          >
            <Search className="w-[18px] h-[18px]" />
          </button>

          {/* Notifications Bell */}
          <div className="relative" ref={notifMenuRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setMobileMenuOpen(false);
                setMoreOpen(false);
                setAccountOpen(false);
              }}
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-700 hover:text-zinc-950 hover:bg-slate-100 rounded transition-colors"
              title="Devlogs and Alerts"
              aria-label="Notifications"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-semibold tabular-nums flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="animate-modal-pop fixed md:absolute left-3 right-3 md:left-auto md:right-0 mt-2 md:w-80 border border-slate-300 bg-white shadow-sm p-3 z-50">
                <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-slate-200">
                  <span className="text-xs font-semibold text-zinc-950">Devlogs &amp; Updates</span>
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
                            isUnread ? 'bg-blue-50/60 hover:bg-blue-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="text-xs font-medium text-blue-700 flex items-center gap-1">
                              {ann.pinned && <Pin className="w-3 h-3 text-zinc-900" />}
                              {ann.category}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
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

          <span className="hidden sm:block h-5 w-px bg-slate-200 mx-1" aria-hidden="true" />

          {user ? (
            <div className="relative hidden sm:block" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((v) => !v);
                  setNotifOpen(false);
                  setMoreOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 px-2 py-1.5 min-h-[38px] text-xs font-semibold text-zinc-950 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                <UserAvatar name={displayName} src={avatarUrl} sizeClass="w-6 h-6 text-[10px]" />
                <span className="hidden lg:inline max-w-[120px] truncate">{displayName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  className="animate-modal-pop absolute right-0 mt-2 w-56 border border-slate-300 bg-white shadow-sm py-1.5 z-50"
                >
                  <div className="px-4 py-2 border-b border-slate-200 mb-1">
                    <p className="text-xs font-bold text-zinc-950 truncate">{displayName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{email}</p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavClick('profile')}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-zinc-900 hover:text-blue-700 hover:bg-slate-50 text-left"
                  >
                    <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                    <span>My Profile &amp; Uploads</span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNavClick('admin')}
                      className="w-full min-h-[36px] flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-slate-50 text-left"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Manage Hub</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      openAuthModal('signin');
                    }}
                    className="w-full min-h-[36px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-zinc-800 hover:text-blue-700 hover:bg-slate-50 text-left"
                  >
                    <Sliders className="w-3.5 h-3.5 text-slate-500" />
                    <span>Account Settings</span>
                  </button>
                  <div className="border-t border-slate-200 my-1 pt-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setAccountOpen(false);
                        await signOut();
                      }}
                      className="w-full min-h-[36px] flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 text-left"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span>Sign In</span>
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(!mobileMenuOpen);
              setNotifOpen(false);
              setMoreOpen(false);
              setAccountOpen(false);
            }}
            className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-950 hover:bg-slate-100 rounded transition-colors"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 pb-5 shadow-sm">
          <nav aria-label="Mobile menu" className="divide-y divide-slate-200">
            {[
              ...navItems,
              { id: 'reels', label: 'Reels' },
              { id: 'vault', label: 'File Vault' },
              { id: 'profile', label: 'My Profile' },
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
                  <span className="inline-flex items-center gap-2">
                    <span>{item.label}</span>
                    {item.id === 'chat' && chatUnread > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center">
                        {chatUnread > 99 ? '99+' : chatUnread}
                      </span>
                    )}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 ${active ? 'text-blue-700' : 'text-slate-400'}`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="pt-3 mt-1 border-t border-slate-200 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenRules();
              }}
              className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-sm border border-slate-300 bg-white text-zinc-900 text-xs font-semibold"
            >
              <BookOpen className="w-4 h-4 text-slate-600" />
              <span>Community Rules</span>
            </button>

            {user ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleNavClick('profile')}
                  className="flex-1 min-h-[42px] flex items-center justify-center gap-2 rounded-sm border border-slate-300 bg-slate-50 text-zinc-950 text-xs font-semibold"
                >
                  <UserAvatar name={displayName} src={avatarUrl} sizeClass="w-5 h-5 text-[10px]" />
                  <span className="truncate">{displayName}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setMobileMenuOpen(false);
                    await signOut();
                  }}
                  className="min-h-[42px] px-4 flex items-center justify-center gap-1.5 rounded-sm border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openAuthModal('signin');
                }}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-sm bg-zinc-950 text-white text-xs font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In</span>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => handleNavClick('admin')}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-sm bg-blue-700 text-white text-xs font-semibold"
              >
                <Sliders className="w-4 h-4" />
                <span>Manage Hub</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
