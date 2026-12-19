import { unzipSync, Gunzip, Unzlib } from 'fflate';
import { decompileJavaClass } from './decompilers/javaDecompiler';
import {
  decompileDotNetAssembly,
  DotNetClassFile,
  DotNetPESection,
} from './decompilers/dotnetDecompiler';
import {
  decodeBinaryAndroidXml,
  decompileDexBytecode,
} from './decompilers/androidDecompiler';
import {
  disassemblePEEntry,
  parseWindowsLnkShortcut,
} from './decompilers/nativeDisassembler';
import { computeSha256, computeMd5 } from './hashUtils';

export type ThreatSeverity = 'critical' | 'high' | 'medium' | 'low';

export type ThreatCategory =
  | 'Silent .NET RAT'
  | 'Process Injection & Evasion'
  | 'Token & Credential Stealer'
  | 'C2 & Exfiltration'
  | 'Remote Execution'
  | 'Ransomware & Destruction'
  | 'Keylogger & Spyware'
  | 'Android RAT / Spyware'
  | 'Obfuscation & Crypter';

export type CapabilityTag =
  | 'KNOWN_FAMILY'
  | 'C2_WEBHOOK'
  | 'NETWORK_EXFIL'
  | 'CRED_ACCESS'
  | 'HIDDEN_EXEC'
  | 'INJECTION'
  | 'EVASION'
  | 'PERSISTENCE'
  | 'SURVEILLANCE'
  | 'OBFUSCATION'
  | 'RANSOMWARE'
  | 'ANDROID_ABUSE';

export interface ScanFinding {
  id: string;
  ruleId: string;
  title: string;
  category: ThreatCategory;
  severity: ThreatSeverity;
  capability: CapabilityTag;
  filePath: string;
  description: string;
  evidence: string;
}

export interface DecompiledEntry {
  path: string;
  size: number;
  kind: 'java-class' | 'dotnet-pe' | 'android-dex' | 'manifest' | 'script' | 'config' | 'binary';
  decompiledSource: string;
  findingsCount: number;
  classSummary?: {
    className: string;
    superClass: string;
    javaVersion: string;
    methods: string[];
    fields: string[];
    stringsCount: number;
  };
}

export interface ExtractedIOC {
  value: string;
  type: 'webhook' | 'url' | 'ip';
  filePath: string;
  suspicious: boolean;
  reason?: string;
}

export interface KnownCleanMatch {
  matched: boolean;
  source?: string;
  productName?: string;
}

export interface PermissionImpact {
  id: string;
  permission: string;
  scope: 'Android' | 'Windows PE / .NET' | 'Java / Mod' | 'Script / Shell' | 'Network';
  riskLevel: 'critical' | 'high' | 'moderate' | 'low';
  whatItCanHarm: string;
  benignUse: string;
  evidence: string[];
}

export interface ScanReport {
  fileName: string;
  fileSize: number;
  sha256: string;
  md5: string;
  detectedType: string;
  isDotNet: boolean;
  isPE: boolean;
  isArchive: boolean;
  isJavaArchive: boolean;
  isAndroidApk: boolean;
  hasAuthenticodeSignature: boolean;
  knownClean?: KnownCleanMatch;
  entropy: number;
  packers: string[];
  peSections: string[];
  peImports: string[];
  peImportedApis: string[];
  verdict: 'CLEAN' | 'LOW_RISK' | 'SUSPICIOUS' | 'MALICIOUS';
  riskScore: number;
  confidence: number;
  accuracyNote: string;
  killChains: string[];
  capabilities: CapabilityTag[];
  falsePositiveNotes: string[];
  decodedPayloadsCount: number;
  scanDurationMs: number;
  filesAnalyzed: number;
  findings: ScanFinding[];
  iocs: ExtractedIOC[];
  entries: DecompiledEntry[];
  androidPermissions: string[];
  permissionsAndHarm: PermissionImpact[];
}

interface SignatureRule {
  id: string;
  title: string;
  category: ThreatCategory;
  severity: ThreatSeverity;
  capability: CapabilityTag;
  description: string;
  pattern: RegExp;
  fileScope?: 'any' | 'dotnet' | 'java' | 'android' | 'script';
  requiresCorroboration?: boolean;
}

const SIGNATURE_RULES: SignatureRule[] = [
  // --- Industry Standard EICAR Verification Test String ---
  {
    id: 'EICAR-TEST-SIG',
    title: 'EICAR Standard Antivirus Test Signature',
    category: 'Remote Execution',
    severity: 'critical',
    capability: 'KNOWN_FAMILY',
    description:
      'Contains the official EICAR standard test string used to verify scanner detection accuracy.',
    pattern: /X5O!P%@AP\[4\\PZX54\(P\^\)7CC\)7\}\$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!\$H\+H\*/,
  },

  // --- Known RAT / Stealer Families ---
  {
    id: 'NET-RAT-FAMILY',
    title: 'Known RAT / Infostealer Family Signature',
    category: 'Silent .NET RAT',
    severity: 'critical',
    capability: 'KNOWN_FAMILY',
    description:
      'Contains internal class, mutex, namespace, or builder artifacts directly tied to known RAT or infostealer families.',
    pattern:
      /\b(AsyncClient|AsyncRAT|Stub\.Properties|njRAT|Bladabindi|QuasarRAT|Quasar\.Client|Quasar\.Common|VenomRAT|XWorm|DcRat|LimeRAT|Lime_RAT|Remcos|NanoCore|BitRAT|Orcus\.Shared|DarkComet|WarzoneRAT|AveMaria|AgentTesla|RedLine\.Client|LummaC2|Stealc|BlankGrabber|Empyrean|W4SP|LunaGrabber|SkuldGrabber|Fracturiser|Skyrage|CraxsRAT|SpyNote|AhMyth|DroidJack|CypherRAT|RaccoonStealer|Vidar)\b/i,
  },
  {
    id: 'MC-KNOWN-RAT-IOC',
    title: 'Known Minecraft Malware Dropper Pattern',
    category: 'C2 & Exfiltration',
    severity: 'critical',
    capability: 'KNOWN_FAMILY',
    description:
      'Matches infrastructure, filenames, or payload stages associated with widespread Minecraft mod malware campaigns (Fracturiser / Skyrage).',
    pattern:
      /(skyrage\.de|connect\.skyrage|files\.skyrage|libWebGL64\.jar|85\.217\.144\.130|107\.189\.3\.101|t23e7|microsoft-store-app\.jar|dl\.jar)/i,
  },

  // --- Silent .NET RAT Execution & Evasion ---
  {
    id: 'NET-SILENT-WINDOW',
    title: 'Silent Hidden Process Execution',
    category: 'Silent .NET RAT',
    severity: 'high',
    capability: 'HIDDEN_EXEC',
    description:
      'Launches child processes, PowerShell, or shells with hidden window flags (ProcessWindowStyle.Hidden, CreateNoWindow, SW_HIDE, -w hidden).',
    pattern:
      /(ProcessWindowStyle\.Hidden|CreateNoWindow\s*=\s*true|CREATE_NO_WINDOW|0x08000000|WindowStyle\s+Hidden|-(?:w|win|window|windowstyle)\s+(?:h|hidden)\b|SW_HIDE|ShellExecute(?:Ex)?[AW]?[\s\S]{0,60}SW_HIDE|WScript\.Shell[\s\S]{0,120}\.Run\s*\([^,\n]{2,120},\s*0\b)/i,
  },
  {
    id: 'NET-REFLECTIVE-LOAD',
    title: 'In-Memory .NET Reflective Assembly Loading',
    category: 'Silent .NET RAT',
    severity: 'critical',
    capability: 'INJECTION',
    description:
      'Decodes, decompresses, and executes secondary .NET assemblies purely in RAM to bypass disk-based antivirus scans.',
    pattern:
      /(Assembly\.Load\s*\(|AppDomain\.CurrentDomain\.Load|Convert\.FromBase64String[\s\S]{0,180}(?:Assembly|GZipStream|MemoryStream)|GZipStream[\s\S]{0,180}Assembly|GetDelegateForFunctionPointer|CallWindowProc)/i,
  },
  {
    id: 'NET-AMSI-ETW-BYPASS',
    title: 'AMSI / ETW Security Telemetry Bypass',
    category: 'Process Injection & Evasion',
    severity: 'critical',
    capability: 'EVASION',
    description:
      'Patches or disables Windows Antimalware Scan Interface (AMSI) or Event Tracing for Windows (ETW) to blind defender telemetry.',
    pattern:
      /(AmsiScanBuffer|AmsiInitialize|amsi\.dll[\s\S]{0,80}VirtualProtect|EtwEventWrite|NtTraceEvent|AmsiUtils[\s\S]{0,60}amsiInitFailed)/i,
  },
  {
    id: 'NET-DEFENDER-DISABLE',
    title: 'Windows Defender Tampering / Exclusion',
    category: 'Process Injection & Evasion',
    severity: 'critical',
    capability: 'EVASION',
    description:
      'Adds silent folder/process exclusions to Microsoft Defender or disables real-time protection.',
    pattern:
      /(Add-MpPreference|Set-MpPreference|ExclusionPath|ExclusionProcess|DisableRealtimeMonitoring|DisableBehaviorMonitoring|DisableIOAVProtection|MpCmdRun.*-RemoveDefinitions)/i,
  },
  {
    id: 'PE-PROCESS-INJECTION',
    title: 'Native Process Hollowing & Shellcode Injection APIs',
    category: 'Process Injection & Evasion',
    severity: 'critical',
    capability: 'INJECTION',
    description:
      'Imports or resolves Win32 memory injection APIs used for process hollowing, remote thread injection, and APC injection.',
    pattern:
      /\b(VirtualAllocEx|WriteProcessMemory|CreateRemoteThread|NtUnmapViewOfSection|QueueUserAPC|SetThreadContext|NtWriteVirtualMemory|CreateProcessInternalW|NtAllocateVirtualMemory)\b/,
  },
  {
    id: 'PERSISTENCE-RUN-TASK',
    title: 'System Startup Persistence Mechanism',
    category: 'Silent .NET RAT',
    severity: 'high',
    capability: 'PERSISTENCE',
    description:
      'Installs persistence across Windows reboots via Registry Run keys, Scheduled Tasks, or Startup folder shortcuts.',
    pattern:
      /(Software\\Microsoft\\Windows\\CurrentVersion\\Run(?:Once)?|schtasks(?:\.exe)?\s+\/create|WScript\.Shell[\s\S]{0,100}Startup|Environment\.SpecialFolder\.Startup|SpecialFolder\.CommonStartup)/i,
  },
  {
    id: 'ANTI-ANALYSIS-VM',
    title: 'Anti-VM / Sandbox / Debugger Evasion Checks',
    category: 'Process Injection & Evasion',
    severity: 'medium',
    capability: 'EVASION',
    description:
      'Queries VM artifacts, sandbox usernames, or debugger presence to stay dormant inside security analysis sandboxes.',
    pattern:
      /(SbieDll\.dll|VBoxService|vmtoolsd|CheckRemoteDebuggerPresent|Win32_ComputerSystem[\s\S]{0,80}(?:VMware|VirtualBox|QEMU))/i,
  },

  // --- C2, Webhooks & Exfiltration ---
  {
    id: 'EXFIL-WEBHOOK',
    title: 'Hardcoded Discord / Telegram / Guilded Exfiltration Endpoint',
    category: 'C2 & Exfiltration',
    severity: 'critical',
    capability: 'C2_WEBHOOK',
    description:
      'Embeds a hardcoded Discord webhook, Telegram Bot API endpoint, or Guilded webhook used to silently exfiltrate stolen data.',
    pattern:
      /(https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[A-Za-z0-9_-]{20,}|https?:\/\/api\.telegram\.org\/bot\d+:[A-Za-z0-9_-]{25,}|https?:\/\/media\.guilded\.gg\/webhooks\/[A-Za-z0-9_-]+)/i,
  },
  {
    id: 'DISCORD-TOKEN-REGEX',
    title: 'Discord User Token Extraction Pattern',
    category: 'Token & Credential Stealer',
    severity: 'critical',
    capability: 'CRED_ACCESS',
    description:
      'Contains the regex or API endpoint (`discord.com/api/v9/users/@me`) specifically used to harvest and validate Discord auth tokens.',
    pattern:
      /(mfa\.\\?\[\\?w-\\?\]\{84\}|\[\\?w-\\?\]\{24\}\.\\?\[\\?w-\\?\]\{6\}\.\\?\[\\?w-\\?\]\{27,38\}|discord(?:app)?\.com\/api\/v\d+\/users\/@me|dQw4w9WgXcQ:|mfa\.[A-Za-z0-9_-]{84})/i,
  },

  // --- Token, Browser & Wallet Stealers ---
  {
    id: 'MC-SESSION-STEALER',
    title: 'Minecraft / Launcher Session Token Access',
    category: 'Token & Credential Stealer',
    severity: 'high',
    capability: 'CRED_ACCESS',
    description:
      'Reads Minecraft session/access tokens or third-party launcher credential files (Feather, Lunar, Essential, MultiMC, Prism).',
    pattern:
      /(getSession\(|getAccessToken\(|func_111286_b|func_148254_d|field_71432_P|launcher_accounts\.json|launcher_profiles\.json|Feather\\accounts|lunarclient\\settings|\.minecraft\\essential|PrismLauncher\\accounts\.json|MultiMC\\accounts\.json)/i,
    requiresCorroboration: true,
  },
  {
    id: 'BROWSER-CRED-THEFT',
    title: 'Browser Password, Cookie & DPAPI Key Harvesting',
    category: 'Token & Credential Stealer',
    severity: 'critical',
    capability: 'CRED_ACCESS',
    description:
      'Targets Chromium/Gecko SQLite credential databases, DPAPI encrypted_key in Local State, or CryptUnprotectData decryption.',
    pattern:
      /(User Data\\(?:Default|Profile \d+)\\(?:Login Data|Web Data|Cookies)|Local State[\s\S]{0,120}encrypted_key|os_crypt|CryptUnprotectData|Crypt32Util|Local Storage\\leveldb|discordcanary\\Local Storage|discordptb\\Local Storage)/i,
  },
  {
    id: 'CRYPTO-WALLET-THEFT',
    title: 'Cryptocurrency Wallet & Seed Storage Targeting',
    category: 'Token & Credential Stealer',
    severity: 'high',
    capability: 'CRED_ACCESS',
    description:
      'References desktop crypto wallets or Chromium wallet extension IDs (MetaMask, Exodus, Electrum, Phantom, Atomic).',
    pattern:
      /(Exodus\\exodus\.wallet|Electrum\\wallets|Atomic\\Local Storage|nkbihfbeogaeaoehlefnkodbefgpgknn|bfnaelmomeimhlpmgjnjophhpkkoljpa|ejbalbakoplchlghecdalmeeeajnimhm|TronLink|Coinomi)/i,
  },
  {
    id: 'RECON-IP-LOOKUP',
    title: 'Silent External IP / Geo Fingerprinting',
    category: 'C2 & Exfiltration',
    severity: 'low',
    capability: 'NETWORK_EXFIL',
    description:
      'Queries external IP echo services (ipify, checkip, ip-api) often paired with token stealers to fingerprint victims.',
    pattern: /(api\.ipify\.org|checkip\.amazonaws\.com|icanhazip\.com|ip-api\.com\/json|ipinfo\.io\/json)/i,
    requiresCorroboration: true,
  },

  // --- Remote Execution & Dropper ---
  {
    id: 'JAVA-EXEC-CMD',
    title: 'Java OS Shell / Command Execution',
    category: 'Remote Execution',
    severity: 'high',
    capability: 'HIDDEN_EXEC',
    description:
      'Spawns external system processes (`cmd`, `powershell`, `bash`) or invokes `Runtime.exec` / `ProcessBuilder`.',
    pattern: /(Runtime\.getRuntime\(\)\.exec|java\/lang\/Runtime\.exec|java\.lang\.Runtime\.exec|java\/lang\/ProcessBuilder|java\.lang\.ProcessBuilder|new ProcessBuilder\()/,
    requiresCorroboration: true,
  },
  {
    id: 'JAVA-DYNAMIC-CLASSLOAD',
    title: 'Dynamic Bytecode / URLClassLoader Injection',
    category: 'Remote Execution',
    severity: 'high',
    capability: 'INJECTION',
    description:
      'Loads classes dynamically from raw byte arrays or remote JAR URLs via `defineClass`, `URLClassLoader`, or Nashorn/ScriptEngine.',
    pattern: /(java\/net\/URLClassLoader|java\.net\.URLClassLoader|defineClass\(|javax\/script\/ScriptEngineManager|javax\.script\.ScriptEngineManager|Unsafe\.defineAnonymousClass)/,
  },
  {
    id: 'JAVA-MODS-REPLICATION',
    title: 'Minecraft Mods Directory Self-Replication / Dropper',
    category: 'Remote Execution',
    severity: 'critical',
    capability: 'PERSISTENCE',
    description:
      'Reads or writes `.jar` payloads directly into `.minecraft/mods` or OS AppData/Startup folders.',
    pattern: /(\.minecraft[\\/]+mods[\s\S]{0,120}(?:\.jar|Files\.copy|FileOutputStream)|AppData[\\/]+Roaming[\\/]+Microsoft[\\/]+Windows[\\/]+Start Menu)/i,
  },
  {
    id: 'SCRIPT-DOWNLOAD-EXEC',
    title: 'Staged Download-and-Execute Dropper',
    category: 'Remote Execution',
    severity: 'critical',
    capability: 'HIDDEN_EXEC',
    description:
      'Downloads a remote script or executable and executes it directly in memory or via LOLBins (`certutil`, `mshta`, `bitsadmin`, `IEX`).',
    pattern:
      /(Invoke-Expression|IEX\s*\(|Net\.WebClient|DownloadString\s*\(|DownloadData\s*\(|DownloadFile\s*\(|certutil(?:\.exe)?\s+-urlcache|bitsadmin(?:\.exe)?\s+\/transfer|mshta(?:\.exe)?\s+https?:|regsvr32(?:\.exe)?\s+\/s\s+\/n\s+\/u|URLDownloadToFile[AW]?|curl\s+[^|\n]{5,}\|\s*(?:sh|bash|python))/i,
  },
  {
    id: 'HTML-SMUGGLING',
    title: 'HTML / SVG Payload Smuggling Dropper',
    category: 'Remote Execution',
    severity: 'high',
    capability: 'HIDDEN_EXEC',
    description:
      'Constructs an executable Blob from Base64 inside HTML/SVG and forces automatic browser download.',
    pattern: /(atob\([\s\S]{0,160}new\s+Blob[\s\S]{0,160}(?:msSaveOrOpenBlob|\.download\s*=))/i,
  },
  {
    id: 'DOTNET-SOCKET-C2',
    title: 'Raw Socket / TcpClient Remote Control Channel',
    category: 'C2 & Exfiltration',
    severity: 'medium',
    capability: 'NETWORK_EXFIL',
    description:
      'Uses raw TCP/SSL client sockets paired with stream deserialization or dynamic command dispatch.',
    pattern: /(System\.Net\.Sockets\.TcpClient|System\.Net\.Security\.SslStream|NetworkStream[\s\S]{0,140}(?:BinaryReader|GZipStream|MemoryStream))/,
    requiresCorroboration: true,
  },

  // --- Keylogger, Screen Spy & Clipboard ---
  {
    id: 'KEYLOGGER-HOOK',
    title: 'Global Keyboard Input Hook (Keylogger)',
    category: 'Keylogger & Spyware',
    severity: 'critical',
    capability: 'SURVEILLANCE',
    description:
      'Installs global OS keyboard hooks (`SetWindowsHookEx`, `GetAsyncKeyState`, `jnativehook`, `pynput`) to intercept keystrokes.',
    pattern:
      /(SetWindowsHookEx(?:A|W)?|GetAsyncKeyState|org\/jnativehook\/GlobalScreen|com\/github\/kwhat\/jnativehook|pynput\.keyboard)/i,
  },
  {
    id: 'CLIPBOARD-HIJACKER',
    title: 'Clipboard Crypto / Password Hijacking',
    category: 'Keylogger & Spyware',
    severity: 'high',
    capability: 'SURVEILLANCE',
    description:
      'Monitors or swaps Windows clipboard contents silently (`AddClipboardFormatListener`, `SetClipboardViewer`)—typical in crypto clippers and RATs.',
    pattern: /(AddClipboardFormatListener|SetClipboardViewer|GetClipboardData[\s\S]{0,100}SetClipboardData)/,
  },
  {
    id: 'SCREEN-CAPTURE-SPY',
    title: 'Silent Screen / Webcam Capture API',
    category: 'Keylogger & Spyware',
    severity: 'medium',
    capability: 'SURVEILLANCE',
    description:
      'Captures screen buffers or webcam frames programmatically (legitimate in screenshot utilities, malicious when paired with C2/webhooks).',
    pattern: /(Robot\.createScreenCapture|java\/awt\/Robot|java\.awt\.Robot|CopyFromScreen|capCreateCaptureWindow|ImageGrab\.grab)/,
    requiresCorroboration: true,
  },

  // --- Ransomware & Destruction ---
  {
    id: 'RANSOMWARE-SHADOW',
    title: 'Shadow Copy Deletion & Boot Recovery Sabotage',
    category: 'Ransomware & Destruction',
    severity: 'critical',
    capability: 'RANSOMWARE',
    description:
      'Deletes Windows Volume Shadow Copies or disables startup recovery—high-confidence ransomware indicator.',
    pattern:
      /(vssadmin(?:\.exe)?\s+delete\s+shadows|wbadmin\s+delete\s+catalog|bcdedit\s+\/set\s+.*recoveryenabled\s+no|wmic\s+shadowcopy\s+delete|cipher\s+\/w:)/i,
  },

  // --- Android RAT / Spyware ---
  {
    id: 'ANDROID-DYNAMIC-DEX',
    title: 'Android Dynamic DEX / Root Shell Loader',
    category: 'Android RAT / Spyware',
    severity: 'high',
    capability: 'ANDROID_ABUSE',
    description:
      'Loads secondary DEX payloads dynamically (`DexClassLoader`, `InMemoryDexClassLoader`) or executes root `su` commands.',
    pattern: /(dalvik\/system\/DexClassLoader|dalvik\/system\/InMemoryDexClassLoader|DexClassLoader|InMemoryDexClassLoader|\/system\/(?:x)?bin\/su)/,
  },
  {
    id: 'ANDROID-SPYWARE-API',
    title: 'Android SMS / Accessibility / Overlay Spyware APIs',
    category: 'Android RAT / Spyware',
    severity: 'high',
    capability: 'ANDROID_ABUSE',
    description:
      'Accesses silent SMS sending/interception, AccessibilityService keylogging/auto-clicking, or overlay screen hijacking.',
    pattern:
      /(android\/telephony\/SmsManager|sendTextMessage|AccessibilityService|BIND_ACCESSIBILITY_SERVICE|onAccessibilityEvent|performGlobalAction|DeviceAdminReceiver)/,
    requiresCorroboration: true,
  },

  // --- Obfuscation & Crypter ---
  {
    id: 'OBFUSCATION-EVAL',
    title: 'Encoded / Encrypted Dynamic Payload Wrapper',
    category: 'Obfuscation & Crypter',
    severity: 'high',
    capability: 'OBFUSCATION',
    description:
      'Decodes large embedded Base64/compressed blocks directly into `eval`, `exec`, `IEX`, or `PowerShell -EncodedCommand`.',
    pattern:
      /(eval\s*\(\s*atob\(|exec\s*\(\s*(?:zlib\.decompress|base64\.b64decode)|FromBase64String\s*\(['"][A-Za-z0-9+/=]{60,}|powershell(?:\.exe)?[^\n]{0,80}-(?:e|en|enc|encodedcommand)\s+[A-Za-z0-9+/=]{24,})/i,
  },
];

export interface SuspiciousLineMatch {
  ruleId: string;
  title: string;
  severity: ThreatSeverity;
}

const LINE_SUSPICIOUS_URL_REGEX =
  /https?:\/\/(?:pastebin\.com|hastebin|ngrok|trycloudflare|iplogger|grabify|duckdns|no-ip|transfer\.sh|anonfiles|paste\.ee|\d{1,3}(?:\.\d{1,3}){3})/i;

export function matchSuspiciousLine(line: string): SuspiciousLineMatch | null {
  if (!line || line.trim().length < 4) return null;
  let bestMatch: SuspiciousLineMatch | null = null;
  const severityRank: Record<ThreatSeverity, number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
  };

  for (const rule of SIGNATURE_RULES) {
    if (rule.pattern.test(line)) {
      if (!bestMatch || severityRank[rule.severity] > severityRank[bestMatch.severity]) {
        bestMatch = {
          ruleId: rule.id,
          title: rule.title,
          severity: rule.severity,
        };
      }
      if (rule.severity === 'critical') return bestMatch;
    }
  }

  if (!bestMatch && LINE_SUSPICIOUS_URL_REGEX.test(line)) {
    return {
      ruleId: 'SUSPICIOUS-IOC',
      title: 'Suspicious Network Endpoint / Raw IP URL',
      severity: 'medium',
    };
  }

  return bestMatch;
}

const DANGEROUS_ANDROID_PERMISSIONS = [
  'android.permission.READ_SMS',
  'android.permission.RECEIVE_SMS',
  'android.permission.SEND_SMS',
  'android.permission.READ_CALL_LOG',
  'android.permission.PROCESS_OUTGOING_CALLS',
  'android.permission.RECORD_AUDIO',
  'android.permission.CAMERA',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.BIND_ACCESSIBILITY_SERVICE',
  'android.permission.BIND_DEVICE_ADMIN',
  'android.permission.READ_CONTACTS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
];

const BENIGN_URL_HOSTS = new Set([
  'schemas.android.com',
  'www.w3.org',
  'w3.org',
  'xml.org',
  'purl.org',
  'json-schema.org',
  'maven.fabricmc.net',
  'maven.minecraftforge.net',
  'files.minecraftforge.net',
  'api.modrinth.com',
  'modrinth.com',
  'curseforge.com',
  'www.curseforge.com',
  'github.com',
  'raw.githubusercontent.com',
  'api.github.com',
  'docs.oracle.com',
  'java.sun.com',
  'www.apache.org',
  'apache.org',
  'opensource.org',
  'spdx.org',
  'minecraft.net',
  'www.minecraft.net',
  'launchermeta.mojang.com',
  'sessionserver.mojang.com',
  'textures.minecraft.net',
  'papermc.io',
  'schemas.microsoft.com',
  'learn.microsoft.com',
  'dotnet.microsoft.com',
  'developer.android.com',
  'play.google.com',
  'googleapis.com',
  'firebase.google.com',
  'jquery.com',
  'reactjs.org',
]);

async function lookupKnownCleanHash(sha256: string): Promise<KnownCleanMatch> {
  try {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 2200);
    const res = await fetch(`https://hashlookup.circl.lu/lookup/sha256/${sha256}`, {
      signal: controller.signal,
    });
    globalThis.clearTimeout(timer);
    if (!res.ok) return { matched: false };
    const data = (await res.json()) as { FileName?: string; ProductCode?: { ProductName?: string }; source?: string };
    if (data && (data.FileName || data.ProductCode?.ProductName)) {
      return {
        matched: true,
        source: data.source || 'CIRCL / NIST NSRL',
        productName: data.ProductCode?.ProductName || data.FileName,
      };
    }
    return { matched: false };
  } catch {
    return { matched: false };
  }
}

function calculateEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const step = bytes.length > 2_000_000 ? Math.floor(bytes.length / 2_000_000) : 1;
  const counts = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < bytes.length; i += step) {
    counts[bytes[i]]++;
    total++;
  }
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / total;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(2));
}

function extractBinaryStrings(bytes: Uint8Array, minLen = 5, maxChars = 650_000): string {
  const chunks: string[] = [];
  let charCount = 0;

  let current = '';
  for (let i = 0; i < bytes.length && charCount < maxChars; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9) {
      current += String.fromCharCode(b);
    } else {
      if (current.length >= minLen) {
        chunks.push(current);
        charCount += current.length + 1;
      }
      current = '';
    }
  }
  if (current.length >= minLen) chunks.push(current);

  let utf16 = '';
  for (let i = 0; i + 1 < bytes.length && charCount < maxChars; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    if (hi === 0 && lo >= 32 && lo <= 126) {
      utf16 += String.fromCharCode(lo);
    } else {
      if (utf16.length >= minLen) {
        chunks.push(utf16);
        charCount += utf16.length + 1;
      }
      utf16 = '';
    }
  }
  if (utf16.length >= minLen) chunks.push(utf16);

  return chunks.join('\n');
}

interface PESection {
  name: string;
  virtualAddress: number;
  virtualSize: number;
  rawSize: number;
  rawOffset: number;
  entropy: number;
}

function rvaToFileOffset(rva: number, sections: PESection[]): number {
  for (const s of sections) {
    const span = Math.max(s.virtualSize, s.rawSize);
    if (rva >= s.virtualAddress && rva < s.virtualAddress + span) {
      const off = s.rawOffset + (rva - s.virtualAddress);
      return off >= 0 ? off : -1;
    }
  }
  return -1;
}

function readCString(bytes: Uint8Array, offset: number, maxLen = 180): string {
  if (offset < 0 || offset >= bytes.length) return '';
  let out = '';
  for (let i = 0; i < maxLen && offset + i < bytes.length; i++) {
    const c = bytes[offset + i];
    if (c === 0) break;
    if (c >= 32 && c <= 126) out += String.fromCharCode(c);
    else return '';
  }
  return out;
}

function extractDotNetMetadataStrings(bytes: Uint8Array, bsjbOffset: number): string[] {
  const results: string[] = [];
  if (bsjbOffset < 0 || bsjbOffset + 20 >= bytes.length) return results;
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const verLen = view.getUint32(bsjbOffset + 12, true);
    const flagsPos = bsjbOffset + 16 + verLen;
    if (flagsPos + 4 > bytes.length) return results;
    const streamsCount = view.getUint16(flagsPos + 2, true);
    let pos = flagsPos + 4;

    const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });
    const decoderUtf16 = new TextDecoder('utf-16le', { fatal: false });

    for (let s = 0; s < streamsCount && s < 16 && pos + 8 < bytes.length; s++) {
      const streamRelOff = view.getUint32(pos, true);
      const streamSize = view.getUint32(pos + 4, true);
      pos += 8;

      let name = '';
      for (let k = 0; k < 32 && pos < bytes.length; k++) {
        const ch = bytes[pos++];
        if (ch === 0) break;
        name += String.fromCharCode(ch);
      }
      while ((pos - bsjbOffset) % 4 !== 0 && pos < bytes.length) pos++;

      const absStart = bsjbOffset + streamRelOff;
      const absEnd = Math.min(bytes.length, absStart + streamSize);
      if (absStart <= 0 || absEnd <= absStart) continue;

      if (name === '#Strings') {
        const chunk = bytes.subarray(absStart, absEnd);
        let curStart = 1;
        for (let i = 1; i < chunk.length && results.length < 6000; i++) {
          if (chunk[i] === 0) {
            if (i - curStart >= 3) {
              const str = decoderUtf8.decode(chunk.subarray(curStart, i)).trim();
              if (str.length >= 3 && !/^[\s\x00-\x1f]+$/.test(str)) {
                results.push(str);
              }
            }
            curStart = i + 1;
          }
        }
      } else if (name === '#US') {
        let uPos = absStart + 1;
        while (uPos < absEnd && results.length < 6000) {
          const b0 = bytes[uPos++];
          let byteLen = 0;
          if ((b0 & 0x80) === 0) {
            byteLen = b0;
          } else if ((b0 & 0xc0) === 0x80 && uPos < absEnd) {
            byteLen = ((b0 & 0x3f) << 8) | bytes[uPos++];
          } else if ((b0 & 0xe0) === 0xc0 && uPos + 2 < absEnd) {
            byteLen =
              ((b0 & 0x1f) << 24) |
              (bytes[uPos++] << 16) |
              (bytes[uPos++] << 8) |
              bytes[uPos++];
          } else {
            break;
          }
          if (byteLen <= 1 || uPos + byteLen > absEnd) {
            uPos += Math.max(0, byteLen);
            continue;
          }
          const strBytes = bytes.subarray(uPos, uPos + byteLen - 1);
          const decoded = decoderUtf16.decode(strBytes).trim();
          if (decoded.length >= 3) results.push(decoded);
          uPos += byteLen;
        }
      }
    }
  } catch {
    // Graceful fallback if metadata is obfuscated/tampered
  }
  return results;
}

function concatUint8Chunks(chunks: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const c of chunks) len += c.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function tryInflateMember(slice: Uint8Array, kind: 'gzip' | 'zlib'): Uint8Array | null {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const maxOut = 4_000_000;

  try {
    const stream =
      kind === 'gzip'
        ? new Gunzip((chunk) => {
            if (total >= maxOut) return;
            const take = total + chunk.length > maxOut ? chunk.subarray(0, maxOut - total) : chunk;
            chunks.push(take);
            total += take.length;
          })
        : new Unzlib((chunk) => {
            if (total >= maxOut) return;
            const take = total + chunk.length > maxOut ? chunk.subarray(0, maxOut - total) : chunk;
            chunks.push(take);
            total += take.length;
          });
    stream.push(slice, false);
  } catch {
    // Expected when trailing non-compressed PE bytes follow the finished stream
  }

  if (total > 64) {
    return concatUint8Chunks(chunks);
  }
  return null;
}

/**
 * Scans PE binary for embedded gzip/zlib compressed streams (Costura.Fody / packed stubs)
 * and inflates readable strings/assemblies from them.
 */
function carveCompressedPayloads(bytes: Uint8Array): string[] {
  const results: string[] = [];
  const maxScan = Math.min(bytes.length - 16, 8_000_000);
  for (let i = 0; i < maxScan && results.length < 10; i++) {
    let inflated: Uint8Array | null = null;
    // Gzip magic: 1F 8B 08 with valid FLG (reserved bits 5..7 must be 0)
    if (
      bytes[i] === 0x1f &&
      bytes[i + 1] === 0x8b &&
      bytes[i + 2] === 0x08 &&
      (bytes[i + 3] & 0xe0) === 0
    ) {
      const end = Math.min(bytes.length, i + 2_000_000);
      inflated = tryInflateMember(bytes.subarray(i, end), 'gzip');
    } else if (
      bytes[i] === 0x78 &&
      (bytes[i + 1] === 0x9c || bytes[i + 1] === 0xda) &&
      (bytes[i + 2] & 0x06) !== 0x06
    ) {
      const end = Math.min(bytes.length, i + 1_500_000);
      inflated = tryInflateMember(bytes.subarray(i, end), 'zlib');
    }

    if (inflated) {
      const text = extractBinaryStrings(inflated, 4, 150_000);
      const embeddedPe =
        inflated.length >= 64 && inflated[0] === 0x4d && inflated[1] === 0x5a
          ? inspectPEHeader(inflated)
          : null;
      const extra = embeddedPe
        ? [...embeddedPe.dotNetStrings, ...embeddedPe.importedApis].join('\n')
        : '';
      const combined = [extra, text].filter(Boolean).join('\n');
      if (combined.length > 30) {
        results.push(combined);
        i += 32; // Skip past header
      }
    }
  }
  return results;
}

function inspectPEHeader(bytes: Uint8Array): {
  isPE: boolean;
  isDotNet: boolean;
  hasAuthenticodeSignature: boolean;
  is64: boolean;
  imageBase: bigint;
  entryRva: number;
  arch: string;
  sections: string[];
  parsedSections: DotNetPESection[];
  highEntropySections: string[];
  packers: string[];
  imports: string[];
  importedApis: string[];
  iatMap: Map<number, string>;
  dotNetStrings: string[];
  dotNetClasses: DotNetClassFile[];
  assemblyName?: string;
} {
  if (bytes.length < 64 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
    return {
      isPE: false,
      isDotNet: false,
      hasAuthenticodeSignature: false,
      is64: false,
      imageBase: 0n,
      entryRva: 0,
      arch: '',
      sections: [],
      parsedSections: [],
      highEntropySections: [],
      packers: [],
      imports: [],
      importedApis: [],
      iatMap: new Map(),
      dotNetStrings: [],
      dotNetClasses: [],
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const peOffset = view.getUint32(0x3c, true);
  if (peOffset <= 0 || peOffset + 24 >= bytes.length) {
    return {
      isPE: true,
      isDotNet: false,
      hasAuthenticodeSignature: false,
      is64: false,
      imageBase: 0n,
      entryRva: 0,
      arch: 'Malformed PE',
      sections: [],
      parsedSections: [],
      highEntropySections: [],
      packers: ['Malformed PE Header'],
      imports: [],
      importedApis: [],
      iatMap: new Map(),
      dotNetStrings: [],
      dotNetClasses: [],
    };
  }

  if (
    bytes[peOffset] !== 0x50 ||
    bytes[peOffset + 1] !== 0x45 ||
    bytes[peOffset + 2] !== 0x00 ||
    bytes[peOffset + 3] !== 0x00
  ) {
    return {
      isPE: false,
      isDotNet: false,
      hasAuthenticodeSignature: false,
      is64: false,
      imageBase: 0n,
      entryRva: 0,
      arch: '',
      sections: [],
      parsedSections: [],
      highEntropySections: [],
      packers: [],
      imports: [],
      importedApis: [],
      iatMap: new Map(),
      dotNetStrings: [],
      dotNetClasses: [],
    };
  }

  const machine = view.getUint16(peOffset + 4, true);
  const numSections = Math.min(view.getUint16(peOffset + 6, true), 48);
  const optHeaderSize = view.getUint16(peOffset + 20, true);
  const arch =
    machine === 0x8664
      ? 'x64 (AMD64)'
      : machine === 0x014c
        ? 'x86 (32-bit)'
        : machine === 0xaa64
          ? 'ARM64'
          : `PE (0x${machine.toString(16)})`;

  const parsedSections: PESection[] = [];
  const sections: string[] = [];
  const highEntropySections: string[] = [];
  const packers: string[] = [];
  const sectionTableOffset = peOffset + 24 + optHeaderSize;

  for (let i = 0; i < numSections; i++) {
    const off = sectionTableOffset + i * 40;
    if (off + 40 > bytes.length) break;
    let name = '';
    for (let j = 0; j < 8; j++) {
      const ch = bytes[off + j];
      if (ch === 0) break;
      if (ch >= 32 && ch <= 126) name += String.fromCharCode(ch);
    }
    const virtualSize = view.getUint32(off + 8, true);
    const virtualAddress = view.getUint32(off + 12, true);
    const rawSize = view.getUint32(off + 16, true);
    const rawOffset = view.getUint32(off + 20, true);
    let secEntropy = 0;
    if (rawSize > 256 && rawOffset > 0 && rawOffset + rawSize <= bytes.length) {
      secEntropy = calculateEntropy(bytes.subarray(rawOffset, rawOffset + rawSize));
      if (secEntropy >= 7.35 && name !== '.rsrc') {
        highEntropySections.push(`${name || 'unnamed'} (${secEntropy})`);
      }
    }

    parsedSections.push({
      name,
      virtualAddress,
      virtualSize,
      rawSize,
      rawOffset,
      entropy: secEntropy,
    });

    if (name) {
      sections.push(name);
      if (/^UPX/i.test(name)) packers.push('UPX Packer');
      if (/^\.vmp/i.test(name)) packers.push('VMProtect');
      if (/themida|winlice/i.test(name)) packers.push('Themida / WinLicense');
      if (/enigma/i.test(name)) packers.push('Enigma Protector');
      if (/confuser/i.test(name)) packers.push('ConfuserEx (.NET)');
      if (/^\.MPRESS/i.test(name)) packers.push('MPRESS Packer');
      if (/^\.aspack/i.test(name)) packers.push('ASPack Packer');
    }
  }

  const imports: string[] = [];
  const importedApis: string[] = [];
  const iatMap = new Map<number, string>();
  const optStart = peOffset + 24;
  let isDotNet = false;
  let is64 = false;
  let imageBase = 0x400000n;
  let entryRva = 0;
  let hasAuthenticodeSignature = false;
  let exactBsjbOffset = -1;

  if (optStart + 128 <= bytes.length) {
    const magic = view.getUint16(optStart, true);
    is64 = magic === 0x020b;
    entryRva = view.getUint32(optStart + 16, true);
    imageBase = is64
      ? view.getBigUint64(optStart + 24, true)
      : BigInt(view.getUint32(optStart + 28, true));

    const importDirOff = is64 ? optStart + 120 : optStart + 104;
    const securityDirOff = is64 ? optStart + 144 : optStart + 128;
    const clrDirOff = is64 ? optStart + 224 : optStart + 208;

    // Security Certificate Directory (Authenticode)
    if (securityDirOff + 8 <= bytes.length && optHeaderSize >= (is64 ? 152 : 136)) {
      const certOffset = view.getUint32(securityDirOff, true);
      const certSize = view.getUint32(securityDirOff + 4, true);
      if (certOffset > 0 && certSize > 8 && certOffset + certSize <= bytes.length) {
        hasAuthenticodeSignature = true;
      }
    }

    // Parse Import Directory (DLLs + exact Win32 API symbols from ILT/IAT)
    if (importDirOff + 8 <= bytes.length) {
      const impRva = view.getUint32(importDirOff, true);
      if (impRva > 0) {
        let impFileOff = rvaToFileOffset(impRva, parsedSections);
        for (let idx = 0; idx < 64 && impFileOff > 0 && impFileOff + 20 <= bytes.length; idx++) {
          const origFirstThunk = view.getUint32(impFileOff, true);
          const nameRva = view.getUint32(impFileOff + 12, true);
          const firstThunk = view.getUint32(impFileOff + 16, true);
          if (nameRva === 0 && firstThunk === 0) break;

          const dllOff = rvaToFileOffset(nameRva, parsedSections);
          const dllName = readCString(bytes, dllOff, 100);
          if (dllName) imports.push(dllName);

          const thunkRva = origFirstThunk || firstThunk;
          if (thunkRva > 0) {
            let thunkOff = rvaToFileOffset(thunkRva, parsedSections);
            const step = is64 ? 8 : 4;
            for (let t = 0; t < 250 && thunkOff > 0 && thunkOff + step <= bytes.length; t++) {
              if (is64) {
                const lo = view.getUint32(thunkOff, true);
                const hi = view.getUint32(thunkOff + 4, true);
                if (lo === 0 && hi === 0) break;
                if ((hi & 0x80000000) === 0 && lo > 0) {
                  const hintOff = rvaToFileOffset(lo, parsedSections);
                  const apiName = readCString(bytes, hintOff + 2, 120);
                  if (apiName) {
                    if (importedApis.length < 500) importedApis.push(apiName);
                    if (firstThunk > 0) iatMap.set(firstThunk + t * step, `${dllName || 'dll'}!${apiName}`);
                  }
                }
              } else {
                const val = view.getUint32(thunkOff, true);
                if (val === 0) break;
                if ((val & 0x80000000) === 0 && val > 0) {
                  const hintOff = rvaToFileOffset(val, parsedSections);
                  const apiName = readCString(bytes, hintOff + 2, 120);
                  if (apiName) {
                    if (importedApis.length < 500) importedApis.push(apiName);
                    if (firstThunk > 0) iatMap.set(firstThunk + t * step, `${dllName || 'dll'}!${apiName}`);
                  }
                }
              }
              thunkOff += step;
            }
          }

          impFileOff += 20;
        }
      }
    }

    // Parse CLR Header -> Exact BSJB Metadata Root Offset
    if (clrDirOff + 8 <= bytes.length && optHeaderSize >= (is64 ? 232 : 216)) {
      const clrRva = view.getUint32(clrDirOff, true);
      const clrSize = view.getUint32(clrDirOff + 4, true);
      if (clrRva > 0 && clrSize > 0) {
        isDotNet = true;
        const corOff = rvaToFileOffset(clrRva, parsedSections);
        if (corOff > 0 && corOff + 16 <= bytes.length) {
          const metaRva = view.getUint32(corOff + 8, true);
          const metaFileOff = rvaToFileOffset(metaRva, parsedSections);
          if (
            metaFileOff > 0 &&
            metaFileOff + 4 <= bytes.length &&
            bytes[metaFileOff] === 0x42 &&
            bytes[metaFileOff + 1] === 0x53 &&
            bytes[metaFileOff + 2] === 0x4a &&
            bytes[metaFileOff + 3] === 0x42
          ) {
            exactBsjbOffset = metaFileOff;
          }
        }
      }
    }
  }

  if (imports.some((d) => /^mscoree\.dll$/i.test(d))) {
    isDotNet = true;
  }

  if (exactBsjbOffset < 0) {
    const searchLimit = Math.min(bytes.length - 4, 16_000_000);
    for (let i = 0; i < searchLimit; i++) {
      if (
        bytes[i] === 0x42 &&
        bytes[i + 1] === 0x53 &&
        bytes[i + 2] === 0x4a &&
        bytes[i + 3] === 0x42
      ) {
        isDotNet = true;
        exactBsjbOffset = i;
        break;
      }
    }
  }

  const dotNetDecomp =
    exactBsjbOffset >= 0
      ? decompileDotNetAssembly(bytes, exactBsjbOffset, parsedSections)
      : { classes: [], metadataStrings: [], pinvokeImports: [] };

  const dotNetStrings =
    dotNetDecomp.metadataStrings.length > 0
      ? dotNetDecomp.metadataStrings
      : exactBsjbOffset >= 0
        ? extractDotNetMetadataStrings(bytes, exactBsjbOffset)
        : [];

  for (const pi of dotNetDecomp.pinvokeImports) {
    const apiPart = pi.split('!')[1];
    if (apiPart && importedApis.length < 500) importedApis.push(apiPart);
  }

  const joinedMeta = dotNetStrings.join('\n');
  if (/ConfusedByAttribute/i.test(joinedMeta)) packers.push('ConfuserEx (.NET)');
  if (/SmartAssembly/i.test(joinedMeta)) packers.push('SmartAssembly (.NET)');
  if (/DotfuscatorAttribute/i.test(joinedMeta)) packers.push('Dotfuscator (.NET)');
  if (/CryptoObfuscator/i.test(joinedMeta)) packers.push('CryptoObfuscator (.NET)');
  if (/BabelObfuscator/i.test(joinedMeta)) packers.push('Babel Obfuscator (.NET)');
  if (/costura\.[a-z0-9._-]+\.dll\.compressed/i.test(joinedMeta)) {
    packers.push('Costura.Fody Embedded Assemblies');
  }

  return {
    isPE: true,
    isDotNet,
    hasAuthenticodeSignature,
    is64,
    imageBase,
    entryRva,
    arch,
    sections,
    parsedSections,
    highEntropySections,
    packers: Array.from(new Set(packers)),
    imports: Array.from(new Set(imports)),
    importedApis: Array.from(new Set(importedApis)),
    iatMap,
    dotNetStrings,
    dotNetClasses: dotNetDecomp.classes,
    assemblyName: dotNetDecomp.assemblyName,
  };
}

/**
 * Normalizes obfuscated scripts (Batch `^` carets, PowerShell backticks `` ` ``)
 * and decodes Base64 (UTF-8 / UTF-16LE), hex escapes, and decimal char arrays.
 */
function deobfuscateAndDecodePayloads(text: string): { decodedBlocks: string[]; count: number } {
  const decodedBlocks: string[] = [];
  const seen = new Set<string>();

  // 0. Batch caret & PowerShell backtick normalization (e.g. p^o^w^e^r^s^h^e^l^l or I`E`X)
  const strippedNoise = text.replace(/\^([a-zA-Z0-9:/._-])/g, '$1').replace(/`([a-zA-Z0-9])/g, '$1');
  if (strippedNoise !== text && /(powershell|invoke-expression|webclient|downloadstring|certutil|mshta|discord)/i.test(strippedNoise)) {
    decodedBlocks.push(`[Deobfuscated Caret/Backtick Script]:\n${strippedNoise.slice(0, 8000)}`);
  }

  // 1. Base64 literals (>= 32 chars)
  const b64Regex = /(?:^|[^A-Za-z0-9+/])([A-Za-z0-9+/]{32,16000}={0,2})(?:$|[^A-Za-z0-9+/=])/g;
  let match: RegExpExecArray | null;
  while ((match = b64Regex.exec(text)) !== null && decodedBlocks.length < 24) {
    const candidate = match[1];
    if (candidate.length % 4 !== 0 || seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      const binStr = atob(candidate);
      const raw = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) raw[i] = binStr.charCodeAt(i);

      let nulls = 0;
      for (let i = 1; i < Math.min(raw.length, 40); i += 2) {
        if (raw[i] === 0) nulls++;
      }
      const decoded =
        nulls >= 4
          ? new TextDecoder('utf-16le', { fatal: false }).decode(raw)
          : new TextDecoder('utf-8', { fatal: false }).decode(raw);

      const printable =
        decoded.replace(/[^\x20-\x7E\r\n\t]/g, '').length / Math.max(1, decoded.length);
      if (printable > 0.8 && /[a-zA-Z]{4,}/.test(decoded)) {
        decodedBlocks.push(decoded.slice(0, 8000));
      }
    } catch {
      // ignore invalid base64
    }
  }

  // 2. Hex escapes (\x68\x74\x74\x70...)
  const hexEscapeRegex = /(?:\\x[0-9a-fA-F]{2}){10,}/g;
  while ((match = hexEscapeRegex.exec(text)) !== null && decodedBlocks.length < 28) {
    const rawHex = match[0];
    if (seen.has(rawHex)) continue;
    seen.add(rawHex);
    try {
      const arr = rawHex
        .split('\\x')
        .filter(Boolean)
        .map((h) => parseInt(h, 16));
      const str = String.fromCharCode(...arr);
      if (/^[\x20-\x7E\r\n\t]+$/.test(str)) {
        decodedBlocks.push(str);
      }
    } catch {
      // ignore
    }
  }

  // 3. Decimal char arrays (String.fromCharCode(104,116,...) or [char]104+[char]116...)
  const charCodeRegex = /(?:fromCharCode\s*\(|\[char\]\s*)\s*([\d,\s+\[\]char]{24,800})/gi;
  while ((match = charCodeRegex.exec(text)) !== null && decodedBlocks.length < 32) {
    const nums = match[1].match(/\b\d{2,3}\b/g);
    if (!nums || nums.length < 8) continue;
    const str = nums
      .map((n) => Number(n))
      .filter((n) => (n >= 32 && n <= 126) || n === 10 || n === 13)
      .map((n) => String.fromCharCode(n))
      .join('');
    if (str.length >= 8 && !seen.has(str)) {
      seen.add(str);
      decodedBlocks.push(`[Decoded Char Array]: ${str}`);
    }
  }

  return { decodedBlocks, count: decodedBlocks.length };
}

function isBenignUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    if (BENIGN_URL_HOSTS.has(host)) return true;
    for (const allowed of BENIGN_URL_HOSTS) {
      if (host.endsWith(`.${allowed}`)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function extractIOCs(text: string, filePath: string): ExtractedIOC[] {
  const iocs: ExtractedIOC[] = [];
  const seen = new Set<string>();

  const urlRegex = /https?:\/\/[a-zA-Z0-9._~:/?#[\]@!$&'()*+,;=%-]{6,220}/g;
  const urls = text.match(urlRegex) || [];
  for (const raw of urls) {
    const clean = raw.replace(/[)"'`;,>\\]+$/, '');
    if (seen.has(clean)) continue;
    seen.add(clean);

    const isWebhook =
      /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks|api\.telegram\.org\/bot|guilded\.gg\/webhooks/i.test(
        clean
      );
    const benign = !isWebhook && isBenignUrl(clean);
    let reason: string | undefined;
    let isSus = false;

    if (isWebhook) {
      isSus = true;
      reason = 'Exfiltration webhook / bot API endpoint';
    } else if (!benign) {
      if (/pastebin\.com|hastebin|ngrok|trycloudflare|iplogger|grabify|duckdns|no-ip|transfer\.sh|anonfiles|paste\.ee/i.test(clean)) {
        isSus = true;
        reason = 'Dynamic DNS / paste / tunnel often used for staged payloads or C2';
      } else if (/https?:\/\/\d{1,3}(?:\.\d{1,3}){3}/.test(clean)) {
        isSus = true;
        reason = 'Raw IPv4 HTTP endpoint (no domain / TLS verification)';
      } else if (/\.(exe|dll|bat|ps1|vbs|jar|scr|msi)(\?.*)?$/i.test(clean)) {
        isSus = true;
        reason = 'Direct remote executable download URL';
      }
    }

    iocs.push({
      value: clean,
      type: isWebhook ? 'webhook' : 'url',
      filePath,
      suspicious: isSus,
      reason,
    });
    if (iocs.length >= 60) break;
  }

  const ipRegex = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
  const ips = text.match(ipRegex) || [];
  for (const ip of ips) {
    if (
      ip.startsWith('127.') ||
      ip.startsWith('0.') ||
      ip.startsWith('192.168.') ||
      ip.startsWith('10.') ||
      ip.startsWith('172.16.') ||
      ip.startsWith('255.') ||
      ip === '1.1.1.1' ||
      ip === '8.8.8.8' ||
      ip === '8.8.4.4'
    ) {
      continue;
    }
    const octets = ip.split('.').map(Number);
    if (octets[0] <= 12 && octets[1] <= 30 && octets[2] <= 30 && octets[3] <= 20) continue;

    if (seen.has(ip)) continue;
    seen.add(ip);
    iocs.push({
      value: ip,
      type: 'ip',
      filePath,
      suspicious: true,
      reason: 'Hardcoded external IPv4 address',
    });
    if (iocs.length >= 80) break;
  }

  return iocs;
}

function scanTextAgainstRules(
  text: string,
  filePath: string,
  findings: ScanFinding[],
  seenKeys: Set<string>,
  fileKind: 'any' | 'dotnet' | 'java' | 'android' | 'script' = 'any'
): number {
  let added = 0;
  for (const rule of SIGNATURE_RULES) {
    if (rule.fileScope && rule.fileScope !== 'any' && rule.fileScope !== fileKind) continue;
    const match = rule.pattern.exec(text);
    if (!match) continue;
    const dedupeKey = `${rule.id}::${filePath}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const start = Math.max(0, match.index - 45);
    const end = Math.min(text.length, match.index + match[0].length + 65);
    const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim().slice(0, 200);

    findings.push({
      id: `${rule.id}-${findings.length + 1}`,
      ruleId: rule.id,
      title: rule.title,
      category: rule.category,
      severity: rule.severity,
      capability: rule.capability,
      filePath,
      description: rule.description,
      evidence: snippet || match[0],
    });
    added++;
  }
  return added;
}

function isTextFile(path: string): boolean {
  return /\.(txt|json|yml|yaml|toml|xml|properties|ps1|bat|cmd|vbs|js|ts|py|sh|cs|java|kt|cfg|ini|md|html|svg|reg|hta|wsf)$/i.test(
    path
  );
}

function isVendorLibraryPath(path: string): boolean {
  return /^(org\/apache|org\/slf4j|com\/google|io\/netty|it\/unimi|org\/objectweb|org\/lwjgl|net\/fabricmc\/fabric-api|META-INF\/versions|kotlin\/|androidx\/)/i.test(
    path
  );
}

function extractPermissionsAndHarm(params: {
  allAndroidPermissions: string[];
  peImports: string[];
  peImportedApis: string[];
  capabilityCorpus: string;
  iocs: ExtractedIOC[];
  isJavaArchive: boolean;
  isDotNet: boolean;
  isPE: boolean;
  isAndroidApk: boolean;
}): PermissionImpact[] {
  const {
    allAndroidPermissions,
    peImports,
    peImportedApis,
    capabilityCorpus,
    iocs,
    isJavaArchive,
    isDotNet,
    isPE,
    isAndroidApk,
  } = params;

  const impacts: PermissionImpact[] = [];
  const apiCorpus = [...peImports, ...peImportedApis].join('\n');
  const fullCorpus = `${apiCorpus}\n${capabilityCorpus}`;

  const addImpact = (item: PermissionImpact) => {
    if (item.evidence.length === 0) return;
    impacts.push({
      ...item,
      evidence: Array.from(new Set(item.evidence)).slice(0, 6),
    });
  };

  // --- 1. Android Manifest Permissions ---
  if (allAndroidPermissions.length > 0 || isAndroidApk) {
    const hasAny = (list: string[]) =>
      allAndroidPermissions.filter((p) => list.some((target) => p.endsWith(`.${target}`) || p === target));

    const acc = hasAny(['BIND_ACCESSIBILITY_SERVICE']);
    if (acc.length > 0 || /AccessibilityService|onAccessibilityEvent|performGlobalAction/i.test(capabilityCorpus)) {
      addImpact({
        id: 'perm-android-accessibility',
        permission: 'Android Accessibility Service (Full Screen & Tap Control)',
        scope: 'Android',
        riskLevel: 'critical',
        whatItCanHarm:
          'Can read everything shown on your screen including passwords and 2FA codes, simulate taps to auto-approve permissions, and block you from uninstalling it.',
        benignUse: 'Screen readers, accessibility helpers, and UI automation utilities.',
        evidence: acc.length > 0 ? acc : ['AccessibilityService'],
      });
    }

    const devAdmin = hasAny(['BIND_DEVICE_ADMIN']);
    if (devAdmin.length > 0 || /DeviceAdminReceiver/i.test(capabilityCorpus)) {
      addImpact({
        id: 'perm-android-admin',
        permission: 'Device Administrator Privilege',
        scope: 'Android',
        riskLevel: 'critical',
        whatItCanHarm:
          'Prevents normal uninstallation and can remotely lock your screen, change lock PINs, or trigger a factory wipe.',
        benignUse: 'Enterprise MDM management and anti-theft phone finder apps.',
        evidence: devAdmin.length > 0 ? devAdmin : ['DeviceAdminReceiver'],
      });
    }

    const sms = hasAny(['READ_SMS', 'RECEIVE_SMS', 'SEND_SMS', 'RECEIVE_MMS', 'READ_PHONE_NUMBERS']);
    if (sms.length > 0) {
      addImpact({
        id: 'perm-android-sms',
        permission: 'Read, Intercept & Send SMS Messages',
        scope: 'Android',
        riskLevel: 'critical',
        whatItCanHarm:
          'Can intercept bank/account 2FA verification codes, read private texts, or silently send premium/phishing SMS messages at your expense.',
        benignUse: 'Default SMS messengers and carrier verification apps.',
        evidence: sms,
      });
    }

    const overlay = hasAny(['SYSTEM_ALERT_WINDOW']);
    if (overlay.length > 0) {
      addImpact({
        id: 'perm-android-overlay',
        permission: 'Draw Over Other Apps (Screen Overlay)',
        scope: 'Android',
        riskLevel: 'high',
        whatItCanHarm:
          'Can place invisible tap-jacking layers or fake login windows on top of banking, crypto, or payment apps to steal credentials.',
        benignUse: 'Floating chat bubbles, screen dimmers, and FPS/game overlays.',
        evidence: overlay,
      });
    }

    const pkgInstall = hasAny(['REQUEST_INSTALL_PACKAGES', 'INSTALL_PACKAGES']);
    if (pkgInstall.length > 0) {
      addImpact({
        id: 'perm-android-install',
        permission: 'Install Additional APK Packages',
        scope: 'Android',
        riskLevel: 'high',
        whatItCanHarm:
          'Can download and prompt installation of secondary payloads or trojan APKs outside Google Play Protect.',
        benignUse: 'Alternative app stores and software updaters.',
        evidence: pkgInstall,
      });
    }

    const av = hasAny(['RECORD_AUDIO', 'CAMERA']);
    if (av.length > 0) {
      addImpact({
        id: 'perm-android-camera-mic',
        permission: 'Camera & Microphone Recording',
        scope: 'Android',
        riskLevel: 'high',
        whatItCanHarm:
          'Can silently capture photos, video, or record ambient audio and phone conversations without visible indicators on older Android versions.',
        benignUse: 'Voice recorders, cameras, and video calling apps.',
        evidence: av,
      });
    }

    const callContacts = hasAny([
      'READ_CALL_LOG',
      'WRITE_CALL_LOG',
      'PROCESS_OUTGOING_CALLS',
      'READ_CONTACTS',
      'WRITE_CONTACTS',
      'READ_PHONE_STATE',
      'GET_ACCOUNTS',
    ]);
    if (callContacts.length > 0) {
      addImpact({
        id: 'perm-android-contacts-calls',
        permission: 'Contacts, Call Logs & Device Identity',
        scope: 'Android',
        riskLevel: 'high',
        whatItCanHarm:
          'Can harvest your entire phonebook, call history, IMEI/SIM identifiers, and registered account emails for phishing or tracking.',
        benignUse: 'Dialers, caller-ID apps, and contact backup tools.',
        evidence: callContacts,
      });
    }

    const loc = hasAny(['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'ACCESS_BACKGROUND_LOCATION']);
    if (loc.length > 0) {
      addImpact({
        id: 'perm-android-location',
        permission: 'Precise / Background GPS Location',
        scope: 'Android',
        riskLevel: 'moderate',
        whatItCanHarm:
          'Can track your real-time physical coordinates and daily movement history.',
        benignUse: 'Maps, weather, ride-sharing, and fitness apps.',
        evidence: loc,
      });
    }

    const storage = hasAny([
      'READ_EXTERNAL_STORAGE',
      'WRITE_EXTERNAL_STORAGE',
      'MANAGE_EXTERNAL_STORAGE',
      'READ_MEDIA_IMAGES',
      'READ_MEDIA_VIDEO',
    ]);
    if (storage.length > 0) {
      addImpact({
        id: 'perm-android-storage',
        permission: 'Device Storage & Personal Files Access',
        scope: 'Android',
        riskLevel: 'moderate',
        whatItCanHarm:
          'Can read, upload, overwrite, or delete photos, downloads, documents, and backups stored on your device.',
        benignUse: 'File managers, galleries, and document editors.',
        evidence: storage,
      });
    }

    const persist = hasAny(['RECEIVE_BOOT_COMPLETED', 'FOREGROUND_SERVICE', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS']);
    if (persist.length > 0) {
      addImpact({
        id: 'perm-android-boot',
        permission: 'Auto-Start on Boot & Background Execution',
        scope: 'Android',
        riskLevel: 'moderate',
        whatItCanHarm:
          'Allows the app to restart automatically after reboot and run persistently in the background even when closed.',
        benignUse: 'Alarms, messaging notifications, and music players.',
        evidence: persist,
      });
    }

    const net = hasAny(['INTERNET', 'ACCESS_NETWORK_STATE', 'ACCESS_WIFI_STATE']);
    if (net.length > 0) {
      addImpact({
        id: 'perm-android-internet',
        permission: 'Full Internet & Network Access',
        scope: 'Android',
        riskLevel: 'low',
        whatItCanHarm:
          'Enables sending any gathered data off the device or receiving remote commands from an attacker server.',
        benignUse: 'Required by almost all online apps, APIs, and updaters.',
        evidence: net,
      });
    }
  }

  // --- 2. Windows / .NET / Java / Script Capabilities ---
  const matchTokens = (regex: RegExp, source: string): string[] => {
    const out: string[] = [];
    const globalRegex = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = globalRegex.exec(source)) !== null && out.length < 8) {
      const val = m[0].trim();
      if (val && !out.includes(val)) out.push(val);
    }
    return out;
  };

  const defaultScope: PermissionImpact['scope'] = isJavaArchive
    ? 'Java / Mod'
    : isPE || isDotNet
      ? 'Windows PE / .NET'
      : isAndroidApk
        ? 'Android'
        : 'Script / Shell';

  // Admin UAC Manifest / Elevation
  const uacEvidence = matchTokens(
    /(requireAdministrator|highestAvailable|Verb\s*=\s*["']runas["']|-Verb\s+RunAs|ShellExecute[\s\S]{0,40}runas)/i,
    fullCorpus
  );
  if (uacEvidence.length > 0) {
    addImpact({
      id: 'perm-uac-admin',
      permission: 'Administrator Elevation (UAC Admin Privileges)',
      scope: defaultScope,
      riskLevel: 'critical',
      whatItCanHarm:
        'Requests full Administrator rights—can modify protected Windows folders, install kernel drivers, alter hosts/firewall rules, and access all user profiles.',
      benignUse: 'System installers, hardware drivers, and system repair tools.',
      evidence: uacEvidence,
    });
  }

  // Defender / Security / Backup Tampering
  const evasionEvidence = matchTokens(
    /(Add-MpPreference|Set-MpPreference|DisableRealtimeMonitoring|AmsiScanBuffer|EtwEventWrite|AdjustTokenPrivileges|SeDebugPrivilege|vssadmin[^\n]{0,40}delete\s+shadows|wbadmin\s+delete|bcdedit[^\n]{0,40}recoveryenabled)/i,
    fullCorpus
  );
  if (evasionEvidence.length > 0) {
    addImpact({
      id: 'perm-security-tamper',
      permission: 'Antivirus, Telemetry & Backup Modification',
      scope: defaultScope,
      riskLevel: 'critical',
      whatItCanHarm:
        'Can disable Windows Defender protection, blind security monitoring, or wipe Shadow Copy backups so encrypted files cannot be recovered.',
      benignUse: 'Enterprise EDR/AV uninstallers or specialized debugging tools.',
      evidence: evasionEvidence,
    });
  }

  // Keylogging & Clipboard Access
  const keyClipEvidence = matchTokens(
    /(SetWindowsHookEx[AW]?|GetAsyncKeyState|AddClipboardFormatListener|SetClipboardViewer|GetClipboardData|SetClipboardData|Clipboard\.(?:GetText|SetText)|GlobalScreen|jnativehook|pynput\.keyboard)/i,
    fullCorpus
  );
  if (keyClipEvidence.length > 0) {
    addImpact({
      id: 'perm-keylog-clipboard',
      permission: 'Global Keyboard Input & Clipboard Access',
      scope: defaultScope,
      riskLevel: 'critical',
      whatItCanHarm:
        'Can record every password, message, and credit card you type across other programs, or silently replace copied cryptocurrency addresses.',
      benignUse: 'Hotkey managers, text expanders, and clipboard history utilities.',
      evidence: keyClipEvidence,
    });
  }

  // Browser Credentials, Cookies, Tokens & Wallets
  const credEvidence = matchTokens(
    /(CryptUnprotectData|Login Data|Local State|os_crypt|CredEnumerate[AW]?|CredRead[AW]?|vaultcli|launcher_accounts\.json|exodus\.wallet|Electrum\\wallets|discord(?:app)?\.com\/api\/v\d+\/users\/@me|getAccessToken|getSession)/i,
    fullCorpus
  );
  if (credEvidence.length > 0) {
    addImpact({
      id: 'perm-cred-wallet',
      permission: 'Browser Passwords, Session Tokens & Wallet Data Access',
      scope: defaultScope,
      riskLevel: 'critical',
      whatItCanHarm:
        'Can steal saved browser logins, active session cookies (bypassing 2FA), Discord/Minecraft account tokens, and desktop crypto wallet files.',
      benignUse: 'Official game launchers, password managers, or account migration utilities.',
      evidence: credEvidence,
    });
  }

  // Screen, Webcam & Audio Capture
  const screenAvEvidence = matchTokens(
    /(CopyFromScreen|Robot\.createScreenCapture|java\.awt\.Robot|capCreateCaptureWindow|avicap32|waveInOpen|NAudio\.Wave|ImageGrab\.grab|MediaCapture)/i,
    fullCorpus
  );
  if (screenAvEvidence.length > 0) {
    addImpact({
      id: 'perm-screen-webcam',
      permission: 'Desktop Screen, Webcam & Audio Capture',
      scope: defaultScope,
      riskLevel: 'high',
      whatItCanHarm:
        'Can silently capture screenshots of private windows, read sensitive documents on screen, or record from your webcam and microphone.',
      benignUse: 'Screenshot utilities, screen recorders, and voice/video chat mods.',
      evidence: screenAvEvidence,
    });
  }

  // Process Execution & Memory Injection
  const injectEvidence = matchTokens(
    /(VirtualAllocEx|WriteProcessMemory|CreateRemoteThread|NtUnmapViewOfSection|QueueUserAPC|SetThreadContext|Assembly\.Load|URLClassLoader|DexClassLoader|defineClass)/i,
    fullCorpus
  );
  const procEvidence = matchTokens(
    /(CreateProcess[AW]?|ShellExecute(?:Ex)?[AW]?|WinExec|Process\.Start|Runtime\.getRuntime\(\)\.exec|ProcessBuilder|WScript\.Shell|Invoke-Expression|IEX\s*\()/i,
    fullCorpus
  );
  if (injectEvidence.length > 0 || procEvidence.length > 0) {
    addImpact({
      id: 'perm-exec-injection',
      permission:
        injectEvidence.length > 0
          ? 'Dynamic Code Loading & Process Memory Injection'
          : 'Launch External System Commands & Programs',
      scope: defaultScope,
      riskLevel: injectEvidence.length > 0 ? 'critical' : 'high',
      whatItCanHarm:
        injectEvidence.length > 0
          ? 'Can inject hidden code into legitimate running programs or execute secondary payloads purely in RAM to bypass antivirus scans.'
          : 'Can launch hidden PowerShell/Command Prompt commands, run system tools, or start downloaded malware executables.',
      benignUse:
        injectEvidence.length > 0
          ? 'Mod loaders, plugin frameworks, and anti-cheat/overlay injectors.'
          : 'Launchers, updaters, and build/archive utilities that open helper tools.',
      evidence: [...injectEvidence, ...procEvidence],
    });
  }

  // Startup Persistence & Registry Write
  const persistEvidence = matchTokens(
    /(CurrentVersion\\Run(?:Once)?|schtasks|CreateService[AW]?|StartService[AW]?|RegSetValue(?:Ex)?[AW]?|RegCreateKey(?:Ex)?[AW]?|Registry\.SetValue|SpecialFolder\.Startup|\.minecraft[\\/]+mods)/i,
    fullCorpus
  );
  if (persistEvidence.length > 0) {
    addImpact({
      id: 'perm-persistence-registry',
      permission: 'Windows Registry, Startup & Service Modification',
      scope: defaultScope,
      riskLevel: 'high',
      whatItCanHarm:
        'Can modify Windows Registry settings, install background services, or add itself to Startup so it survives reboots automatically.',
      benignUse: 'Installers saving preferences or tools offering "Launch at startup".',
      evidence: persistEvidence,
    });
  }

  // Filesystem Write / Delete / Encryption
  const fsEvidence = matchTokens(
    /(DeleteFile[AW]?|MoveFile(?:Ex)?[AW]?|WriteFile|CreateFile[AW]?|CryptEncrypt|BCryptEncrypt|File\.WriteAllBytes|File\.Delete|FileOutputStream|Files\.copy|Files\.delete|Remove-Item|shutil\.rmtree)/i,
    fullCorpus
  );
  if (fsEvidence.length > 0) {
    addImpact({
      id: 'perm-filesystem',
      permission: 'Filesystem Read, Write, Delete & Crypto Operations',
      scope: defaultScope,
      riskLevel: /CryptEncrypt|BCryptEncrypt|File\.Delete|DeleteFile|Remove-Item|rmtree/i.test(
        fsEvidence.join(' ')
      )
        ? 'high'
        : 'moderate',
      whatItCanHarm:
        'Can read personal documents, drop extra files into AppData/Temp, delete files, or encrypt user data if misused by ransomware.',
      benignUse: 'Saving app configs, logs, downloaded resources, or game assets.',
      evidence: fsEvidence,
    });
  }

  // Outbound Network / Sockets / Webhooks
  const susIocs = iocs.filter((i) => i.suspicious);
  const netEvidence = matchTokens(
    /(discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks|api\.telegram\.org\/bot|URLDownloadToFile[AW]?|WinHttpOpen|InternetOpen[AW]?|WSAStartup|TcpClient|SslStream|WebClient|HttpClient|HttpURLConnection|DownloadString|DownloadFile|Invoke-WebRequest)/i,
    fullCorpus
  );
  if (netEvidence.length > 0 || susIocs.length > 0) {
    addImpact({
      id: 'perm-network-outbound',
      permission:
        susIocs.length > 0
          ? 'Outbound Network & External Webhook / IP Communication'
          : 'Outbound Network & Remote Download Capability',
      scope: 'Network',
      riskLevel: susIocs.some((i) => i.type === 'webhook' || i.type === 'ip') ? 'high' : 'moderate',
      whatItCanHarm:
        susIocs.length > 0
          ? 'Can silently upload stolen files, tokens, or screenshots to external webhooks/IPs, or download second-stage malware.'
          : 'Can connect to remote servers to upload telemetry or fetch remote scripts/updates.',
      benignUse: 'Version update checks, multiplayer networking, and API integrations.',
      evidence: [...susIocs.slice(0, 3).map((i) => i.value), ...netEvidence],
    });
  }

  const weight: Record<PermissionImpact['riskLevel'], number> = {
    critical: 4,
    high: 3,
    moderate: 2,
    low: 1,
  };
  impacts.sort((a, b) => weight[b.riskLevel] - weight[a.riskLevel]);
  return impacts;
}

function finalizeReport(params: {
  fileName: string;
  fileSize: number;
  sha256: string;
  md5: string;
  detectedType: string;
  isDotNet: boolean;
  isPE: boolean;
  isArchive: boolean;
  isJavaArchive: boolean;
  isAndroidApk: boolean;
  hasAuthenticodeSignature: boolean;
  knownClean: KnownCleanMatch;
  entropy: number;
  packers: string[];
  peSections: string[];
  peImports: string[];
  peImportedApis: string[];
  highEntropySections: string[];
  decodedPayloadsCount: number;
  filesAnalyzed: number;
  findings: ScanFinding[];
  iocs: ExtractedIOC[];
  entries: DecompiledEntry[];
  androidPermissions: string[];
  allAndroidPermissions: string[];
  capabilityCorpus: string;
  startedAt: number;
}): ScanReport {
  const {
    fileName,
    fileSize,
    sha256,
    md5,
    detectedType,
    isDotNet,
    isPE,
    isArchive,
    isJavaArchive,
    isAndroidApk,
    hasAuthenticodeSignature,
    knownClean,
    entropy,
    packers,
    peSections,
    peImports,
    peImportedApis,
    highEntropySections,
    decodedPayloadsCount,
    filesAnalyzed,
    findings,
    iocs,
    entries,
    androidPermissions,
    allAndroidPermissions,
    capabilityCorpus,
    startedAt,
  } = params;

  const permissionsAndHarm = extractPermissionsAndHarm({
    allAndroidPermissions,
    peImports,
    peImportedApis,
    capabilityCorpus,
    iocs,
    isJavaArchive,
    isDotNet,
    isPE,
    isAndroidApk,
  });

  const falsePositiveNotes: string[] = [];

  if (knownClean.matched) {
    falsePositiveNotes.push(
      `SHA-256 matched known-clean software registry (${knownClean.source}: ${knownClean.productName || 'Verified binary'}).`
    );
  }
  if (hasAuthenticodeSignature) {
    falsePositiveNotes.push(
      'Windows PE binary carries an embedded Authenticode digital signature block.'
    );
  }

  const capabilities = Array.from(new Set(findings.map((f) => f.capability)));
  const hasCap = (c: CapabilityTag) => capabilities.includes(c);
  const suspiciousIocs = iocs.filter((i) => i.suspicious);
  const hasNetwork = hasCap('C2_WEBHOOK') || hasCap('NETWORK_EXFIL') || suspiciousIocs.length > 0;

  const killChains: string[] = [];
  if (hasCap('KNOWN_FAMILY')) {
    killChains.push('Confirmed Malware / Test Signature Match');
  }
  if (hasCap('CRED_ACCESS') && hasNetwork) {
    killChains.push('Infostealer Kill-Chain: Credential/Token Access + External Exfiltration');
  }
  if (
    hasCap('HIDDEN_EXEC') &&
    (hasCap('INJECTION') || hasCap('EVASION') || hasCap('PERSISTENCE') || hasNetwork)
  ) {
    killChains.push('Silent RAT / Dropper Kill-Chain: Hidden Execution + Injection/Persistence/C2');
  }
  if (hasCap('SURVEILLANCE') && (hasCap('C2_WEBHOOK') || hasCap('NETWORK_EXFIL') || hasCap('HIDDEN_EXEC'))) {
    killChains.push('Spyware Kill-Chain: Keylogging / Screen Spy + Silent Exfiltration');
  }
  if (hasCap('ANDROID_ABUSE') && (androidPermissions.length >= 3 || hasNetwork)) {
    killChains.push('Mobile RAT Kill-Chain: Sensitive Android APIs + Permissions/C2');
  }

  const activeFindings: ScanFinding[] = [];
  const isCorroborated =
    killChains.length > 0 ||
    hasCap('KNOWN_FAMILY') ||
    hasCap('C2_WEBHOOK') ||
    hasCap('INJECTION') ||
    hasCap('EVASION') ||
    hasCap('RANSOMWARE');

  for (const f of findings) {
    const ruleDef = SIGNATURE_RULES.find((r) => r.id === f.ruleId);
    if (ruleDef?.requiresCorroboration && !isCorroborated) {
      activeFindings.push({ ...f, severity: 'low' });
      const note = `Downgraded "${f.title}" (${f.filePath}) to Low Risk because no webhook, C2 endpoint, evasion, or injection behavior accompanied it.`;
      if (!falsePositiveNotes.includes(note)) falsePositiveNotes.push(note);
    } else {
      activeFindings.push(f);
    }
  }

  // Sort entries: flagged first, then custom classes/scripts, then vendor libs
  entries.sort((a, b) => {
    if (b.findingsCount !== a.findingsCount) return b.findingsCount - a.findingsCount;
    const aVendor = isVendorLibraryPath(a.path) ? 1 : 0;
    const bVendor = isVendorLibraryPath(b.path) ? 1 : 0;
    if (aVendor !== bVendor) return aVendor - bVendor;
    return a.path.localeCompare(b.path);
  });

  const severityWeight: Record<ThreatSeverity, number> = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1,
  };
  activeFindings.sort((a, b) => severityWeight[b.severity] - severityWeight[a.severity]);

  let riskScore = 0;
  for (const f of activeFindings) {
    if (f.severity === 'critical') riskScore += 38;
    else if (f.severity === 'high') riskScore += 22;
    else if (f.severity === 'medium') riskScore += 10;
    else riskScore += 3;
  }
  riskScore += killChains.length * 25;
  riskScore += Math.min(36, suspiciousIocs.length * 10);
  if (knownClean.matched && !hasCap('KNOWN_FAMILY') && !hasCap('C2_WEBHOOK')) {
    riskScore = Math.max(0, riskScore - 20);
  }
  riskScore = Math.min(100, riskScore);

  let verdict: ScanReport['verdict'] = 'CLEAN';
  if (
    killChains.length > 0 ||
    activeFindings.some((f) => f.severity === 'critical') ||
    riskScore >= 55
  ) {
    verdict = 'MALICIOUS';
  } else if (activeFindings.some((f) => f.severity === 'high') || riskScore >= 24) {
    verdict = 'SUSPICIOUS';
  } else if (activeFindings.length > 0 || suspiciousIocs.length > 0) {
    verdict = 'LOW_RISK';
  }

  const isPackedOrEncrypted =
    !isArchive &&
    (highEntropySections.length > 0 ||
      (entropy >= 7.25 && (isPE || isDotNet)) ||
      packers.length > 0);

  let confidence = 95;
  let accuracyNote =
    'All entries, decoded strings, bytecode calls, and embedded payloads were inspected cleanly.';

  if (verdict === 'MALICIOUS' && (killChains.length > 0 || hasCap('KNOWN_FAMILY'))) {
    confidence = 99;
    accuracyNote =
      'High-confidence detection backed by a correlated behavioral kill-chain or exact malware signature.';
  } else if (knownClean.matched && verdict === 'CLEAN') {
    confidence = 99;
    accuracyNote = `Verified against ${knownClean.source || 'NIST NSRL'} known-clean registry with zero threat indicators.`;
  } else if (isPackedOrEncrypted && verdict !== 'MALICIOUS') {
    confidence = 58;
    accuracyNote =
      'File uses packing, encryption, or high-entropy obfuscation. Static analysis cannot guarantee safety; check SHA-256 on VirusTotal or test in a sandbox.';
  } else if (verdict === 'CLEAN' && entries.length > 0) {
    confidence = 96;
    accuracyNote = `Scanned all ${filesAnalyzed} ${filesAnalyzed === 1 ? 'file' : 'entries'} with zero RAT, stealer, or injection matches.`;
  }

  return {
    fileName,
    fileSize,
    sha256,
    md5,
    detectedType,
    isDotNet,
    isPE,
    isArchive,
    isJavaArchive,
    isAndroidApk,
    hasAuthenticodeSignature,
    knownClean,
    entropy,
    packers,
    peSections,
    peImports,
    peImportedApis,
    verdict,
    riskScore,
    confidence,
    accuracyNote,
    killChains,
    capabilities,
    falsePositiveNotes,
    decodedPayloadsCount,
    scanDurationMs: Math.max(1, Math.round(performance.now() - startedAt)),
    filesAnalyzed,
    findings: activeFindings,
    iocs,
    entries,
    androidPermissions,
    permissionsAndHarm,
  };
}

/**
 * Directly scan pasted scripts, PowerShell one-liners, Base64 strings, or URLs.
 */
export async function analyzeTextForMalware(
  rawInput: string,
  label = 'pasted-snippet.txt'
): Promise<ScanReport> {
  const startedAt = performance.now();
  const bytes = new TextEncoder().encode(rawInput);
  const sha256 = await computeSha256(bytes);
  const md5 = computeMd5(bytes);
  const entropy = calculateEntropy(bytes);

  const findings: ScanFinding[] = [];
  const seenFindingKeys = new Set<string>();
  const decoded = deobfuscateAndDecodePayloads(rawInput);
  const fullText =
    decoded.count > 0
      ? `${rawInput}\n\n// === DECODED EMBEDDED PAYLOADS (${decoded.count}) ===\n${decoded.decodedBlocks.join('\n---\n')}`
      : rawInput;

  const count = scanTextAgainstRules(fullText, label, findings, seenFindingKeys, 'script');
  const iocs = extractIOCs(fullText, label);

  return finalizeReport({
    fileName: label,
    fileSize: bytes.length,
    sha256,
    md5,
    detectedType: 'Pasted Script / Payload Text',
    isDotNet: false,
    isPE: false,
    isArchive: false,
    isJavaArchive: false,
    isAndroidApk: false,
    hasAuthenticodeSignature: false,
    knownClean: { matched: false },
    entropy,
    packers: [],
    peSections: [],
    peImports: [],
    peImportedApis: [],
    highEntropySections: [],
    decodedPayloadsCount: decoded.count,
    filesAnalyzed: 1,
    findings,
    iocs,
    entries: [
      {
        path: label,
        size: bytes.length,
        kind: 'script',
        decompiledSource: fullText.slice(0, 65_000),
        findingsCount: count,
      },
    ],
    androidPermissions: [],
    allAndroidPermissions: [],
    capabilityCorpus: fullText.slice(0, 180_000),
    startedAt,
  });
}

export async function analyzeFileForMalware(file: File): Promise<ScanReport> {
  const startedAt = performance.now();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const sha256 = await computeSha256(bytes);
  const md5 = computeMd5(bytes);
  const entropy = calculateEntropy(bytes);

  // Kick off non-blocking known-clean NSRL lookup in parallel with static decompilation
  const knownCleanPromise = lookupKnownCleanHash(sha256);

  const findings: ScanFinding[] = [];
  const seenFindingKeys = new Set<string>();
  const iocs: ExtractedIOC[] = [];
  const seenIocs = new Set<string>();
  const entries: DecompiledEntry[] = [];
  const androidPermissions: string[] = [];
  const allAndroidPermissions: string[] = [];
  const capabilityChunks: string[] = [];
  let capabilityCorpusLen = 0;
  const pushCapabilityText = (snippet: string, isVendor = false) => {
    if (!snippet || isVendor || capabilityCorpusLen >= 350_000) return;
    const bounded = snippet.slice(0, 80_000);
    capabilityChunks.push(bounded);
    capabilityCorpusLen += bounded.length;
  };
  let decodedPayloadsCount = 0;

  const lowerName = file.name.toLowerCase();
  if (
    /\.(pdf|docx?|xlsx?|txt|png|jpg|jpeg|mp4|mp3|zip)\.(exe|scr|bat|cmd|ps1|vbs|jar|msi|com|pif|hta|lnk)$/i.test(
      lowerName
    ) ||
    file.name.includes('\u202e')
  ) {
    findings.push({
      id: `SPOOF-${findings.length + 1}`,
      ruleId: 'FILE-SPOOF',
      title: 'Masqueraded Double Extension / RTLO Spoof',
      category: 'Obfuscation & Crypter',
      severity: 'critical',
      capability: 'OBFUSCATION',
      filePath: file.name,
      description:
        'Filename masquerades as a safe document or image while ending in an executable extension or Unicode RTLO override.',
      evidence: file.name,
    });
  }

  const peInfo = inspectPEHeader(bytes);
  const isZipMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05);
  const isLnkShortcut =
    bytes.length >= 20 &&
    bytes[0] === 0x4c &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00 &&
    bytes[4] === 0x01 &&
    bytes[5] === 0x14 &&
    bytes[6] === 0x02;
  const isElf =
    bytes.length >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46;

  let isArchive = false;
  let isJavaArchive = false;
  let isAndroidApk = false;
  let filesAnalyzed = 1;

  const inspectContentBlock = (
    rawText: string,
    entryPath: string,
    fileScope: 'any' | 'dotnet' | 'java' | 'android' | 'script'
  ): { fullText: string; entryFindings: number } => {
    const decoded = deobfuscateAndDecodePayloads(rawText);
    decodedPayloadsCount += decoded.count;
    const combinedText =
      decoded.count > 0
        ? `${rawText}\n\n// === DECODED EMBEDDED PAYLOADS (${decoded.count}) ===\n${decoded.decodedBlocks.join('\n---\n')}`
        : rawText;

    const entryFindings = scanTextAgainstRules(
      combinedText,
      entryPath,
      findings,
      seenFindingKeys,
      fileScope
    );

    for (const ioc of extractIOCs(combinedText, entryPath)) {
      if (!seenIocs.has(ioc.value)) {
        seenIocs.add(ioc.value);
        iocs.push(ioc);
      }
    }

    pushCapabilityText(combinedText, isVendorLibraryPath(entryPath));

    return { fullText: combinedText, entryFindings };
  };

  if (isZipMagic || /\.(jar|apk|zip|mcpack|mrpack)$/i.test(lowerName)) {
    try {
      const rootZip = unzipSync(bytes);
      isArchive = true;
      const flatQueue: { path: string; data: Uint8Array; depth: number }[] = Object.entries(
        rootZip
      ).map(([p, d]) => ({ path: p, data: d, depth: 0 }));

      const allEntryNames = flatQueue.map((q) => q.path);
      isJavaArchive =
        lowerName.endsWith('.jar') ||
        allEntryNames.some((n) => n.endsWith('.class') || n === 'META-INF/MANIFEST.MF');
      isAndroidApk =
        lowerName.endsWith('.apk') ||
        (allEntryNames.includes('AndroidManifest.xml') &&
          allEntryNames.some((n) => n.endsWith('.dex')));

      filesAnalyzed = 0;

      // Scan ALL executable/bytecode/script entries (never cut off scan at 550!)
      for (let idx = 0; idx < flatQueue.length && idx < 4500; idx++) {
        const { path: entryPath, data: entryBytes, depth } = flatQueue[idx];
        if (!entryBytes || entryBytes.length === 0) continue;
        filesAnalyzed++;

        if (
          depth === 0 &&
          entryBytes.length <= 15_000_000 &&
          entryBytes.length >= 22 &&
          entryBytes[0] === 0x50 &&
          entryBytes[1] === 0x4b &&
          (entryBytes[2] === 0x03 || entryBytes[2] === 0x05) &&
          /\.(zip|jar|apk|mcpack|mrpack)$/i.test(entryPath)
        ) {
          try {
            const nested = unzipSync(entryBytes);
            for (const [np, nd] of Object.entries(nested)) {
              if (flatQueue.length < 4500) {
                flatQueue.push({ path: `${entryPath} -> ${np}`, data: nd, depth: 1 });
              }
            }
          } catch {
            // Skip malformed nested zip
          }
          continue;
        }

        let decompiledText = '';
        let scanText = '';
        let kind: DecompiledEntry['kind'] = 'binary';
        let classSummary: DecompiledEntry['classSummary'];
        let scope: 'any' | 'dotnet' | 'java' | 'android' | 'script' = 'any';

        if (entryPath.endsWith('.class')) {
          kind = 'java-class';
          scope = 'java';
          const res = decompileJavaClass(entryBytes, entryPath);
          decompiledText = res.source;
          scanText = [res.source, ...res.scanStrings].join('\n');
          classSummary = res.summary;
        } else if (entryPath.endsWith('.dex')) {
          kind = 'android-dex';
          scope = 'android';
          const dexRes = decompileDexBytecode(entryBytes);
          for (const cls of dexRes.classes) {
            const clsInspection = inspectContentBlock(cls.source, `${entryPath}/${cls.path}`, 'android');
            if ((clsInspection.entryFindings > 0 || entries.length < 280) && entries.length < 320) {
              entries.push({
                path: `${entryPath}/${cls.path}`,
                size: cls.source.length,
                kind: 'android-dex',
                decompiledSource: clsInspection.fullText.slice(0, 50_000),
                findingsCount: clsInspection.entryFindings,
              });
            }
          }
          scanText = dexRes.allStrings.join('\n');
          decompiledText = '';
          if (scanText) inspectContentBlock(scanText, entryPath, 'android');
        } else if (entryPath.endsWith('AndroidManifest.xml')) {
          kind = 'manifest';
          scope = 'android';
          decompiledText = decodeBinaryAndroidXml(entryBytes);
          scanText = decompiledText;
          const anyPermMatches = decompiledText.match(/android\.permission\.[A-Z0-9_]+/g) || [];
          for (const perm of anyPermMatches) {
            if (!allAndroidPermissions.includes(perm)) {
              allAndroidPermissions.push(perm);
            }
          }
          for (const perm of DANGEROUS_ANDROID_PERMISSIONS) {
            if (decompiledText.includes(perm) && !androidPermissions.includes(perm)) {
              androidPermissions.push(perm);
            }
          }
        } else if (isTextFile(entryPath) && entryBytes.length <= 1_500_000) {
          kind =
            entryPath.endsWith('.json') ||
            entryPath.endsWith('.yml') ||
            entryPath.endsWith('.xml') ||
            entryPath.endsWith('.toml')
              ? 'config'
              : 'script';
          scope = kind === 'script' ? 'script' : 'any';
          decompiledText = new TextDecoder('utf-8', { fatal: false }).decode(entryBytes);
          scanText = decompiledText;
        } else {
          const nestedPe = inspectPEHeader(entryBytes);
          if (nestedPe.isPE) {
            kind = 'dotnet-pe';
            scope = nestedPe.isDotNet ? 'dotnet' : 'any';
            const carved = carveCompressedPayloads(entryBytes);
            for (const cls of nestedPe.dotNetClasses) {
              const clsScan = inspectContentBlock(cls.source, `${entryPath}/${cls.path}`, scope);
              if (entries.length < 320) {
                entries.push({
                  path: `${entryPath}/${cls.path}`,
                  size: cls.source.length,
                  kind: 'dotnet-pe',
                  decompiledSource: clsScan.fullText.slice(0, 50_000),
                  findingsCount: clsScan.entryFindings,
                });
              }
            }
            const disasm = !nestedPe.isDotNet && nestedPe.entryRva > 0
              ? disassemblePEEntry({
                  bytes: entryBytes,
                  is64: nestedPe.is64,
                  imageBase: nestedPe.imageBase,
                  entryRva: nestedPe.entryRva,
                  sections: nestedPe.parsedSections,
                  iatMap: nestedPe.iatMap,
                })
              : '';
            const combinedStrings = [
              ...nestedPe.dotNetStrings,
              ...nestedPe.importedApis,
              ...carved,
              extractBinaryStrings(entryBytes, 5, 220_000),
            ].join('\n');
            decompiledText = [
              `// Embedded PE${nestedPe.isDotNet ? ' (.NET CLR)' : ''} Binary: ${entryPath} [${nestedPe.arch}]`,
              `// Sections: ${nestedPe.sections.join(', ') || 'None'}`,
              nestedPe.imports.length > 0 ? `// Imported DLLs: ${nestedPe.imports.join(', ')}` : '',
              nestedPe.importedApis.length > 0
                ? `// Imported Win32 APIs: ${nestedPe.importedApis.slice(0, 80).join(', ')}`
                : '',
              nestedPe.packers.length > 0 ? `// Packers: ${nestedPe.packers.join(', ')}` : '',
              disasm ? `\n${disasm}` : '',
              carved.length > 0 ? `\n// === Carved Payloads ===\n${carved.join('\n')}` : '',
            ]
              .filter(Boolean)
              .join('\n');
            scanText = `${decompiledText}\n${combinedStrings}`;

            findings.push({
              id: `EMBED-PE-${findings.length + 1}`,
              ruleId: 'EMBED-PE',
              title: `Embedded Windows Executable Inside Archive (${
                nestedPe.isDotNet ? '.NET' : nestedPe.arch
              })`,
              category: nestedPe.isDotNet ? 'Silent .NET RAT' : 'Remote Execution',
              severity: 'high',
              capability: 'HIDDEN_EXEC',
              filePath: entryPath,
              description:
                'Archive contains a hidden Windows executable or native DLL payload that can be extracted and executed silently.',
              evidence: `${entryPath} (${nestedPe.sections.join(', ') || 'PE'})`,
            });
          } else if (allEntryNames.length <= 60 && entryBytes.length <= 300_000) {
            decompiledText = extractBinaryStrings(entryBytes, 5, 45_000);
            scanText = decompiledText;
          }
        }

        if (decompiledText) {
          const { entryFindings } = inspectContentBlock(
            scanText || decompiledText,
            entryPath,
            scope
          );

          // Always preserve flagged entries in UI tree; keep up to 240 clean non-vendor entries
          const shouldKeep =
            entryFindings > 0 ||
            entries.length < 240 ||
            !isVendorLibraryPath(entryPath);

          if (shouldKeep && entries.length < 320) {
            entries.push({
              path: entryPath,
              size: entryBytes.length,
              kind,
              decompiledSource: decompiledText.slice(0, 50_000),
              findingsCount: entryFindings,
              classSummary,
            });
          }
        }
      }

      if (androidPermissions.length >= 4) {
        findings.push({
          id: `ANDROID-PERMS-${findings.length + 1}`,
          ruleId: 'ANDROID-PERMS',
          title: 'High-Risk Android Surveillance Permission Cluster',
          category: 'Android RAT / Spyware',
          severity: 'high',
          capability: 'ANDROID_ABUSE',
          filePath: 'AndroidManifest.xml',
          description:
            'APK requests multiple sensitive permissions (SMS, Accessibility, Call Log, Overlay, Mic, or Silent Package Install).',
          evidence: androidPermissions.slice(0, 8).join(', '),
        });
      }
    } catch {
      // Fallback to raw inspection if malformed zip
    }
  }

  if (!isArchive) {
    let textContent = '';
    let scanText = '';
    let kind: DecompiledEntry['kind'] = 'binary';
    let classSummary: DecompiledEntry['classSummary'];
    let scope: 'any' | 'dotnet' | 'java' | 'android' | 'script' = 'any';

    if (
      bytes.length >= 4 &&
      bytes[0] === 0xca &&
      bytes[1] === 0xfe &&
      bytes[2] === 0xba &&
      bytes[3] === 0xbe
    ) {
      kind = 'java-class';
      scope = 'java';
      const res = decompileJavaClass(bytes, file.name);
      textContent = res.source;
      scanText = [res.source, ...res.scanStrings].join('\n');
      classSummary = res.summary;
    } else if (peInfo.isPE) {
      kind = 'dotnet-pe';
      scope = peInfo.isDotNet ? 'dotnet' : 'any';
      const carved = carveCompressedPayloads(bytes);

      // Emit each decompiled .NET C# TypeDef class into the Decompiler file tree
      for (const cls of peInfo.dotNetClasses) {
        const clsScan = inspectContentBlock(cls.source, cls.path, scope);
        if (entries.length < 240) {
          entries.push({
            path: cls.path,
            size: cls.source.length,
            kind: 'dotnet-pe',
            decompiledSource: clsScan.fullText.slice(0, 50_000),
            findingsCount: clsScan.entryFindings,
          });
        }
      }

      const disasm = !peInfo.isDotNet && peInfo.entryRva > 0
        ? disassemblePEEntry({
            bytes,
            is64: peInfo.is64,
            imageBase: peInfo.imageBase,
            entryRva: peInfo.entryRva,
            sections: peInfo.parsedSections,
            iatMap: peInfo.iatMap,
          })
        : '';

      const headerInfo = [
        `// Binary Type: Windows PE ${peInfo.arch}${peInfo.isDotNet ? ` (.NET CLR Assembly: ${peInfo.assemblyName || file.name})` : ''}`,
        `// Sections: ${peInfo.sections.join(', ') || 'None'}`,
        `// Digital Signature: ${peInfo.hasAuthenticodeSignature ? 'Authenticode Present' : 'Unsigned'}`,
        peInfo.imports.length > 0 ? `// Imported DLLs: ${peInfo.imports.join(', ')}` : '',
        peInfo.importedApis.length > 0
          ? `// Imported Win32 APIs (${peInfo.importedApis.length}): ${peInfo.importedApis.join(', ')}`
          : '',
        peInfo.packers.length > 0
          ? `// Detected Packers/Protectors: ${peInfo.packers.join(', ')}`
          : '',
        peInfo.dotNetClasses.length > 0
          ? `// Decompiled .NET Classes: ${peInfo.dotNetClasses.length} (select individual .cs files in the tree)`
          : '',
        carved.length > 0
          ? `// Carved & Decompressed Embedded Streams: ${carved.length}`
          : '',
        '',
      ]
        .filter(Boolean)
        .join('\n');

      const rawStrings = extractBinaryStrings(bytes, 4, 480_000);
      const disasmBlock = disasm ? `${disasm}\n\n` : '';
      const carvedBlock =
        carved.length > 0
          ? `// === Carved Compressed Payloads ===\n${carved.join('\n---\n')}\n\n`
          : '';
      textContent = `${headerInfo}${disasmBlock}${carvedBlock}// === Extracted Strings ===\n${rawStrings}`;
      scanText = `${textContent}\n${peInfo.dotNetStrings.join('\n')}`;
    } else if (isLnkShortcut) {
      kind = 'script';
      scope = 'script';
      const parsedLnk = parseWindowsLnkShortcut(bytes);
      const rawLnk = extractBinaryStrings(bytes, 4, 100_000);
      textContent = `${parsedLnk}\n\n// Raw Printable Strings:\n${rawLnk}`;
      scanText = textContent;
    } else if (isElf) {
      kind = 'binary';
      textContent = `// Linux ELF Binary Strings & Symbols:\n${extractBinaryStrings(
        bytes,
        4,
        400_000
      )}`;
      scanText = textContent;
    } else if (isTextFile(file.name) || bytes.length < 1_000_000) {
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      const printableRatio =
        decoded.slice(0, 2500).replace(/[^\x20-\x7E\r\n\t]/g, '').length /
        Math.max(1, Math.min(decoded.length, 2500));
      if (printableRatio > 0.75 || isTextFile(file.name)) {
        kind = 'script';
        scope = 'script';
        textContent = decoded;
      } else {
        textContent = extractBinaryStrings(bytes, 5, 350_000);
      }
      scanText = textContent;
    } else {
      textContent = extractBinaryStrings(bytes, 5, 350_000);
      scanText = textContent;
    }

    const { fullText, entryFindings } = inspectContentBlock(scanText || textContent, file.name, scope);
    const displaySource = peInfo.isPE ? textContent : fullText;

    entries.push({
      path: peInfo.isPE ? `[PE Summary & Disassembly] ${file.name}` : file.name,
      size: bytes.length,
      kind,
      decompiledSource: displaySource.slice(0, 65_000),
      findingsCount: entryFindings,
      classSummary,
    });
  }

  if (
    !isArchive &&
    (entropy >= 7.25 || peInfo.highEntropySections.length > 0) &&
    (peInfo.isPE || peInfo.isDotNet)
  ) {
    findings.push({
      id: `ENTROPY-${findings.length + 1}`,
      ruleId: 'HIGH-ENTROPY',
      title: 'High Shannon Entropy / Packed or Encrypted Stub',
      category: 'Obfuscation & Crypter',
      severity: 'high',
      capability: 'OBFUSCATION',
      filePath: file.name,
      description: `Binary entropy is ${entropy}/8.00 bits/byte (${peInfo.highEntropySections.join(', ') || 'whole file'}). Encrypted or packed binaries hide their true payload from static inspection.`,
      evidence: `Entropy: ${entropy} bits/byte · Packers: ${peInfo.packers.join(', ') || 'Custom/Unknown'}`,
    });
  }

  let detectedType = 'Generic Binary / Data';
  if (isAndroidApk) detectedType = 'Android Application Package (APK)';
  else if (isJavaArchive) detectedType = 'Java Archive (JAR / Mod)';
  else if (isArchive) detectedType = 'ZIP / Resource Archive';
  else if (peInfo.isDotNet) detectedType = `.NET Assembly (${peInfo.arch})`;
  else if (peInfo.isPE) detectedType = `Windows PE Executable (${peInfo.arch})`;
  else if (isLnkShortcut) detectedType = 'Windows Shortcut (.LNK)';
  else if (isElf) detectedType = 'Linux ELF Executable';
  else if (bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe)
    detectedType = 'Java Compiled Class (.class)';
  else if (isTextFile(file.name)) detectedType = 'Script / Source File';

  const knownClean = await knownCleanPromise;

  return finalizeReport({
    fileName: file.name,
    fileSize: bytes.length,
    sha256,
    md5,
    detectedType,
    isDotNet: peInfo.isDotNet,
    isPE: peInfo.isPE,
    isArchive,
    isJavaArchive,
    isAndroidApk,
    hasAuthenticodeSignature: peInfo.hasAuthenticodeSignature,
    knownClean,
    entropy,
    packers: peInfo.packers,
    peSections: peInfo.sections,
    peImports: peInfo.imports,
    peImportedApis: peInfo.importedApis,
    highEntropySections: peInfo.highEntropySections,
    decodedPayloadsCount,
    filesAnalyzed: Math.max(1, filesAnalyzed),
    findings,
    iocs,
    entries,
    androidPermissions,
    allAndroidPermissions,
    capabilityCorpus: capabilityChunks.join('\n'),
    startedAt,
  });
}

export function formatDecompiledBundle(
  report: Pick<ScanReport, 'fileName' | 'detectedType' | 'verdict' | 'sha256' | 'md5'>,
  entries: DecompiledEntry[]
): string {
  const header = [
    `// =========================================================================`,
    `// OBSIDIUSS HUB — DECOMPILED & AUDITED SOURCE BUNDLE`,
    `// Artifact : ${report.fileName} (${report.detectedType})`,
    `// Verdict  : ${report.verdict}`,
    `// SHA-256  : ${report.sha256}`,
    `// MD5      : ${report.md5}`,
    `// Files    : ${entries.length}`,
    `// Scanned  : obsidiuss.bond`,
    `// =========================================================================`,
    '',
  ].join('\n');

  const body = entries
    .map((entry) => {
      const divider = `// ----- [FILE: ${entry.path} | kind=${entry.kind} | flags=${entry.findingsCount}] -----`;
      return `${divider}\n${entry.decompiledSource || '// Empty or non-printable entry'}`;
    })
    .join('\n\n');

  return `${header}${body}\n`;
}
