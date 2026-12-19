import React, { useState } from 'react';
import {
  FolderGit2,
  ExternalLink,
  Github,
  Download,
  Star,
  Plus,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import type { NavigateOptions } from '../App';
import { useAdGate, triggerAnchorDownload } from '../context/AdGateContext';

interface ProjectsViewProps {
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  setCurrentTab,
  onNavigate,
}) => {
  const { projects, loading, toggleProjectStar, starredProjectIds, isAdmin } = useData();
  const { requestDownload } = useAdGate();

  const handleStarClick = async (projectId: string) => {
    try {
      await toggleProjectStar(projectId);
    } catch {
      // ignore
    }
  };

  const sortedProjects = [...projects].sort((a, b) => {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 sm:space-y-10">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
            Projects
          </h1>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            ({projects.length})
          </span>
        </div>

        {isAdmin && (
          <button
            onClick={() => (onNavigate ?? setCurrentTab)('admin')}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Project</span>
          </button>
        )}
      </div>

      {/* Published Projects */}
      <div className="space-y-6">

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-64 rounded-md bg-slate-50 border border-slate-200"
              />
            ))}
          </div>
        ) : sortedProjects.length === 0 ? (
          <div className="p-10 text-center rounded-md border border-slate-200 bg-white space-y-3">
            <FolderGit2 className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-zinc-950">No projects published yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Software builds, client tools, and open-source repositories will appear here once published.
            </p>
            <button
              onClick={() => (onNavigate ?? setCurrentTab)('resources')}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Browse Downloads</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
            {sortedProjects.map((proj) => {
              const isStarred = starredProjectIds.has(proj.id);
              return (
                <div
                  key={proj.id}
                  className="group rounded-md border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                      {proj.bannerUrl ? (
                        <img
                          src={proj.bannerUrl}
                          alt={proj.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                          <FolderGit2 className="w-10 h-10 text-blue-600" />
                        </div>
                      )}

                      <button
                        onClick={() => handleStarClick(proj.id)}
                        className={`min-h-[36px] absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-medium border transition-colors tabular-nums ${
                          isStarred
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-zinc-950/85 hover:bg-zinc-950 text-white border-zinc-800'
                        }`}
                        title={isStarred ? 'Remove star' : 'Star this project'}
                      >
                        <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-current' : 'text-blue-400'}`} />
                        <span>{proj.stars || 0}</span>
                      </button>
                    </div>

                    <div className="p-6 sm:p-7 space-y-3">
                      <div>
                        <p className="text-xs font-mono text-blue-700 mb-1">
                          {proj.category} · {proj.status}
                        </p>
                        <h3 className="font-display text-xl font-bold text-zinc-950 group-hover:text-blue-700 transition-colors">
                          {proj.title}
                        </h3>
                        {proj.tagline && (
                          <p className="text-xs font-medium text-slate-700 mt-1">{proj.tagline}</p>
                        )}
                      </div>

                      <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line line-clamp-3">
                        {proj.description}
                      </p>

                      {proj.tags?.length > 0 && (
                        <div className="pt-1 text-xs font-mono text-slate-500 flex flex-wrap gap-2">
                          {proj.tags.map((tag, idx) => (
                            <React.Fragment key={tag}>
                              <span>{tag}</span>
                              {idx < proj.tags.length - 1 && <span className="text-slate-300">·</span>}
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-6 sm:p-7 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {proj.githubUrl && (
                        <a
                          href={proj.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 hover:text-blue-700 transition-colors"
                        >
                          <Github className="w-4 h-4" />
                          <span>Source</span>
                        </a>
                      )}

                      {proj.demoUrl && (
                        <a
                          href={proj.demoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 hover:text-blue-700 transition-colors"
                        >
                          <ExternalLink className="w-4 h-4 text-blue-700" />
                          <span>Demo</span>
                        </a>
                      )}
                    </div>

                    {proj.downloadUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          requestDownload(proj.title, () =>
                            triggerAnchorDownload(proj.downloadUrl!)
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
