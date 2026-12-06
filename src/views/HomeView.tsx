import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  Download,
  ExternalLink,
  FolderGit2,
  Github,
  Plus,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Resource } from '../types';
import type { NavigateOptions } from '../App';

interface HomeViewProps {
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onSelectResource: (resource: Resource) => void;
  openAuth: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  setCurrentTab,
  onNavigate,
  onSelectResource,
}) => {
  const { resources, projects, announcements, loading } = useData();
  const { isAdmin } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const navigate = (tab: string, options?: NavigateOptions) => {
    if (onNavigate) onNavigate(tab, options);
    else setCurrentTab(tab);
  };

  const filteredResources =
    selectedCategory === 'all'
      ? resources
      : resources.filter((r) => r.category === selectedCategory);

  const displayResources = filteredResources.slice(0, 6);

  const sortedProjects = [...projects]
    .sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, 4);

  const sortedAnnouncements = [...announcements].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const latestAnnouncement = sortedAnnouncements[0];
  const spotlightResource = resources.find((r) => r.featured) || resources[0];

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'minecraft', label: 'Minecraft' },
    { id: 'android', label: 'Android' },
    { id: 'pc-software', label: 'PC Software' },
    { id: 'source-code', label: 'Source Code' },
    { id: 'dev-tools', label: 'Dev Tools' },
  ];

  return (
    <div className="bg-white pb-16">
      {/* Clean Hero */}
      <section className="border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className={spotlightResource ? 'lg:col-span-7 space-y-6' : 'lg:col-span-9 space-y-6'}>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-zinc-950 leading-[1.08] [text-wrap:balance]">
                Software, Builds &amp; Open Source by Obsidiuss.
              </h1>
              <p className="text-base text-slate-600 max-w-xl leading-relaxed">
                Verified downloads for Minecraft packages, Android builds, PC tools, and active
                development projects.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('resources')}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Browse Downloads</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('projects')}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 hover:border-zinc-950 text-zinc-950 text-sm font-semibold transition whitespace-nowrap"
                >
                  <span>Projects</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {spotlightResource && (
              <div className="lg:col-span-5">
                <button
                  type="button"
                  onClick={() => onSelectResource(spotlightResource)}
                  className="w-full text-left rounded-lg border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden transition group block"
                >
                  {spotlightResource.thumbnailUrl && (
                    <div className="aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                      <img
                        src={spotlightResource.thumbnailUrl}
                        alt={spotlightResource.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-500"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-blue-700 font-medium">
                      <span>
                        Latest Release · {spotlightResource.version}
                      </span>
                      <ArrowUpRight className="w-4 h-4 shrink-0" />
                    </div>
                    <h2 className="text-lg font-bold text-zinc-950 group-hover:text-blue-700 transition truncate">
                      {spotlightResource.title}
                    </h2>
                    <p className="text-sm text-slate-600 line-clamp-2">
                      {spotlightResource.description}
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Downloads */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-slate-200">
          <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
            <h2 className="font-display text-2xl font-extrabold text-zinc-950 tracking-tight pb-3 shrink-0">
              Downloads
            </h2>
            <div className="flex items-center gap-5">
              {categories.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`pb-3 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition ${
                      active
                        ? 'border-blue-700 text-zinc-950 font-semibold'
                        : 'border-transparent text-slate-500 hover:text-zinc-950'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('resources')}
            className="pb-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition whitespace-nowrap shrink-0"
          >
            <span>View all</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
              />
            ))}
          </div>
        ) : displayResources.length === 0 ? (
          <div className="py-12 border border-slate-200 rounded-lg text-center space-y-3">
            <p className="text-sm text-slate-600">No releases in this category yet.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setCurrentTab('admin')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Publish Release</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayResources.map((res) => (
              <article
                key={res.id}
                className="rounded-lg border border-slate-200 hover:border-zinc-400 bg-white overflow-hidden flex flex-col justify-between transition group"
              >
                <div>
                  <div className="h-44 w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                    {res.thumbnailUrl ? (
                      <img
                        src={res.thumbnailUrl}
                        alt={res.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-500"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                        <Download className="w-7 h-7 text-blue-600" />
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-1.5">
                    <p className="text-xs font-medium text-blue-700">
                      {res.category} · {res.version}
                    </p>
                    <h3 className="font-display text-base font-bold text-zinc-950 group-hover:text-blue-700 transition line-clamp-1">
                      {res.title}
                    </h3>
                    <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                      {res.description}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {res.fileSize || 'Package'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectResource(res)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 py-2 px-4 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Projects */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
          <h2 className="font-display text-2xl font-extrabold text-zinc-950 tracking-tight">
            Projects
          </h2>
          <button
            type="button"
            onClick={() => navigate('projects')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition whitespace-nowrap"
          >
            <span>All projects</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
              />
            ))}
          </div>
        ) : sortedProjects.length === 0 ? (
          <div className="py-12 border border-slate-200 rounded-lg text-center space-y-3">
            <p className="text-sm text-slate-600">No projects published yet.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setCurrentTab('admin')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Project</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {sortedProjects.map((proj) => (
              <article
                key={proj.id}
                className="rounded-lg border border-slate-200 hover:border-zinc-400 bg-white overflow-hidden flex flex-col justify-between transition group"
              >
                <div>
                  <div className="aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                    {proj.bannerUrl ? (
                      <img
                        src={proj.bannerUrl}
                        alt={proj.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-500"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                        <FolderGit2 className="w-9 h-9 text-blue-600" />
                      </div>
                    )}
                  </div>

                  <div className="p-5 sm:p-6 space-y-1.5">
                    <p className="text-xs font-medium text-blue-700">
                      {proj.category} · {proj.status}
                    </p>
                    <h3 className="font-display text-lg font-bold text-zinc-950 group-hover:text-blue-700 transition">
                      {proj.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                      {proj.description}
                    </p>
                  </div>
                </div>

                <div className="px-5 sm:px-6 pb-5 pt-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    {proj.githubUrl && (
                      <a
                        href={proj.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 hover:text-blue-700 transition"
                      >
                        <Github className="w-3.5 h-3.5" />
                        <span>Source</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('projects')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-zinc-950 transition"
                    >
                      <span>Details</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {proj.downloadUrl ? (
                    <a
                      href={proj.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  ) : proj.demoUrl ? (
                    <a
                      href={proj.demoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-blue-700" />
                      <span>Demo</span>
                    </a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Latest Announcement */}
      {latestAnnouncement && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14">
          <div className="border-t border-b border-slate-200 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-mono text-slate-500">
                {latestAnnouncement.category} ·{' '}
                {new Date(latestAnnouncement.createdAt).toLocaleDateString()}
              </p>
              <h3 className="font-display text-lg font-bold text-zinc-950 truncate">
                {latestAnnouncement.title}
              </h3>
              <p className="text-sm text-slate-600 line-clamp-1">{latestAnnouncement.excerpt}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('announcements')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition whitespace-nowrap shrink-0"
            >
              <span>Read devlogs</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
