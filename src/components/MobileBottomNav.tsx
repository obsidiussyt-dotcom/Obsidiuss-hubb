import React from 'react';
import { Home, Download, Film, MessageSquare, User } from 'lucide-react';

interface MobileBottomNavProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentTab,
  setCurrentTab,
}) => {
  const items = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'resources', label: 'Apps', icon: Download },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'dashboard', label: 'Account', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-12 pb-[env(safe-area-inset-bottom)] bg-white border-t border-slate-200 grid grid-cols-5 items-center"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active =
          currentTab === item.id ||
          (item.id === 'chat' && currentTab === 'dms') ||
          (item.id === 'dashboard' && currentTab === 'signin');
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setCurrentTab(item.id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
              active ? 'text-blue-700 font-semibold' : 'text-slate-600 hover:text-zinc-950'
            }`}
          >
            {active && (
              <span className="absolute top-0 inset-x-3 h-[2px] bg-blue-700" />
            )}
            <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.1 : 1.75} />
            <span className="text-[11px] leading-none whitespace-nowrap">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
