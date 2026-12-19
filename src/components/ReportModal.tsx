import React, { useState, useEffect } from 'react';
import { X, Flag } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetId: string;
  targetTitle: string;
  targetType?: 'resource' | 'discussion' | 'comment' | 'review' | 'reel';
}

const getDefaultReason = (
  targetType: 'resource' | 'discussion' | 'comment' | 'review' | 'reel'
) => {
  switch (targetType) {
    case 'review':
    case 'comment':
      return 'Inappropriate language or harassment';
    case 'discussion':
    case 'reel':
      return 'Spam or unauthorized advertising';
    case 'resource':
    default:
      return 'Broken download link';
  }
};

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  targetId,
  targetTitle,
  targetType = 'resource',
}) => {
  const { submitReport } = useData();
  const { showToast } = useToast();
  const [reason, setReason] = useState(() => getDefaultReason(targetType));
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setReason(getDefaultReason(targetType));
      setDetails('');
    }
  }, [isOpen, targetType, targetId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitReport({
        targetType,
        targetId,
        reason,
        details: details.trim() || undefined,
      });
      showToast('Report submitted to the moderation queue.', 'success');
      setDetails('');
      onClose();
    } catch {
      showToast('Could not submit report. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const targetTypeLabel =
    targetType === 'review'
      ? 'Review'
      : targetType === 'comment'
      ? 'Comment'
      : targetType === 'discussion'
      ? 'Discussion'
      : targetType === 'reel'
      ? 'Reel'
      : 'Resource';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[92dvh] rounded-lg border border-slate-200 shadow-lg bg-white text-slate-800 flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-rose-50 text-rose-600 border border-rose-200">
              <Flag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">Report {targetTypeLabel}</h3>
              <p className="text-xs text-slate-500 truncate max-w-[240px]">
                Target: {targetTitle}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md bg-slate-100 text-slate-500 hover:text-zinc-950 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-800 mb-1.5">
              Reason for Report
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full px-3 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs focus:bg-white focus:outline-none focus:border-blue-700 transition-colors"
            >
              <option value="Broken download link">Broken or offline download link</option>
              <option value="Malicious or corrupted file">Malicious or corrupted file</option>
              <option value="Outdated or misleading version">Outdated or misleading version</option>
              <option value="Inappropriate language or harassment">Inappropriate language or harassment</option>
              <option value="Spam or unauthorized advertising">Spam or unauthorized advertising</option>
              <option value="Other concern">Other concern</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-800 mb-1.5">
              Additional Details (Optional)
            </label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Provide extra context for reviewers"
              className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 resize-none transition-colors"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-medium text-slate-600 hover:text-zinc-950 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Send Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
