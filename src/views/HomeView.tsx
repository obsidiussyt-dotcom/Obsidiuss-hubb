import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronRight,
  Download,
  ExternalLink,
  FolderGit2,
  Github,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { Resource } from '../types';
import type { NavigateOptions } from '../App';
import { isAdminUploadedResource } from '../utils/resourceFilters';
import { useAdGate, triggerAnchorDownload } from '../context/AdGateContext';

interface HomeViewProps {
  setCurrentTab: (tab: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onSelectResource: (resource: Resource) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  setCurrentTab,
  onNavigate,
  onSelectResource,
}) => {
  const { resources: allResources, projects, announcements, loading, isAdmin } = useData();
  const { requestDownload } = useAdGate();
  const resources = allResources.filter(isAdminUploadedResource);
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
    <div className="bg-white pb-12 sm:pb-16">
      {/* Classic Editorial Hero */}
      <section className="border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className={spotlightResource ? 'lg:col-span-7 space-y-5' : 'lg:col-span-9 space-y-5'}>
              <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-blue-700">
                OBSIDIUSS HUB
              </p>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-zinc-950 leading-[1.1] [text-wrap:balance]">
                Verified Software, Mods &amp; Community Uploads
              </h1>

              <p className="text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
                Standalone releases, game client builds, developer tools, and public community uploads — reviewed for integrity with direct links and SHA-256 verification.
              </p>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('resources')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Browse Downloads</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('uploads')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-sm bg-white hover:bg-slate-50 border border-slate-300 hover:border-zinc-950 text-zinc-950 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Public Uploads</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate('scanner')}
                  className="col-span-2 sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-slate-700 hover:text-zinc-950 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Scan &amp; Verify</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 font-mono">
                <span className="text-zinc-950 font-semibold tabular-nums">{resources.length} releases</span>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <span className="text-zinc-950 font-semibold tabular-nums">{projects.length} projects</span>
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">|</span>
                <span className="text-slate-500 hidden sm:inline">Direct links &amp; SHA-256 verification</span>
              </div>
            </div>

            {spotlightResource && (
              <div className="lg:col-span-5">
                <button
                  type="button"
                  onClick={() => onSelectResource(spotlightResource)}
                  className="w-full text-left rounded-md border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden transition-colors group block"
                >
                  {spotlightResource.thumbnailUrl && (
                    <div className="aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                      <img
                        src={spotlightResource.thumbnailUrl}
                        alt={spotlightResource.title}
                        referrerPolicy="no-referrer"
                        fetchPriority="high"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-4 sm:p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-blue-700 font-mono font-medium tabular-nums">
                      <span>
                        Latest Release · {spotlightResource.version}
                      </span>
                      <ArrowUpRight className="w-4 h-4 shrink-0" />
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 group-hover:text-blue-700 transition-colors truncate">
                      {spotlightResource.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">
                      {spotlightResource.description}
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Downloads Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 space-y-5">
        <div className="flex items-end justify-between gap-4 border-b border-slate-200">
          <div className="flex items-center gap-5 sm:gap-6 overflow-x-auto no-scrollbar">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight pb-3 shrink-0">
              Downloads
            </h2>
            <div className="flex items-center gap-4 sm:gap-5">
              {categories.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[44px] pb-3 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition-colors ${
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
            className="min-h-[44px] pb-3 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
          >
            <span>View all</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 md:h-60 rounded-md border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : displayResources.length === 0 ? (
          <div className="py-10 border border-slate-200 rounded-md text-center space-y-3">
            <p className="text-sm text-slate-600">No releases in this category yet.</p>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Publish Release</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('resources')}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Browse Downloads</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Compact Ruled Directory Rows */}
            <div className="md:hidden border border-slate-200 rounded-md divide-y divide-slate-200 bg-white">
              {displayResources.map((res) => (
                <div
                  key={res.id}
                  onClick={() => onSelectResource(res)}
                  className="p-3 flex items-center justify-between gap-3 active:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {res.thumbnailUrl ? (
                      <img
                        src={res.thumbnailUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-12 h-12 rounded border border-slate-200 object-cover shrink-0 bg-zinc-950"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded bg-zinc-950 flex items-center justify-center shrink-0">
                        <Download className="w-5 h-5 text-blue-500" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-zinc-950 truncate">
                        {res.title}
                      </h3>
                      <p className="text-xs font-mono text-slate-500 truncate tabular-nums">
                        <span className="text-blue-700">{res.category}</span> · {res.version}
                        {res.fileSize ? ` · ${res.fileSize}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectResource(res);
                    }}
                    aria-label={`Download ${res.title}`}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Get</span>
                  </button>
                </div>
              ))}
            </div>

            {/* PC / Tablet 3-Column Classic Archive Grid */}
            <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayResources.map((res) => (
                <article
                  key={res.id}
                  className="rounded-md border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden flex flex-col justify-between transition-colors group"
                >
                  <div>
                    <div className="h-44 w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                      {res.thumbnailUrl ? (
                        <img
                          src={res.thumbnailUrl}
                          alt={res.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                          <Download className="w-7 h-7 text-blue-600" />
                        </div>
                      )}
                    </div>

                    <div className="p-5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-mono font-medium text-blue-700 tabular-nums truncate">
                          {res.category} · {res.version}
                        </p>
                        {(res.scanVerdict === 'CLEAN' || res.scanVerdict === 'LOW_RISK') && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 text-[11px] font-mono font-semibold shrink-0">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Verified</span>
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-zinc-950 group-hover:text-blue-700 transition-colors line-clamp-1">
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
                      className="min-h-[38px] inline-flex items-center gap-1.5 py-2 px-4 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Projects Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 space-y-5">
        <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight">
            Projects
          </h2>
          <button
            type="button"
            onClick={() => navigate('projects')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition-colors whitespace-nowrap"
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
                className="h-32 lg:h-64 rounded-md border border-slate-200 bg-slate-50"
              />
            ))}
          </div>
        ) : sortedProjects.length === 0 ? (
          <div className="py-10 border border-slate-200 rounded-md text-center space-y-3">
            <p className="text-sm text-slate-600">No projects published yet.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Project</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Compact Ruled Projects List */}
            <div className="md:hidden border border-slate-200 rounded-md divide-y divide-slate-200 bg-white">
              {sortedProjects.map((proj) => (
                <div key={proj.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-blue-700">
                        {proj.category} · {proj.status}
                      </p>
                      <h3 className="font-display text-sm font-bold text-zinc-950 mt-0.5">
                        {proj.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2 mt-1">
                        {proj.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-4">
                      {proj.githubUrl && (
                        <a
                          href={proj.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 hover:text-blue-700"
                        >
                          <Github className="w-3.5 h-3.5" />
                          <span>Source</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate('projects')}
                        className="min-h-[36px] inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-zinc-950"
                      >
                        <span>Details</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {proj.downloadUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          requestDownload(proj.title, () =>
                            triggerAnchorDownload(proj.downloadUrl!)
                          )
                        }
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    ) : proj.demoUrl ? (
                      <a
                        href={proj.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-md border border-slate-300 text-zinc-950 text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-blue-700" />
                        <span>Demo</span>
                      </a>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            {/* PC / Tablet 2-Column Classic Project Grid */}
            <div className="hidden md:grid md:grid-cols-2 gap-6">
              {sortedProjects.map((proj) => (
                <article
                  key={proj.id}
                  className="rounded-md border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden flex flex-col justify-between transition-colors group"
                >
                  <div>
                    <div className="aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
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
                          <FolderGit2 className="w-9 h-9 text-blue-600" />
                        </div>
                      )}
                    </div>

                    <div className="p-5 sm:p-6 space-y-1.5">
                      <p className="text-xs font-mono font-medium text-blue-700">
                        {proj.category} · {proj.status}
                      </p>
                      <h3 className="font-display text-lg font-bold text-zinc-950 group-hover:text-blue-700 transition-colors">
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
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 hover:text-blue-700 transition-colors"
                        >
                          <Github className="w-3.5 h-3.5" />
                          <span>Source</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate('projects')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-zinc-950 transition-colors"
                      >
                        <span>Details</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {proj.downloadUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          requestDownload(proj.title, () =>
                            triggerAnchorDownload(proj.downloadUrl!)
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    ) : proj.demoUrl ? (
                      <a
                        href={proj.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-blue-700" />
                        <span>Demo</span>
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Latest Announcement */}
      {latestAnnouncement && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14">
          <div className="border-t border-b border-slate-200 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-mono text-slate-500 tabular-nums">
                {latestAnnouncement.category} ·{' '}
                {new Date(latestAnnouncement.createdAt).toLocaleDateString()}
              </p>
              <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 truncate">
                {latestAnnouncement.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 line-clamp-1">
                {latestAnnouncement.excerpt}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('announcements')}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-zinc-950 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Read devlogs</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}
      {/* Public Uploads Callout Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14">
        <div className="border-t border-b border-slate-200 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-mono uppercase tracking-wider text-blue-700 font-semibold">
              Community Uploads
            </p>
            <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950">
              Share, Like &amp; Save Public Uploads
            </h3>
            <p className="text-xs sm:text-sm text-slate-600">
              Sign in to publish software, mods, source code, and files, bookmark favorites, and manage them from your profile.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('uploads')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>Browse Uploads</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>My Profile</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
