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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      {/* Header */}
      <div className="space-y-3 text-center max-w-2xl mx-auto">
        <p className="text-xs font-mono font-semibold text-blue-700">
          Creator profile
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 tracking-tight [text-wrap:balance]">
          About Obsidiuss
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Developer and maintainer of OBSIDIUSS HUB.
        </p>
      </div>

      {/* Creator Card */}
      <div className="rounded-lg p-6 sm:p-8 bg-white border border-slate-200">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-6 text-center md:text-left">
          <div className="shrink-0">
            <BrandLogo size={96} />
          </div>

          <div className="space-y-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-zinc-950">Obsidiuss</h2>
              <p className="text-xs font-mono text-blue-700 font-semibold mt-0.5">
                Owner and Lead Developer
              </p>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
              I build Minecraft client builds, JVM optimizations, Android utilities, and open source
              tools. Every release is shared directly without intermediate paywalls or URL shorteners.
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
              <a
                href="https://youtube.com/@obsidiuss?feature=shared"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors"
              >
                <Youtube className="w-4 h-4 text-blue-400" />
                <span>YouTube (@obsidiuss)</span>
              </a>

              <a
                href="https://discord.com/invite/aAgf7bnCNd"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Discord</span>
              </a>

              <a
                href="https://www.instagram.com/obsidiuss.yt?mdxt=MWJ1aXcyNWFpeXQ2bA=="
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-zinc-900 text-xs font-semibold transition-colors"
              >
                <Instagram className="w-4 h-4 text-blue-700" />
                <span>Instagram (@obsidiuss.yt)</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Verified Platform Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <a
          href="/resources"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('resources');
          }}
          className="p-5 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white text-center space-y-1 block transition-colors"
        >
          <Download className="w-5 h-5 text-blue-700 mx-auto" />
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono tabular-nums">
            {totalDownloads.toLocaleString()}
          </div>
          <p className="text-xs text-slate-500 font-medium">Downloads</p>
        </a>

        <a
          href="/resources"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('resources');
          }}
          className="p-5 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white text-center space-y-1 block transition-colors"
        >
          <Zap className="w-5 h-5 text-zinc-950 mx-auto" />
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono tabular-nums">
            {resources.length}
          </div>
          <p className="text-xs text-slate-500 font-medium">Packages</p>
        </a>

        <a
          href="/projects"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('projects');
          }}
          className="p-5 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white text-center space-y-1 block transition-colors"
        >
          <FolderGit2 className="w-5 h-5 text-blue-700 mx-auto" />
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono tabular-nums">
            {projects.length}
          </div>
          <p className="text-xs text-slate-500 font-medium">Projects</p>
        </a>

        <a
          href="/community"
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.('community');
          }}
          className="p-5 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white text-center space-y-1 block transition-colors"
        >
          <Users className="w-5 h-5 text-zinc-950 mx-auto" />
          <div className="font-display text-2xl font-bold text-zinc-950 font-mono tabular-nums">
            {discussions.length}
          </div>
          <p className="text-xs text-slate-500 font-medium">Forum Threads</p>
        </a>
      </div>

      {/* Direct Actions */}
      <div className="p-6 rounded-lg border border-slate-200 bg-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-zinc-950">Inquiries</h3>
          <p className="text-xs text-slate-600">
            Send bug reports or collaboration notes directly to Obsidiuss.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate?.('contact')}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Contact Form</span>
          </button>
          {onOpenRules && (
            <button
              type="button"
              onClick={onOpenRules}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-zinc-900 text-xs font-semibold transition-colors"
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
