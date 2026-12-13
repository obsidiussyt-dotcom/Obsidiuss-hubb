import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Search,
  Star,
  LayoutGrid,
  List as ListIcon,
  ArrowUpDown,
  Bookmark,
  Layers,
  FolderGit2,
  Users,
  Mail,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Resource, ResourceCategory } from '../types';
import type { NavigateOptions } from '../App';

interface ResourcesViewProps {
  onSelectResource: (resource: Resource) => void;
  openAuth?: () => void;
  initialCategory?: ResourceCategory;
  initialSearch?: string;
  onFilterChange?: (category: ResourceCategory, search: string) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

const DEFAULT_CATEGORIES: { id: ResourceCategory; label: string }[] = [
  { id: 'all', label: 'All Resources' },
  { id: 'minecraft', label: 'Minecraft Mods & Clients' },
  { id: 'android', label: 'Android Apps & APKs' },
  { id: 'pc-software', label: 'PC Software & Tools' },
  { id: 'source-code', label: 'Source Codes' },
  { id: 'tutorials', label: 'Tutorials & Guides' },
  { id: 'dev-tools', label: 'Dev Tools' },
];

export const ResourcesView: React.FC<ResourcesViewProps> = ({
  onSelectResource,
  openAuth,
  initialCategory = 'all',
  initialSearch = '',
  onFilterChange,
  onNavigate,
}) => {
  const { resources, categories: customCategories, loading } = useData();
  const { profile, toggleBookmark } = useAuth();
  const { showToast } = useToast();

  const [activeCategory, setActiveCategory] = useState<ResourceCategory>(initialCategory);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [sortBy, setSortBy] = useState<'newest' | 'downloads' | 'rating'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    setSearchQuery(initialSearch);
  }, [initialSearch]);

  const handleCategoryChange = (cat: ResourceCategory) => {
    setActiveCategory(cat);
    onFilterChange?.(cat, searchQuery);
  };

  const handleSearchChange = (q: string) => {
    setSearchQuery(q);
    onFilterChange?.(activeCategory, q);
  };

  const categories = useMemo(() => {
    const baseSlugs = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
    const merged = [
      ...DEFAULT_CATEGORIES,
      ...customCategories
        .filter((c) => !baseSlugs.has(c.slug))
        .map((c) => ({ id: c.slug, label: c.name })),
    ];

    return merged.map((c) => ({
      ...c,
      count:
        c.id === 'all'
          ? resources.length
          : resources.filter((r) => r.category === c.id).length,
    }));
  }, [resources, customCategories]);

  const filteredResources = useMemo(() => {
    return resources
      .filter((item) => {
        const matchesCategory = activeCategory === 'all' || item.category === activeCategory;
        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
          q === '' ||
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          (item.tags || []).some((t) => t.toLowerCase().includes(q));
        return matchesCategory && matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'downloads') return (b.downloadsCount || 0) - (a.downloadsCount || 0);
        if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [resources, activeCategory, searchQuery, sortBy]);

  const handleBookmarkToggle = async (e: React.MouseEvent, resourceId: string) => {
    e.stopPropagation();
    if (!profile) {
      showToast('Sign in to bookmark resources.', 'info');
      openAuth?.();
      return;
    }
    const added = await toggleBookmark(resourceId);
    showToast(added ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'info');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 animate-fade-up">
      {/* Header Banner */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-semibold text-blue-700">
          <Download className="w-4 h-4 text-blue-700" />
          <span>Software distribution</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 tracking-tight">
          Software Releases &amp; Downloads
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
          Download verified client engines, Minecraft mods, Android APKs, PC software, and developer source code packages maintained by Obsidiuss.
        </p>
      </div>

      {/* Control Bar: Categories, Search & Sort */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          {categories.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => handleCategoryChange(cat.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white hover:bg-slate-50 text-slate-600 hover:text-zinc-950 border border-slate-200'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-mono tabular-nums ${
                    active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-3 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Filter by name, tag, or version"
              className="w-full pl-9 pr-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <ArrowUpDown className="w-3.5 h-3.5 text-blue-700" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'downloads' | 'rating')}
                className="bg-slate-50 border border-slate-200 text-zinc-950 text-xs rounded-md px-2.5 py-1.5 focus:bg-white focus:outline-none focus:border-blue-700"
              >
                <option value="newest">Recently Added</option>
                <option value="downloads">Most Downloaded</option>
                <option value="rating">Highest Rated</option>
              </select>
            </div>

            <div className="flex items-center bg-slate-100 p-1 rounded-md border border-slate-200">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded text-xs transition-colors ${
                  viewMode === 'grid' ? 'bg-blue-700 text-white' : 'text-slate-500 hover:text-zinc-950'
                }`}
                title="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded text-xs transition-colors ${
                  viewMode === 'list' ? 'bg-blue-700 text-white' : 'text-slate-500 hover:text-zinc-950'
                }`}
                title="List view"
              >
                <ListIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Results Count */}
      <div className="flex items-center justify-between text-xs text-slate-500 px-1">
        <span>
          Showing <strong className="text-zinc-950 font-mono tabular-nums">{filteredResources.length}</strong> resources
        </span>
        {(activeCategory !== 'all' || searchQuery) && (
          <button
            onClick={() => {
              setActiveCategory('all');
              setSearchQuery('');
              onFilterChange?.('all', '');
            }}
            className="text-blue-700 font-semibold hover:underline"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Resources Cards / Loading / Empty */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-72 rounded-lg bg-slate-50 border border-slate-200"
            />
          ))}
        </div>
      ) : filteredResources.length === 0 ? (
        <div className="p-12 text-center rounded-lg border border-slate-200 bg-white space-y-3">
          <Layers className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-950">
            {resources.length === 0 ? 'No resources published yet' : 'No matching resources found'}
          </p>
          <p className="text-xs text-slate-500">
            {resources.length === 0
              ? 'Resources published by Obsidiuss will appear here.'
              : `No downloads match "${searchQuery || activeCategory}".`}
          </p>
          {resources.length > 0 && (
            <button
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
                onFilterChange?.('all', '');
              }}
              className="px-4 py-2 rounded-md bg-zinc-950 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredResources.map((res) => {
            const isBookmarked = profile?.bookmarks?.includes(res.id);
            return (
              <div
                key={res.id}
                className="group rounded-lg border border-slate-200 hover:border-zinc-400 bg-white overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="relative h-44 w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
                    {res.thumbnailUrl ? (
                      <img
                        src={res.thumbnailUrl}
                        alt={res.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
                        <Download className="w-8 h-8 text-blue-600" />
                      </div>
                    )}

                    <button
                      onClick={(e) => handleBookmarkToggle(e, res.id)}
                      className="absolute top-2.5 right-2.5 p-1.5 rounded-md bg-zinc-950/80 hover:bg-zinc-950 text-white/80 hover:text-white transition-colors"
                      title={isBookmarked ? 'Remove bookmark' : 'Bookmark'}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current text-blue-400' : ''}`} />
                    </button>
                  </div>

                  <div className="p-5 space-y-2">
                    <p className="text-xs font-mono text-blue-700 tabular-nums">
                      {res.category} · {res.version}
                    </p>
                    <h3 className="font-display text-base font-bold text-zinc-950 group-hover:text-blue-700 transition-colors line-clamp-1">
                      {res.title}
                    </h3>
                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {res.description}
                    </p>

                    <div className="pt-2 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                      <span className="font-mono">{res.fileSize}</span>
                      <span className="flex items-center gap-1 text-zinc-900 font-mono font-medium">
                        <Star className="w-3.5 h-3.5 fill-current text-blue-700" />{' '}
                        {res.ratingCount && res.ratingCount > 0 ? res.rating.toFixed(1) : 'New'}
                      </span>
                      <span className="font-mono text-blue-700 font-semibold">
                        {(res.downloadsCount || 0).toLocaleString()} dl
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-1">
                  <button
                    onClick={() => onSelectResource(res)}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-2 py-2 px-4 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredResources.map((res) => (
            <div
              key={res.id}
              onClick={() => onSelectResource(res)}
              className="p-4 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
            >
              <div className="flex items-start sm:items-center gap-4">
                {res.thumbnailUrl ? (
                  <img
                    src={res.thumbnailUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-md object-cover shrink-0 border border-slate-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-md bg-zinc-950 flex items-center justify-center shrink-0">
                    <Download className="w-6 h-6 text-blue-600" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5 mb-1 text-xs font-mono tabular-nums">
                    <span className="text-blue-700 font-semibold">
                      {res.category}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="text-slate-500">
                      {res.version}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-zinc-950 hover:text-blue-700 transition-colors">
                    {res.title}
                  </h3>
                  <p className="text-xs text-slate-600 line-clamp-1 max-w-xl mt-0.5">
                    {res.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-slate-100">
                <div className="text-left sm:text-right text-xs tabular-nums">
                  <div className="font-mono font-bold text-zinc-950">
                    {(res.downloadsCount || 0).toLocaleString()} dl
                  </div>
                  <span className="text-xs text-slate-500 font-mono">{res.fileSize}</span>
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectResource(res);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cross-Page Internal Navigation Strip */}
      <div className="p-6 rounded-lg border border-slate-200 bg-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-zinc-950">Related Sections</h3>
          <p className="text-xs text-slate-600">
            Explore active engineering projects, ask setup questions in the forum, or contact Obsidiuss.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/projects"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('projects');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-zinc-900 transition-colors"
          >
            <FolderGit2 className="w-3.5 h-3.5 text-blue-700" />
            <span>Projects</span>
          </a>
          <a
            href="/community"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('community');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-zinc-900 transition-colors"
          >
            <Users className="w-3.5 h-3.5 text-blue-700" />
            <span>Forum</span>
          </a>
          <a
            href="/contact"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('contact');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-xs font-semibold text-white transition-colors"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Contact</span>
          </a>
        </div>
      </div>
    </div>
  );
};
