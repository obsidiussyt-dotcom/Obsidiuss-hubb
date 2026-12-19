import React, { useState, useRef } from 'react';
import { X, ShieldAlert, ShieldCheck, FileSearch, ExternalLink, Upload, AlertTriangle, Award, FolderUp } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useLocalPrefs } from '../context/LocalPrefsContext';
import { useToast } from '../context/ToastContext';
import { ResourceCategory } from '../types';
import { analyzeFileForMalware, ScanReport } from '../utils/virusScanner';
import { getCertificateId } from '../utils/certificateGenerator';
import { SafetyCertificateModal } from './SafetyCertificateModal';

interface SubmitResourceModalProps {
  onClose: () => void;
}

export const SubmitResourceModal: React.FC<SubmitResourceModalProps> = ({
  onClose,
}) => {
  const { displayName, setDisplayName } = useLocalPrefs();
  const { addResource, publishCertificate, uploadFileDetailed } = useData();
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
  const [authorName, setAuthorName] = useState(displayName === 'Guest' ? 'Community Member' : displayName);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingBuild, setUploadingBuild] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [scanningFile, setScanningFile] = useState(false);
  const [scanReport, setScanReport] = useState<ScanReport | null>(null);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const preScanInputRef = useRef<HTMLInputElement | null>(null);
  const uploadBuildInputRef = useRef<HTMLInputElement | null>(null);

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
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
      if (!downloadUrl.trim()) {
        setUploadingBuild(true);
        setUploadPercent(10);
        try {
          const saved = await uploadFileDetailed(file, 'resources', {
            allowDataUrlFallback: true,
            onProgress: (info) => setUploadPercent(info.percent),
          });
          setDownloadUrl(saved.url);
        } catch {
          // Non-fatal: user can still upload below or paste an external URL
        } finally {
          setUploadingBuild(false);
          setUploadPercent(0);
        }
      }
      if (result.verdict === 'MALICIOUS' || result.verdict === 'SUSPICIOUS') {
        showToast(`Scanner flagged ${result.findings.length} potential security finding(s).`, 'error');
      } else {
        showToast('Pre-scan finished and file attached cleanly.', 'success');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to scan selected file.', 'error');
    } finally {
      setScanningFile(false);
    }
  };

  const handleUploadBuildFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBuild(true);
    setUploadPercent(5);
    try {
      const saved = await uploadFileDetailed(file, 'resources', {
        allowDataUrlFallback: true,
        onProgress: (info) => setUploadPercent(info.percent),
      });
      setDownloadUrl(saved.url);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
      if (saved.sha256 && !sha256.trim()) setSha256(saved.sha256);
      if (saved.md5 && !md5.trim()) setMd5(saved.md5);
      const mb = file.size / (1024 * 1024);
      setFileSize(mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`);
      showToast(
        saved.source === 'disk'
          ? `Saved ${file.name} to /storage/files/resources/ without a database.`
          : `Saved ${file.name} to browser File Vault.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to upload file.', 'error');
    } finally {
      setUploadingBuild(false);
      setUploadPercent(0);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

      const nowIso = new Date().toISOString();
      const certId = scanReport ? getCertificateId(scanReport.sha256) : undefined;
      const authorDisplay = authorName.trim() || 'Community Member';
      if (authorName.trim()) {
        setDisplayName(authorName.trim());
      }

      const createdResourceId = await addResource({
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
        ...(scanReport && certId
          ? {
              scanVerdict: scanReport.verdict,
              scanCertId: certId,
              scanRiskScore: scanReport.riskScore,
              scanConfidence: scanReport.confidence,
              scanFindingsCount: scanReport.findings.length,
              scanDetectedType: scanReport.detectedType,
              scanFileName: scanReport.fileName,
              scanFileSizeBytes: scanReport.fileSize,
              scannedAt: nowIso,
            }
          : {}),
        tags,
        featured: false,
        authorId: 'local_member',
        authorName: authorDisplay,
      });

      if (scanReport && certId) {
        try {
          await publishCertificate({
            certId,
            fileName: scanReport.fileName,
            fileSize: scanReport.fileSize,
            detectedType: scanReport.detectedType,
            verdict: scanReport.verdict,
            riskScore: scanReport.riskScore,
            confidence: scanReport.confidence,
            findingsCount: scanReport.findings.length,
            filesAnalyzed: scanReport.filesAnalyzed,
            sha256: scanReport.sha256,
            md5: scanReport.md5,
            publisherName: authorDisplay,
            issuedAt: nowIso,
            resourceId: createdResourceId,
          });
        } catch {
          // Non-blocking: resource is published even if registry entry already existed under another issuer
        }
      }

      showToast(
        scanReport
          ? 'Resource and verified scan certificate published!'
          : 'Resource published successfully!',
        'success'
      );
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit resource.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] rounded-lg border border-slate-200 bg-white text-slate-900 flex flex-col overflow-hidden shadow-xl animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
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

        <div className="flex-1 min-h-0 overflow-y-auto">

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

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-900">
                    Download URL or Uploaded File *
                  </label>
                  <div>
                    <input
                      ref={uploadBuildInputRef}
                      type="file"
                      onChange={handleUploadBuildFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingBuild}
                      onClick={() => uploadBuildInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <FolderUp className="w-3.5 h-3.5" />
                      <span>
                        {uploadingBuild
                          ? `Saving ${uploadPercent}%...`
                          : 'Upload File to Disk'}
                      </span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  required
                  value={downloadUrl}
                  onChange={(e) => setDownloadUrl(e.target.value)}
                  placeholder="https://example.com/file.zip or /files/resources/build.zip"
                  className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                />
                {(downloadUrl.startsWith('/files/') || downloadUrl.startsWith('data:')) && (
                  <p className="text-[11px] font-medium text-emerald-700">
                    Uploaded file from your device is attached and ready to publish.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-900">Publisher / Author Name</label>
                <input
                  type="text"
                  maxLength={40}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Community Member"
                  className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Mirror URL (Optional)</label>
                  <input
                    type="text"
                    value={mirrorUrl}
                    onChange={(e) => setMirrorUrl(e.target.value)}
                    placeholder="https://backup.com/file.zip"
                    className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-900">Thumbnail Image URL (Optional)</label>
                  <input
                    type="text"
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
                  disabled={submitting || uploadingBuild}
                  className="px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Publishing...' : 'Publish Public Resource'}
                </button>
              </div>
        </form>
        </div>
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
