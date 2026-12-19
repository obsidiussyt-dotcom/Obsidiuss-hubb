import React, { useState } from 'react';
import { X, KeyRound } from 'lucide-react';
import { joinGroupByCode } from '../utils/chatApi';

interface JoinGroupModalProps {
  isOpen: boolean;
  token: string | null;
  onClose: () => void;
  onJoined: (groupId: string, name: string) => void;
}

export const JoinGroupModal: React.FC<JoinGroupModalProps> = ({
  isOpen,
  token,
  onClose,
  onJoined,
}) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Please sign in first.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await joinGroupByCode(token, code.trim().toUpperCase());
      setCode('');
      onJoined(res.groupId, res.name);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to join group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-group-title"
    >
      <div
        className="animate-modal-pop w-full max-w-sm rounded-sm bg-white border border-slate-300 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="join-group-title" className="font-display text-base font-bold text-zinc-950">
            Join with Invite Code
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-zinc-950"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-900 block">Invite Code</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="ABCD1234"
                className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-sm border border-slate-300 font-mono text-sm uppercase tracking-wider text-zinc-950 focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-sm">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[38px] px-5 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Joining...' : 'Join Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
