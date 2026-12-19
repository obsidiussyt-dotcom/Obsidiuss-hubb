import React from 'react';
import { X, MessageSquare, Shield, User as UserIcon } from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import type { UserProfile } from '../types';

interface MemberProfileModalProps {
  profile: UserProfile | null;
  currentUserId?: string | null;
  isOnline?: boolean;
  onClose: () => void;
  onStartDm: (targetUserId: string) => void;
  onOpenProfile?: (userId: string) => void;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({
  profile,
  currentUserId,
  isOnline,
  onClose,
  onStartDm,
  onOpenProfile,
}) => {
  if (!profile) return null;

  const isMe = Boolean(currentUserId && currentUserId === profile.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-profile-title"
    >
      <div
        className="animate-modal-pop w-full max-w-sm rounded-sm bg-white border border-slate-300 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <span className="text-xs font-mono uppercase tracking-wider text-slate-500">
            Member Profile
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-zinc-950"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center gap-4">
            <UserAvatar
              src={profile.avatarUrl}
              name={profile.displayName}
              sizeClass="w-16 h-16 text-xl rounded-sm"
              online={isOnline}
            />
            <div className="min-w-0 space-y-1">
              <h2
                id="member-profile-title"
                className="font-display text-lg font-bold text-zinc-950 truncate"
              >
                {profile.displayName}
              </h2>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                {profile.role === 'admin' ? (
                  <>
                    <Shield className="w-3.5 h-3.5 text-blue-700" />
                    <span className="font-semibold text-zinc-950">Admin</span>
                  </>
                ) : (
                  <span>Member</span>
                )}
                {typeof isOnline === 'boolean' && (
                  <span className={isOnline ? 'text-emerald-700' : 'text-slate-400'}>
                    · {isOnline ? 'Online' : 'Offline'}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-1.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Bio</p>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
              {profile.bio || 'No bio added yet.'}
            </p>
          </div>

          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            Joined {new Date(profile.createdAt).toLocaleDateString()}
          </p>

          <div className="space-y-2">
            {onOpenProfile && (
              <button
                type="button"
                onClick={() => {
                  onOpenProfile(profile.id);
                  onClose();
                }}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-zinc-950 text-xs font-semibold transition-colors"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span>View Full Profile &amp; Uploads</span>
              </button>
            )}
            {!isMe && (
              <button
                type="button"
                onClick={() => {
                  onStartDm(profile.id);
                  onClose();
                }}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Send Direct Message</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
