import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  ExternalLink,
  Star,
  HardDrive,
  Bookmark,
  Share2,
  Flag,
  CheckCircle2,
  Calendar,
  User as UserIcon,
  Send,
  Layers,
  Trash2,
  Shield,
  ShieldCheck,
  ShieldAlert,
  MessageSquare,
  FolderDown,
  Copy,
  Check,
  FileCheck2,
  Upload,
  Award,
} from 'lucide-react';
import { Resource, ResourceRating } from '../types';
import { useLocalPrefs } from '../context/LocalPrefsContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { UserAvatar } from './UserAvatar';
import type { NavigateOptions } from '../App';
import { buildHref } from '../App';
import { SmartLinkAd } from './SmartLinkAd';
import { computeFileHashes } from '../utils/hashUtils';
import type { ScanReport } from '../utils/virusScanner';
import { SafetyCertificateModal } from './SafetyCertificateModal';
import { saveFileToDeviceFolder } from '../utils/localFileStore';
import { useAdGate, triggerAnchorDownload } from '../context/AdGateContext';

interface DownloadModalProps {
  resource: Resource | null;
  onClose: () => void;
  onOpenReport: (
    targetId: string,
    title: string,
    type?: 'resource' | 'discussion' | 'comment' | 'review'
  ) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

export const DownloadModal: React.FC<DownloadModalProps> = ({
  resource,
  onClose,
  onOpenReport,
  onNavigate,
}) => {
  const { displayName, bookmarks, toggleBookmark, recordDownload } = useLocalPrefs();
  const { isAdmin, resources, incrementDownload, getResourceRatings, rateResource, deleteResourceRating } = useData();
  const { showToast } = useToast();
  const { requestDownload } = useAdGate();

  const [activeTab, setActiveTab] = useState<'overview' | 'changelog' | 'install' | 'reviews'>('overview');
  const [isDownloading, setIsDownloading] = useState(false);
  const [ratings, setRatings] = useState<ResourceRating[]>([]);
  const [userStars, setUserStars] = useState<number>(5);
  const [reviewText, setReviewText] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [deletingReview, setDeletingReview] = useState(false);
  const [copiedChecksum, setCopiedChecksum] = useState<'sha256' | 'md5' | 'local-sha256' | 'local-md5' | null>(null);
  const [verifyingLocal, setVerifyingLocal] = useState(false);
  const [localVerification, setLocalVerification] = useState<{
    fileName: string;
    sha256: string;
    md5: string;
  } | null>(null);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const verifyFileRef = React.useRef<HTMLInputElement | null>(null);

  const liveResource = resource
    ? resources.find((r) => r.id === resource.id) || resource
    : null;

  const localReviewerId = `local_${(displayName || 'Guest').toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'guest'}`;

  useEffect(() => {
    setLocalVerification(null);
    setCopiedChecksum(null);
    if (!liveResource) {
      setRatings([]);
      setUserStars(5);
      setReviewText('');
      setConfirmDeleteReviewId(null);
      return;
    }
    setUserStars(5);
    setReviewText('');
    setConfirmDeleteReviewId(null);
    const unsub = getResourceRatings(liveResource.id, (list) => {
      setRatings(list);
      const mine = list.find((r) => r.userId === localReviewerId);
      if (mine) {
        setUserStars(mine.stars);
        setReviewText(mine.review || '');
      }
    });
    return () => unsub();
  }, [liveResource?.id, getResourceRatings, localReviewerId]);

  if (!liveResource) return null;

  const isBookmarked = bookmarks.includes(liveResource.id);

  const executeDownload = async (isMirror = false) => {
    setIsDownloading(true);

    try {
      await incrementDownload(liveResource.id);
      recordDownload(liveResource.id, {
        title: liveResource.title,
        version: liveResource.version,
        category: liveResource.category,
      });

      showToast(`Downloading ${liveResource.title} (${liveResource.version}).`, 'success');

      const rawTarget =
        isMirror && liveResource.mirrorUrl ? liveResource.mirrorUrl : liveResource.downloadUrl;
      triggerAnchorDownload(rawTarget, true);
    } catch {
      showToast('Could not track download. Opening file link directly.', 'info');
      const rawTarget =
        isMirror && liveResource.mirrorUrl ? liveResource.mirrorUrl : liveResource.downloadUrl;
      triggerAnchorDownload(rawTarget, true);
    } finally {
      setTimeout(() => setIsDownloading(false), 1000);
    }
  };

  const handleDownload = (isMirror = false) => {
    const label = `${liveResource.title} (${liveResource.version})`;
    requestDownload(label, () => executeDownload(isMirror));
  };

  const executeSaveToFolder = async () => {
    try {
      const targetUrl = liveResource.downloadUrl;
      const cleanBase = liveResource.title.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const suggested =
        targetUrl.startsWith('/files/')
          ? decodeURIComponent(targetUrl.split('/').pop()?.split('?')[0] || cleanBase)
          : `${cleanBase}-${liveResource.version}.bin`;

      await incrementDownload(liveResource.id);
      recordDownload(liveResource.id, {
        title: liveResource.title,
        version: liveResource.version,
        category: liveResource.category,
      });

      const method = await saveFileToDeviceFolder(targetUrl, suggested);
      showToast(
        method === 'picker'
          ? 'Saved file directly to your chosen folder.'
          : 'Download started in your browser folder.',
        'success'
      );
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      showToast('Could not save file directly.', 'error');
    }
  };

  const handleSaveToFolder = () => {
    const label = `${liveResource.title} (${liveResource.version})`;
    requestDownload(label, executeSaveToFolder);
  };

  const handleShare = async () => {
    const url = `${window.location.origin}${buildHref('resources', { resourceId: liveResource.id })}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      showToast('Resource link copied to clipboard.', 'success');
    }
  };

  const handleBookmarkClick = () => {
    const added = toggleBookmark(liveResource.id);
    showToast(added ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'info');
  };

  const handleRateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingRating(true);
    try {
      await rateResource(liveResource.id, userStars, reviewText);
      showToast('Rating and review saved.', 'success');
    } catch {
      showToast('Failed to save rating. Please try again.', 'error');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleDeleteReview = async (ratingUserId: string) => {
    setDeletingReview(true);
    try {
      await deleteResourceRating(liveResource.id, ratingUserId);
      if (ratingUserId === localReviewerId) {
        setUserStars(5);
        setReviewText('');
      }
      setConfirmDeleteReviewId(null);
      showToast('Review deleted.', 'info');
    } catch {
      showToast('Could not delete review.', 'error');
    } finally {
      setDeletingReview(false);
    }
  };

  const handleCopyChecksum = async (
    key: 'sha256' | 'md5' | 'local-sha256' | 'local-md5',
    value: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedChecksum(key);
      showToast('Verification hash copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedChecksum(null), 1600);
    } catch {
      showToast('Failed to copy hash.', 'error');
    }
  };

  const handleVerifyDownloadedFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyingLocal(true);
    try {
      const { sha256, md5 } = await computeFileHashes(file);
      setLocalVerification({ fileName: file.name, sha256, md5 });
      if (liveResource?.sha256 || liveResource?.md5) {
        const shaMatch = !liveResource.sha256 || liveResource.sha256.toLowerCase() === sha256;
        const md5Match = !liveResource.md5 || liveResource.md5.toLowerCase() === md5;
        if (shaMatch && md5Match) {
          showToast('File integrity verified! Hashes match official release.', 'success');
        } else {
          showToast('Hash mismatch detected! File differs from published checksum.', 'error');
        }
      } else {
        showToast('Computed SHA-256 and MD5 checksums for your local file.', 'success');
      }
    } catch {
      showToast('Unable to hash selected file.', 'error');
    } finally {
      setVerifyingLocal(false);
    }
  };

  const myExistingReview = ratings.find((r) => r.userId === localReviewerId);
  const avgStars =
    ratings.length > 0
      ? ratings.reduce((sum, r) => sum + r.stars, 0) / ratings.length
      : liveResource.rating || 0;

  const attachedScanReport: ScanReport | null =
    liveResource.scanVerdict && liveResource.sha256 && liveResource.md5
      ? {
          fileName: liveResource.scanFileName || `${liveResource.title} (${liveResource.version})`,
          fileSize: liveResource.scanFileSizeBytes || 0,
          sha256: liveResource.sha256,
          md5: liveResource.md5,
          detectedType: liveResource.scanDetectedType || 'Verified Release Artifact',
          isDotNet: false,
          isPE: false,
          isArchive: false,
          isJavaArchive: false,
          isAndroidApk: false,
          hasAuthenticodeSignature: false,
          entropy: 5.2,
          packers: [],
          peSections: [],
          peImports: [],
          peImportedApis: [],
          verdict: liveResource.scanVerdict,
          riskScore: liveResource.scanRiskScore ?? 0,
          confidence: liveResource.scanConfidence ?? 95,
          accuracyNote: 'Verified static scan certificate attached by publisher on obsidiuss.bond.',
          killChains: [],
          capabilities: [],
          falsePositiveNotes: [],
          decodedPayloadsCount: 0,
          scanDurationMs: 0,
          filesAnalyzed: 1,
          findings: Array.from({ length: liveResource.scanFindingsCount || 0 }, (_, idx) => ({
            id: `att-${idx}`,
            ruleId: 'ATTACHED-ATTESTATION',
            title: 'Pre-scan finding logged during publisher inspection',
            category: 'Obfuscation & Crypter',
            severity: 'low',
            capability: 'OBFUSCATION',
            filePath: liveResource.scanFileName || liveResource.title,
            description: 'Recorded during pre-publish static scan.',
            evidence: 'Open local Scanner for full line-by-line decompilation.',
          })),
          iocs: [],
          entries: [],
          androidPermissions: [],
          permissionsAndHarm: [],
        }
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-200 shadow-lg bg-white text-slate-800 animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Banner & Close */}
        <div className="relative h-56 sm:h-64 w-full overflow-hidden rounded-t-lg bg-zinc-950">
          {liveResource.thumbnailUrl ? (
            <img
              src={liveResource.thumbnailUrl}
              alt={liveResource.title}
              className="w-full h-full object-cover opacity-65"
            />
          ) : (
            <div className="w-full h-full bg-zinc-950 flex items-center justify-center">
              <Layers className="w-12 h-12 text-blue-600/50" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-32 bg-black/75" />

          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-md bg-white hover:bg-slate-100 text-zinc-950 shadow-sm transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 mb-2 flex-wrap text-xs font-mono">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate?.('resources', { category: liveResource.category });
                  }}
                  className="px-2 py-0.5 rounded bg-blue-700 text-white font-semibold hover:bg-blue-600 transition-colors"
                  title={`Browse all ${liveResource.category} resources`}
                >
                  {liveResource.category}
                </button>
                <span className="text-white/60">·</span>
                <span className="font-medium text-white/90">{liveResource.version}</span>
                {liveResource.featured && (
                  <>
                    <span className="text-white/60">·</span>
                    <span className="flex items-center gap-1 font-medium text-blue-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" /> Featured
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white leading-tight">
                {liveResource.title}
              </h2>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 bg-slate-50">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <Download className="w-4 h-4 text-blue-700" />
              <span className="font-semibold text-zinc-950 font-mono tabular-nums">
                {(liveResource.downloadsCount || 0).toLocaleString()}
              </span>
              <span>downloads</span>
            </div>
            <div className="flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-zinc-800" />
              <span className="font-semibold text-zinc-950 font-mono tabular-nums">{liveResource.fileSize}</span>
            </div>
            <div className="flex items-center gap-1 text-blue-700">
              <Star className="w-3.5 h-3.5 fill-current" />
              <span className="font-semibold text-zinc-950 font-mono tabular-nums">
                {liveResource.ratingCount && liveResource.ratingCount > 0
                  ? `${liveResource.rating.toFixed(1)} (${liveResource.ratingCount})`
                  : 'Unrated'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleBookmarkClick}
              className={`p-2 rounded-md border transition-colors ${
                isBookmarked
                  ? 'bg-blue-50 border-blue-300 text-blue-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:text-zinc-950 hover:bg-slate-100'
              }`}
              title={isBookmarked ? 'Remove bookmark' : 'Save bookmark'}
            >
              <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={handleShare}
              className="p-2 rounded-md bg-white border border-slate-200 text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors"
              title="Share resource"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <button
              onClick={() => onOpenReport(liveResource.id, liveResource.title)}
              className="p-2 rounded-md bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              title="Report issue"
            >
              <Flag className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleSaveToFolder}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-zinc-900 text-xs font-semibold transition-colors"
              title="Choose a folder on your device to save this file"
            >
              <FolderDown className="w-4 h-4 text-blue-700" />
              <span>Save to Folder</span>
            </button>

            <button
              onClick={() => handleDownload(false)}
              disabled={isDownloading}
              className="flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {isDownloading ? 'Starting...' : 'Direct Download'}
              </span>
            </button>
          </div>
        </div>

        {/* Content Tabs */}
        <div className="px-6 pt-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto">
            {(['overview', 'changelog', 'install', 'reviews'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-blue-700 text-white font-semibold'
                    : 'text-slate-600 hover:text-zinc-950 hover:bg-slate-100'
                }`}
              >
                {tab === 'overview' && 'Overview'}
                {tab === 'changelog' && 'Changelog'}
                {tab === 'install' && 'Requirements & Setup'}
                {tab === 'reviews' && `Ratings (${ratings.length})`}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Body */}
        <div className="p-6">
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">
                  Description
                </h4>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {liveResource.description}
                </p>
              </div>

              {liveResource.tags?.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2">
                    Tags &amp; Compatibility
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {liveResource.tags.map((tag) => (
                      <button
                        type="button"
                        key={tag}
                        onClick={() => {
                          onClose();
                          onNavigate?.('resources', { search: tag });
                        }}
                        className="px-2.5 py-1 rounded bg-slate-100 hover:bg-blue-50 text-xs text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 transition-colors"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <UserIcon className="w-4 h-4 text-blue-700" />
                  <span>
                    Published by <strong className="font-semibold text-zinc-950">{liveResource.authorName}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-zinc-900" />
                  <span className="tabular-nums">Released {new Date(liveResource.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              {liveResource.mirrorUrl && (
                <div className="p-4 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-zinc-950">Alternative Mirror Download</p>
                    <p className="text-xs text-slate-600">
                      Backup download link provided by the creator.
                    </p>
                  </div>
                  <button
                    onClick={() => handleDownload(true)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-blue-700 border border-blue-200 hover:border-blue-700 text-xs font-semibold text-blue-700 hover:text-white transition-colors shrink-0"
                  >
                    <span>Mirror Link</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {attachedScanReport && (
                <div
                  className={`p-4 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    attachedScanReport.verdict === 'MALICIOUS'
                      ? 'bg-rose-50 border-rose-200 text-rose-950'
                      : attachedScanReport.verdict === 'SUSPICIOUS'
                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  }`}
                >
                  <div className="flex items-start gap-2.5 text-xs min-w-0">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold">
                        Scanned by obsidiuss.bond · {attachedScanReport.verdict.replace('_', ' ')} (
                        {attachedScanReport.findings.length}{' '}
                        {attachedScanReport.findings.length === 1 ? 'finding' : 'findings'} ·{' '}
                        {attachedScanReport.confidence}% confidence)
                      </p>
                      <p className="font-mono text-[11px] opacity-85 truncate">
                        Cert ID: {liveResource.scanCertId || 'Bound to SHA-256'}
                        {liveResource.scannedAt
                          ? ` · Verified ${new Date(liveResource.scannedAt).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowCertificateModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-zinc-950 text-zinc-950 hover:text-white border border-current/25 text-xs font-semibold transition-colors"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>View Safety Certificate</span>
                    </button>
                    {onNavigate && liveResource.scanCertId && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigate('scanner', { verifyCert: liveResource.scanCertId });
                        }}
                        className="px-2.5 py-1.5 rounded-md text-xs font-semibold underline hover:opacity-80"
                      >
                        Verify Ledger
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* SHA-256 & MD5 File Integrity Verification */}
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-zinc-950">
                        File Integrity Verification (SHA-256 &amp; MD5)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Compare official release hashes or verify your downloaded file locally.
                      </p>
                    </div>
                  </div>
                  <div>
                    <input
                      ref={verifyFileRef}
                      type="file"
                      onChange={handleVerifyDownloadedFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={verifyingLocal}
                      onClick={() => verifyFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-zinc-900 transition-colors disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{verifyingLocal ? 'Hashing...' : 'Verify Local File'}</span>
                    </button>
                  </div>
                </div>

                {(liveResource.sha256 || liveResource.md5) ? (
                  <div className="space-y-2 text-xs">
                    {liveResource.sha256 && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-slate-200 bg-white">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-slate-500 block">
                            Official SHA-256
                          </span>
                          <span className="font-mono text-xs text-zinc-950 break-all">
                            {liveResource.sha256}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={`https://www.virustotal.com/gui/file/${liveResource.sha256}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-blue-700"
                            title="Check SHA-256 on VirusTotal"
                          >
                            VT
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopyChecksum('sha256', liveResource.sha256!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold"
                          >
                            {copiedChecksum === 'sha256' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedChecksum === 'sha256' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {liveResource.md5 && (
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-slate-200 bg-white">
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-semibold text-slate-500 block">
                            Official MD5
                          </span>
                          <span className="font-mono text-xs text-zinc-950 break-all">
                            {liveResource.md5}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyChecksum('md5', liveResource.md5!)}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold"
                        >
                          {copiedChecksum === 'md5' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedChecksum === 'md5' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Publisher has not attached checksum codes yet. Use <span className="font-semibold">Verify Local File</span> after downloading to compute the file&apos;s SHA-256 and MD5 hashes locally.
                  </p>
                )}

                {localVerification && (() => {
                  const hasOfficial = Boolean(liveResource.sha256 || liveResource.md5);
                  const shaOk =
                    !liveResource.sha256 ||
                    liveResource.sha256.toLowerCase() === localVerification.sha256;
                  const md5Ok =
                    !liveResource.md5 ||
                    liveResource.md5.toLowerCase() === localVerification.md5;
                  const allMatch = shaOk && md5Ok;

                  return (
                    <div
                      className={`rounded-md border p-3 space-y-2 text-xs ${
                        !hasOfficial
                          ? 'bg-white border-slate-200 text-zinc-900'
                          : allMatch
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                            : 'bg-rose-50 border-rose-200 text-rose-950'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {hasOfficial ? (
                            allMatch ? (
                              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                            ) : (
                              <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0" />
                            )
                          ) : (
                            <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0" />
                          )}
                          <span className="truncate">
                            {hasOfficial
                              ? allMatch
                                ? `Verified Integrity Match — ${localVerification.fileName}`
                                : `Checksum Mismatch — ${localVerification.fileName}`
                              : `Computed Checksums — ${localVerification.fileName}`}
                          </span>
                        </div>
                        <a
                          href={`https://www.virustotal.com/gui/file/${localVerification.sha256}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 underline font-semibold text-blue-700"
                        >
                          VirusTotal
                        </a>
                      </div>

                      <div className="space-y-1 font-mono text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="break-all">SHA-256: {localVerification.sha256}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyChecksum('local-sha256', localVerification.sha256)
                            }
                            className="shrink-0 underline font-sans font-semibold"
                          >
                            {copiedChecksum === 'local-sha256' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="break-all">MD5: {localVerification.md5}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyChecksum('local-md5', localVerification.md5)
                            }
                            className="shrink-0 underline font-sans font-semibold"
                          >
                            {copiedChecksum === 'local-md5' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">Verify Before Execution</p>
                    <p className="text-amber-900/90 leading-relaxed">
                      Scan downloaded packages on{' '}
                      <a
                        href="https://www.virustotal.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline text-blue-700 hover:text-blue-800"
                      >
                        VirusTotal
                      </a>{' '}
                      or inspect them locally with the Obsidiuss Hub Scanner before running.
                    </p>
                  </div>
                </div>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigate('scanner');
                    }}
                    className="px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-amber-300 text-xs font-semibold text-zinc-950 transition-colors shrink-0"
                  >
                    Open Hub Scanner
                  </button>
                )}
              </div>

              <SmartLinkAd
                label="Sponsored Partner Offer"
                description="Support free releases on OBSIDIUSS HUB."
              />
            </div>
          )}

          {activeTab === 'changelog' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-500">
                  Version History &amp; Release Notes
                </h4>
                <span className="text-xs text-blue-700 font-mono font-semibold">
                  {liveResource.version}
                </span>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                {liveResource.changelog || 'No changelog notes added for this release yet.'}
              </div>
            </div>
          )}

          {activeTab === 'install' && (
            <div className="space-y-4">
              <h4 className="text-xs font-semibold text-slate-500">
                Requirements &amp; Installation Notes
              </h4>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-3 leading-relaxed">
                <p>
                  <strong className="font-semibold text-zinc-950">System Requirements:</strong>{' '}
                  {liveResource.requirements || 'No specific system requirements specified.'}
                </p>
                <p>
                  <strong className="font-semibold text-zinc-950">Need Help?</strong> Ask a question in{' '}
                  <a
                    href="/community"
                    onClick={(e) => {
                      e.preventDefault();
                      onClose();
                      onNavigate?.('community');
                    }}
                    className="text-blue-700 hover:text-blue-800 underline font-medium"
                  >
                    Community Discussions
                  </a>{' '}
                  or reach out via{' '}
                  <a
                    href="/contact"
                    onClick={(e) => {
                      e.preventDefault();
                      onClose();
                      onNavigate?.('contact');
                    }}
                    className="text-blue-700 hover:text-blue-900 underline font-medium"
                  >
                    Contact &amp; Feedback
                  </a>.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-6">
              {/* Rating Summary & Breakdown */}
              <div className="p-4 sm:p-5 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                <div className="sm:col-span-4 text-center sm:text-left sm:border-r border-slate-200 sm:pr-4">
                  <div className="text-4xl font-bold text-zinc-950 font-mono tabular-nums">
                    {ratings.length > 0 ? avgStars.toFixed(1) : '-'}
                  </div>
                  <div className="flex items-center justify-center sm:justify-start gap-1 text-blue-700 my-1.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-4 h-4 ${
                          s <= Math.round(avgStars) ? 'fill-current' : 'text-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 font-mono tabular-nums">
                    {ratings.length} {ratings.length === 1 ? 'review' : 'reviews'}
                  </p>
                </div>

                <div className="sm:col-span-8 space-y-1.5">
                  {[5, 4, 3, 2, 1].map((starVal) => {
                    const count = ratings.filter((r) => Math.round(r.stars) === starVal).length;
                    const pct = ratings.length > 0 ? Math.round((count / ratings.length) * 100) : 0;
                    return (
                      <div key={starVal} className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                        <span className="w-8 text-slate-600 flex items-center gap-0.5 shrink-0">
                          {starVal}
                          <Star className="w-3 h-3 text-blue-700 fill-current" />
                        </span>
                        <div className="flex-1 h-2 rounded bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded bg-blue-700 transition-[width] duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-8 text-right text-slate-500">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rate & Review Form */}
              <form
                onSubmit={handleRateSubmit}
                className="p-4 sm:p-5 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-950 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                    <span>{myExistingReview ? 'Update Your Review' : 'Rate & Review This Resource'}</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setUserStars(star)}
                          className="p-1 focus:outline-none transition-colors"
                          title={`${star} ${star === 1 ? 'Star' : 'Stars'}`}
                        >
                          <Star
                            className={`w-4 h-4 transition-colors ${
                              star <= userStars
                                ? 'text-blue-700 fill-current'
                                : 'text-slate-300 hover:text-blue-500'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold ml-1">
                      {userStars}/5
                    </span>
                  </div>
                </div>

                <div>
                  <textarea
                    value={reviewText}
                    onChange={(e) => setReviewText(e.target.value)}
                    rows={3}
                    maxLength={500}
                    placeholder="Share performance notes or feedback (optional)"
                    className="w-full px-3 py-2.5 rounded-md bg-white border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:outline-none focus:border-blue-700 resize-none transition-colors"
                  />
                  <div className="flex justify-end text-xs font-mono tabular-nums text-slate-400 mt-1">
                    {reviewText.length}/500
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {isAdmin && myExistingReview ? (
                    <button
                      type="button"
                      disabled={deletingReview}
                      onClick={() => handleDeleteReview(myExistingReview.userId)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-medium transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Review</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Reviewing as <strong className="text-zinc-900">{displayName}</strong>
                    </span>
                  )}

                  <button
                    type="submit"
                    disabled={submittingRating}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {submittingRating
                        ? 'Saving...'
                        : myExistingReview
                        ? 'Update Review'
                        : 'Submit Review'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Ratings List */}
              {ratings.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-4">
                  No community reviews yet. Be the first to rate this resource.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ratings.map((rat) => {
                    const isOwner = rat.userId === localReviewerId;
                    const canDelete = isAdmin;
                    const isEdited = Boolean(rat.updatedAt && rat.updatedAt !== rat.createdAt);

                    return (
                      <div
                        key={rat.id}
                        className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar
                              src={rat.userAvatar}
                              name={rat.userName}
                              sizeClass="w-8 h-8 text-xs"
                              className="rounded ring-1 ring-slate-200"
                            />
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-semibold text-zinc-950">
                                  {rat.userName}
                                </span>
                                {isOwner && (
                                  <span className="text-xs font-mono text-blue-700 font-medium">
                                    (You)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
                                <span>{new Date(rat.createdAt).toLocaleDateString()}</span>
                                {isEdited && <span>· edited</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex items-center gap-0.5 text-blue-700">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3 h-3 ${
                                    s <= rat.stars ? 'fill-current' : 'text-slate-300'
                                  }`}
                                />
                              ))}
                            </div>

                            {!isOwner && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenReport(
                                    `${liveResource.id}:${rat.userId}`,
                                    `Review by ${rat.userName} on ${liveResource.title}`,
                                    'review'
                                  )
                                }
                                className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                                title="Report review"
                              >
                                <Flag className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {canDelete && (
                              confirmDeleteReviewId === rat.userId ? (
                                <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded px-2 py-0.5">
                                  <button
                                    type="button"
                                    disabled={deletingReview}
                                    onClick={() => handleDeleteReview(rat.userId)}
                                    className="text-xs font-semibold text-rose-600 hover:text-rose-800"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReviewId(null)}
                                    className="text-xs text-slate-500 hover:text-zinc-950 ml-1"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReviewId(rat.userId)}
                                    className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                                    title={isOwner ? 'Delete your review' : 'Remove review'}
                                  >
                                    {!isOwner ? (
                                      <Shield className="w-3.5 h-3.5 text-zinc-900 hover:text-rose-600" />
                                    ) : (
                                      <Trash2 className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                              )
                            )}
                          </div>
                        </div>

                        {rat.review && (
                          <p className="text-xs text-slate-700 leading-relaxed pl-10 whitespace-pre-line">
                            {rat.review}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showCertificateModal && attachedScanReport && (
        <SafetyCertificateModal
          report={attachedScanReport}
          onClose={() => setShowCertificateModal(false)}
          resourceId={liveResource.id}
          initialPublisherName={liveResource.authorName}
          initialIssuedAtIso={liveResource.scannedAt || liveResource.createdAt}
          onVerifyInRegistry={
            onNavigate
              ? (cid) => {
                  onClose();
                  onNavigate('scanner', { verifyCert: cid });
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
