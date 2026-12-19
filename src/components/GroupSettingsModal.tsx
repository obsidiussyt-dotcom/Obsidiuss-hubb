import React, { useState, useEffect, useRef } from 'react';
import { X, Upload, Globe, Lock, RefreshCw, UserX, Copy, Check } from 'lucide-react';
import { updateChatGroup, uploadAvatarFile, kickGroupMember } from '../utils/chatApi';
import { UserAvatar } from './UserAvatar';
import type { ChatGroup, ChatGroupMember } from '../types';

interface GroupSettingsModalProps {
  isOpen: boolean;
  room: ChatGroup | null;
  members: ChatGroupMember[];
  token: string | null;
  currentUserId?: string | null;
  onClose: () => void;
  onUpdated: (updated: Partial<ChatGroup>) => void;
  onMemberKicked: (userId: string) => void;
}

export const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  isOpen,
  room,
  members,
  token,
  currentUserId,
  onClose,
  onUpdated,
  onMemberKicked,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!room) return;
    setName(room.name);
    setDescription(room.description);
    setAvatarUrl(room.avatarUrl);
    setVisibility(room.visibility);
    setInviteCode(room.inviteCode || null);
    setError('');
  }, [room, isOpen]);

  if (!isOpen || !room) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setUploading(true);
    setError('');
    try {
      const url = await uploadAvatarFile(token, file);
      setAvatarUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload icon.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const updated = await updateChatGroup(token, room.id, {
        name: name.trim(),
        description: description.trim(),
        avatarUrl: avatarUrl.trim(),
        visibility,
      });
      setInviteCode(updated.inviteCode);
      onUpdated({
        name: updated.name,
        description: updated.description,
        avatarUrl: updated.avatarUrl,
        visibility: updated.visibility,
        inviteCode: updated.inviteCode,
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save group settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateCode = async () => {
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      const updated = await updateChatGroup(token, room.id, { regenerateInviteCode: true });
      setInviteCode(updated.inviteCode);
      onUpdated({ inviteCode: updated.inviteCode });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to regenerate invite code.');
    } finally {
      setSaving(false);
    }
  };

  const handleKick = async (userId: string) => {
    if (!token) return;
    setKickingId(userId);
    setError('');
    try {
      await kickGroupMember(token, room.id, userId);
      onMemberKicked(userId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setKickingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-settings-title"
    >
      <div
        className="animate-modal-pop w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-sm bg-white border border-slate-300 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-slate-200 bg-white flex items-center justify-between">
          <h2 id="group-settings-title" className="font-display text-base font-bold text-zinc-950">
            Group Settings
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

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {error && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-sm">
              {error}
            </p>
          )}

          <div className="flex items-center gap-4">
            <UserAvatar name={name || room.name} src={avatarUrl} sizeClass="w-14 h-14 text-lg rounded-sm" />
            <div className="space-y-1">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-zinc-900"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Uploading...' : 'Change icon'}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => void handleAvatarUpload(e)}
                className="hidden"
              />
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
              className="w-full px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700 resize-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-900 block">Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`min-h-[38px] flex items-center justify-center gap-1.5 px-3 rounded-sm border text-xs font-semibold ${
                  visibility === 'public'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Public</span>
              </button>
              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`min-h-[38px] flex items-center justify-center gap-1.5 px-3 rounded-sm border text-xs font-semibold ${
                  visibility === 'private'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Invite Only</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-sm border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-slate-500">Invite Code</p>
              <p className="font-mono text-sm font-bold text-zinc-950">
                {inviteCode || 'None generated'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {inviteCode && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inviteCode).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1500);
                    });
                  }}
                  className="min-h-[32px] px-2.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-zinc-800 inline-flex items-center gap-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy</span>
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRegenerateCode()}
                className="min-h-[32px] px-2.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-zinc-800 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-semibold text-zinc-950">Members ({members.length})</p>
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-sm">
              {members.length === 0 ? (
                <p className="text-xs text-slate-400 p-3 text-center">No members yet.</p>
              ) : (
                members.map((m) => {
                  const canKick = m.role !== 'owner' && m.userId !== currentUserId;
                  return (
                    <div key={m.userId} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          name={m.profile.displayName}
                          src={m.profile.avatarUrl}
                          sizeClass="w-7 h-7 text-[10px] rounded-sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-950 truncate">
                            {m.profile.displayName}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 uppercase">{m.role}</p>
                        </div>
                      </div>
                      {canKick && (
                        <button
                          type="button"
                          disabled={kickingId === m.userId}
                          onClick={() => void handleKick(m.userId)}
                          className="min-h-[30px] inline-flex items-center gap-1 px-2.5 rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold disabled:opacity-50"
                        >
                          <UserX className="w-3 h-3" />
                          <span>{kickingId === m.userId ? '...' : 'Kick'}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-4 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] px-5 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
