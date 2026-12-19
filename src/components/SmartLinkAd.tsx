import React from 'react';
import { ExternalLink } from 'lucide-react';

export const SMART_LINK_AD_URL = 'https://ardance.org/4/47bdfdf3b9c8d0fc7ad3250a75d2e3ac';

interface SmartLinkAdProps {
  label?: string;
  description?: string;
  className?: string;
}

export const SmartLinkAd: React.FC<SmartLinkAdProps> = ({
  label = 'Sponsored Partner Link',
  description = 'Support OBSIDIUSS HUB by visiting our featured sponsor.',
  className = '',
}) => {
  return (
    <a
      href={SMART_LINK_AD_URL}
      target="_blank"
      rel="noopener noreferrer sponsored"
      className={`w-full max-w-[728px] mx-auto px-4 py-3 rounded-md bg-white hover:bg-slate-50 border border-slate-200 hover:border-blue-700 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 overflow-visible transition-colors group ${className}`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-zinc-950 group-hover:text-blue-700 transition-colors break-words">
          {label}
        </p>
        <p className="text-xs text-slate-500 break-words">{description}</p>
      </div>
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-950 group-hover:bg-blue-700 text-white text-xs font-semibold transition-colors shrink-0">
        <span>Visit</span>
        <ExternalLink className="w-3.5 h-3.5" />
      </span>
    </a>
  );
};
