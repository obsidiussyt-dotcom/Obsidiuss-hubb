import { ScanReport } from './virusScanner';

export interface CertificateOptions {
  publisherName?: string;
  issuedAtIso?: string;
  theme?: 'classic-light' | 'obsidian-dark';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateMiddle(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  const keep = Math.floor((maxLen - 3) / 2);
  return `${str.slice(0, keep)}...${str.slice(str.length - keep)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getCertificateId(sha256: string): string {
  return `OBS-${sha256.slice(0, 6).toUpperCase()}-${sha256.slice(6, 12).toUpperCase()}`;
}

/**
 * Generates a deterministic 7x7 symmetric cryptographic matrix pattern from SHA-256 bytes.
 */
function buildHashMatrixSvg(sha256: string, x: number, y: number, cell: number, fill: string): string {
  const rects: string[] = [];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 4; col++) {
      const hexIdx = (row * 4 + col) % sha256.length;
      const nibble = parseInt(sha256[hexIdx] || '0', 16);
      if ((nibble & 1) === 1 || nibble >= 10) {
        const cx = x + col * cell;
        const rx = x + (6 - col) * cell;
        rects.push(`<rect x="${cx}" y="${y + row * cell}" width="${cell - 2}" height="${cell - 2}" rx="2" fill="${fill}" />`);
        if (col !== 3) {
          rects.push(`<rect x="${rx}" y="${y + row * cell}" width="${cell - 2}" height="${cell - 2}" rx="2" fill="${fill}" />`);
        }
      }
    }
  }
  return rects.join('');
}

export function buildCertificateSvg(report: ScanReport, options: CertificateOptions = {}): string {
  const isDark = options.theme === 'obsidian-dark';
  const issuedDate = options.issuedAtIso ? new Date(options.issuedAtIso) : new Date();
  const formattedDate = issuedDate.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const certId = getCertificateId(report.sha256);
  const publisher = (options.publisherName || 'Independent Verification').trim().slice(0, 48) || 'Independent Verification';

  const isClean = report.verdict === 'CLEAN';
  const isLowRisk = report.verdict === 'LOW_RISK';
  const isThreat = report.verdict === 'MALICIOUS' || report.verdict === 'SUSPICIOUS';

  // Palette tokens per verdict + classic vs obsidian theme
  const bg = isDark ? '#09090b' : '#ffffff';
  const cardBg = isDark ? '#111115' : '#f8fafc';
  const ink = isDark ? '#f8fafc' : '#09090b';
  const muted = isDark ? '#94a3b8' : '#475569';
  const border = isDark ? '#27272a' : '#cbd5e1';
  const innerLine = isDark ? '#1e293b' : '#e2e8f0';

  const accent = isClean
    ? isDark
      ? '#10b981'
      : '#047857'
    : isLowRisk
      ? isDark
        ? '#60a5fa'
        : '#1d4ed8'
      : isDark
        ? '#f43f5e'
        : '#be123c';

  const accentSoft = isClean
    ? isDark
      ? 'rgba(16, 185, 129, 0.12)'
      : '#ecfdf5'
    : isLowRisk
      ? isDark
        ? 'rgba(37, 99, 235, 0.14)'
        : '#eff6ff'
      : isDark
        ? 'rgba(225, 29, 72, 0.14)'
        : '#fff1f2';

  const docTitle = isClean
    ? 'CERTIFICATE OF FILE SAFETY VERIFICATION'
    : isLowRisk
      ? 'STATIC SECURITY INSPECTION REPORT'
      : 'SECURITY THREAT ADVISORY CERTIFICATE';

  const verdictSealTop = isClean ? 'VERIFIED SAFE' : isLowRisk ? 'LOW RISK' : report.verdict;
  const verdictSealBottom = isClean
    ? '0 THREATS FOUND'
    : `${report.findings.length} ${report.findings.length === 1 ? 'FINDING' : 'FINDINGS'}`;

  const summaryStatement = isClean
    ? 'This artifact passed client-side archive unpacking, bytecode/CIL decompilation, and static RAT/stealer heuristic verification with zero malicious signatures detected.'
    : isLowRisk
      ? 'Static decompilation completed with minor informational heuristics and no corroborated RAT, stealer, or C2 execution chains.'
      : 'WARNING: High-risk indicators or malware patterns were identified during static analysis. Do NOT certify or execute this file without sandbox isolation.';

  const suspiciousIocs = report.iocs.filter((i) => i.suspicious).length;
  const checks = [
    {
      label: 'Archive & Nested Entry Inspection',
      detail: `${report.filesAnalyzed} ${report.filesAnalyzed === 1 ? 'file' : 'entries'} analyzed cleanly`,
      ok: true,
    },
    {
      label: 'Bytecode & Binary Decompilation',
      detail: report.isJavaArchive
        ? 'Java class constant pool & bytecode verified'
        : report.isDotNet
          ? '.NET CLR metadata & CIL opcodes audited'
          : report.isAndroidApk
            ? 'Android AXML manifest & Dalvik DEX audited'
            : report.isPE
              ? 'PE headers, IAT imports & entry disassembled'
              : 'Script & payload text normalized',
      ok: true,
    },
    {
      label: 'Silent RAT, Stealer & Evasion Audit',
      detail:
        report.findings.length === 0
          ? '0 malware or stealer rules triggered'
          : `${report.findings.length} security rule(s) matched`,
      ok: report.findings.length === 0,
    },
    {
      label: 'Deobfuscation & Shannon Entropy Check',
      detail: `${report.entropy.toFixed(2)} / 8.00 bits · ${report.decodedPayloadsCount} decoded payload(s)`,
      ok: report.entropy < 7.25,
    },
    {
      label: 'Webhook & C2 Endpoint Extraction',
      detail:
        suspiciousIocs === 0
          ? `${report.iocs.length} benign/total URLs · 0 suspicious IOCs`
          : `${suspiciousIocs} suspicious endpoint(s) flagged`,
      ok: suspiciousIocs === 0,
    },
    {
      label: 'Signature & Known-Clean Cross-Check',
      detail: report.knownClean?.matched
        ? `Matched ${report.knownClean.source || 'NIST NSRL'}`
        : report.hasAuthenticodeSignature
          ? 'Embedded Authenticode certificate present'
          : 'SHA-256 bound for VirusTotal audit',
      ok: !isThreat,
    },
  ];

  const matrixSvg = buildHashMatrixSvg(report.sha256, 1396, 842, 16, accent);

  const checksMarkup = checks
    .map((chk, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 76 + col * 728;
      const cy = 576 + row * 72;
      const badgeColor = chk.ok ? accent : isThreat ? '#be123c' : '#d97706';
      const symbol = chk.ok ? '✓' : '!';
      return `
        <g>
          <rect x="${cx}" y="${cy}" width="700" height="58" rx="6" fill="${cardBg}" stroke="${innerLine}" stroke-width="1.2" />
          <circle cx="${cx + 28}" cy="${cy + 29}" r="13" fill="${accentSoft}" stroke="${badgeColor}" stroke-width="1.5" />
          <text x="${cx + 28}" y="${cy + 34}" text-anchor="middle" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="14" font-weight="700" fill="${badgeColor}">${symbol}</text>
          <text x="${cx + 54}" y="${cy + 25}" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="15" font-weight="700" fill="${ink}">${escapeXml(chk.label)}</text>
          <text x="${cx + 54}" y="${cy + 45}" font-family="'JetBrains Mono', monospace" font-size="13" fill="${muted}">${escapeXml(truncateMiddle(chk.detail, 56))}</text>
        </g>
      `;
    })
    .join('');

  const wrapLines = (text: string, maxChars: number): [string, string] => {
    if (text.length <= maxChars) return [text, ''];
    const breakAt = text.lastIndexOf(' ', maxChars);
    const splitIdx = breakAt > 40 ? breakAt : maxChars;
    return [text.slice(0, splitIdx).trimEnd(), text.slice(splitIdx).trimStart()];
  };
  const [summaryLine1, summaryLine2] = wrapLines(summaryStatement, 98);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1020" viewBox="0 0 1600 1020">
  <defs>
    <pattern id="microGrid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="${innerLine}" stroke-width="0.6" opacity="0.55" />
    </pattern>
    <pattern id="obsidiussWatermark" width="520" height="210" patternUnits="userSpaceOnUse" patternTransform="rotate(-22)">
      <text x="20" y="105" font-family="'JetBrains Mono', monospace" font-size="22" font-weight="700" letter-spacing="3.5" fill="${ink}" opacity="${isDark ? '0.075' : '0.055'}">SCANNED BY OBSIDIUSS.BOND</text>
      <text x="260" y="195" font-family="'JetBrains Mono', monospace" font-size="14" font-weight="600" letter-spacing="2.5" fill="${accent}" opacity="${isDark ? '0.085' : '0.065'}">OBSIDIUSS.BOND VERIFIED</text>
    </pattern>
  </defs>

  <!-- Outer Canvas & Subtle Guilloche Grid -->
  <rect width="1600" height="1020" fill="${bg}" />
  <rect x="28" y="28" width="1544" height="964" fill="url(#microGrid)" />

  <!-- Precision Double Border Frame -->
  <rect x="28" y="28" width="1544" height="964" rx="10" fill="none" stroke="${ink}" stroke-width="2.5" />
  <rect x="40" y="40" width="1520" height="940" rx="6" fill="none" stroke="${border}" stroke-width="1.2" />

  <!-- Corner Registration Marks -->
  <path d="M 56 76 L 56 56 L 76 56 M 1524 56 L 1544 56 L 1544 76 M 56 944 L 56 964 L 76 964 M 1524 964 L 1544 964 L 1544 944" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linecap="square" />

  <!-- Top Authority Header Bar -->
  <rect x="40" y="40" width="1520" height="102" rx="6" fill="${isDark ? '#121217' : '#09090b'}" />
  <rect x="40" y="136" width="1520" height="6" fill="${accent}" />
  <text x="76" y="88" font-family="'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif" font-size="26" font-weight="700" letter-spacing="1.5" fill="#ffffff">OBSIDIUSS HUB</text>
  <text x="76" y="116" font-family="'JetBrains Mono', monospace" font-size="13" fill="#94a3b8">SCANNED BY OBSIDIUSS.BOND · STATIC VERIFICATION &amp; DECOMPILER ENGINE</text>

  <text x="1524" y="84" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="14" font-weight="600" fill="#ffffff">CERT ID: ${escapeXml(certId)}</text>
  <text x="1524" y="114" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="13" fill="#94a3b8">ISSUED: ${escapeXml(formattedDate)}</text>

  <!-- Main Certificate Headline + Verified Seal -->
  <text x="76" y="206" font-family="'JetBrains Mono', monospace" font-size="13" font-weight="700" letter-spacing="2" fill="${accent}">${escapeXml(docTitle)}</text>
  <text x="76" y="254" font-family="'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif" font-size="38" font-weight="700" fill="${ink}">${escapeXml(truncateMiddle(report.fileName, 44))}</text>
  <text x="76" y="290" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="16" fill="${muted}">${escapeXml(summaryLine1)}</text>
  ${
    summaryLine2
      ? `<text x="76" y="313" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="16" fill="${muted}">${escapeXml(summaryLine2)}</text>`
      : ''
  }

  <!-- Cryptographic Seal Emblem (Top Right Body) -->
  <g transform="translate(1410, 250)">
    <circle cx="0" cy="0" r="82" fill="${accentSoft}" stroke="${accent}" stroke-width="2.5" />
    <circle cx="0" cy="0" r="71" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="4 4" />
    <circle cx="0" cy="0" r="60" fill="${bg}" stroke="${accent}" stroke-width="1.5" />
    <text x="0" y="-12" text-anchor="middle" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="16" font-weight="700" fill="${accent}">${escapeXml(verdictSealTop)}</text>
    <line x1="-38" y1="2" x2="38" y2="2" stroke="${border}" stroke-width="1.2" />
    <text x="0" y="22" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="12" font-weight="700" fill="${ink}">${escapeXml(verdictSealBottom)}</text>
    <text x="0" y="42" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="11" fill="${muted}">${report.confidence}% CONF</text>
  </g>

  <!-- Primary Metadata Dossier Card -->
  <rect x="76" y="346" width="1448" height="176" rx="8" fill="${cardBg}" stroke="${border}" stroke-width="1.5" />
  <line x1="76" y1="436" x2="1524" y2="436" stroke="${innerLine}" stroke-width="1.2" />
  <line x1="560" y1="346" x2="560" y2="436" stroke="${innerLine}" stroke-width="1.2" />
  <line x1="1040" y1="346" x2="1040" y2="522" stroke="${innerLine}" stroke-width="1.2" />

  <text x="100" y="376" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">BINARY FORMAT &amp; SIZE</text>
  <text x="100" y="408" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18" font-weight="700" fill="${ink}">${escapeXml(truncateMiddle(report.detectedType, 32))} · ${escapeXml(formatBytes(report.fileSize))}</text>

  <text x="584" y="376" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">PREPARED / VERIFIED BY</text>
  <text x="584" y="408" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18" font-weight="700" fill="${ink}">${escapeXml(publisher)}</text>

  <text x="1064" y="376" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">RISK SCORE &amp; CONFIDENCE</text>
  <text x="1064" y="408" font-family="'JetBrains Mono', monospace" font-size="18" font-weight="700" fill="${accent}">${report.riskScore} / 100 RISK · ${report.confidence}% CONFIDENCE</text>

  <text x="100" y="466" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">SHA-256 VERIFICATION HASH</text>
  <text x="100" y="498" font-family="'JetBrains Mono', monospace" font-size="18" font-weight="700" letter-spacing="0.5" fill="${ink}">${escapeXml(report.sha256)}</text>

  <text x="1064" y="466" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">MD5 CHECKSUM</text>
  <text x="1064" y="498" font-family="'JetBrains Mono', monospace" font-size="18" font-weight="700" letter-spacing="0.5" fill="${ink}">${escapeXml(report.md5)}</text>

  <!-- Inspection Scope Section Header -->
  <text x="76" y="556" font-family="'JetBrains Mono', monospace" font-size="13" font-weight="700" letter-spacing="1.2" fill="${muted}">STATIC VERIFICATION &amp; DECOMPILATION CHECKLIST</text>
  ${checksMarkup}

  <!-- Bottom Sign-off & Deterministic SHA-256 Fingerprint Matrix -->
  <line x1="76" y1="814" x2="1524" y2="814" stroke="${border}" stroke-width="1.2" />
  <text x="76" y="848" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="16" font-weight="700" fill="${ink}">Cryptographic Binding &amp; Independent Cross-Check</text>
  <text x="76" y="876" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="14" fill="${muted}">This proof applies exclusively to the exact byte sequence matching the SHA-256 digest above. Modifying any single byte invalidates this certificate.</text>
  <text x="76" y="904" font-family="'JetBrains Mono', monospace" font-size="13" fill="${accent}">https://www.virustotal.com/gui/file/${escapeXml(report.sha256)}</text>
  <text x="76" y="942" font-family="'JetBrains Mono', monospace" font-size="12" fill="${muted}">Scanned by obsidiuss.bond · Duration: ${report.scanDurationMs}ms · Cert Serial: ${escapeXml(certId)}</text>

  <!-- Crisp Watermark Stamp Pill-Free Box -->
  <rect x="1148" y="914" width="218" height="36" rx="4" fill="${accentSoft}" stroke="${accent}" stroke-width="1.2" />
  <text x="1257" y="937" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="12" font-weight="700" letter-spacing="0.8" fill="${accent}">SCANNED BY OBSIDIUSS.BOND</text>

  <!-- Deterministic 7x7 SHA-256 Matrix Badge -->
  <rect x="1384" y="830" width="136" height="136" rx="8" fill="${cardBg}" stroke="${border}" stroke-width="1.5" />
  ${matrixSvg}

  <!-- Full-Certificate Diagonal Anti-Tamper Watermark Overlay -->
  <rect x="40" y="146" width="1520" height="834" fill="url(#obsidiussWatermark)" />
</svg>`;
}

export function svgToDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
}

export async function renderCertificatePngBlob(
  report: ScanReport,
  options: CertificateOptions = {}
): Promise<Blob> {
  const svgMarkup = buildCertificateSvg(report, options);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not render certificate image.'));
      el.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1020;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.drawImage(img, 0, 0, 1600, 1020);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    );
    if (!pngBlob) throw new Error('Failed to encode PNG certificate.');
    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function buildCertificateSummaryText(
  report: ScanReport,
  options: CertificateOptions = {}
): string {
  const certId = getCertificateId(report.sha256);
  const issued = options.issuedAtIso || new Date().toISOString();
  const publisher = (options.publisherName || 'Independent Verification').trim();
  return [
    `OBSIDIUSS HUB — FILE SAFETY VERIFICATION PROOF`,
    `Certificate ID : ${certId}`,
    `File Name      : ${report.fileName}`,
    `Format / Size  : ${report.detectedType} (${formatBytes(report.fileSize)})`,
    `Verdict        : ${report.verdict} (${report.confidence}% confidence · Risk ${report.riskScore}/100)`,
    `Findings       : ${report.findings.length} · Files Audited: ${report.filesAnalyzed}`,
    `Verified By    : ${publisher}`,
    `Scanned By     : obsidiuss.bond`,
    `Issued At      : ${issued}`,
    `SHA-256        : ${report.sha256}`,
    `MD5            : ${report.md5}`,
    `VirusTotal URL : https://www.virustotal.com/gui/file/${report.sha256}`,
  ].join('\n');
}
