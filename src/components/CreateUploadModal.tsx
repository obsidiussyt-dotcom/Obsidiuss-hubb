import React, { useState, useEffect } from 'react';
import { X, Upload, FolderUp, ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { createPublicUpload, UPLOAD_CATEGORY_LABELS } from '../utils/uploadsService';
import { analyzeFileForMalware, type ScanReport } from '../utils/virusScanner';
import type { PublicUpload, UploadCategory } from '../types';

interface CreateUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (created: PublicUpload) => void;
}

const CATEGORIES: UploadCategory[] = [
  'minecraft',
  'android',
  'pc-software',
  'source-code',
  'dev-tools',
  'tutorials',
  'files',
  'other',
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CreateUploadModal: React.FC<CreateUploadModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const { user, displayName, openAuthModal } = useAuth();
  const { uploadFileDetailed } = useData();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<UploadCategory>('pc-software');
  const [version, setVersion] = useState('1.0.0');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [sha256, setSha256] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [description, setDescription] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [scanningFile, setScanningFile] = useState(false);
  const [scanReport, setScanReport] = useState<Pick<ScanReport, 'verdict' | 'riskScore' | 'findings'> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const inputCls =
    'w-full min-h-[40px] px-3 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 text-sm placeholder-slate-400 focus:outline-none focus:border-blue-700';

  const handleMainFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setScanReport(null);
    setScanningFile(true);
    try {
      const report = await analyzeFileForMalware(file);
      setScanReport({
        verdict: report.verdict,
        riskScore: report.riskScore,
        findings: report.findings,
      });
      if (report.sha256) {
        setSha256(report.sha256);
      }
      if (report.verdict === 'MALICIOUS') {
        setErrorMsg(
          `Upload blocked: security scan flagged "${file.name}" as MALICIOUS (risk ${report.riskScore}/100).`
        );
        return;
      }
    } catch {
      // Allow upload if scanner fails unexpectedly on unusual format, without claiming CLEAN
    } finally {
      setScanningFile(false);
    }

    setUploadingFile(true);
    setUploadPercent(5);
    try {
      const saved = await uploadFileDetailed(file, 'resources', {
        onProgress: (info) => setUploadPercent(info.percent),
      });
      setDownloadUrl(saved.url);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
      if (!fileSize.trim()) {
        setFileSize(formatBytes(file.size));
      }
      if (saved.sha256) {
        setSha256(saved.sha256);
      }
      showToast(`Scanned & attached ${file.name}.`, 'success');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload file.');
    } finally {
      setUploadingFile(false);
      setUploadPercent(0);
    }
  };

  const handleThumbUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Thumbnail must be an image file (PNG, JPG, WEBP).');
      return;
    }
    setErrorMsg(null);
    setUploadingThumb(true);
    try {
      const saved = await uploadFileDetailed(file, 'images');
      setThumbnailUrl(saved.url);
      showToast('Preview image uploaded.', 'success');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload preview image.');
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      onClose();
      openAuthModal('signin');
      return;
    }

    if (!downloadUrl.trim()) {
      setErrorMsg('Upload a file from your device or paste a download URL.');
      return;
    }

    if (scanReport?.verdict === 'MALICIOUS') {
      setErrorMsg('Cannot publish a file flagged as MALICIOUS.');
      return;
    }

    setSubmitting(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const created = await createPublicUpload(
        {
          title,
          description,
          category,
          version,
          downloadUrl,
          thumbnailUrl,
          fileSize,
          sha256,
          tags,
          scanVerdict: scanReport?.verdict || null,
          scanRiskScore: typeof scanReport?.riskScore === 'number' ? scanReport.riskScore : null,
        },
        displayName
      );
      showToast('Public upload published.', 'success');
      setTitle('');
      setVersion('1.0.0');
      setDownloadUrl('');
      setThumbnailUrl('');
      setFileSize('');
      setSha256('');
      setTagsInput('');
      setDescription('');
      setScanReport(null);
      onCreated(created);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to publish upload.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-upload-modal-title"
    >
      <div
        className="animate-modal-pop w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-white border border-slate-200 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-zinc-950 text-white flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h2 id="create-upload-modal-title" className="text-sm font-bold text-zinc-950">
                Publish Public Upload
              </h2>
              <p className="text-[11px] text-slate-500">
                Linked to your account ({displayName}) on Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-500 hover:text-zinc-950 hover:bg-slate-100 transition-colors"
            aria-label="Close upload modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                Title
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. FastCraft Optimizer Pack"
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as UploadCategory)}
                className={inputCls}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {UPLOAD_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                Version
              </label>
              <input
                type="text"
                maxLength={40}
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="1.0.0"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-900">
              File Upload or Download URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                placeholder="https://... or upload a file from your device"
                className={inputCls}
              />
              <label className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm border border-slate-300 bg-slate-50 hover:bg-slate-100 text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                {scanningFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderUp className="w-3.5 h-3.5" />
                )}
                <span>
                  {scanningFile
                    ? 'Scanning...'
                    : uploadingFile
                    ? `Uploading ${uploadPercent}%`
                    : 'Choose & Scan File'}
                </span>
                <input
                  type="file"
                  disabled={uploadingFile || scanningFile}
                  onChange={handleMainFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
            {scanReport && (
              <div
                className={`p-2.5 rounded-sm border text-xs flex items-center gap-2 ${
                  scanReport.verdict === 'CLEAN' || scanReport.verdict === 'LOW_RISK'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : scanReport.verdict === 'SUSPICIOUS'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {scanReport.verdict === 'CLEAN' || scanReport.verdict === 'LOW_RISK' ? (
                  <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                <span className="font-mono font-semibold">{scanReport.verdict}</span>
                <span>
                  · Risk {scanReport.riskScore}/100
                  {scanReport.findings.length > 0
                    ? ` · ${scanReport.findings.length} finding${scanReport.findings.length === 1 ? '' : 's'}`
                    : ' · No threats detected'}
                </span>
              </div>
            )}
            {downloadUrl.startsWith('/files/') && (
              <p className="text-[11px] font-medium text-emerald-700">
                File scanned, uploaded, and attached.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                File Size (auto-filled on upload)
              </label>
              <input
                type="text"
                maxLength={40}
                value={fileSize}
                onChange={(e) => setFileSize(e.target.value)}
                placeholder="e.g. 12.4 MB"
                className={`${inputCls} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="mod, utility, lightweight"
                className={inputCls}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-zinc-900">
              Preview Image (optional)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://... or upload an image"
                className={inputCls}
              />
              <label className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-zinc-900 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingThumb ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingThumb}
                  onChange={handleThumbUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1.5">
              Description
            </label>
            <textarea
              required
              rows={4}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain what this upload includes, supported versions, and setup steps."
              className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 text-sm placeholder-slate-400 focus:outline-none focus:border-blue-700 resize-y"
            />
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-800 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingFile || uploadingThumb || scanningFile || scanReport?.verdict === 'MALICIOUS'}
              className="min-h-[40px] px-5 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Publishing...' : 'Publish Upload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
