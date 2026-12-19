import React, { useState, useRef } from 'react';
import { X, Upload, Lock, Globe } from 'lucide-react';
import { createChatGroup, uploadAvatarFile } from '../utils/chatApi';
import { UserAvatar } from './UserAvatar';
import type { ChatGroup } from '../types';

interface CreateGroupModalProps {
  isOpen: boolean;
  token: string | null;
  onClose: () => void;
  onCreated: (room: ChatGroup) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  isOpen,
  token,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setError('');
    setUploadingAvatar(true);
    try {
      const url = await uploadAvatarFile(token, file);
      setAvatarUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload group image.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Please sign in first.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const room = await createChatGroup(token, {
        name: name.trim(),
        description: description.trim(),
        visibility,
        avatarUrl: avatarUrl.trim(),
      });
      setName('');
      setDescription('');
      setVisibility('public');
      setAvatarUrl('');
      onCreated(room);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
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
      aria-labelledby="create-group-title"
    >
      <div
        className="animate-modal-pop w-full max-w-md rounded-sm bg-white border border-slate-300 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="create-group-title" className="font-display text-base font-bold text-zinc-950">
            Create Group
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
          <div className="flex items-center gap-4">
            <UserAvatar
              name={name || 'Group'}
              src={avatarUrl}
              sizeClass="w-14 h-14 text-lg rounded-sm"
            />
            <div className="flex-1 space-y-1.5">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileRef.current?.click()}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-zinc-900"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingAvatar ? 'Uploading...' : 'Upload icon'}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarPick(e)}
                className="hidden"
              />
              <p className="text-[11px] text-slate-500">Optional. PNG, JPEG, WEBP, or GIF up to 2 MB.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-900 block">Group Name</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mod Developers"
              className="w-full min-h-[40px] px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-900 block">Description</label>
            <textarea
              rows={2}
              maxLength={400}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this group about?"
              className="w-full px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700 resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-900 block">Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm border text-xs font-semibold transition-colors ${
                  visibility === 'public'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-zinc-950'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Public</span>
              </button>
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm border text-xs font-semibold transition-colors ${
                  visibility === 'private'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-zinc-950'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Invite Only</span>
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-sm">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[38px] px-5 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
