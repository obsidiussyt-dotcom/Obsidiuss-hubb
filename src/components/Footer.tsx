import React from 'react';
import {
  Youtube,
  MessageSquare,
  Instagram,
  ExternalLink,
} from 'lucide-react';
import type { NavigateOptions } from '../App';
import { buildHref } from '../App';
import { PWAInstallButton } from './PWAControls';
import { BrandLogo } from './BrandLogo';
import { ResourceCategory } from '../types';

interface FooterProps {
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onOpenRules?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ setCurrentTab, onNavigate, onOpenRules }) => {
  const navigate = (tab: string, options?: NavigateOptions) => {
    if (onNavigate) {
      onNavigate(tab, options);
    } else {
      setCurrentTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const categoryLinks: { label: string; category: ResourceCategory }[] = [
    { label: 'Minecraft Mods & Clients', category: 'minecraft' },
    { label: 'Android Applications', category: 'android' },
    { label: 'PC Software & Tools', category: 'pc-software' },
    { label: 'Source Codes', category: 'source-code' },
    { label: 'Tutorials & Guides', category: 'tutorials' },
  ];

  const navLinks = [
    { label: 'Overview', tab: 'home' },
    { label: 'Selected Works', tab: 'projects' },
    { label: 'Software Releases', tab: 'resources' },
    { label: 'Reels', tab: 'reels' },
    { label: 'Live Chat', tab: 'chat' },
    { label: 'Direct Messages', tab: 'dms' },
    { label: 'Community Forum', tab: 'community' },
    { label: 'Devlogs', tab: 'announcements' },
  ];

  return (
    <footer className="w-full border-t border-slate-200 bg-white text-slate-600 mt-16 relative">
      <div className="h-[2px] w-full bg-zinc-950" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-24 lg:pb-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
          {/* Creator Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('home');
              }}
              className="flex items-center gap-3 w-fit group"
            >
              <BrandLogo size={36} />
              <span className="text-xl font-bold tracking-tight text-zinc-950 group-hover:text-blue-700 transition-colors">
                OBSIDIUSS
              </span>
            </a>
            <p className="text-xs text-slate-600 max-w-sm leading-relaxed">
              Built and maintained by <strong className="font-semibold text-zinc-950">Obsidiuss</strong>. Software
              releases, projects, live chat, and community reels.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <PWAInstallButton />
            </div>
          </div>

          {/* Platform Navigation */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-950">
              Navigation
            </h4>
            <ul className="space-y-2 text-xs">
              {navLinks.map((item) => (
                <li key={item.tab}>
                  <a
                    href={buildHref(item.tab)}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(item.tab);
                    }}
                    className="text-slate-600 hover:text-blue-700 transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources Direct Category Deep-Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-950">
              Categories
            </h4>
            <ul className="space-y-2 text-xs">
              {categoryLinks.map((item) => (
                <li key={item.category}>
                  <a
                    href={buildHref('resources', { category: item.category })}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate('resources', { category: item.category });
                    }}
                    className="text-slate-600 hover:text-blue-700 transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Official Social Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-zinc-950">
              Channels
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <a
                  href="https://discord.com/invite/aAgf7bnCNd"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>Discord</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href="https://youtube.com/@obsidiuss?feature=shared"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <Youtube className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>YouTube</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href="https://www.instagram.com/obsidiuss.yt?mdxt=MWJ1aXcyNWFpeXQ2bA=="
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <Instagram className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>Instagram</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-slate-200 mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 text-center sm:text-left">
            <span className="font-semibold text-zinc-950">OBSIDIUSS HUB</span>
            <span>·</span>
            <span>Creator: Obsidiuss</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5">
            {onOpenRules && (
              <button onClick={onOpenRules} className="hover:text-blue-700 transition-colors text-slate-600">
                Rules
              </button>
            )}
            <a
              href="/dashboard"
              onClick={(e) => {
                e.preventDefault();
                navigate('dashboard');
              }}
              className="hover:text-blue-700 transition-colors"
            >
              Profile
            </a>
            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                navigate('about');
              }}
              className="hover:text-blue-700 transition-colors"
            >
              About
            </a>
            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                navigate('contact');
              }}
              className="hover:text-blue-700 transition-colors"
            >
              Contact
            </a>
            <span>© {new Date().getFullYear()} Obsidiuss</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
