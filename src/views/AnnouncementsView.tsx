import React, { useState, useMemo, useEffect } from 'react';
import {
  Bell,
  Calendar,
  Pin,
  Share2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import type { NavigateOptions } from '../App';

interface AnnouncementsViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({ onNavigate }) => {
  const { announcements, loading } = useData();
  const { showToast } = useToast();

  const sortedAnnouncements = useMemo(() => {
    return [...announcements].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [announcements]);

  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!expandedId && sortedAnnouncements.length > 0) {
      setExpandedId(sortedAnnouncements[0].id);
    }
  }, [sortedAnnouncements, expandedId]);

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href);
      showToast('Announcement link copied.', 'success');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 animate-fade-up">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-semibold text-blue-700">
          <Bell className="w-4 h-4 text-blue-700" />
          <span>Devlogs</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 tracking-tight">
          Devlogs &amp; Release Notes
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
          Technical changelogs, architecture notes, and software updates published by Obsidiuss.
        </p>
      </div>

      {/* Announcements Stream */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-lg bg-slate-50 border border-slate-200"
            />
          ))}
        </div>
      ) : sortedAnnouncements.length === 0 ? (
        <div className="p-12 text-center rounded-lg border border-slate-200 bg-white space-y-2">
          <Bell className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-950">No announcements posted yet</p>
          <p className="text-xs text-slate-500">
            Official updates and release changelogs will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {sortedAnnouncements.map((ann) => {
            const isExpanded = expandedId === ann.id;
            return (
              <div
                key={ann.id}
                className={`rounded-lg border transition-colors overflow-hidden bg-white ${
                  ann.pinned ? 'border-blue-300' : 'border-slate-200 hover:border-zinc-400'
                }`}
              >
                <div
                  onClick={() => toggleExpand(ann.id)}
                  className="p-5 sm:p-6 cursor-pointer flex items-start justify-between gap-4 select-none hover:bg-slate-50 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap text-xs font-mono tabular-nums">
                      {ann.pinned && (
                        <span className="flex items-center gap-1 font-semibold text-blue-700">
                          <Pin className="w-3 h-3 text-blue-700" /> Pinned
                        </span>
                      )}
                      {ann.pinned && <span className="text-slate-300">·</span>}
                      <span className="font-semibold text-blue-700">
                        {ann.category}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="flex items-center gap-1 text-slate-500">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {new Date(ann.createdAt).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">{ann.authorName}</span>
                    </div>

                    <h2 className="font-display text-lg font-bold text-zinc-950 hover:text-blue-700 transition-colors">
                      {ann.title}
                    </h2>
                    <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
                      {ann.excerpt}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pt-1">
                    <button
                      onClick={handleShare}
                      className="p-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
                      title="Share link"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>

                    <div className="p-1.5 rounded-md bg-slate-100 text-slate-500">
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-slate-100">
                    <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 p-5 rounded-md border border-slate-200 font-sans">
                      {ann.content}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Cross-Page Internal Links */}
      <div className="p-6 rounded-lg border border-slate-200 bg-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <p className="text-xs text-slate-600">
          Downloads and forum discussions referenced in these devlogs:
        </p>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/resources"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('resources');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-xs font-semibold text-white transition-colors"
          >
            Downloads
          </a>
          <a
            href="/projects"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('projects');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-zinc-900 transition-colors"
          >
            Projects
          </a>
          <a
            href="/community"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('community');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-zinc-900 transition-colors"
          >
            Forum
          </a>
        </div>
      </div>
    </div>
  );
};
