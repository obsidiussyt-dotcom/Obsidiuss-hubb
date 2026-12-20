import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  VolumeX,
  Volume2,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { UserAvatar } from '../UserAvatar';
import {
  fetchChatRooms,
  fetchProfiles,
  fetchChatMutes,
  updateChatGroup,
  deleteChatGroup,
  updateMemberRole,
  muteMember,
  unmuteMember,
} from '../../utils/chatApi';
import type { ChatGroup, ChatMuteRecord, UserProfile } from '../../types';

const MUTE_DURATIONS: Array<{ label: string; minutes: number | null }> = [
  { label: '15 min', minutes: 15 },
  { label: '1 hour', minutes: 60 },
  { label: '24 hours', minutes: 60 * 24 },
  { label: '7 days', minutes: 60 * 24 * 7 },
  { label: 'Permanent', minutes: null },
];

export const AdminCommunityPanel: React.FC = () => {
  const { user, session } = useAuth();
  const { isAdmin, getAdminHeaders } = useData();
  const { showToast } = useToast();
  const token = session?.access_token || null;

  const [subTab, setSubTab] = useState<'groups' | 'members' | 'mutes'>('groups');
  const [rooms, setRooms] = useState<ChatGroup[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [mutes, setMutes] = useState<ChatMuteRecord[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Mute modal state
  const [muteTarget, setMuteTarget] = useState<UserProfile | null>(null);
  const [muteGroupId, setMuteGroupId] = useState<string>('');
  const [muteDurationMinutes, setMuteDurationMinutes] = useState<number | null>(60);
  const [muteReason, setMuteReason] = useState('');

  const canManage = Boolean(isAdmin || token);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAdminHeaders();
      const [roomRes, profRes, muteList] = await Promise.all([
        fetchChatRooms(token),
        fetchProfiles(token),
        fetchChatMutes(token, headers),
      ]);
      setRooms(Array.isArray(roomRes.rooms) ? roomRes.rooms.filter((r) => r.kind === 'group') : []);
      setProfiles(Array.isArray(profRes.profiles) ? profRes.profiles : []);
      setMutes(Array.isArray(muteList) ? muteList : []);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to load groups and members.', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, getAdminHeaders, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeMutesByUser = useMemo(() => {
    const map = new Map<string, ChatMuteRecord[]>();
    const now = Date.now();
    for (const m of mutes) {
      if (m.mutedUntil && Date.parse(m.mutedUntil) <= now) continue;
      const list = map.get(m.userId) || [];
      list.push(m);
      map.set(m.userId, list);
    }
    return map;
  }, [mutes]);

  const activeMutesCount = useMemo(() => {
    const now = Date.now();
    return mutes.filter((m) => !m.mutedUntil || Date.parse(m.mutedUntil) > now).length;
  }, [mutes]);

  const filteredProfiles = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.bio.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q)
    );
  }, [profiles, memberSearch]);

  const profileById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const p of profiles) map.set(p.id, p);
    return map;
  }, [profiles]);

  const roomById = useMemo(() => {
    const map = new Map<string, ChatGroup>();
    for (const r of rooms) map.set(r.id, r);
    return map;
  }, [rooms]);

  const handleToggleVisibility = async (room: ChatGroup) => {
    if (!token) {
      showToast('Sign in with your Supabase admin account to change room visibility.', 'info');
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
    if (!token) {
      showToast('Sign in with your Supabase admin account to delete groups.', 'info');
      return;
    }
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
    if (!canManage) {
      showToast('Admin access required to update roles.', 'info');
      return;
    }
    const nextRole = profile.role === 'admin' ? 'member' : 'admin';
    setBusyId(profile.id);
    try {
      const updated = await updateMemberRole(token, profile.id, nextRole, getAdminHeaders());
      setProfiles((prev) => prev.map((p) => (p.id === profile.id ? updated : p)));
      showToast(`${profile.displayName} is now ${nextRole}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to change role.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openMuteDialog = (profile: UserProfile) => {
    setMuteTarget(profile);
    setMuteGroupId('');
    setMuteDurationMinutes(60);
    setMuteReason('');
  };

  const handleConfirmMute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteTarget) return;
    setBusyId(muteTarget.id);
    try {
      const res = await muteMember(
        token,
        {
          userId: muteTarget.id,
          groupId: muteGroupId || null,
          durationMinutes: muteDurationMinutes,
          reason: muteReason.trim(),
        },
        getAdminHeaders()
      );
      setMutes(res.mutes);
      const label = muteGroupId
        ? `in ${roomById.get(muteGroupId)?.name || 'room'}`
        : 'across all chat rooms';
      showToast(`Muted ${muteTarget.displayName} ${label}.`, 'success');
      setMuteTarget(null);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to mute member.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnmute = async (userId: string, name: string, groupId?: string | null) => {
    setBusyId(`${userId}_${groupId || 'all'}`);
    try {
      const next = await unmuteMember(token, userId, groupId || null, getAdminHeaders());
      setMutes(next);
      showToast(
        groupId
          ? `Unmuted ${name} in ${roomById.get(groupId)?.name || 'room'}.`
          : `Unmuted ${name}.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to unmute member.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Chat Groups, Members &amp; Mutes
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Manage room visibility, assign roles, and mute or unmute members globally or per room.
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
          You are unlocked via admin passcode. Muting and role updates work immediately; sign in with your confirmed Supabase admin account (<code className="font-mono">obsidiussyt@gmail.com</code>) to also edit group visibility or delete rooms.
        </div>
      )}

      <div className="flex items-center gap-6 border-b border-slate-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('groups')}
          className={`pb-2.5 text-xs font-semibold border-b-2 -mb-px inline-flex items-center gap-1.5 whitespace-nowrap ${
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
          className={`pb-2.5 text-xs font-semibold border-b-2 -mb-px inline-flex items-center gap-1.5 whitespace-nowrap ${
            subTab === 'members'
              ? 'border-blue-700 text-zinc-950'
              : 'border-transparent text-slate-500 hover:text-zinc-950'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Members ({profiles.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('mutes')}
          className={`pb-2.5 text-xs font-semibold border-b-2 -mb-px inline-flex items-center gap-1.5 whitespace-nowrap ${
            subTab === 'mutes'
              ? 'border-blue-700 text-zinc-950'
              : 'border-transparent text-slate-500 hover:text-zinc-950'
          }`}
        >
          <VolumeX className="w-3.5 h-3.5" />
          <span>Muted ({activeMutesCount})</span>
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
      ) : subTab === 'members' ? (
        <div className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search members by name, bio, or role..."
              className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-sm border border-slate-300 bg-white text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
            />
          </div>

          {filteredProfiles.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-sm bg-white">
              No matching member profiles found.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-sm bg-white divide-y divide-slate-200">
              {filteredProfiles.map((p) => {
                const isSelf = Boolean(user && user.id === p.id);
                const busy = busyId === p.id || busyId === `${p.id}_all`;
                const userMutes = activeMutesByUser.get(p.id) || [];
                const isGlobalMuted = userMutes.some((m) => !m.groupId);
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
                        <div className="flex flex-wrap items-center gap-2">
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
                          {userMutes.length > 0 && (
                            <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-sm border bg-amber-50 border-amber-300 text-amber-800 inline-flex items-center gap-1">
                              <VolumeX className="w-3 h-3" />
                              {isGlobalMuted ? 'Muted (All)' : `Muted (${userMutes.length})`}
                            </span>
                          )}
                          {isSelf && <span className="text-[11px] text-slate-400">(You)</span>}
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {p.bio || 'No bio yet'} · Joined{' '}
                          {new Date(p.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {userMutes.length > 0 ? (
                          <button
                            type="button"
                            disabled={busy || !canManage}
                            onClick={() => void handleUnmute(p.id, p.displayName)}
                            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-sm border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold disabled:opacity-50"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Unmute</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy || !canManage}
                            onClick={() => openMuteDialog(p)}
                            className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-sm border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold disabled:opacity-50"
                          >
                            <VolumeX className="w-3.5 h-3.5" />
                            <span>Mute</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || !canManage}
                          onClick={() => void handleToggleRole(p)}
                          className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-sm border text-xs font-semibold disabled:opacity-50 ${
                            p.role === 'admin'
                              ? 'border-slate-300 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700'
                              : 'border-blue-700 bg-blue-50 text-blue-800 hover:bg-blue-100'
                          }`}
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>{p.role === 'admin' ? 'Demote' : 'Make Admin'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : activeMutesCount === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 border border-slate-200 rounded-sm bg-white">
          No members are currently muted. Use the Members tab to mute disruptive accounts globally or in a specific room.
        </div>
      ) : (
        <div className="border border-slate-200 rounded-sm bg-white divide-y divide-slate-200">
          {mutes
            .filter((m) => !m.mutedUntil || Date.parse(m.mutedUntil) > Date.now())
            .map((m) => {
              const prof = profileById.get(m.userId);
              const name = prof?.displayName || m.userId.slice(0, 8);
              const scope = m.groupId
                ? `Room: ${roomById.get(m.groupId)?.name || m.groupId.slice(0, 8)}`
                : 'Global (all chat rooms)';
              const expiry = m.mutedUntil
                ? `Until ${new Date(m.mutedUntil).toLocaleString()}`
                : 'Permanent';
              const busy = busyId === `${m.userId}_${m.groupId || 'all'}`;
              return (
                <div
                  key={m.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      name={name}
                      src={prof?.avatarUrl || ''}
                      sizeClass="w-10 h-10 text-xs rounded-sm"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-bold text-zinc-950 truncate">
                          {name}
                        </p>
                        <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded-sm border bg-amber-50 border-amber-300 text-amber-800">
                          {scope}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {expiry}
                        {m.reason ? ` · Reason: ${m.reason}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !canManage}
                    onClick={() => void handleUnmute(m.userId, name, m.groupId)}
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-sm border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Unmute</span>
                  </button>
                </div>
              );
            })}
        </div>
      )}

      {muteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
          onClick={() => setMuteTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleConfirmMute(e)}
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-pop w-full max-w-md rounded-sm bg-white border border-slate-300 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <VolumeX className="w-4 h-4 text-amber-700" />
                <h3 className="font-display text-sm font-bold text-zinc-950">
                  Mute {muteTarget.displayName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="text-slate-400 hover:text-zinc-950"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Scope</label>
              <select
                value={muteGroupId}
                onChange={(e) => setMuteGroupId(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-sm border border-slate-300 bg-white text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
              >
                <option value="">All chat rooms (Global mute)</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    Only in #{r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Duration</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {MUTE_DURATIONS.map((d) => {
                  const selected = muteDurationMinutes === d.minutes;
                  return (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setMuteDurationMinutes(d.minutes)}
                      className={`min-h-[34px] px-2 rounded-sm border text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'bg-zinc-950 border-zinc-950 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:border-zinc-950'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Reason (shown to muted member)
              </label>
              <input
                type="text"
                maxLength={300}
                value={muteReason}
                onChange={(e) => setMuteReason(e.target.value)}
                placeholder="e.g., Spamming links in General chat"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-sm border border-slate-300 bg-white text-xs text-zinc-950 focus:outline-none focus:border-blue-700"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="min-h-[36px] px-3 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === muteTarget.id}
                className="min-h-[36px] px-4 rounded-sm bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busyId === muteTarget.id ? 'Muting...' : 'Apply Mute'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
