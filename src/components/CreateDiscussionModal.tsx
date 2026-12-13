import React, { useState } from 'react';
import { X, MessageSquarePlus } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Discussion } from '../types';

interface CreateDiscussionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const CreateDiscussionModal: React.FC<CreateDiscussionModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { addDiscussion } = useData();
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<Discussion['category']>('General');
  const [tagsInput, setTagsInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      showToast('Please provide a title and topic content.', 'error');
      return;
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    setSubmitting(true);
    try {
      await addDiscussion({
        title: title.trim(),
        content: content.trim(),
        category,
        tags: tags.length > 0 ? tags : ['General'],
      });
      showToast('Discussion topic published.', 'success');
      setTitle('');
      setContent('');
      setTagsInput('');
      onSuccess();
      onClose();
    } catch {
      showToast('Failed to post discussion. Please verify your session.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl rounded-lg border border-slate-200 shadow-lg bg-white text-slate-800 overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
              <MessageSquarePlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">Start New Discussion</h3>
              <p className="text-xs text-slate-500">OBSIDIUSS HUB Forum</p>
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-800 mb-1.5">
              Topic Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Topic title"
              maxLength={120}
              className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 placeholder-slate-400 text-xs focus:bg-white focus:outline-none focus:border-blue-700 transition-colors"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-800 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Discussion['category'])}
                className="w-full px-3 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs focus:bg-white focus:outline-none focus:border-blue-700 transition-colors"
              >
                <option value="General">General Discussion</option>
                <option value="Minecraft">Minecraft Mods & Clients</option>
                <option value="Android">Android APKs & Tweaks</option>
                <option value="PC Tools">PC Software & Tools</option>
                <option value="Support">Help & Support</option>
                <option value="Suggestions">Feature Suggestions</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-800 mb-1.5">
                Tags (Comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="PVP, Sodium, FPS"
                className="w-full px-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 placeholder-slate-400 text-xs focus:bg-white focus:outline-none focus:border-blue-700 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-800 mb-1.5">
              Content
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={5}
              placeholder="Explain your topic, question, or suggestion"
              maxLength={5000}
              className="w-full px-3.5 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 resize-none transition-colors"
              required
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              Posting as{' '}
              <span className="text-blue-700 font-medium">{profile?.displayName || 'Guest'}</span>
            </span>
            <div className="flex items-center gap-2">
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
                className="px-5 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {submitting ? 'Publishing...' : 'Create Topic'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
