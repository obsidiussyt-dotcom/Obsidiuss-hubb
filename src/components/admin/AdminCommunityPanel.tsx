import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  MessageSquare,
  Globe,
  Lock,
  Trash2,
  RefreshCw,
  Shield,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { UserAvatar } from '../UserAvatar';
import {
  fetchChatRooms,
  fetchProfiles,
  updateChatGroup,
  deleteChatGroup,
  updateMemberRole,
} from '../../utils/chatApi';
import type { ChatGroup, UserProfile } from '../../types';

export const AdminCommunityPanel: React.FC = () => {
  const { user, session } = useAuth();
  const { showToast } = useToast();
  const token = session?.access_token || null;

  const [subTab, setSubTab] = useState<'groups' | 'members'>('groups');
  const [rooms, setRooms] = useState<ChatGroup[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [roomRes, profRes] = await Promise.all([
        fetchChatRooms(token),
        fetchProfiles(token),
      ]);
      setRooms(roomRes.rooms.filter((r) => r.kind === 'group'));
      setProfiles(profRes.profiles);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to load groups and members.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleVisibility = async (room: ChatGroup) => {
    if (!token) {
      showToast('Sign in with your admin account to manage groups.', 'info');
      return;
    }
    const nextVis = room.visibility === 'private' ? 'public' : 'private';
    setBusyId(room.id);
    try {
      await updateChatGroup(token, room.id, { visibility: nextVis });
      setRooms((prev) =>
        prev.map((r) => (r.id === room.id ? { ...r, visibility: nextVis } : r))
      );
      showToast(`${room.name} is now ${nextVis}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update visibility.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteGroup = async (room: ChatGroup) => {
    if (!token) return;
    setBusyId(room.id);
    try {
      await deleteChatGroup(token, room.id);
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      setConfirmDeleteId(null);
      showToast(`Deleted group "${room.name}".`, 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete group.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleRole = async (profile: UserProfile) => {
    if (!token) {
      showToast('Sign in with your admin account to update roles.', 'info');
      return;
    }
    const nextRole = profile.role === 'admin' ? 'member' : 'admin';
    setBusyId(profile.id);
    try {
      const updated = await updateMemberRole(token, profile.id, nextRole);
      setProfiles((prev) => prev.map((p) => (p.id === profile.id ? updated : p)));
      showToast(`${profile.displayName} is now ${nextRole}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to change role.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Chat Groups &amp; Member Roles
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Manage room visibility, remove inactive groups, and assign member or admin roles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-900 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {!token && (
        <div className="p-3.5 rounded-sm border border-amber-200 bg-amber-50 text-xs text-amber-900">
          Sign in with your confirmed Supabase admin account (<code className="font-mono">obsidiussyt@gmail.com</code>) to edit group visibility, delete groups, or change member roles.
        </div>
      )}

      <div className="flex items-center gap-6 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setSubTab('groups')}
          className={`pb-2.5 text-xs font-semibold border-b-2 -mb-px inline-flex items-center gap-1.5 ${
            subTab === 'groups'
              ? 'border-blue-700 text-zinc-950'
              : 'border-transparent text-slate-500 hover:text-zinc-950'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Groups ({rooms.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('members')}
          className={`pb-2.5 text-xs font-semibold border-b-2 -mb-px inline-flex items-center gap-1.5 ${
            subTab === 'members'
              ? 'border-blue-700 text-zinc-950'
              : 'border-transparent text-slate-500 hover:text-zinc-950'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Members ({profiles.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-400 border border-slate-200 rounded-sm bg-white">
          Loading...
        </div>
      ) : subTab === 'groups' ? (
        rooms.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-sm bg-white">
            No chat groups found.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-sm bg-white divide-y divide-slate-200">
            {rooms.map((room) => {
              const busy = busyId === room.id;
              return (
                <div
                  key={room.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      name={room.name}
                      src={room.avatarUrl}
                      sizeClass="w-10 h-10 text-xs rounded-sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-display text-sm font-bold text-zinc-950 truncate">
                          {room.name}
                        </p>
                        <span className="text-[10px] font-mono uppercase text-slate-500 inline-flex items-center gap-1">
                          {room.visibility === 'private' ? (
                            <>
                              <Lock className="w-3 h-3" /> Private
                            </>
                          ) : (
                            <>
                              <Globe className="w-3 h-3" /> Public
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {room.memberCount} member{room.memberCount === 1 ? '' : 's'}
                        {room.description ? ` · ${room.description}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {room.inviteCode && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(room.inviteCode!).then(() => {
                            setCopiedId(room.id);
                            window.setTimeout(() => setCopiedId(null), 1500);
                          });
                        }}
                        className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm border border-slate-300 bg-white text-[11px] font-mono font-semibold text-zinc-800"
                      >
                        {copiedId === room.id ? (
                          <Check className="w-3 h-3 text-emerald-700" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{room.inviteCode}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy || !token}
                      onClick={() => void handleToggleVisibility(room)}
                      className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-900 disabled:opacity-50"
                    >
                      {room.visibility === 'private' ? (
                        <>
                          <Globe className="w-3.5 h-3.5" />
                          <span>Make Public</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Make Private</span>
                        </>
                      )}
                    </button>

                    {room.slug !== 'general' &&
                      (confirmDeleteId === room.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteGroup(room)}
                            className="min-h-[34px] px-2.5 rounded-sm bg-rose-600 text-white text-xs font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[34px] px-2 rounded-sm border border-slate-300 text-xs text-slate-700"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || !token}
                          onClick={() => setConfirmDeleteId(room.id)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-sm border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-50"
                          title="Delete group"
                          aria-label={`Delete ${room.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : profiles.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-sm bg-white">
          No member profiles found.
        </div>
      ) : (
        <div className="border border-slate-200 rounded-sm bg-white divide-y divide-slate-200">
          {profiles.map((p) => {
            const isSelf = Boolean(user && user.id === p.id);
            const busy = busyId === p.id;
            return (
              <div
                key={p.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    name={p.displayName}
                    src={p.avatarUrl}
                    sizeClass="w-10 h-10 text-xs rounded-sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-sm font-bold text-zinc-950 truncate">
                        {p.displayName}
                      </p>
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-sm border ${
                          p.role === 'admin'
                            ? 'bg-blue-50 border-blue-200 text-blue-800'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {p.role}
                      </span>
                      {isSelf && <span className="text-[11px] text-slate-400">(You)</span>}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {p.bio || 'No bio yet'} · Joined{' '}
                      {new Date(p.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                {!isSelf && (
                  <button
                    type="button"
                    disabled={busy || !token}
                    onClick={() => void handleToggleRole(p)}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-sm border text-xs font-semibold shrink-0 disabled:opacity-50 ${
                      p.role === 'admin'
                        ? 'border-slate-300 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700'
                        : 'border-blue-700 bg-blue-50 text-blue-800 hover:bg-blue-100'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>{p.role === 'admin' ? 'Demote to Member' : 'Make Admin'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
