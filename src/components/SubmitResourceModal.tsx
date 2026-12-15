import React, { useState, useRef } from 'react';
import { X, ShieldAlert, ShieldCheck, FileSearch, ExternalLink, Upload, AlertTriangle, Award } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ResourceCategory } from '../types';
import { analyzeFileForMalware, ScanReport } from '../utils/virusScanner';
import { SafetyCertificateModal } from './SafetyCertificateModal';

interface SubmitResourceModalProps {
  onClose: () => void;
  openAuth: () => void;
}

export const SubmitResourceModal: React.FC<SubmitResourceModalProps> = ({
  onClose,
  openAuth,
}) => {
  const { user, profile } = useAuth();
  const { addResource } = useData();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ResourceCategory>('minecraft');
  const [version, setVersion] = useState('1.0.0');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [mirrorUrl, setMirrorUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [requirements, setRequirements] = useState('');
  const [changelog, setChangelog] = useState('');
  const [sha256, setSha256] = useState('');
  const [md5, setMd5] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [scanningFile, setScanningFile] = useState(false);
  const [scanReport, setScanReport] = useState<ScanReport | null>(null);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const preScanInputRef = useRef<HTMLInputElement | null>(null);

  const handlePreScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanningFile(true);
    try {
      const result = await analyzeFileForMalware(file);
      setScanReport(result);
      setSha256(result.sha256);
      setMd5(result.md5);
      if (!fileSize.trim()) {
        const mb = file.size / (1024 * 1024);
        setFileSize(mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`);
      }
      if (result.verdict === 'MALICIOUS' || result.verdict === 'SUSPICIOUS') {
        showToast(`Scanner flagged ${result.findings.length} potential security finding(s).`, 'error');
      } else {
        showToast('Pre-scan finished with no high-risk RAT or stealer signatures.', 'success');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to scan selected file.', 'error');
    } finally {
      setScanningFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuth();
      return;
    }
    if (!title.trim() || !description.trim() || !downloadUrl.trim()) {
      showToast('Please fill in title, description, and download URL.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await addResource({
        title: title.trim().slice(0, 120),
        description: description.trim().slice(0, 5000),
        category,
        version: version.trim().slice(0, 30) || '1.0.0',
        downloadUrl: downloadUrl.trim(),
        mirrorUrl: mirrorUrl.trim() || undefined,
        thumbnailUrl: thumbnailUrl.trim() || '',
        fileSize: fileSize.trim().slice(0, 30) || 'Unknown',
        requirements: requirements.trim().slice(0, 1000) || undefined,
        changelog: changelog.trim().slice(0, 3000) || undefined,
        sha256: sha256.trim() || undefined,
        md5: md5.trim() || undefined,
        tags,
        featured: false,
        authorId: user.uid,
        authorName: profile?.displayName || user.displayName || 'Community Member',
      });

      showToast('Resource published successfully!', 'success');
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit resource.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white text-slate-900 overflow-hidden shadow-xl animate-modal-pop my-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-zinc-950">
                Submit Public Resource
              </h2>
              <p className="text-xs text-slate-500">
                Publish your mod, app, tool, or source code to Obsidiuss Hub
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-zinc-950 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* VirusTotal Security Warning Banner */}
        <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <p className="font-bold">Mandatory Security Warning</p>
            <p className="leading-relaxed">
              Scan all submitted files and links on{' '}
              <a
                href="https://www.virustotal.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold underline text-blue-700 hover:text-blue-800 inline-flex items-center gap-0.5"
              >
                <span>VirusTotal</span>
                <ExternalLink className="w-3 h-3" />
              </a>{' '}
              before downloading or using them. Never share malware, silent RATs, or unauthorized binaries.
            </p>
          </div>
        </div>

        {/* Optional Local Pre-Scan Card */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-zinc-900">
              <FileSearch className="w-4 h-4 text-blue-700 shrink-0" />
              <span className="font-semibold">Local RAT &amp; Malware Pre-Scan (Optional)</span>
            </div>
            <div>
              <input
                ref={preScanInputRef}
                type="file"
                onChange={handlePreScanFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={scanningFile}
                onClick={() => preScanInputRef.current?.click()}
                className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-zinc-900 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {scanningFile ? 'Scanning...' : scanReport ? 'Scan Another File' : 'Select Build File'}
              </button>
            </div>
          </div>

          {scanReport && (
            <div
              className={`rounded-md border px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                scanReport.verdict === 'MALICIOUS'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : scanReport.verdict === 'SUSPICIOUS'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 font-semibold">
                  {scanReport.verdict === 'CLEAN' || scanReport.verdict === 'LOW_RISK' ? (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {scanReport.fileName} — {scanReport.verdict.replace('_', ' ')} ({scanReport.findings.length}{' '}
                    {scanReport.findings.length === 1 ? 'finding' : 'findings'})
                  </span>
                </div>
                <p className="font-mono text-[11px] truncate opacity-85">
                  SHA-256: {scanReport.sha256}
                </p>
                <p className="font-mono text-[11px] truncate opacity-85">
                  MD5: {scanReport.md5}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCertificateModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-current/25 bg-white/80 hover:bg-white font-semibold transition-colors"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Preview Certificate</span>
                </button>
                <a
                  href={`https://www.virustotal.com/gui/file/${scanReport.sha256}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                >
                  <span>VirusTotal Report</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {!user ? (
            <div className="p-8 text-center space-y-3">
              <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
              <p className="text-sm font-bold text-zinc-950">Sign In Required</p>
              <p className="text-xs text-slate-600">
                You must be signed in to submit community downloads.
              </p>
              <button
                type="button"
                onClick={openAuth}
                className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
              >
                Sign In Now
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Resource Title *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. OptiFine Ultra 1.20"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  >
                    <option value="minecraft">Minecraft Mods & Clients</option>
                    <option value="android">Android Apps & APKs</option>
                    <option value="pc-software">PC Software & Tools</option>
                    <option value="source-code">Source Codes</option>
                    <option value="tutorials">Tutorials & Guides</option>
                    <option value="dev-tools">Dev Tools</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Version</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="e.g. 1.2.0"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">File Size</label>
                  <input
                    type="text"
                    maxLength={30}
                    value={fileSize}
                    onChange={(e) => setFileSize(e.target.value)}
                    placeholder="e.g. 14.2 MB"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="mod, utility, fast"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-900">Download URL (Direct / Hosting Link) *</label>
                <input
                  type="url"
                  required
                  maxLength={1000}
                  value={downloadUrl}
                  onChange={(e) => setDownloadUrl(e.target.value)}
                  placeholder="https://example.com/download/file.zip"
                  className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Mirror URL (Optional)</label>
                  <input
                    type="url"
                    maxLength={1000}
                    value={mirrorUrl}
                    onChange={(e) => setMirrorUrl(e.target.value)}
                    placeholder="https://backup.com/file.zip"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Thumbnail Image URL (Optional)</label>
                  <input
                    type="url"
                    maxLength={2000}
                    value={thumbnailUrl}
                    onChange={(e) => setThumbnailUrl(e.target.value)}
                    placeholder="https://example.com/image.png"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-900">Description *</label>
                <textarea
                  required
                  rows={3}
                  maxLength={5000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe your tool, features, and instructions..."
                  className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Requirements (Optional)</label>
                  <input
                    type="text"
                    maxLength={1000}
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="e.g. Java 17, Android 10+"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Changelog (Optional)</label>
                  <input
                    type="text"
                    maxLength={3000}
                    value={changelog}
                    onChange={(e) => setChangelog(e.target.value)}
                    placeholder="e.g. Initial release"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">
                    SHA-256 Verification Hash (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={sha256}
                    onChange={(e) => setSha256(e.target.value)}
                    placeholder="64-char hex (auto-filled by pre-scan)"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 font-mono text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">
                    MD5 Checksum (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={md5}
                    onChange={(e) => setMd5(e.target.value)}
                    placeholder="32-char hex (auto-filled by pre-scan)"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 font-mono text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-md border border-slate-300 bg-white text-zinc-900 text-xs font-semibold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Publishing...' : 'Publish Public Resource'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>

      {showCertificateModal && scanReport && (
        <SafetyCertificateModal
          report={scanReport}
          onClose={() => setShowCertificateModal(false)}
        />
      )}
    </div>
  );
};
