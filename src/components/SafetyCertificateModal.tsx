import React, { useMemo, useState } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  ShieldCheck,
  ShieldAlert,
  FileCode2,
  Globe,
  ExternalLink,
} from 'lucide-react';
import { ScanReport } from '../utils/virusScanner';
import {
  buildCertificateSvg,
  buildCertificateSummaryText,
  getCertificateId,
  renderCertificatePngBlob,
  svgToDataUrl,
} from '../utils/certificateGenerator';
import { useLocalPrefs } from '../context/LocalPrefsContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';

interface SafetyCertificateModalProps {
  report: ScanReport;
  onClose: () => void;
  resourceId?: string;
  initialPublisherName?: string;
  initialIssuedAtIso?: string;
  onVerifyInRegistry?: (certId: string) => void;
}

export const SafetyCertificateModal: React.FC<SafetyCertificateModalProps> = ({
  report,
  onClose,
  resourceId,
  initialPublisherName,
  initialIssuedAtIso,
  onVerifyInRegistry,
}) => {
  const { displayName } = useLocalPrefs();
  const { publishCertificate } = useData();
  const { showToast } = useToast();

  const defaultAuthor =
    initialPublisherName || (displayName !== 'Guest' ? displayName : '') || 'Community Verification';
  const [publisherName, setPublisherName] = useState(defaultAuthor);
  const [theme, setTheme] = useState<'classic-light' | 'obsidian-dark'>('classic-light');
  const [issuedAtIso] = useState(() => initialIssuedAtIso || new Date().toISOString());
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [copiedProof, setCopiedProof] = useState(false);
  const [copiedHashType, setCopiedHashType] = useState<'sha256' | 'md5' | null>(null);
  const [publishingRegistry, setPublishingRegistry] = useState(false);
  const [registryStatus, setRegistryStatus] = useState<
    'idle' | 'published' | 'updated' | 'already-registered'
  >('idle');

  const certId = useMemo(() => getCertificateId(report.sha256), [report.sha256]);
  const options = useMemo(
    () => ({ publisherName, issuedAtIso, theme }),
    [publisherName, issuedAtIso, theme]
  );

  const svgMarkup = useMemo(() => buildCertificateSvg(report, options), [report, options]);
  const previewDataUrl = useMemo(() => svgToDataUrl(svgMarkup), [svgMarkup]);

  const baseFileName = useMemo(
    () =>
      report.fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'verified-file',
    [report.fileName]
  );

  const handleDownloadPng = async () => {
    setDownloadingPng(true);
    try {
      const pngBlob = await renderCertificatePngBlob(report, options);
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseFileName}-safety-certificate.png`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Safety certificate PNG downloaded.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to export PNG.', 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseFileName}-safety-certificate.svg`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Vector certificate SVG downloaded.', 'success');
  };

  const handleCopyProof = async () => {
    try {
      await navigator.clipboard.writeText(buildCertificateSummaryText(report, options));
      setCopiedProof(true);
      showToast('Verification proof copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedProof(false), 1800);
    } catch {
      showToast('Failed to copy proof text.', 'error');
    }
  };

  const handleCopyHash = async (type: 'sha256' | 'md5', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedHashType(type);
      showToast(`${type.toUpperCase()} hash copied.`, 'success');
      window.setTimeout(() => setCopiedHashType(null), 1600);
    } catch {
      showToast(`Failed to copy ${type.toUpperCase()} hash.`, 'error');
    }
  };

  const handlePublishToRegistry = async () => {
    setPublishingRegistry(true);
    try {
      const result = await publishCertificate({
        certId,
        fileName: report.fileName,
        fileSize: report.fileSize,
        detectedType: report.detectedType,
        verdict: report.verdict,
        riskScore: report.riskScore,
        confidence: report.confidence,
        findingsCount: report.findings.length,
        filesAnalyzed: report.filesAnalyzed,
        sha256: report.sha256,
        md5: report.md5,
        publisherName,
        issuedAt: issuedAtIso,
        ...(resourceId ? { resourceId } : {}),
      });
      setRegistryStatus(result.status);
      if (result.status === 'already-registered') {
        showToast(`Certificate ${certId} is already registered on the public ledger.`, 'info');
      } else {
        showToast(`Certificate ${certId} published to public verification ledger.`, 'success');
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to register certificate.', 'error');
    } finally {
      setPublishingRegistry(false);
    }
  };

  const isThreat = report.verdict === 'MALICIOUS' || report.verdict === 'SUSPICIOUS';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92dvh] rounded-lg border border-slate-200 bg-white text-zinc-950 shadow-2xl flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-md border flex items-center justify-center shrink-0 ${
                isThreat
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
              }`}
            >
              {isThreat ? <ShieldAlert className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-zinc-950 truncate">
                {isThreat ? 'Security Threat Advisory Preview' : 'Safety Certificate Preview'}
              </h2>
              <p className="text-xs font-mono text-slate-500 truncate tabular-nums">
                {certId} · SHA-256 &amp; MD5 Bound · {report.confidence}% Static Confidence
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close certificate preview"
            className="p-2 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-zinc-950 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Customization Controls */}
        <div className="shrink-0 px-5 py-3.5 border-b border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-semibold text-zinc-900 whitespace-nowrap" htmlFor="cert-publisher">
              Prepared / Verified By
            </label>
            <input
              id="cert-publisher"
              type="text"
              maxLength={48}
              value={publisherName}
              onChange={(e) => setPublisherName(e.target.value)}
              placeholder="Your handle or team name"
              className="px-3 py-1.5 rounded-md border border-slate-300 bg-slate-50 text-xs text-zinc-950 w-56 focus:bg-white focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-100 border border-slate-200 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTheme('classic-light')}
              className={`px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                theme === 'classic-light'
                  ? 'bg-white text-zinc-950 border border-slate-200'
                  : 'text-slate-600 hover:text-zinc-950'
              }`}
            >
              Classic Ivory
            </button>
            <button
              type="button"
              onClick={() => setTheme('obsidian-dark')}
              className={`px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                theme === 'obsidian-dark'
                  ? 'bg-zinc-950 text-white'
                  : 'text-slate-600 hover:text-zinc-950'
              }`}
            >
              Obsidian Dark
            </button>
          </div>
        </div>

        {/* Hash Verification Codes Bar */}
        <div className="shrink-0 px-5 py-3 border-b border-slate-200 bg-slate-50/70 grid grid-cols-1 lg:grid-cols-12 gap-3 text-xs">
          <div className="lg:col-span-8 flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 bg-white min-w-0">
            <div className="min-w-0">
              <span className="font-mono text-[11px] font-semibold text-slate-500 block">SHA-256</span>
              <span className="font-mono text-xs text-zinc-950 break-all">{report.sha256}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyHash('sha256', report.sha256)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold transition-colors"
            >
              {copiedHashType === 'sha256' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedHashType === 'sha256' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="lg:col-span-4 flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-slate-200 bg-white min-w-0">
            <div className="min-w-0">
              <span className="font-mono text-[11px] font-semibold text-slate-500 block">MD5</span>
              <span className="font-mono text-xs text-zinc-950 break-all">{report.md5}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyHash('md5', report.md5)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold transition-colors"
            >
              {copiedHashType === 'md5' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedHashType === 'md5' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Live Rendered Certificate Preview */}
        <div className="flex-1 min-h-0 p-4 sm:p-6 bg-slate-100 overflow-y-auto flex flex-col items-center">
          {isThreat && (
            <div className="w-full mb-4 px-4 py-2.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-900">
              Malicious or suspicious patterns were detected in this file, so this document is issued as a{' '}
              <span className="font-bold">Security Threat Advisory</span> rather than a Safe certification.
            </div>
          )}

          <div className="w-full rounded-md overflow-hidden border border-slate-300 bg-white shadow-sm">
            <img
              src={previewDataUrl}
              alt={`Safety verification certificate preview for ${report.fileName}`}
              className="w-full h-auto block"
            />
          </div>
        </div>

        {/* Download & Public Registry Footer */}
        <div className="shrink-0 px-5 py-4 border-t border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyProof}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {copiedProof ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedProof ? 'Proof Copied' : 'Copy Text Proof'}</span>
            </button>

            <button
              type="button"
              disabled={publishingRegistry}
              onClick={() => void handlePublishToRegistry()}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                registryStatus !== 'idle'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-zinc-900'
              }`}
              title="Record this certificate ID and hashes so anyone can verify it on obsidiuss.bond"
            >
              {registryStatus !== 'idle' ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Globe className="w-3.5 h-3.5 text-blue-700" />
              )}
              <span>
                {publishingRegistry
                  ? 'Registering...'
                  : registryStatus !== 'idle'
                    ? `Verified in Registry · ${certId}`
                    : 'Register in Public Ledger'}
              </span>
            </button>

            {onVerifyInRegistry && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onVerifyInRegistry(certId);
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-blue-700 hover:underline text-xs font-semibold whitespace-nowrap"
              >
                <span>Verify Lookup</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Download SVG</span>
            </button>
            <button
              type="button"
              disabled={downloadingPng}
              onClick={() => void handleDownloadPng()}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPng ? 'Rendering PNG...' : 'Download Certificate (PNG)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
