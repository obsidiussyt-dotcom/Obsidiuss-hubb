import React from 'react';
import {
  Youtube,
  MessageSquare,
  Instagram,
  Download,
  FolderGit2,
  Users,
  BookOpen,
  Mail,
  Zap,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { BrandLogo } from '../components/BrandLogo';
import type { NavigateOptions } from '../App';

interface AboutViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onOpenRules?: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({ onNavigate, onOpenRules }) => {
  const { resources, projects, discussions } = useData();
  const totalDownloads = resources.reduce((acc, r) => acc + (r.downloadsCount || 0), 0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12 animate-fade-up">
      {/* Header */}
      <div className="space-y-3 text-center max-w-2xl mx-auto">
        <p className="text-xs font-semibold tracking-wider uppercase text-blue-600">
          Owner &amp; Creator Profile
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-black text-zinc-950 tracking-tight [text-wrap:balance]">
          Obsidiuss <span className="text-blue-700">Studio</span>
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          Founder, owner, and lead developer of OBSIDIUSS HUB.
        </p>
      </div>

      {/* Creator Card */}
      <div className="rounded-2xl glass-panel p-6 sm:p-10 bg-white border border-slate-200">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-7 text-center md:text-left">
          <div className="shrink-0">
            <BrandLogo size={108} />
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="font-display text-2xl font-black text-zinc-950">Obsidiuss</h2>
              <p className="text-xs font-mono text-blue-700 uppercase tracking-wider font-semibold mt-0.5">
                Handle: Obsidiuss · Owner &amp; Creator
              </p>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
              Creator behind OBSIDIUSS HUB — building Minecraft mods and clients, Android tools,
              desktop software, and open-source code shared directly with the community without
              paywalls or ad-link redirects.
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
              <a
                href="https://youtube.com/@obsidiuss?feature=shared"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-950 text-white text-xs font-semibold transition"
              >
                <Youtube className="w-4 h-4 text-blue-400" />
                <span>YouTube (@obsidiuss)</span>
              </a>

              <a
                href="https://discord.com/invite/aAgf7bnCNd"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 border border-blue-700 text-white text-xs font-semibold transition"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Discord</span>
              </a>

              <a
                href="https://www.instagram.com/obsidiuss.yt?mdxt=MWJ1aXcyNWFpeXQ2bA=="
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-zinc-900 hover:text-blue-700 text-xs font-semibold transition"
              >
                <Instagram className="w-4 h-4 text-blue-700" />
                <span>Instagram (@obsidiuss.yt)</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Live Verified Platform Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <a
          href="/resources"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('resources');
          }}
          className="p-5 rounded-xl glass-panel glass-panel-hover text-center space-y-1 block"
        >
          <Download className="w-5 h-5 text-blue-700 mx-auto" />
          <div className="font-display text-2xl font-black text-zinc-950 font-mono tabular-nums">
            {totalDownloads.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Total Downloads</p>
        </a>

        <a
          href="/resources"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('resources');
          }}
          className="p-5 rounded-xl glass-panel glass-panel-hover text-center space-y-1 block"
        >
          <Zap className="w-5 h-5 text-zinc-950 mx-auto" />
          <div className="font-display text-2xl font-black text-zinc-950 font-mono tabular-nums">
            {resources.length}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Packages</p>
        </a>

        <a
          href="/projects"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('projects');
          }}
          className="p-5 rounded-xl glass-panel glass-panel-hover text-center space-y-1 block"
        >
          <FolderGit2 className="w-5 h-5 text-blue-700 mx-auto" />
          <div className="font-display text-2xl font-black text-zinc-950 font-mono tabular-nums">
            {projects.length}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Projects</p>
        </a>

        <a
          href="/community"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('community');
          }}
          className="p-5 rounded-xl glass-panel glass-panel-hover text-center space-y-1 block"
        >
          <Users className="w-5 h-5 text-zinc-950 mx-auto" />
          <div className="font-display text-2xl font-black text-zinc-950 font-mono tabular-nums">
            {discussions.length}
          </div>
          <p className="text-[11px] text-slate-500 font-medium">Forum Threads</p>
        </a>
      </div>

      {/* Direct Actions */}
      <div className="p-6 rounded-2xl glass-panel flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-zinc-950">Get in Touch</h3>
          <p className="text-xs text-slate-600">
            Message Obsidiuss directly or review community rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate?.('contact')}
            className="min-h-[42px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-950 hover:bg-blue-700 text-white text-xs font-bold transition"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Form</span>
          </button>
          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              className="min-h-[42px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-zinc-900 text-xs font-semibold transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-blue-700" />
              <span>Community Rules</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
