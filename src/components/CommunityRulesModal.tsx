import React from 'react';
import {
  X,
  BookOpen,
  ShieldCheck,
  HeartHandshake,
  CheckCircle,
  FileCode,
  ShieldAlert,
  Film,
  Shield,
} from 'lucide-react';

interface CommunityRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CommunityRulesModal: React.FC<CommunityRulesModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-lg border border-slate-200 shadow-lg bg-white text-slate-700 animate-modal-pop flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="sticky top-0 z-10 p-5 sm:p-6 border-b border-slate-200 bg-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-md bg-zinc-950 text-white flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-950">
                Community Guidelines &amp; Rules
              </h2>
              <p className="text-xs text-slate-500">Official standards for OBSIDIUSS HUB</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-zinc-950 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Rules Content */}
        <div className="p-6 space-y-3.5 text-xs text-slate-600 leading-relaxed overflow-y-auto">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-950 font-semibold text-sm">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
              <span>1. Modding Safety &amp; Clean Software Policy</span>
            </div>
            <p className="text-slate-700">
              Every tool, Minecraft mod, and Android APK on OBSIDIUSS HUB is checked against malware,
              token loggers, crypto miners, and adware. Do not share unsafe links, cracked software,
              or unverified executables in discussions, reels, or chat channels.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-950 font-semibold text-sm">
              <HeartHandshake className="w-4 h-4 text-blue-700 shrink-0" />
              <span>2. Respectful Live Chat &amp; Direct Messaging</span>
            </div>
            <p className="text-slate-700">
              Treat creators, modders, and all community members with respect. Hate speech,
              harassment, spamming, unsolicited advertising in private DMs, and abuse are prohibited.
              Keep channels focused on gaming, software, and collaboration.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-950 font-semibold text-sm">
              <Film className="w-4 h-4 text-blue-700 shrink-0" />
              <span>3. Reels &amp; Video Media Standards</span>
            </div>
            <p className="text-slate-700">
              Reels should feature gameplay clips, client showcases, modding tutorials, and technical
              demos. Do not upload copyright-infringing content, NSFW material, or misleading
              thumbnails.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-950 font-semibold text-sm">
              <FileCode className="w-4 h-4 text-blue-700 shrink-0" />
              <span>4. Fair Attribution &amp; Source Code Integrity</span>
            </div>
            <p className="text-slate-700">
              Templates, scripts, and source code are shared for education and customization. Keep
              author attribution when adapting tools created by Obsidiuss, and do not re-host builds
              behind paywalls or ad shorteners.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
            <div className="flex items-center gap-2 text-zinc-950 font-semibold text-sm">
              <CheckCircle className="w-4 h-4 text-blue-700 shrink-0" />
              <span>5. Bug Reports &amp; Feedback</span>
            </div>
            <p className="text-slate-700">
              When reporting issues or requesting mod setup help, include your game version, mod
              loader (Fabric or Forge), OS, and crash logs.
            </p>
          </div>

          <div className="p-4 rounded-lg bg-blue-50 border border-blue-200 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-sm text-zinc-950">
              <ShieldAlert className="w-4 h-4 text-blue-700 shrink-0" />
              <span>6. Moderation &amp; Administration</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              The platform administrator (<span className="font-semibold text-zinc-950">Obsidiuss</span>)
              and appointed moderators may remove non-compliant content, revoke permissions, or
              suspend accounts that violate these rules.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 sm:p-6 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-b-lg">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Shield className="w-3.5 h-3.5 text-blue-700" />
            <span>Applies to all registered members on OBSIDIUSS HUB</span>
          </div>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-md bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-semibold transition-colors"
          >
            I Agree
          </button>
        </div>
      </div>
    </div>
  );
};
