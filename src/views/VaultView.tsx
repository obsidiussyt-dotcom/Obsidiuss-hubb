import React, { useState, useRef } from 'react';
import {
  HardDrive,
  Upload,
  FolderOpen,
  Download,
  Copy,
  Trash2,
  Bookmark,
  History,
  FileJson,
  FolderDown,
  RefreshCw,
  ExternalLink,
  Check,
  User,
  Sliders,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useLocalPrefs } from '../context/LocalPrefsContext';
import { useToast } from '../context/ToastContext';
import { Resource, StoredFileItem } from '../types';
import type { NavigateOptions } from '../App';
import { saveFileToDeviceFolder, exportJsonBackupToFolder } from '../utils/localFileStore';
import { useAdGate, triggerAnchorDownload } from '../context/AdGateContext';

interface VaultViewProps {
  onSelectResource: (resource: Resource) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export const VaultView: React.FC<VaultViewProps> = ({ onSelectResource, onNavigate }) => {
  const { requestDownload } = useAdGate();
  const {
    isAdmin,
    resources,
    storedFiles,
    storageMode,
    refreshStoredFiles,
    uploadFileDetailed,
    deleteStoredFile,
    exportHubBackup,
    importHubBackup,
  } = useData();
  const {
    displayName,
    setDisplayName,
    bookmarks,
    toggleBookmark,
    downloadActivity,
    clearDownloadHistory,
  } = useLocalPrefs();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'files' | 'saved' | 'backup'>('files');
  const [uploadFolder, setUploadFolder] = useState<'vault' | 'resources' | 'images' | 'reels'>('vault');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [handleInput, setHandleInput] = useState(displayName);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const bookmarkedResources = resources.filter((r) => bookmarks.includes(r.id));

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadPct(5);
    let uploadedCount = 0;
    try {
      for (const file of Array.from(files)) {
        await uploadFileDetailed(file, uploadFolder, {
          allowDataUrlFallback: true,
          onProgress: (info) => setUploadPct(info.percent),
        });
        uploadedCount += 1;
      }
      showToast(
        uploadedCount === 1
          ? `Saved ${files[0].name} to ${storageMode === 'disk' ? `/storage/files/${uploadFolder}` : 'local vault'}.`
          : `Saved ${uploadedCount} files to ${uploadFolder}.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'File upload failed.', 'error');
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  };

  const handleCopyLink = async (file: StoredFileItem) => {
    const key = `${file.folder}/${file.name}`;
    const fullUrl = file.url.startsWith('/') ? `${window.location.origin}${file.url}` : file.url;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedKey(key);
      showToast('Direct file link copied.', 'success');
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      showToast('Could not copy URL.', 'error');
    }
  };

  const handleSaveToComputerFolder = (file: StoredFileItem) => {
    const label = file.originalName || file.name;
    requestDownload(label, async () => {
      try {
        const mode = await saveFileToDeviceFolder(file.url, label);
        showToast(
          mode === 'picker'
            ? `Saved ${file.originalName} to your chosen folder.`
            : `Downloading ${file.originalName}.`,
          'success'
        );
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          showToast('Unable to save file.', 'error');
        }
      }
    });
  };

  const handleExportBackup = async () => {
    try {
      const backup = exportHubBackup();
      const filename = `obsidiuss-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const mode = await exportJsonBackupToFolder(backup, filename);
      showToast(
        mode === 'picker'
          ? 'Saved Hub JSON backup to selected folder.'
          : 'Downloaded Hub JSON backup.',
        'success'
      );
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast('Backup export failed.', 'error');
      }
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await importHubBackup(parsed);
      showToast('Backup restored without a database.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON backup file.', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
              File Vault &amp; Saved
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-mono font-semibold">
              <HardDrive className="w-3.5 h-3.5" />
              <span>
                {storageMode === 'disk'
                  ? 'Local Disk (/storage/files)'
                  : 'Browser Vault (IndexedDB)'}
              </span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Store files directly on disk or save backups to any folder on your computer—no login or database required.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void refreshStoredFiles()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          {isAdmin && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Manage Hub</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto no-scrollbar">
        {[
          { id: 'files' as const, label: `Saved Files (${storedFiles.length})`, icon: FolderOpen },
          {
            id: 'saved' as const,
            label: `Bookmarks & History (${bookmarkedResources.length})`,
            icon: Bookmark,
          },
          { id: 'backup' as const, label: 'Export & Backup', icon: FileJson },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-blue-700 text-white'
                  : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SAVED FILES */}
      {activeTab === 'files' && (
        <div className="space-y-6">
          {/* Upload Box */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleUploadFiles(e.dataTransfer.files);
            }}
            className={`p-6 rounded-lg border-2 border-dashed transition-colors ${
              dragActive
                ? 'border-blue-700 bg-blue-50'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-zinc-950">
                    Upload Files to {storageMode === 'disk' ? `/storage/files/${uploadFolder}` : 'Local File Vault'}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Drop builds, APKs, mods, videos, or images here to generate a direct local URL without a database.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <select
                  value={uploadFolder}
                  onChange={(e) => setUploadFolder(e.target.value as any)}
                  className="min-h-[40px] px-3 py-2 rounded-md bg-white border border-slate-300 text-xs font-semibold text-zinc-950 focus:outline-none focus:border-blue-700"
                >
                  <option value="vault">Folder: vault</option>
                  <option value="resources">Folder: resources</option>
                  <option value="images">Folder: images</option>
                  <option value="reels">Folder: reels</option>
                </select>

                <label className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? `Uploading ${uploadPct}%` : 'Choose Files'}</span>
                  <input
                    type="file"
                    multiple
                    disabled={uploading}
                    onChange={(e) => {
                      void handleUploadFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {uploading && (
              <div className="mt-4 w-full h-2 rounded bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-blue-700 transition-[width] duration-150"
                  style={{ width: `${Math.max(8, uploadPct)}%` }}
                />
              </div>
            )}
          </div>

          {/* File Directory */}
          {storedFiles.length === 0 ? (
            <div className="p-12 text-center rounded-lg border border-slate-200 bg-white space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-zinc-950">No saved files yet</p>
              <p className="text-xs text-slate-500">
                Upload a build or image above to store it directly on disk without any database.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
              {storedFiles.map((file) => {
                const key = `${file.folder}/${file.name}`;
                return (
                  <div
                    key={key}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-xs font-mono font-semibold">
                          {file.folder}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-mono">
                          {file.source === 'disk' ? 'disk' : 'browser'}
                        </span>
                        <span className="text-sm font-bold text-zinc-950 truncate">
                          {file.originalName || file.name}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {formatBytes(file.size)} · Saved {new Date(file.createdAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(file)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-zinc-900 transition-colors"
                      >
                        {copiedKey === key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === key ? 'Copied' : 'Copy Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSaveToComputerFolder(file)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                      >
                        <FolderDown className="w-3.5 h-3.5" />
                        <span>Save to Folder</span>
                      </button>

                      {file.source === 'disk' && (
                        <button
                          type="button"
                          onClick={() =>
                            requestDownload(file.originalName || file.name, () =>
                              triggerAnchorDownload(file.url)
                            )
                          }
                          className="min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-zinc-950 transition-colors"
                          title="Open file"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {(file.source === 'browser' || isAdmin) && (
                        confirmDeleteKey === key ? (
                          <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-md px-2 py-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteStoredFile(file);
                                  setConfirmDeleteKey(null);
                                  showToast('File removed.', 'info');
                                } catch (err: unknown) {
                                  showToast(
                                    err instanceof Error ? err.message : 'Unable to delete file.',
                                    'error'
                                  );
                                }
                              }}
                              className="text-xs font-bold text-rose-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(key)}
                            className="min-h-[36px] p-2 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors"
                            title="Delete file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BOOKMARKS & LOCAL PROFILE */}
      {activeTab === 'saved' && (
        <div className="space-y-8">
          <div className="p-5 rounded-lg border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center">
                <User className="w-5 h-5 text-blue-700" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-zinc-950">Display Name (No Sign-In Needed)</h2>
                <p className="text-xs text-slate-500">
                  Saved locally in your browser for forum threads, comments, and reviews.
                </p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDisplayName(handleInput);
                showToast(`Updated local handle to ${handleInput.trim() || 'Guest'}.`, 'success');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={40}
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="Guest"
                className="min-h-[40px] px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
              />
              <button
                type="submit"
                className="min-h-[40px] px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                Save Name
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Bookmarks */}
            <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-zinc-950 flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-blue-700" />
                  <span>Bookmarked Releases ({bookmarkedResources.length})</span>
                </h3>
              </div>
              {bookmarkedResources.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No bookmarked resources yet. Click the bookmark icon on any release.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {bookmarkedResources.map((res) => (
                    <div key={res.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onSelectResource(res)}
                        className="text-left min-w-0 flex-1 group"
                      >
                        <p className="text-xs font-bold text-zinc-950 group-hover:text-blue-700 truncate">
                          {res.title}
                        </p>
                        <p className="text-xs font-mono text-slate-500">
                          {res.category} · {res.version}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBookmark(res.id)}
                        className="p-1.5 rounded bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors"
                        title="Remove bookmark"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Download History */}
            <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-zinc-950 flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-700" />
                  <span>Download History ({downloadActivity.length})</span>
                </h3>
                {downloadActivity.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearDownloadHistory();
                      showToast('Download history cleared.', 'info');
                    }}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              {downloadActivity.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No downloads recorded in this browser yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {downloadActivity.map((item) => (
                    <div
                      key={`${item.resourceId}-${item.downloadedAt}`}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-950 truncate">
                          {item.resourceTitle}
                        </p>
                        <p className="text-xs font-mono text-slate-500 tabular-nums">
                          {item.resourceVersion || 'Build'} ·{' '}
                          {new Date(item.downloadedAt).toLocaleString()}
                        </p>
                      </div>
                      <Download className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXPORT & BACKUP */}
      {activeTab === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-4">
            <div className="w-10 h-10 rounded-md bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
              <FolderDown className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-zinc-950">
                Save Hub Catalog to Computer Folder
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Export all resources, projects, announcements, reels, forum threads, and scan certificates into a standalone JSON file anywhere on your computer.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
            >
              <FolderDown className="w-4 h-4" />
              <span>Save Backup (.json) to Folder</span>
            </button>
          </div>

          <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-4">
            <div className="w-10 h-10 rounded-md bg-slate-100 border border-slate-200 text-zinc-900 flex items-center justify-center">
              <FileJson className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-zinc-950">
                Restore Catalog from JSON File
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Load a previously saved OBSIDIUSS HUB JSON backup directly into local disk storage (`/storage/hub-data.json`) and browser storage.
              </p>
            </div>
            {isAdmin ? (
              <>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportBackup(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import Backup (.json)</span>
                </button>
              </>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Admin passcode required to restore catalog backups onto the server.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
