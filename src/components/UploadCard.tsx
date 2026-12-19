import React, { useState } from 'react';
import {
  Heart,
  Bookmark,
  Download,
  Package,
  Trash2,
  User as UserIcon,
  ShieldCheck,
  ShieldAlert,
  Star,
  BadgeCheck,
  Award,
} from 'lucide-react';
import type { PublicUpload } from '../types';
import { UPLOAD_CATEGORY_LABELS } from '../utils/uploadsService';

interface UploadCardProps {
  upload: PublicUpload;
  canDelete?: boolean;
  busyActionId?: string | null;
  onSelect: (upload: PublicUpload) => void;
  onToggleLike: (upload: PublicUpload) => void;
  onToggleSave: (upload: PublicUpload) => void;
  onDelete?: (upload: PublicUpload) => void;
  onOpenAuthor?: (userId: string) => void;
}

export const UploadCard: React.FC<UploadCardProps> = ({
  upload,
  canDelete = false,
  busyActionId,
  onSelect,
  onToggleLike,
  onToggleSave,
  onDelete,
  onOpenAuthor,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const hasImage = Boolean(upload.thumbnailUrl) && !imgFailed;
  const isBusy = busyActionId === upload.id;

  return (
    <article className="group rounded-sm border border-slate-200 hover:border-zinc-950 bg-white overflow-hidden flex flex-col justify-between transition-colors">
      <div>
        <button
          type="button"
          onClick={() => onSelect(upload)}
          className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 border-b border-slate-200 block text-left"
        >
          {hasImage ? (
            <img
              src={upload.thumbnailUrl}
              alt={upload.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-zinc-950 flex flex-col items-center justify-center gap-2 px-4 text-center">
              <Package className="w-7 h-7 text-blue-500" />
              <span className="text-xs font-mono text-slate-300 truncate max-w-full">
                {UPLOAD_CATEGORY_LABELS[upload.category]} · v{upload.version}
              </span>
            </div>
          )}

          {upload.status !== 'approved' && (
            <span
              className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-sm text-[10px] font-mono font-bold uppercase tracking-wider ${
                upload.status === 'pending'
                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                  : 'bg-rose-100 text-rose-900 border border-rose-300'
              }`}
            >
              {upload.status === 'pending' ? 'Pending Review' : 'Rejected'}
            </span>
          )}
        </button>

        <div className="p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500 tabular-nums">
            <span className="text-blue-700 font-medium truncate">
              {UPLOAD_CATEGORY_LABELS[upload.category]} · v{upload.version}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {upload.featured && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-700"
                  title="Featured by Admin"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Featured</span>
                </span>
              )}
              {upload.fileSize && <span>{upload.fileSize}</span>}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelect(upload)}
            className="text-left block w-full"
          >
            <h3 className="font-display text-base font-bold text-zinc-950 group-hover:text-blue-700 transition-colors line-clamp-1 flex items-center gap-1.5">
              <span className="truncate">{upload.title}</span>
              {upload.verified && (
                <BadgeCheck
                  className="w-4 h-4 text-blue-700 shrink-0"
                  aria-label="Verified by Admin"
                />
              )}
            </h3>
          </button>

          <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
            {upload.description}
          </p>

          {/* Meta stats row */}
          <div className="pt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1" title="Downloads">
                <Download className="w-3 h-3 text-slate-400" />
                <span>{upload.downloadsCount}</span>
              </span>
              {upload.ratingCount > 0 && (
                <span className="inline-flex items-center gap-1 text-zinc-800" title="Average rating">
                  <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                  <span>
                    {upload.ratingAvg.toFixed(1)} ({upload.ratingCount})
                  </span>
                </span>
              )}
            </div>

            {upload.scanVerdict && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold shrink-0 ${
                  upload.scanVerdict === 'CLEAN' || upload.scanVerdict === 'LOW_RISK'
                    ? 'text-emerald-700'
                    : upload.scanVerdict === 'SUSPICIOUS'
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
                title={
                  typeof upload.scanRiskScore === 'number'
                    ? `Automated scan risk score: ${upload.scanRiskScore}/100`
                    : 'Automated security scan verdict'
                }
              >
                {upload.scanVerdict === 'CLEAN' || upload.scanVerdict === 'LOW_RISK' ? (
                  <ShieldCheck className="w-3.5 h-3.5" />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" />
                )}
                <span>{upload.scanVerdict === 'LOW_RISK' ? 'LOW RISK' : upload.scanVerdict}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-500 pt-0.5">
            <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            {onOpenAuthor && upload.userId ? (
              <button
                type="button"
                onClick={() => onOpenAuthor(upload.userId)}
                className="truncate font-medium text-zinc-800 hover:text-blue-700 hover:underline text-left"
              >
                {upload.ownerName}
              </button>
            ) : (
              <span className="truncate font-medium text-zinc-800">{upload.ownerName}</span>
            )}
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums shrink-0">
              {new Date(upload.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>
      </div>

      <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onToggleLike(upload)}
            aria-pressed={upload.likedByMe}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm border text-xs font-medium transition-colors tabular-nums disabled:opacity-50 ${
              upload.likedByMe
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-200 text-slate-700 hover:border-zinc-950'
            }`}
            title={upload.likedByMe ? 'Unlike upload' : 'Like upload'}
          >
            <Heart className={`w-3.5 h-3.5 ${upload.likedByMe ? 'fill-current' : ''}`} />
            <span>{upload.likesCount}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onToggleSave(upload)}
            aria-pressed={upload.savedByMe}
            className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm border text-xs font-medium transition-colors disabled:opacity-50 ${
              upload.savedByMe
                ? 'bg-blue-50 border-blue-200 text-blue-700'
                : 'bg-white border-slate-200 text-slate-700 hover:border-zinc-950'
            }`}
            title={upload.savedByMe ? 'Remove from saved' : 'Save upload'}
          >
            <Bookmark className={`w-3.5 h-3.5 ${upload.savedByMe ? 'fill-current' : ''}`} />
            <span>{upload.savedByMe ? 'Saved' : 'Save'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {canDelete && onDelete && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDelete(upload)}
              className="min-h-[36px] inline-flex items-center justify-center px-2.5 py-1.5 rounded-sm border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-medium transition-colors disabled:opacity-50"
              title="Delete upload"
              aria-label={`Delete ${upload.title}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelect(upload)}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Open</span>
          </button>
        </div>
      </div>
    </article>
  );
};
