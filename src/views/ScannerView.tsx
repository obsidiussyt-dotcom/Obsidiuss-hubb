import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Upload,
  FileCode2,
  Search,
  Copy,
  Check,
  ExternalLink,
  Network,
  FileSearch,
  RotateCcw,
  Download,
  Award,
  Lock,
  ChevronDown,
  ChevronUp,
  Crosshair,
  FolderArchive,
  BadgeCheck,
} from 'lucide-react';
import {
  analyzeFileForMalware,
  analyzeTextForMalware,
  matchSuspiciousLine,
  formatDecompiledBundle,
  ScanReport,
  DecompiledEntry,
  ThreatSeverity,
  SuspiciousLineMatch,
} from '../utils/virusScanner';
import { computeFileHashes } from '../utils/hashUtils';
import { PublicCertificateRecord } from '../types';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { SafetyCertificateModal } from '../components/SafetyCertificateModal';

interface ScannerViewProps {
  initialVerifyQuery?: string | null;
  initialMode?: 'file' | 'paste' | 'verify' | null;
}

const EICAR_TEST_SAMPLE =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function certificateRecordToScanReport(record: PublicCertificateRecord): ScanReport {
  return {
    fileName: record.fileName,
    fileSize: record.fileSize,
    sha256: record.sha256,
    md5: record.md5,
    detectedType: record.detectedType,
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
    verdict: record.verdict,
    riskScore: record.riskScore,
    confidence: record.confidence,
    accuracyNote: 'Verified against public obsidiuss.bond certificate ledger.',
    killChains: [],
    capabilities: [],
    falsePositiveNotes: [],
    decodedPayloadsCount: 0,
    scanDurationMs: 0,
    filesAnalyzed: record.filesAnalyzed || 1,
    findings: Array.from({ length: record.findingsCount || 0 }, (_, idx) => ({
      id: `ledger-${idx}`,
      ruleId: 'REGISTRY-SUMMARY',
      title: 'Finding logged in published scan certificate',
      category: 'Obfuscation & Crypter',
      severity: 'low',
      capability: 'OBFUSCATION',
      filePath: record.fileName,
      description: 'Original scan reported this finding count.',
      evidence: 'Re-scan the local file above for full decompiled line evidence.',
    })),
    iocs: [],
    entries: [],
    androidPermissions: [],
    permissionsAndHarm: [],
  };
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  initialVerifyQuery = null,
  initialMode = null,
}) => {
  const { showToast } = useToast();
  const { verifyCertificateLookup } = useData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const verifyFileInputRef = useRef<HTMLInputElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const pendingAutoJumpRef = useRef(false);

  const [inputMode, setInputMode] = useState<'file' | 'paste' | 'verify'>(() =>
    initialMode || (initialVerifyQuery ? 'verify' : 'file')
  );
  const [pastedText, setPastedText] = useState('');
  const [pastedLabel, setPastedLabel] = useState('pasted-payload.ps1');
  const [isDragging, setIsDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);

  const [activeTab, setActiveTab] = useState<'findings' | 'decompiler' | 'iocs'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'all' | ThreatSeverity>('all');
  const [entrySearch, setEntrySearch] = useState('');
  const [selectedEntryPath, setSelectedEntryPath] = useState<string | null>(null);
  const [flaggedCursor, setFlaggedCursor] = useState(0);
  const [copiedHash, setCopiedHash] = useState(false);
  const [copiedMd5, setCopiedMd5] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedBundle, setCopiedBundle] = useState(false);
  const [showCertificate, setShowCertificate] = useState(false);
  const [showAllPermissions, setShowAllPermissions] = useState(false);

  // Public Certificate Verification Ledger state
  const [verifyQuery, setVerifyQuery] = useState(initialVerifyQuery || '');
  const [verifyingRegistry, setVerifyingRegistry] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedRecords, setVerifiedRecords] = useState<PublicCertificateRecord[] | null>(null);
  const [activeLedgerCert, setActiveLedgerCert] = useState<PublicCertificateRecord | null>(null);

  const runCertificateLookup = useCallback(
    async (rawQuery: string) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) {
        setVerifyError('Enter a Certificate ID (OBS-XXXXXX-YYYYYY), SHA-256 hash, or MD5 checksum.');
        return;
      }
      setVerifyingRegistry(true);
      setVerifyError(null);
      setVerifiedRecords(null);
      try {
        const matches = await verifyCertificateLookup(cleaned);
        setVerifiedRecords(matches);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to query public certificate ledger.';
        setVerifyError(msg);
      } finally {
        setVerifyingRegistry(false);
      }
    },
    [verifyCertificateLookup]
  );

  useEffect(() => {
    if (initialVerifyQuery && initialVerifyQuery.trim()) {
      setReport(null);
      setInputMode('verify');
      setVerifyQuery(initialVerifyQuery.trim());
      void runCertificateLookup(initialVerifyQuery.trim());
    } else if (initialMode) {
      setReport(null);
      setInputMode(initialMode);
    }
  }, [initialVerifyQuery, initialMode, runCertificateLookup]);

  const applyReport = (result: ScanReport) => {
    setReport(result);
    setSelectedEntryPath(result.entries[0]?.path || null);
    setActiveTab(result.findings.length > 0 ? 'findings' : 'decompiler');
    setSeverityFilter('all');
    setEntrySearch('');
    setFlaggedCursor(0);
    setShowCertificate(false);
    setShowAllPermissions(false);
  };

  const handleFile = async (file: File) => {
    setScanning(true);
    setScanError(null);
    try {
      const result = await analyzeFileForMalware(file);
      applyReport(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to analyze this file.';
      setScanError(message);
      showToast(message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleVerifyLocalFileInRegistry = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVerifyingRegistry(true);
    setVerifyError(null);
    try {
      const { sha256 } = await computeFileHashes(file);
      setVerifyQuery(sha256);
      const matches = await verifyCertificateLookup(sha256);
      setVerifiedRecords(matches);
      if (matches.length > 0) {
        showToast(`Verified certificate found for ${file.name}.`, 'success');
      } else {
        showToast('No public certificate registered for this exact SHA-256 yet.', 'info');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to hash file for verification.';
      setVerifyError(msg);
      showToast(msg, 'error');
    } finally {
      setVerifyingRegistry(false);
    }
  };

  const handleScanText = async (overrideText?: string, overrideLabel?: string) => {
    const content = (overrideText ?? pastedText).trim();
    if (!content) {
      showToast('Paste a script, command, Base64 string, or URL first.', 'error');
      return;
    }
    setScanning(true);
    setScanError(null);
    try {
      const result = await analyzeTextForMalware(
        content,
        (overrideLabel ?? pastedLabel).trim() || 'pasted-snippet.txt'
      );
      applyReport(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to analyze pasted text.';
      setScanError(message);
      showToast(message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const copySha256 = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.sha256);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      showToast('Could not copy hash.', 'error');
    }
  };

  const copyMd5 = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.md5);
      setCopiedMd5(true);
      window.setTimeout(() => setCopiedMd5(false), 1800);
    } catch {
      showToast('Could not copy MD5.', 'error');
    }
  };

  const filteredFindings = useMemo(() => {
    if (!report) return [];
    if (severityFilter === 'all') return report.findings;
    return report.findings.filter((f) => f.severity === severityFilter);
  }, [report, severityFilter]);

  const filteredEntries = useMemo(() => {
    if (!report) return [];
    const q = entrySearch.trim().toLowerCase();
    if (!q) return report.entries;
    return report.entries.filter(
      (entry) =>
        entry.path.toLowerCase().includes(q) ||
        entry.decompiledSource.toLowerCase().includes(q)
    );
  }, [report, entrySearch]);

  const activeEntry: DecompiledEntry | null = useMemo(() => {
    if (!report || report.entries.length === 0) return null;
    return (
      report.entries.find((e) => e.path === selectedEntryPath) ||
      filteredEntries[0] ||
      report.entries[0]
    );
  }, [report, selectedEntryPath, filteredEntries]);

  const activeLines = useMemo(() => {
    if (!activeEntry) return [];
    return (activeEntry.decompiledSource || '// Empty or non-printable entry')
      .split('\n')
      .slice(0, 2500);
  }, [activeEntry]);

  const { lineMatches, flaggedLineIndices } = useMemo(() => {
    const matches = new Map<number, SuspiciousLineMatch>();
    const indices: number[] = [];
    activeLines.forEach((line, idx) => {
      const m = matchSuspiciousLine(line);
      if (m) {
        matches.set(idx, m);
        indices.push(idx);
      }
    });
    return { lineMatches: matches, flaggedLineIndices: indices };
  }, [activeLines]);

  useEffect(() => {
    setFlaggedCursor(0);
    if (activeTab === 'decompiler' && pendingAutoJumpRef.current && flaggedLineIndices.length > 0) {
      const targetIdx = flaggedLineIndices[0];
      pendingAutoJumpRef.current = false;
      window.setTimeout(() => {
        lineRefs.current[targetIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    } else if (activeTab === 'decompiler') {
      pendingAutoJumpRef.current = false;
    }
  }, [activeEntry?.path, activeTab, flaggedLineIndices]);

  const jumpToNextFlaggedLine = () => {
    if (flaggedLineIndices.length === 0) return;
    const nextCursor = (flaggedCursor + 1) % flaggedLineIndices.length;
    setFlaggedCursor(nextCursor);
    const lineIdx = flaggedLineIndices[nextCursor];
    lineRefs.current[lineIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const copyDecompiledCode = async () => {
    if (!activeEntry) return;
    try {
      await navigator.clipboard.writeText(activeEntry.decompiledSource);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('Could not copy source.', 'error');
    }
  };

  const downloadDecompiledCode = () => {
    if (!activeEntry) return;
    const baseName = activeEntry.path.split('/').pop() || 'decompiled.txt';
    const outName = baseName.endsWith('.class')
      ? baseName.replace(/\.class$/i, '.java')
      : baseName.startsWith('[')
        ? 'disassembly.asm'
        : baseName;
    const blob = new Blob([activeEntry.decompiledSource], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyCleanSourceBundle = async () => {
    if (!report) return;
    const targetEntries = filteredEntries.length > 0 ? filteredEntries : report.entries;
    if (targetEntries.length === 0) return;
    try {
      const bundle = formatDecompiledBundle(report, targetEntries);
      await navigator.clipboard.writeText(bundle);
      setCopiedBundle(true);
      showToast(`Copied ${targetEntries.length} decompiled file(s) to clipboard.`, 'success');
      window.setTimeout(() => setCopiedBundle(false), 1800);
    } catch {
      showToast('Could not copy full source bundle.', 'error');
    }
  };

  const downloadCleanSourceBundle = () => {
    if (!report) return;
    const targetEntries = filteredEntries.length > 0 ? filteredEntries : report.entries;
    if (targetEntries.length === 0) return;
    const bundle = formatDecompiledBundle(report, targetEntries);
    const safeName =
      report.fileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'source';
    const blob = new Blob([bundle], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}-decompiled-bundle.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Decompiled source bundle downloaded.', 'success');
  };

  const jumpToDecompiledFile = (filePath: string) => {
    const matched = report?.entries.find(
      (e) => e.path === filePath || e.path.endsWith(` ${filePath}`) || e.path.endsWith(`/${filePath}`)
    );
    pendingAutoJumpRef.current = true;
    if (matched) {
      setSelectedEntryPath(matched.path);
    }
    setActiveTab('decompiler');
  };

  const verdictStyle = useMemo(() => {
    if (!report) return null;
    if (report.verdict === 'MALICIOUS') {
      return {
        label: 'Malicious Indicators Detected',
        summary: 'High-confidence RAT, stealer, evasion, or destructive behavior found.',
        container: 'border-rose-300 bg-rose-50 text-rose-950',
        badge: 'text-rose-700',
        icon: ShieldAlert,
      };
    }
    if (report.verdict === 'SUSPICIOUS') {
      return {
        label: 'Suspicious Behavior Found',
        summary: 'Contains dynamic loaders, hidden execution flags, or high-entropy packing.',
        container: 'border-amber-300 bg-amber-50 text-amber-950',
        badge: 'text-amber-700',
        icon: AlertTriangle,
      };
    }
    if (report.verdict === 'LOW_RISK') {
      return {
        label: 'Low Risk / Review Recommended',
        summary: 'Minor heuristics or external network endpoints detected.',
        container: 'border-slate-300 bg-slate-50 text-zinc-950',
        badge: 'text-slate-700',
        icon: AlertTriangle,
      };
    }
    return {
      label: 'No Malware Signatures Detected',
      summary: 'Static scan and decompilation found no known RAT, stealer, or injection patterns.',
      container: 'border-emerald-300 bg-emerald-50 text-emerald-950',
      badge: 'text-emerald-700',
      icon: ShieldCheck,
    };
  }, [report]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      {/* Header */}
      <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 tracking-tight">
            Malware &amp; RAT Scanner
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Client-side decompiler and static analyzer for silent .NET RATs, Minecraft .JAR stealers, Android APKs, PE binaries, and scripts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {report && (
            <button
              type="button"
              onClick={() => {
                setReport(null);
                setScanError(null);
                setShowCertificate(false);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Scan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={scanning}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{scanning ? 'Decompiling...' : 'Select File to Scan'}</span>
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        onChange={handleFileInput}
        className="hidden"
        accept=".exe,.dll,.jar,.apk,.zip,.mcpack,.mrpack,.class,.ps1,.bat,.cmd,.vbs,.js,.py,.msi,.scr,.lnk,.hta,.wsf,.html,.svg,.reg,.txt,.json"
      />

      {/* Upload Dropzone, Paste Script Mode, or Public Certificate Lookup */}
      {!report && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setInputMode('file')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  inputMode === 'file'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                Scan Binary / Archive
              </button>
              <button
                type="button"
                onClick={() => setInputMode('paste')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  inputMode === 'paste'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                Paste Script / Payload
              </button>
              <button
                type="button"
                onClick={() => setInputMode('verify')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  inputMode === 'verify'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>Verify Certificate</span>
              </button>
            </div>

            <button
              type="button"
              disabled={scanning}
              onClick={() => {
                setInputMode('paste');
                setPastedLabel('eicar-verification.txt');
                setPastedText(EICAR_TEST_SAMPLE);
                void handleScanText(EICAR_TEST_SAMPLE, 'eicar-verification.txt');
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Run Safe EICAR Verification
            </button>
          </div>

          {inputMode === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => !scanning && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-md border-2 border-dashed p-10 sm:p-14 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-blue-700 bg-blue-50/50'
                  : 'border-slate-300 hover:border-zinc-950 bg-slate-50/50'
              }`}
            >
              <div className="w-12 h-12 rounded-md bg-white border border-slate-200 flex items-center justify-center mx-auto mb-4 text-blue-700">
                <FileSearch className="w-6 h-6" />
              </div>
              <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950">
                {scanning ? 'Unpacking & Decompiling File...' : 'Drop a file here or click to inspect'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1.5 max-w-xl mx-auto">
                Supports <span className="font-mono text-zinc-900">.exe / .dll</span> (.NET, Win32 IAT &amp; Costura),{' '}
                <span className="font-mono text-zinc-900">.jar / .class</span> (Java bytecode decompiler),{' '}
                <span className="font-mono text-zinc-900">.apk</span> (Manifest &amp; DEX),{' '}
                <span className="font-mono text-zinc-900">.lnk / .ps1 / .bat / .py</span>. Analyzed 100% locally in your browser.
              </p>
            </div>
          ) : inputMode === 'paste' ? (
            <div className="rounded-md border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-zinc-950">
                    Inspect Script, One-Liner, or Encoded String
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Automatically normalizes Batch carets (<span className="font-mono">^</span>), PowerShell backticks, UTF-16LE Base64, hex escapes, and char arrays.
                  </p>
                </div>
                <input
                  type="text"
                  value={pastedLabel}
                  onChange={(e) => setPastedLabel(e.target.value)}
                  aria-label="Snippet filename label"
                  placeholder="snippet.ps1"
                  className="px-3 py-1.5 rounded border border-slate-300 bg-slate-50 text-xs font-mono text-zinc-900 w-full sm:w-52 focus:bg-white focus:outline-none focus:border-blue-700"
                />
              </div>

              <textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                rows={7}
                placeholder="Paste suspicious PowerShell, Batch, Python, JavaScript, Discord webhook URL, or Base64 payload here..."
                className="w-full p-3.5 rounded-md border border-slate-300 bg-slate-50 font-mono text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-blue-700"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setPastedText('')}
                  className="min-h-[40px] px-3.5 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Clear Input
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void handleScanText()}
                  className="min-h-[40px] px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {scanning ? 'Deobfuscating & Scanning...' : 'Scan Pasted Content'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-zinc-950">
                    Public Safety Certificate Verification Registry
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Confirm whether a <span className="font-mono font-semibold">scanned by obsidiuss.bond</span> certificate or file digest is registered on our public ledger.
                  </p>
                </div>

                <div>
                  <input
                    ref={verifyFileInputRef}
                    type="file"
                    onChange={handleVerifyLocalFileInRegistry}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={verifyingRegistry}
                    onClick={() => verifyFileInputRef.current?.click()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Check Local File Hash</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runCertificateLookup(verifyQuery);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={verifyQuery}
                  onChange={(e) => setVerifyQuery(e.target.value)}
                  placeholder="Enter Cert ID (OBS-XXXXXX-YYYYYY), 64-char SHA-256, or 32-char MD5..."
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-md border border-slate-300 bg-slate-50 font-mono text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                />
                <button
                  type="submit"
                  disabled={verifyingRegistry}
                  className="min-h-[42px] px-5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {verifyingRegistry ? 'Checking Ledger...' : 'Verify Certificate'}
                </button>
              </form>

              {verifyError && (
                <div className="p-3.5 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800">
                  {verifyError}
                </div>
              )}

              {verifiedRecords && verifiedRecords.length === 0 && (
                <div className="p-6 rounded-md border border-slate-200 bg-slate-50 text-center space-y-2.5">
                  <ShieldAlert className="w-7 h-7 text-amber-600 mx-auto" />
                  <p className="text-sm font-bold text-zinc-950">
                    No Matching Certificate Found in Public Ledger
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Either the issuer did not register this scan certificate publicly, or the certificate ID / file checksum was modified.
                  </p>
                  <button
                    type="button"
                    onClick={() => setInputMode('file')}
                    className="mt-1 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    Scan File Locally Instead
                  </button>
                </div>
              )}

              {verifiedRecords && verifiedRecords.length > 0 && (
                <div className="space-y-3">
                  {verifiedRecords.map((rec) => {
                    const isThreatRec = rec.verdict === 'MALICIOUS' || rec.verdict === 'SUSPICIOUS';
                    return (
                      <div
                        key={rec.certId}
                        className={`rounded-md border p-4 sm:p-5 space-y-3 ${
                          isThreatRec
                            ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                            : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {isThreatRec ? (
                              <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                            ) : (
                              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                                <span className="font-bold">
                                  GENUINE OBSIDIUSS.BOND RECORD · {rec.certId}
                                </span>
                                <span>·</span>
                                <span className="font-bold">{rec.verdict}</span>
                              </div>
                              <h3 className="font-display text-base font-bold text-zinc-950 break-all mt-0.5">
                                {rec.fileName}
                              </h3>
                              <p className="text-xs opacity-85 mt-0.5">
                                {rec.detectedType} · {formatBytes(rec.fileSize)} · Verified by{' '}
                                <span className="font-semibold">{rec.publisherName}</span> on{' '}
                                {new Date(rec.issuedAt).toUTCString()}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setActiveLedgerCert(rec)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-zinc-950 text-zinc-950 hover:text-white border border-slate-300 text-xs font-semibold transition-colors"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>View Certificate</span>
                            </button>
                            <a
                              href={`https://www.virustotal.com/gui/file/${rec.sha256}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-white border border-slate-300 text-xs font-semibold text-blue-700 hover:bg-slate-50"
                            >
                              <span>VirusTotal</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono bg-white/80 border border-black/10 rounded p-3">
                          <div className="break-all">
                            <span className="text-slate-500 block text-[11px]">SHA-256</span>
                            <span className="text-zinc-950">{rec.sha256}</span>
                          </div>
                          <div className="break-all">
                            <span className="text-slate-500 block text-[11px]">
                              MD5 · Risk {rec.riskScore}/100 · {rec.confidence}% Confidence ·{' '}
                              {rec.findingsCount} Findings
                            </span>
                            <span className="text-zinc-950">{rec.md5}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {scanError && (
            <div className="p-4 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800">
              {scanError}
            </div>
          )}

          {/* Detection Capabilities Reference Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded-md border border-slate-200 bg-white space-y-1.5">
              <h3 className="text-sm font-bold text-zinc-950">Silent .NET RATs &amp; Loaders</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Extracts UTF-16LE CLR user strings and PE headers to catch AsyncRAT, njRAT, Quasar, XWorm, RedLine, hidden window flags, AMSI bypasses, and in-memory <span className="font-mono">Assembly.Load</span>.
              </p>
            </div>
            <div className="p-5 rounded-md border border-slate-200 bg-white space-y-1.5">
              <h3 className="text-sm font-bold text-zinc-950">Java &amp; Mod Decompiler</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Unpacks <span className="font-mono">.jar</span> archives and parses <span className="font-mono">.class</span> constant pools to expose session stealers, Discord webhooks, <span className="font-mono">ProcessBuilder</span> shells, and keyloggers.
              </p>
            </div>
            <div className="p-5 rounded-md border border-slate-200 bg-white space-y-1.5">
              <h3 className="text-sm font-bold text-zinc-950">APK, Packers &amp; VirusTotal</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Inspects Android permissions, calculates Shannon entropy to spot UPX/VMProtect/crypters, and computes SHA-256 hashes for instant VirusTotal cross-checking.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Report Dashboard */}
      {report && verdictStyle && (
        <div className="space-y-6">
          {/* Verdict Summary Header */}
          <div className={`p-5 rounded-md border ${verdictStyle.container} space-y-4`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <verdictStyle.icon className={`w-6 h-6 shrink-0 mt-0.5 ${verdictStyle.badge}`} />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                    <span className={`font-bold ${verdictStyle.badge}`}>{verdictStyle.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>Risk Score: {report.riskScore}/100</span>
                    <span aria-hidden="true">·</span>
                    <span>Confidence: {report.confidence}%</span>
                    <span aria-hidden="true">·</span>
                    <span>{report.findings.length} Findings</span>
                    {report.knownClean?.matched && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-emerald-700">
                          NIST NSRL Known Clean
                        </span>
                      </>
                    )}
                    {report.isPE && report.hasAuthenticodeSignature && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-zinc-900">Authenticode Signed</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-bold text-zinc-950 break-all">
                    {report.fileName}
                  </h2>
                  <p className="text-xs opacity-85">{report.accuracyNote || verdictStyle.summary}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCertificate(true)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    report.verdict === 'CLEAN' || report.verdict === 'LOW_RISK'
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-white hover:bg-rose-50 text-rose-800 border border-rose-300'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>
                    {report.verdict === 'CLEAN' || report.verdict === 'LOW_RISK'
                      ? 'Safety Certificate'
                      : 'Threat Advisory Proof'}
                  </span>
                </button>
                {report.entries.length > 0 && activeTab !== 'decompiler' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('decompiler')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Open Decompiler</span>
                  </button>
                )}
                <a
                  href={`https://www.virustotal.com/gui/file/${report.sha256}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-zinc-950 text-zinc-950 hover:text-white border border-slate-300 hover:border-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <span>Check SHA-256 on VirusTotal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Technical Metadata Line */}
            <div className="pt-3 border-t border-black/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div>
                <span className="opacity-70 block">Format</span>
                <span className="font-semibold">{report.detectedType}</span>
              </div>
              <div>
                <span className="opacity-70 block">Size / Entries</span>
                <span className="font-semibold">
                  {formatBytes(report.fileSize)} · {report.filesAnalyzed} {report.filesAnalyzed === 1 ? 'file' : 'entries'}
                </span>
              </div>
              <div>
                <span className="opacity-70 block">Entropy / Decoded Payloads</span>
                <span className="font-semibold">
                  {report.entropy} / 8.00 bits · {report.decodedPayloadsCount} decoded · {report.scanDurationMs}ms
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <div>
                  <span className="opacity-70 block">SHA-256</span>
                  <button
                    type="button"
                    onClick={copySha256}
                    className="inline-flex items-center gap-1.5 font-semibold hover:underline max-w-full"
                    title="Copy full SHA-256"
                  >
                    <span className="truncate">{report.sha256.slice(0, 20)}...</span>
                    {copiedHash ? <Check className="w-3 h-3 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                  </button>
                </div>
                <div>
                  <span className="opacity-70 block">MD5</span>
                  <button
                    type="button"
                    onClick={copyMd5}
                    className="inline-flex items-center gap-1.5 font-semibold hover:underline max-w-full"
                    title="Copy full MD5"
                  >
                    <span className="truncate">{report.md5}</span>
                    {copiedMd5 ? <Check className="w-3 h-3 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                  </button>
                </div>
              </div>
            </div>

            {report.killChains.length > 0 && (
              <div className="pt-3 border-t border-black/10 space-y-1.5">
                <span className="text-xs font-semibold block">Correlated Attack Chains</span>
                <ul className="space-y-1 text-xs font-mono">
                  {report.killChains.map((kc) => (
                    <li key={kc}>{kc}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Permissions Requested & What It Can Harm */}
          <div className="border border-slate-200 rounded-md bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-blue-700 shrink-0" />
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-zinc-950">
                    Permissions Requested &amp; Potential Harm ({report.permissionsAndHarm.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Capabilities observed in manifests, Win32/.NET imports, Java APIs, or scripts and what misuse could harm.
                  </p>
                </div>
              </div>
              {report.permissionsAndHarm.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllPermissions((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-zinc-900 transition-colors"
                >
                  <span>
                    {showAllPermissions
                      ? 'Show Top 4'
                      : `Show All (${report.permissionsAndHarm.length})`}
                  </span>
                  {showAllPermissions ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {report.permissionsAndHarm.length === 0 ? (
              <div className="p-5 text-xs text-slate-600 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  No privileged OS permissions, credential stores, surveillance hooks, or network exfiltration APIs were detected in this file.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 sm:p-5 bg-white">
                {(showAllPermissions
                  ? report.permissionsAndHarm
                  : report.permissionsAndHarm.slice(0, 4)
                ).map((perm) => {
                  const riskColor =
                    perm.riskLevel === 'critical'
                      ? 'text-rose-700'
                      : perm.riskLevel === 'high'
                        ? 'text-amber-700'
                        : perm.riskLevel === 'moderate'
                          ? 'text-blue-700'
                          : 'text-slate-600';
                  return (
                    <div
                      key={perm.id}
                      className="rounded-md border border-slate-200 bg-slate-50/50 p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-zinc-950">{perm.permission}</span>
                        <div className="flex items-center gap-2 font-mono shrink-0">
                          <span className="text-slate-500">{perm.scope}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className={`font-bold uppercase ${riskColor}`}>
                            {perm.riskLevel}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-zinc-800 leading-relaxed">
                        <span className="font-semibold text-rose-800">What it can harm: </span>
                        {perm.whatItCanHarm}
                      </p>

                      <p className="text-xs text-slate-500 leading-relaxed">
                        <span className="font-semibold text-slate-700">Legitimate use: </span>
                        {perm.benignUse}
                      </p>

                      <div className="pt-1 font-mono text-[11px] text-slate-600 break-all">
                        <span className="text-slate-400">Detected: </span>
                        {perm.evidence.join(', ')}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workspace Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab('findings')}
                className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'findings'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                Threat Findings ({report.findings.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('decompiler')}
                className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'decompiler'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                Decompiler ({report.entries.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('iocs')}
                className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'iocs'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-zinc-950'
                }`}
              >
                Network IOCs &amp; Headers ({report.iocs.length})
              </button>
            </div>

            {activeTab === 'findings' && report.findings.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs">
                {(['all', 'critical', 'high', 'medium', 'low'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSeverityFilter(lvl)}
                    className={`px-2.5 py-1 rounded border text-xs font-medium capitalize transition-colors ${
                      severityFilter === lvl
                        ? 'bg-zinc-950 text-white border-zinc-950'
                        : 'bg-white text-slate-600 border-slate-200 hover:text-zinc-950'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tab 1: Threat Findings */}
          {activeTab === 'findings' && (
            <div className="space-y-3">
              {filteredFindings.length === 0 ? (
                <div className="p-10 rounded-md border border-slate-200 bg-white text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
                  <p className="text-sm font-bold text-zinc-950">
                    {report.findings.length === 0
                      ? 'No suspicious patterns or malware signatures matched.'
                      : 'No findings match the selected severity filter.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Inspect the Decompiler tab to audit extracted classes, .NET strings, and URLs directly, or verify the SHA-256 hash on VirusTotal.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 bg-white">
                  {filteredFindings.map((finding) => (
                    <div key={finding.id} className="p-4 sm:p-5 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-mono font-bold uppercase ${
                              finding.severity === 'critical'
                                ? 'text-rose-700'
                                : finding.severity === 'high'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {finding.severity}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-semibold text-zinc-950">{finding.title}</span>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="text-slate-500">{finding.category}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => jumpToDecompiledFile(finding.filePath)}
                          className="text-xs font-semibold text-blue-700 hover:underline text-left sm:text-right shrink-0"
                        >
                          Inspect in Decompiler
                        </button>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {finding.description}
                      </p>

                      <div className="text-xs font-mono bg-slate-50 border border-slate-200 rounded p-2.5 text-zinc-900 overflow-x-auto">
                        <div className="text-slate-500 mb-1">Location: {finding.filePath}</div>
                        <div className="break-all">{finding.evidence}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {report.falsePositiveNotes.length > 0 && (
                <div className="p-4 rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-1.5">
                  <p className="font-semibold text-zinc-950">Context &amp; False-Positive Filtering</p>
                  <ul className="space-y-1 list-disc pl-4">
                    {report.falsePositiveNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Decompiler & File Tree */}
          {activeTab === 'decompiler' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 border border-slate-200 rounded-md overflow-hidden bg-white">
              {/* Left File Tree */}
              <div className="lg:col-span-4 min-w-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 flex flex-col max-h-[480px] lg:max-h-[620px]">
                <div className="p-3 border-b border-slate-200 bg-white space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={entrySearch}
                      onChange={(e) => setEntrySearch(e.target.value)}
                      placeholder="Filter decompiled files or strings..."
                      className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-200 bg-slate-50 text-xs text-zinc-950 focus:bg-white focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-500 tabular-nums">
                      {filteredEntries.length} / {report.entries.length} files
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copyCleanSourceBundle()}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold transition-colors"
                        title="Copy all filtered decompiled files into one clean source bundle"
                      >
                        {copiedBundle ? (
                          <Check className="w-3 h-3 text-emerald-700" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedBundle ? 'Bundle Copied' : 'Copy Bundle'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={downloadCleanSourceBundle}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-zinc-900 font-semibold transition-colors"
                        title="Download all filtered decompiled files as a single annotated text bundle"
                      >
                        <FolderArchive className="w-3 h-3" />
                        <span>Export</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
                  {filteredEntries.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No matching files in archive.
                    </div>
                  ) : (
                    filteredEntries.map((entry) => {
                      const active = activeEntry?.path === entry.path;
                      return (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => setSelectedEntryPath(entry.path)}
                          className={`w-full text-left px-3 py-2.5 text-xs transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-blue-50 text-blue-900 font-semibold'
                              : 'hover:bg-white text-zinc-800'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-mono truncate">{entry.path}</p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {entry.kind} · {formatBytes(entry.size)}
                            </p>
                          </div>
                          {entry.findingsCount > 0 && (
                            <span className="font-mono text-xs font-bold text-rose-700 shrink-0 tabular-nums">
                              {entry.findingsCount} flag{entry.findingsCount > 1 ? 's' : ''}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Decompiled Source Pane */}
              <div className="lg:col-span-8 min-w-0 flex flex-col min-h-[420px] lg:h-[620px] max-h-[620px] bg-zinc-950 text-slate-100">
                {activeEntry ? (
                  <>
                    <div className="px-4 py-2.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-900">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 text-blue-400 shrink-0" />
                        <span className="font-mono text-xs text-white truncate">
                          {activeEntry.path}
                        </span>
                        {activeEntry.classSummary && (
                          <span className="hidden sm:inline font-mono text-xs text-slate-400 shrink-0">
                            · {activeEntry.classSummary.javaVersion} · {activeEntry.classSummary.methods.length} methods
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {flaggedLineIndices.length > 0 && (
                          <button
                            type="button"
                            onClick={jumpToNextFlaggedLine}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-950 hover:bg-rose-900 border border-rose-700/70 text-xs font-mono text-rose-200 transition-colors shrink-0"
                            title="Jump to next suspicious call line"
                          >
                            <Crosshair className="w-3 h-3" />
                            <span>
                              Jump to Flag ({flaggedCursor + 1}/{flaggedLineIndices.length})
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={downloadDecompiledCode}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-slate-200 transition-colors shrink-0"
                        >
                          <Download className="w-3 h-3" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={copyDecompiledCode}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-slate-200 transition-colors shrink-0"
                        >
                          {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                      {activeLines.map((line, i) => {
                        const match = lineMatches.get(i);
                        const isCritOrHigh =
                          match && (match.severity === 'critical' || match.severity === 'high');
                        return (
                          <div
                            key={i}
                            ref={(el) => {
                              if (el) lineRefs.current[i] = el;
                              else delete lineRefs.current[i];
                            }}
                            className={`flex items-start gap-4 px-1.5 py-0.5 rounded ${
                              match
                                ? isCritOrHigh
                                  ? 'bg-rose-950/65 border-l-2 border-rose-500 text-rose-100'
                                  : 'bg-amber-950/45 border-l-2 border-amber-400 text-amber-100'
                                : 'hover:bg-zinc-900/70'
                            }`}
                          >
                            <span
                              className={`select-none tabular-nums w-8 text-right shrink-0 ${
                                match
                                  ? isCritOrHigh
                                    ? 'text-rose-400 font-bold'
                                    : 'text-amber-300 font-bold'
                                  : 'text-zinc-600'
                              }`}
                            >
                              {i + 1}
                            </span>
                            <span className="whitespace-pre-wrap break-all flex-1">
                              {line || ' '}
                            </span>
                            {match && (
                              <span
                                className={`shrink-0 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                                  isCritOrHigh
                                    ? 'bg-rose-900/70 border-rose-700 text-rose-200'
                                    : 'bg-amber-900/60 border-amber-700 text-amber-200'
                                }`}
                                title={match.title}
                              >
                                {match.ruleId}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="p-10 text-center text-xs text-slate-400">
                    Select a file on the left to inspect its decompiled output.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Network IOCs, PE Headers & Android Permissions */}
          {activeTab === 'iocs' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Extracted URLs, Webhooks, IPs */}
              <div className="border border-slate-200 rounded-md bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 bg-slate-50">
                  <Network className="w-4 h-4 text-blue-700" />
                  <h3 className="text-xs font-bold text-zinc-950">
                    Extracted Endpoints, Webhooks &amp; IPs ({report.iocs.length})
                  </h3>
                </div>
                {report.iocs.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 text-center">
                    No hardcoded URLs, webhooks, or external IPv4 addresses detected.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 max-h-96 overflow-y-auto">
                    {report.iocs.map((ioc) => (
                      <div key={ioc.value} className="p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2 font-mono">
                          <span
                            className={`font-bold uppercase ${
                              ioc.suspicious ? 'text-rose-700' : 'text-slate-600'
                            }`}
                          >
                            {ioc.type} {ioc.suspicious ? '· Suspicious' : ''}
                          </span>
                          <span className="text-slate-400 truncate max-w-[180px]">{ioc.filePath}</span>
                        </div>
                        <p className="font-mono text-zinc-900 break-all">{ioc.value}</p>
                        {ioc.reason && <p className="text-[11px] text-rose-700">{ioc.reason}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Binary Headers / Packers / Android Permissions */}
              <div className="border border-slate-200 rounded-md bg-white overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                  <h3 className="text-xs font-bold text-zinc-950">
                    Binary Metadata, Imports, Packers &amp; Permissions
                  </h3>
                </div>
                <div className="p-4 space-y-4 text-xs">
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">Digital Signature &amp; Hash Registry</p>
                    <p className="font-mono text-slate-600">
                      {report.isPE
                        ? report.hasAuthenticodeSignature
                          ? 'Authenticode Certificate Block Present'
                          : 'Unsigned PE Binary'
                        : 'Not a Windows PE binary'}
                      {' · '}
                      {report.knownClean?.matched
                        ? `Matched ${report.knownClean.source || 'NIST NSRL'} (${report.knownClean.productName || 'Verified'})`
                        : 'Not in CIRCL NIST NSRL known-clean database'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">.NET / Windows PE Sections</p>
                    <p className="font-mono text-slate-600">
                      {report.peSections.length > 0 ? report.peSections.join(' · ') : 'Not a PE binary'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">Imported Native / CLR DLLs</p>
                    <p className="font-mono text-slate-600">
                      {report.peImports.length > 0 ? report.peImports.join(', ') : 'None parsed'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">
                      Imported Win32 APIs ({report.peImportedApis.length})
                    </p>
                    <p className="font-mono text-slate-600 break-words">
                      {report.peImportedApis.length > 0
                        ? report.peImportedApis.slice(0, 60).join(', ') +
                          (report.peImportedApis.length > 60
                            ? ` (+${report.peImportedApis.length - 60} more)`
                            : '')
                        : 'None parsed'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">Packers / Protectors</p>
                    <p className="font-mono text-slate-600">
                      {report.packers.length > 0 ? report.packers.join(', ') : 'None identified'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-zinc-950 mb-1">
                      Sensitive Android Permissions ({report.androidPermissions.length})
                    </p>
                    {report.androidPermissions.length > 0 ? (
                      <ul className="font-mono text-rose-700 space-y-1">
                        {report.androidPermissions.map((perm) => (
                          <li key={perm}>{perm}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-500">None detected</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showCertificate && report && (
        <SafetyCertificateModal
          report={report}
          onClose={() => setShowCertificate(false)}
          onVerifyInRegistry={(cid) => {
            setShowCertificate(false);
            setReport(null);
            setInputMode('verify');
            setVerifyQuery(cid);
            void runCertificateLookup(cid);
          }}
        />
      )}

      {activeLedgerCert && (
        <SafetyCertificateModal
          report={certificateRecordToScanReport(activeLedgerCert)}
          onClose={() => setActiveLedgerCert(null)}
          initialPublisherName={activeLedgerCert.publisherName}
          initialIssuedAtIso={activeLedgerCert.issuedAt}
          resourceId={activeLedgerCert.resourceId}
        />
      )}
    </div>
  );
};
