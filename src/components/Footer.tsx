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

  const platformLinks = [
    { label: 'Home', tab: 'home' },
    { label: 'Downloads', tab: 'resources' },
    { label: 'Public Uploads', tab: 'uploads' },
    { label: 'Chat & Discussions', tab: 'chat' },
    { label: 'Projects', tab: 'projects' },
    { label: 'Malware Scanner', tab: 'scanner' },
    { label: 'Reels', tab: 'reels' },
    { label: 'Devlogs', tab: 'announcements' },
    { label: 'My Profile', tab: 'profile' },
    { label: 'Admin', tab: 'admin' },
  ];

  const categoryLinks: { label: string; category: ResourceCategory }[] = [
    { label: 'Minecraft Mods & Clients', category: 'minecraft' },
    { label: 'Android Applications', category: 'android' },
    { label: 'PC Software & Tools', category: 'pc-software' },
    { label: 'Source Code', category: 'source-code' },
    { label: 'Tutorials & Guides', category: 'tutorials' },
  ];

  return (
    <footer className="w-full border-t-2 border-zinc-950 bg-slate-50/40 text-slate-600 mt-14 sm:mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-20 md:pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Brand Column */}
          <div className="sm:col-span-2 lg:col-span-4 space-y-4">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('home');
              }}
              className="flex items-center gap-2.5 w-fit group"
            >
              <BrandLogo size={32} />
              <span className="font-display text-lg font-bold tracking-tight text-zinc-950 group-hover:text-blue-700 transition-colors">
                OBSIDIUSS
              </span>
            </a>
            <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
              Verified software releases, game mods, PC tools, source code, and community uploads published with integrity checks.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <PWAInstallButton />
            </div>
          </div>

          {/* Platform */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-950">
              Platform
            </h4>
            <ul className="space-y-2 text-sm">
              {platformLinks.map((item) => (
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

          {/* Categories */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-950">
              Categories
            </h4>
            <ul className="space-y-2 text-sm">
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

          {/* Connect */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-950">
              Connect
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <a
                  href="https://discord.com/invite/aAgf7bnCNd"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-700 transition-colors"
                >
                  <MessageSquare className="w-4 h-4 text-slate-500 shrink-0" />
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
                  <Youtube className="w-4 h-4 text-slate-500 shrink-0" />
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
                  <Instagram className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Instagram</span>
                  <ExternalLink className="w-3 h-3 opacity-60" />
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('contact');
                  }}
                  className="text-slate-600 hover:text-blue-700 transition-colors"
                >
                  Contact Support
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Classic Bottom Legal Bar */}
        <div className="border-t border-slate-200 mt-10 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p className="text-center sm:text-left">
            © {new Date().getFullYear()} <span className="font-semibold text-zinc-950">OBSIDIUSS HUB</span>. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-5">
            {onOpenRules && (
              <button
                type="button"
                onClick={onOpenRules}
                className="hover:text-blue-700 transition-colors text-slate-600"
              >
                Rules
              </button>
            )}
            <a
              href="/vault"
              onClick={(e) => {
                e.preventDefault();
                navigate('vault');
              }}
              className="hover:text-blue-700 transition-colors"
            >
              File Vault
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
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('admin');
              }}
              className="hover:text-blue-700 transition-colors"
            >
              Admin
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
