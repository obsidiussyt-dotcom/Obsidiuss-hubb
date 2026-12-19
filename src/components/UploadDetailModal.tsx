import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Heart,
  Bookmark,
  Download,
  Package,
  Trash2,
  User as UserIcon,
  ExternalLink,
  Copy,
  ShieldCheck,
  ShieldAlert,
  Star,
  BadgeCheck,
  Award,
  MessageSquare,
  Send,
  LogIn,
} from 'lucide-react';
import type { PublicUpload, UploadComment } from '../types';
import {
  UPLOAD_CATEGORY_LABELS,
  incrementUploadDownload,
  fetchUploadComments,
  addUploadComment,
  deleteUploadComment,
  setUploadRating,
} from '../utils/uploadsService';
import { UserAvatar } from './UserAvatar';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useAdGate, triggerAnchorDownload } from '../context/AdGateContext';

interface UploadDetailModalProps {
  upload: PublicUpload | null;
  canDelete: boolean;
  busy?: boolean;
  onClose: () => void;
  onToggleLike: (upload: PublicUpload) => void;
  onToggleSave: (upload: PublicUpload) => void;
  onDelete: (upload: PublicUpload) => void;
  onOpenAuthor?: (userId: string) => void;
  onUploadUpdated?: (uploadId: string, patch: Partial<PublicUpload>) => void;
}

export const UploadDetailModal: React.FC<UploadDetailModalProps> = ({
  upload,
  canDelete,
  busy = false,
  onClose,
  onToggleLike,
  onToggleSave,
  onDelete,
  onOpenAuthor,
  onUploadUpdated,
}) => {
  const { user, displayName, avatarUrl, openAuthModal } = useAuth();
  const { isAdmin } = useData();
  const { showToast } = useToast();
  const { requestDownload } = useAdGate();

  const [imgFailed, setImgFailed] = useState(false);
  const [comments, setComments] = useState<UploadComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsSchemaMissing, setCommentsSchemaMissing] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [savingRating, setSavingRating] = useState(false);

  const loadComments = useCallback(async (uploadId: string) => {
    setLoadingComments(true);
    try {
      const res = await fetchUploadComments(uploadId);
      setComments(res.comments);
      setCommentsSchemaMissing(res.schemaMissing);
    } catch {
      setComments([]);
    } finally {
      setLoadingComments(false);
    }
  }, []);

  useEffect(() => {
    setImgFailed(false);
    setCommentDraft('');
    setHoverStar(0);
    if (upload?.id) {
      void loadComments(upload.id);
    } else {
      setComments([]);
    }
  }, [upload?.id, loadComments]);

  useEffect(() => {
    if (!upload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [upload, onClose]);

  if (!upload) return null;

  const hasImage = Boolean(upload.thumbnailUrl) && !imgFailed;
  const isLocalFile = upload.downloadUrl.startsWith('/files/');
  const downloadHref = isLocalFile ? `${upload.downloadUrl}?download=1` : upload.downloadUrl;

  const handleDownloadClick = () => {
    requestDownload(upload.title, () => {
      const nextOptimistic = upload.downloadsCount + 1;
      onUploadUpdated?.(upload.id, { downloadsCount: nextOptimistic });
      void incrementUploadDownload(upload.id).then((serverCount) => {
        if (typeof serverCount === 'number' && serverCount >= 0) {
          onUploadUpdated?.(upload.id, { downloadsCount: serverCount });
        }
      });
      triggerAnchorDownload(upload.downloadUrl, isLocalFile);
    });
  };

  const handleRate = async (stars: number) => {
    if (!user) {
      showToast('Sign in to rate public uploads.', 'info');
      openAuthModal('signin');
      return;
    }
    setSavingRating(true);
    try {
      await setUploadRating(upload.id, stars);
      const prevCount = upload.ratingCount;
      const prevAvg = upload.ratingAvg;
      const prevMine = upload.myRating;
      let nextCount = prevCount;
      let nextSum = prevAvg * prevCount;
      if (prevMine === null) {
        nextCount += 1;
        nextSum += stars;
      } else {
        nextSum = nextSum - prevMine + stars;
      }
      const nextAvg = nextCount > 0 ? Math.round((nextSum / nextCount) * 10) / 10 : 0;
      onUploadUpdated?.(upload.id, {
        myRating: stars,
        ratingCount: nextCount,
        ratingAvg: nextAvg,
      });
      showToast(`Rated ${stars} out of 5 stars.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save rating.', 'error');
    } finally {
      setSavingRating(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('signin');
      return;
    }
    const text = commentDraft.trim();
    if (!text) return;
    setSubmittingComment(true);
    try {
      const created = await addUploadComment(upload.id, text, displayName, avatarUrl);
      setComments((prev) => [created, ...prev]);
      setCommentDraft('');
      showToast('Comment posted.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to post comment.', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteUploadComment(commentId, isAdmin);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      showToast('Comment deleted.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete comment.', 'error');
    }
  };

  const displayStarValue = hoverStar || upload.myRating || 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-detail-title"
    >
      <div
        className="animate-modal-pop w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-sm bg-white border border-slate-300 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-950 border-b border-slate-200">
          {hasImage ? (
            <img
              src={upload.thumbnailUrl}
              alt={upload.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-300">
              <Package className="w-10 h-10 text-blue-500" />
              <span className="text-xs font-mono">
                {UPLOAD_CATEGORY_LABELS[upload.category]} · v{upload.version}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm bg-zinc-950/80 hover:bg-zinc-950 text-white border border-zinc-700 transition-colors"
            aria-label="Close upload details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-700 font-medium tabular-nums">
                <span>
                  {UPLOAD_CATEGORY_LABELS[upload.category]} · v{upload.version}
                  {upload.fileSize ? ` · ${upload.fileSize}` : ''}
                </span>
                {upload.featured && (
                  <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                    <Award className="w-3.5 h-3.5" />
                    FEATURED
                  </span>
                )}
              </div>

              <h2
                id="upload-detail-title"
                className="font-display text-xl sm:text-2xl font-bold text-zinc-950 flex items-center gap-2 flex-wrap"
              >
                <span>{upload.title}</span>
                {upload.verified && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-blue-700">
                    <BadgeCheck className="w-4 h-4" />
                    <span>VERIFIED</span>
                  </span>
                )}
              </h2>

              <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {onOpenAuthor && upload.userId ? (
                  <button
                    type="button"
                    onClick={() => onOpenAuthor(upload.userId)}
                    className="text-zinc-900 font-semibold hover:text-blue-700 hover:underline"
                  >
                    {upload.ownerName}
                  </button>
                ) : (
                  <span className="text-zinc-900 font-medium">{upload.ownerName}</span>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {new Date(upload.createdAt).toLocaleDateString()}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-zinc-800 inline-flex items-center gap-1">
                  <Download className="w-3 h-3 text-slate-400" />
                  {upload.downloadsCount} download{upload.downloadsCount === 1 ? '' : 's'}
                </span>
                {upload.scanVerdict && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-semibold ${
                        upload.scanVerdict === 'CLEAN' || upload.scanVerdict === 'LOW_RISK'
                          ? 'text-emerald-700'
                          : upload.scanVerdict === 'SUSPICIOUS'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {upload.scanVerdict === 'CLEAN' || upload.scanVerdict === 'LOW_RISK' ? (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      <span>
                        Scan: {upload.scanVerdict}
                        {typeof upload.scanRiskScore === 'number'
                          ? ` (${upload.scanRiskScore}/100)`
                          : ''}
                      </span>
                    </span>
                  </>
                )}
              </p>
            </div>

            {downloadHref && (
              <button
                type="button"
                onClick={handleDownloadClick}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-sm bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {isLocalFile ? <Download className="w-4 h-4" /> : <ExternalLink className="w-4 h-4" />}
                <span>Download File</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 font-mono">
              Description
            </h3>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {upload.description}
            </p>
          </div>

          {upload.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
              {upload.tags.map((tag, idx) => (
                <React.Fragment key={tag}>
                  <span>{tag}</span>
                  {idx < upload.tags.length - 1 && (
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          {upload.sha256 && (
            <div className="p-3 rounded-sm bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">SHA-256 Checksum</p>
                <p className="font-mono text-xs text-zinc-900 truncate">{upload.sha256}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(upload.sha256).then(
                    () => showToast('SHA-256 copied.', 'success'),
                    () => showToast('Copy failed.', 'error')
                  );
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-sm border border-slate-200 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-800 inline-flex items-center gap-1 shrink-0"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            </div>
          )}

          {/* Action Bar: Like, Save, Delete */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleLike(upload)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border text-xs font-semibold transition-colors tabular-nums disabled:opacity-50 ${
                  upload.likedByMe
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-white border-slate-300 text-zinc-900 hover:border-zinc-950'
                }`}
              >
                <Heart className={`w-4 h-4 ${upload.likedByMe ? 'fill-current' : ''}`} />
                <span>
                  {upload.likedByMe ? 'Liked' : 'Like'} ({upload.likesCount})
                </span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleSave(upload)}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border text-xs font-semibold transition-colors disabled:opacity-50 ${
                  upload.savedByMe
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-slate-300 text-zinc-900 hover:border-zinc-950'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${upload.savedByMe ? 'fill-current' : ''}`} />
                <span>{upload.savedByMe ? 'Saved' : 'Save'}</span>
              </button>
            </div>

            {canDelete && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onDelete(upload)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Upload</span>
              </button>
            )}
          </div>

          {/* Star Rating Section */}
          <div className="p-4 rounded-sm border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-zinc-950">Rate this upload</p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                {upload.ratingCount > 0
                  ? `${upload.ratingAvg.toFixed(1)} average from ${upload.ratingCount} rating${
                      upload.ratingCount === 1 ? '' : 's'
                    }`
                  : 'No ratings yet — be the first to rate'}
              </p>
            </div>
            <div
              className="flex items-center gap-1"
              onMouseLeave={() => setHoverStar(0)}
              role="group"
              aria-label="Star rating"
            >
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  disabled={savingRating}
                  onMouseEnter={() => setHoverStar(star)}
                  onClick={() => void handleRate(star)}
                  className="p-1 text-slate-300 hover:text-amber-500 disabled:opacity-50"
                  aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                >
                  <Star
                    className={`w-5 h-5 transition-colors ${
                      star <= displayStarValue
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Comments Section */}
          <section className="space-y-4 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-950 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
              <span>Comments ({comments.length})</span>
            </h3>

            {commentsSchemaMissing && (
              <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded-sm">
                Run migration <code className="font-mono">20261218000007_upload_reviews_downloads_admin.sql</code> in Supabase to enable upload comments and ratings.
              </p>
            )}

            {user ? (
              <form onSubmit={handlePostComment} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={1500}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Share feedback, setup tips, or a review..."
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700"
                />
                <button
                  type="submit"
                  disabled={submittingComment || !commentDraft.trim()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingComment ? 'Posting...' : 'Post'}</span>
                </button>
              </form>
            ) : (
              <div className="p-3 rounded-sm border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <p className="text-xs text-slate-600">Sign in to leave a comment or star rating.</p>
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-sm bg-zinc-950 text-white text-xs font-semibold shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            )}

            {loadingComments ? (
              <p className="text-xs text-slate-400 py-3">Loading comments...</p>
            ) : comments.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No comments yet. Start the discussion about this upload.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-sm">
                {comments.map((c) => {
                  const canRemove = Boolean(isAdmin || (user && user.id === c.userId));
                  return (
                    <div key={c.id} className="p-3.5 flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenAuthor?.(c.userId)}
                        className="shrink-0"
                      >
                        <UserAvatar
                          name={c.authorName}
                          src={c.authorAvatar}
                          sizeClass="w-8 h-8 text-xs rounded-sm"
                        />
                      </button>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenAuthor?.(c.userId)}
                              className="text-xs font-bold text-zinc-950 hover:text-blue-700 truncate"
                            >
                              {c.authorName}
                            </button>
                            <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                              {new Date(c.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          {canRemove && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteComment(c.id)}
                              className="p-1 text-slate-400 hover:text-rose-700"
                              title="Delete comment"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                          {c.content}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
