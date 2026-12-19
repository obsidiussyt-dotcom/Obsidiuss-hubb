import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Unlock,
  ExternalLink,
  Download,
  CheckCircle2,
  MousePointerClick,
} from 'lucide-react';
import { SMART_LINK_AD_URL } from './SmartLinkAd';
import { BannerAd728x90 } from './BannerAd728x90';
import { BannerAd320x50 } from './BannerAd320x50';

interface AdGateModalProps {
  isOpen: boolean;
  fileName: string;
  onUnlockedAndContinue: () => void;
  onClose: () => void;
}

export const AdGateModal: React.FC<AdGateModalProps> = ({
  isOpen,
  fileName,
  onUnlockedAndContinue,
  onClose,
}) => {
  const [adClicked, setAdClicked] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setAdClicked(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAdClick = () => {
    setAdClicked(true);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-zinc-950/65"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ad-gate-title"
    >
      <div
        className="animate-modal-pop w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-sm bg-white border border-slate-300 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-wider text-blue-700">
              {adClicked ? (
                <>
                  <Unlock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="text-emerald-700">Download Unlocked</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Sponsor Unlock</span>
                </>
              )}
            </div>
            <h2
              id="ad-gate-title"
              className="font-display text-lg sm:text-xl font-bold text-zinc-950 mt-0.5 leading-snug"
            >
              {adClicked
                ? 'Ready to download'
                : 'Click the ad once to unlock downloads'}
            </h2>
            <p className="text-xs text-slate-600 mt-1 truncate">
              File: <strong className="text-zinc-900 font-medium">{fileName}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm border border-slate-200 bg-white hover:bg-slate-100 text-zinc-900 transition-colors shrink-0"
            aria-label="Close ad unlock dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Step Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div
              className={`p-3 rounded-sm border flex items-start gap-2.5 ${
                adClicked
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-blue-50 border-blue-200 text-blue-950'
              }`}
            >
              {adClicked ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <MousePointerClick className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold">1. Click the sponsored ad</p>
                <p className="opacity-80 mt-0.5">
                  {adClicked ? 'Completed — thank you!' : 'Opens in a new tab.'}
                </p>
              </div>
            </div>

            <div
              className={`p-3 rounded-sm border flex items-start gap-2.5 ${
                adClicked
                  ? 'bg-blue-50 border-blue-200 text-blue-950'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <Download className={`w-4 h-4 shrink-0 mt-0.5 ${adClicked ? 'text-blue-700' : 'text-slate-400'}`} />
              <div>
                <p className="font-bold">2. Start your download</p>
                <p className="opacity-80 mt-0.5">
                  {adClicked ? 'Click Continue below.' : 'Unlocks right after step 1.'}
                </p>
              </div>
            </div>
          </div>

          {/* Primary Clickable Sponsored Ad Card */}
          <div className="space-y-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
              Advertisement
            </p>
            <a
              href={SMART_LINK_AD_URL}
              target="_blank"
              rel="noopener noreferrer sponsored"
              onClick={handleAdClick}
              className={`block w-full p-4 rounded-sm border transition-colors group ${
                adClicked
                  ? 'bg-emerald-50/50 border-emerald-300 hover:border-emerald-500'
                  : 'bg-white border-zinc-950 hover:border-blue-700 hover:bg-blue-50/30'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-zinc-950 group-hover:text-blue-700 transition-colors">
                    {adClicked
                      ? 'Sponsored Link Visited'
                      : 'Visit Featured Sponsor to Unlock'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {adClicked
                      ? 'Your download is now unlocked for this session.'
                      : 'Click once to support free releases and unlock all downloads.'}
                  </p>
                </div>
                <span
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm text-xs font-semibold transition-colors shrink-0 ${
                    adClicked
                      ? 'bg-emerald-700 text-white'
                      : 'bg-zinc-950 group-hover:bg-blue-700 text-white'
                  }`}
                >
                  {adClicked ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Visited</span>
                    </>
                  ) : (
                    <>
                      <span>Open Ad</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </>
                  )}
                </span>
              </div>
            </a>
          </div>

          {/* Display Ad Placement */}
          <div className="pt-1">
            <div className="hidden sm:block">
              <BannerAd728x90 />
            </div>
            <div className="sm:hidden">
              <BannerAd320x50 />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-sm border border-slate-300 bg-white hover:bg-slate-50 text-zinc-900 text-xs font-semibold transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!adClicked}
              onClick={onUnlockedAndContinue}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-sm bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {adClicked ? <Download className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span>{adClicked ? 'Continue to Download' : 'Click Ad First to Unlock'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
