import React from 'react';
import { Home, Download, UploadCloud, MessageSquare, User } from 'lucide-react';
import { useChatAlerts } from '../context/ChatAlertsContext';

interface MobileBottomNavProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentTab,
  setCurrentTab,
}) => {
  const { totalUnread } = useChatAlerts();
  const items = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'resources', label: 'Downloads', icon: Download },
    { id: 'uploads', label: 'Uploads', icon: UploadCloud },
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 min-h-[56px] pb-[env(safe-area-inset-bottom)] bg-white border-t border-slate-300 grid grid-cols-5 items-center"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = currentTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setCurrentTab(item.id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={active ? 'page' : undefined}
            className={`relative min-h-[50px] h-full flex flex-col items-center justify-center gap-1 transition-colors ${
              active ? 'text-blue-700 font-semibold' : 'text-slate-600 hover:text-zinc-950'
            }`}
          >
            {active && (
              <span className="absolute top-0 inset-x-4 h-[2px] bg-blue-700" />
            )}
            <span className="relative">
              <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.1 : 1.75} />
              {item.id === 'chat' && totalUnread > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-sm bg-blue-700 text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              )}
            </span>
            <span className="text-[11px] leading-none whitespace-nowrap">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
