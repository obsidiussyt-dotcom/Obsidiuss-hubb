import React, { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import {
  Hash,
  Lock,
  Plus,
  Users,
  Send,
  Paperclip,
  Trash2,
  Reply,
  X,
  KeyRound,
  Copy,
  Check,
  LogIn,
  LogOut,
  FileText,
  ArrowLeft,
  UserPlus,
  MessageSquare,
  Search,
  Pin,
  Settings,
  Pencil,
  Smile,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useChatAlerts } from '../context/ChatAlertsContext';
import { UserAvatar } from '../components/UserAvatar';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { JoinGroupModal } from '../components/JoinGroupModal';
import { GroupSettingsModal } from '../components/GroupSettingsModal';
import { MemberProfileModal } from '../components/MemberProfileModal';
import {
  fetchChatRooms,
  fetchGroupMembers,
  fetchProfiles,
  fetchRoomMessages,
  joinChatGroup,
  leaveChatGroup,
  deleteChatGroup,
  openDirectMessage,
  uploadChatAttachment,
  fetchChatMutes,
} from '../utils/chatApi';
import type {
  ChatGroup,
  ChatGroupMember,
  ChatMessage,
  ChatMuteRecord,
  ChatPresenceUser,
  ChatReactionSummary,
  UserProfile,
} from '../types';
import type { NavigateOptions } from '../App';

const CommunityView = lazy(() =>
  import('./CommunityView').then((m) => ({ default: m.CommunityView }))
);

interface ChatViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  initialSection?: 'chat' | 'discussions';
  selectedThreadId?: string | null;
  onThreadChange?: (threadId: string | null) => void;
  onOpenReport?: (targetId: string, title: string, type: 'discussion' | 'comment') => void;
  onOpenRules?: () => void;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
const REACTION_EMOJIS = ['👍', '❤️', '🔥', '😂', '🎉', '👀', '🚀', '✅'] as const;

function isSafeDisplayUrl(raw: string): boolean {
  if (!raw) return false;
  if (raw.startsWith('/files/') || raw.startsWith('/assets/')) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const ChatView: React.FC<ChatViewProps> = ({
  onNavigate,
  initialSection = 'chat',
  selectedThreadId = null,
  onThreadChange,
  onOpenReport,
  onOpenRules,
}) => {
  const { user, session, profileRevision, openAuthModal } = useAuth();
  const { isAdmin } = useData();
  const { showToast } = useToast();
  const { unreadByRoom, setActiveViewingRoom, markRoomRead } = useChatAlerts();
  const token = session?.access_token || null;

  const [activeSection, setActiveSection] = useState<'chat' | 'discussions'>(initialSection);
  const [rooms, setRooms] = useState<ChatGroup[]>([]);
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<ChatGroupMember[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<ChatPresenceUser[]>([]);
  const [typingNames, setTypingNames] = useState<Record<string, string>>({});
  const [activeMutes, setActiveMutes] = useState<ChatMuteRecord[]>([]);

  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const [sidebarTab, setSidebarTab] = useState<'rooms' | 'members'>('rooms');
  const [showMembersPane, setShowMembersPane] = useState(true);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [composerText, setComposerText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);

  const [pendingAttachment, setPendingAttachment] = useState<{ url: string; name: string } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectProfile, setInspectProfile] = useState<UserProfile | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<ChatGroup | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(user?.id || null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const attachInputRef = useRef<HTMLInputElement | null>(null);
  const typingStopTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const searchTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    userIdRef.current = user?.id || null;
  }, [user?.id]);

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const pinnedMessage = useMemo(() => {
    if (!activeRoom?.pinnedMessageId) return null;
    return messages.find((m) => m.id === activeRoom.pinnedMessageId) || null;
  }, [activeRoom?.pinnedMessageId, messages]);

  const onlineUserIds = useMemo(
    () => new Set(onlineUsers.map((u) => u.id)),
    [onlineUsers]
  );

  const canManageRoom = Boolean(
    activeRoom &&
      activeRoom.kind === 'group' &&
      user &&
      (isAdmin || activeRoom.createdBy === user.id)
  );

  const myActiveMute = useMemo(() => {
    if (!user || isAdmin) return null;
    const now = Date.now();
    const valid = activeMutes.filter(
      (m) => m.userId === user.id && (!m.mutedUntil || Date.parse(m.mutedUntil) > now)
    );
    const globalMute = valid.find((m) => !m.groupId);
    if (globalMute) return globalMute;
    if (selectedRoomId) {
      return valid.find((m) => m.groupId === selectedRoomId) || null;
    }
    return null;
  }, [activeMutes, user, isAdmin, selectedRoomId]);

  const mutedUserIdsInRoom = useMemo(() => {
    const now = Date.now();
    const set = new Set<string>();
    for (const m of activeMutes) {
      if (m.mutedUntil && Date.parse(m.mutedUntil) <= now) continue;
      if (!m.groupId || m.groupId === selectedRoomId) {
        set.add(m.userId);
      }
    }
    return set;
  }, [activeMutes, selectedRoomId]);

  useEffect(() => {
    if (!user || !token) {
      setActiveMutes([]);
      return;
    }
    let cancelled = false;
    void fetchChatMutes(token).then((list) => {
      if (!cancelled) setActiveMutes(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user, token]);

  useEffect(() => {
    activeRoomRef.current = selectedRoomId;
    setActiveViewingRoom(activeSection === 'chat' ? selectedRoomId : null);
    if (activeSection === 'chat' && selectedRoomId) {
      markRoomRead(selectedRoomId);
    }
    return () => {
      setActiveViewingRoom(null);
    };
  }, [selectedRoomId, activeSection, setActiveViewingRoom, markRoomRead]);

  const loadRoomsAndProfiles = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const [roomRes, profRes] = await Promise.all([
        fetchChatRooms(token),
        fetchProfiles(token),
      ]);
      if (!mountedRef.current) return;
      const safeRooms = Array.isArray(roomRes?.rooms) ? roomRes.rooms : [];
      const safeProfiles = Array.isArray(profRes?.profiles) ? profRes.profiles : [];
      setRooms(safeRooms);
      setProfiles(safeProfiles);
      setSchemaMissing(Boolean(roomRes?.schemaMissing || profRes?.schemaMissing));
      setSelectedRoomId((prev) => {
        if (prev && safeRooms.some((r) => r.id === prev)) return prev;
        return safeRooms[0]?.id || null;
      });
    } catch (err: unknown) {
      if (mountedRef.current) {
        showToast(err instanceof Error ? err.message : 'Unable to load chat rooms.', 'error');
      }
    } finally {
      if (mountedRef.current) setLoadingRooms(false);
    }
  }, [token, showToast]);

  useEffect(() => {
    mountedRef.current = true;
    void loadRoomsAndProfiles();
    return () => {
      mountedRef.current = false;
    };
  }, [loadRoomsAndProfiles]);

  const loadActiveRoomData = useCallback(
    async (roomId: string, q = '') => {
      setLoadingMessages(true);
      try {
        const [msgRes, memRes] = await Promise.all([
          fetchRoomMessages(roomId, token, 60, q),
          fetchGroupMembers(roomId, token),
        ]);
        if (!mountedRef.current || activeRoomRef.current !== roomId) return;
        setMessages(Array.isArray(msgRes?.messages) ? msgRes.messages : []);
        setMembers(Array.isArray(memRes) ? memRes : []);
      } catch {
        if (mountedRef.current && activeRoomRef.current === roomId) {
          setMessages([]);
          setMembers([]);
        }
      } finally {
        if (mountedRef.current && activeRoomRef.current === roomId) {
          setLoadingMessages(false);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    if (!selectedRoomId) {
      setMessages([]);
      setMembers([]);
      setOnlineUsers([]);
      return;
    }
    setTypingNames({});
    setReplyTo(null);
    setEditingMessageId(null);
    setReactionPickerFor(null);
    setSearchOpen(false);
    setSearchQuery('');
    void loadActiveRoomData(selectedRoomId, '');
  }, [selectedRoomId, loadActiveRoomData]);

  // Debounced in-chat search
  useEffect(() => {
    if (!selectedRoomId || !searchOpen) return;
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    searchTimerRef.current = window.setTimeout(() => {
      void loadActiveRoomData(selectedRoomId, searchQuery);
    }, 260);
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery, searchOpen, selectedRoomId, loadActiveRoomData]);

  // Real WebSocket connection with auto-reconnect and state sync
  useEffect(() => {
    let closedByCleanup = false;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let socket: WebSocket;
      try {
        socket = new WebSocket(`${proto}//${window.location.host}/ws/chat`);
      } catch {
        setWsConnected(false);
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (closedByCleanup) return;
        attempt = 0;
        setWsConnected(true);
        if (token) {
          socket.send(JSON.stringify({ type: 'auth', token }));
        } else if (activeRoomRef.current) {
          socket.send(JSON.stringify({ type: 'room:join', roomId: activeRoomRef.current }));
        }
      };

      socket.onmessage = (event) => {
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data || '{}')) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(data.type || '');

        if (type === 'auth:ok') {
          if (Array.isArray(data.activeMutes)) {
            setActiveMutes(data.activeMutes as ChatMuteRecord[]);
          }
          if (activeRoomRef.current) {
            socket.send(JSON.stringify({ type: 'room:join', roomId: activeRoomRef.current }));
          }
          return;
        }

        if (type === 'presence:sync' && data.roomId === activeRoomRef.current) {
          setOnlineUsers(Array.isArray(data.users) ? (data.users as ChatPresenceUser[]) : []);
          return;
        }

        if (type === 'presence:join' && data.roomId === activeRoomRef.current && data.user) {
          const joined = data.user as ChatPresenceUser;
          setOnlineUsers((prev) =>
            prev.some((u) => u.id === joined.id) ? prev : [...prev, joined]
          );
          return;
        }

        if (type === 'presence:leave' && data.roomId === activeRoomRef.current) {
          const leftId = String(data.userId || '');
          setOnlineUsers((prev) => prev.filter((u) => u.id !== leftId));
          setTypingNames((prev) => {
            if (!prev[leftId]) return prev;
            const next = { ...prev };
            delete next[leftId];
            return next;
          });
          return;
        }

        if (type === 'typing' && data.roomId === activeRoomRef.current) {
          const uid = String(data.userId || '');
          const name = String(data.displayName || 'Someone');
          const isTyping = Boolean(data.isTyping);
          setTypingNames((prev) => {
            const next = { ...prev };
            if (isTyping) next[uid] = name;
            else delete next[uid];
            return next;
          });
          return;
        }

        if (type === 'message:created' && data.roomId === activeRoomRef.current && data.message) {
          const incoming = data.message as ChatMessage;
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
          setTypingNames((prev) => {
            if (!prev[incoming.userId]) return prev;
            const next = { ...prev };
            delete next[incoming.userId];
            return next;
          });
          return;
        }

        if (type === 'message:edited' && data.roomId === activeRoomRef.current) {
          const mid = String(data.messageId || '');
          const body = String(data.body || '');
          const editedAt = String(data.editedAt || new Date().toISOString());
          setMessages((prev) =>
            prev.map((m) => (m.id === mid ? { ...m, body, editedAt } : m))
          );
          return;
        }

        if (type === 'reaction:updated' && data.roomId === activeRoomRef.current) {
          const mid = String(data.messageId || '');
          const reactions = Array.isArray(data.reactions)
            ? (data.reactions as ChatReactionSummary[])
            : [];
          setMessages((prev) =>
            prev.map((m) => (m.id === mid ? { ...m, reactions } : m))
          );
          return;
        }

        if (type === 'room:pinned') {
          const rid = String(data.roomId || '');
          const pinnedMessageId = data.pinnedMessageId ? String(data.pinnedMessageId) : null;
          setRooms((prev) =>
            prev.map((r) => (r.id === rid ? { ...r, pinnedMessageId } : r))
          );
          return;
        }

        if (type === 'message:deleted' && data.roomId === activeRoomRef.current) {
          const mid = String(data.messageId || '');
          setMessages((prev) => prev.filter((m) => m.id !== mid));
          return;
        }

        if (type === 'room:created' && data.room) {
          const created = data.room as ChatGroup;
          setRooms((prev) =>
            prev.some((r) => r.id === created.id) ? prev : [created, ...prev]
          );
          return;
        }

        if (type === 'room:updated' && data.roomId && data.patch) {
          const rid = String(data.roomId);
          const patch = data.patch as Partial<ChatGroup>;
          setRooms((prev) => prev.map((r) => (r.id === rid ? { ...r, ...patch } : r)));
          return;
        }

        if (type === 'member:kicked') {
          const rid = String(data.roomId || '');
          const kickedUserId = String(data.userId || '');
          if (userIdRef.current && kickedUserId === userIdRef.current) {
            showToast('You were removed from this group.', 'info');
            if (activeRoomRef.current === rid) {
              setSelectedRoomId(null);
              setMobileShowChat(false);
            }
            void loadRoomsAndProfiles();
          } else if (activeRoomRef.current === rid) {
            setMembers((prev) => prev.filter((m) => m.userId !== kickedUserId));
          }
          return;
        }

        if (type === 'room:deleted') {
          const rid = String(data.roomId || '');
          setRooms((prev) => prev.filter((r) => r.id !== rid));
          if (activeRoomRef.current === rid) {
            setSelectedRoomId(null);
          }
          return;
        }

        if (type === 'user:muted' && data.mute) {
          const incoming = data.mute as ChatMuteRecord;
          setActiveMutes((prev) => [
            incoming,
            ...prev.filter(
              (m) => !(m.userId === incoming.userId && (m.groupId || null) === (incoming.groupId || null))
            ),
          ]);
          if (userIdRef.current && incoming.userId === userIdRef.current) {
            showToast(
              incoming.reason
                ? `You were muted: ${incoming.reason}`
                : 'You were muted by an administrator.',
              'error'
            );
          }
          return;
        }

        if (type === 'user:unmuted' && data.userId) {
          const targetId = String(data.userId);
          const groupFilter = data.groupId ? String(data.groupId) : '';
          setActiveMutes((prev) =>
            prev.filter((m) => {
              if (m.userId !== targetId) return true;
              if (groupFilter) return m.groupId !== groupFilter;
              return false;
            })
          );
          if (userIdRef.current && targetId === userIdRef.current) {
            showToast('Your chat mute has been lifted.', 'success');
          }
          return;
        }

        if (type === 'error' && data.message) {
          if (data.code === 'MUTED' && data.mute) {
            const incoming = data.mute as ChatMuteRecord;
            setActiveMutes((prev) => [
              incoming,
              ...prev.filter(
                (m) => !(m.userId === incoming.userId && (m.groupId || null) === (incoming.groupId || null))
              ),
            ]);
          }
          showToast(String(data.message), 'error');
        }
      };

      socket.onclose = () => {
        if (closedByCleanup) return;
        setWsConnected(false);
        const delay = Math.min(10_000, 1000 * Math.pow(1.6, attempt++));
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
      wsRef.current = null;
    };
  }, [token, showToast, loadRoomsAndProfiles]);

  // Switch active WebSocket room when user clicks a different group/DM
  useEffect(() => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !selectedRoomId) return;
    socket.send(JSON.stringify({ type: 'room:join', roomId: selectedRoomId }));
    return () => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'room:leave', roomId: selectedRoomId }));
      }
    };
  }, [selectedRoomId]);

  // Refresh WebSocket profile cache after user edits their avatar or bio
  useEffect(() => {
    if (profileRevision === 0) return;
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'profile:updated' }));
    }
    void loadRoomsAndProfiles();
  }, [profileRevision, loadRoomsAndProfiles]);

  useEffect(() => {
    if (!searchOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, selectedRoomId, searchOpen]);

  const sendTyping = (isTyping: boolean) => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !selectedRoomId || !user) return;
    socket.send(JSON.stringify({ type: 'typing', roomId: selectedRoomId, isTyping }));
  };

  const handleComposerChange = (value: string) => {
    setComposerText(value);
    if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
    if (value.trim()) {
      sendTyping(true);
      typingStopTimerRef.current = window.setTimeout(() => sendTyping(false), 1800);
    } else {
      sendTyping(false);
    }
  };

  const handleAttachmentPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token) return;
    setUploadingFile(true);
    try {
      const uploaded = await uploadChatAttachment(token, file);
      setPendingAttachment(uploaded);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to upload attachment.', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('signin');
      return;
    }
    if (!selectedRoomId) return;
    const body = composerText.trim();
    if (!body && !pendingAttachment) return;

    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      showToast('Chat is reconnecting. Please wait a second and retry.', 'error');
      return;
    }

    socket.send(
      JSON.stringify({
        type: 'message:send',
        roomId: selectedRoomId,
        body,
        attachmentUrl: pendingAttachment?.url || '',
        attachmentName: pendingAttachment?.name || '',
        replyToId: replyTo?.id || null,
      })
    );

    setComposerText('');
    setPendingAttachment(null);
    setReplyTo(null);
    sendTyping(false);
  };

  const handleSaveEdit = (messageId: string) => {
    const trimmed = editingDraft.trim();
    if (!trimmed || !selectedRoomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setEditingMessageId(null);
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        type: 'message:edit',
        roomId: selectedRoomId,
        messageId,
        body: trimmed,
      })
    );
    setEditingMessageId(null);
    setEditingDraft('');
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    if (!user) {
      openAuthModal('signin');
      return;
    }
    if (!selectedRoomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'reaction:toggle',
        roomId: selectedRoomId,
        messageId,
        emoji,
      })
    );
    setReactionPickerFor(null);
  };

  const handleTogglePin = (messageId: string | null) => {
    if (!selectedRoomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'message:pin',
        roomId: selectedRoomId,
        messageId,
      })
    );
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!selectedRoomId || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'message:delete',
        roomId: selectedRoomId,
        messageId,
      })
    );
  };

  const handleJoinRoom = async (room: ChatGroup) => {
    if (!token) {
      openAuthModal('signin');
      return;
    }
    try {
      await joinChatGroup(token, room.id);
      await loadRoomsAndProfiles();
      await loadActiveRoomData(room.id);
      showToast(`Joined ${room.name}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to join group.', 'error');
    }
  };

  const handleLeaveRoom = async (room: ChatGroup) => {
    if (!token) return;
    try {
      await leaveChatGroup(token, room.id);
      await loadRoomsAndProfiles();
      await loadActiveRoomData(room.id);
      showToast(`Left ${room.name}.`, 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to leave group.', 'error');
    }
  };

  const handleConfirmDeleteGroup = async () => {
    if (!token || !pendingDeleteGroup) return;
    try {
      await deleteChatGroup(token, pendingDeleteGroup.id);
      setRooms((prev) => prev.filter((r) => r.id !== pendingDeleteGroup.id));
      if (selectedRoomId === pendingDeleteGroup.id) setSelectedRoomId(null);
      setPendingDeleteGroup(null);
      showToast('Group deleted.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete group.', 'error');
    }
  };

  const handleStartDm = async (targetUserId: string) => {
    if (!token) {
      openAuthModal('signin');
      return;
    }
    try {
      const dmRoom = await openDirectMessage(token, targetUserId);
      setRooms((prev) =>
        prev.some((r) => r.id === dmRoom.id) ? prev : [dmRoom, ...prev]
      );
      setSelectedRoomId(dmRoom.id);
      setActiveSection('chat');
      setSidebarTab('rooms');
      setMobileShowChat(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to start direct message.', 'error');
    }
  };

  const copyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      showToast('Invite code copied.', 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast('Could not copy invite code.', 'error');
    }
  };

  const copySqlHint = async () => {
    try {
      await navigator.clipboard.writeText(
        'Open supabase/migrations/20261218000006_chat_upgrades_and_scans.sql and paste into a blank Supabase SQL Editor tab.'
      );
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // ignore
    }
  };

  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const safeRooms = Array.isArray(rooms) ? rooms : [];
  const publicAndPrivateGroups = safeRooms.filter((r) => r.kind === 'group');
  const dmRooms = safeRooms.filter((r) => r.kind === 'dm');
  const typingList = Object.values(typingNames);

  return (
    <div className="max-w-7xl mx-auto px-0 sm:px-6 lg:px-8 sm:py-6 pb-20 md:pb-8 space-y-4">
      {/* Compact Header & Merged View Switch */}
      <div className="px-4 sm:px-0 pt-4 sm:pt-0 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-950">
              Chat &amp; Discussions
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Real-time group chat, direct messages, and community forum discussions in one hub.
            </p>
          </div>

          {activeSection === 'chat' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-[11px] text-slate-500 mr-1">
                {wsConnected ? 'Live' : 'Reconnecting'}
              </span>
              {user && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className="min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-900"
                >
                  Edit Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => (user ? setJoinGroupOpen(true) : openAuthModal('signin'))}
                className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border border-slate-300 bg-white hover:border-zinc-950 text-xs font-semibold text-zinc-900"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Join Code</span>
              </button>
              <button
                type="button"
                onClick={() => (user ? setCreateGroupOpen(true) : openAuthModal('signin'))}
                className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Group</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-6 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveSection('chat')}
            className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 -mb-px transition-colors ${
              activeSection === 'chat'
                ? 'border-blue-700 text-zinc-950'
                : 'border-transparent text-slate-500 hover:text-zinc-950'
            }`}
          >
            Live Chat
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('discussions')}
            className={`pb-2.5 text-xs sm:text-sm font-semibold border-b-2 -mb-px transition-colors ${
              activeSection === 'discussions'
                ? 'border-blue-700 text-zinc-950'
                : 'border-transparent text-slate-500 hover:text-zinc-950'
            }`}
          >
            Discussions (Forum)
          </button>
        </div>
      </div>

      {activeSection === 'discussions' ? (
        <div className="px-4 sm:px-0">
          <Suspense
            fallback={
              <div className="p-10 text-center text-xs text-slate-400 border border-slate-200 rounded-sm bg-white">
                Loading community discussions...
              </div>
            }
          >
            <CommunityView
              onOpenReport={onOpenReport || (() => {})}
              onOpenRules={onOpenRules || (() => {})}
              selectedThreadId={selectedThreadId}
              onThreadChange={onThreadChange}
              onNavigate={onNavigate}
            />
          </Suspense>
        </div>
      ) : (
        <>
          {schemaMissing && (
            <div className="mx-4 sm:mx-0 p-4 rounded-sm border border-amber-300 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs text-amber-950">
                <p className="font-semibold">Chat SQL migration not applied yet</p>
                <p className="text-amber-900">
                  Run <code className="font-mono">20261218000005_profiles_groups_chat.sql</code> and{' '}
                  <code className="font-mono">20261218000006_chat_upgrades_and_scans.sql</code> in a blank Supabase SQL Editor tab.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copySqlHint()}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-amber-900 text-white text-xs font-semibold shrink-0"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied path' : 'Copy path'}</span>
              </button>
            </div>
          )}

          {/* Main 3-Pane Classic Chat Container */}
          <div className="border-y sm:border border-slate-300 bg-white sm:rounded-sm flex h-[calc(100dvh-215px)] min-h-[480px] max-h-[780px] overflow-hidden">
            {/* Left Sidebar: Groups, DMs, Members */}
            <aside
              className={`${
                mobileShowChat ? 'hidden md:flex' : 'flex'
              } w-full md:w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50/40`}
            >
              <div className="grid grid-cols-2 border-b border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => setSidebarTab('rooms')}
                  className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors ${
                    sidebarTab === 'rooms'
                      ? 'border-blue-700 text-zinc-950'
                      : 'border-transparent text-slate-500 hover:text-zinc-950'
                  }`}
                >
                  Groups &amp; DMs
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('members')}
                  className={`min-h-[44px] text-xs font-semibold border-b-2 transition-colors ${
                    sidebarTab === 'members'
                      ? 'border-blue-700 text-zinc-950'
                      : 'border-transparent text-slate-500 hover:text-zinc-950'
                  }`}
                >
                  Members ({profiles.length})
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                {sidebarTab === 'rooms' ? (
                  <>
                    <div className="p-2.5 space-y-1">
                      <div className="px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                        Groups
                      </div>
                      {loadingRooms ? (
                        <p className="px-2 py-3 text-xs text-slate-400">Loading groups...</p>
                      ) : publicAndPrivateGroups.length === 0 ? (
                        <p className="px-2 py-3 text-xs text-slate-500">
                          No groups yet. Create the first one above.
                        </p>
                      ) : (
                        publicAndPrivateGroups.map((room) => {
                          const active = room.id === selectedRoomId;
                          const unread = unreadByRoom[room.id] || 0;
                          return (
                            <button
                              key={room.id}
                              type="button"
                              onClick={() => {
                                setSelectedRoomId(room.id);
                                setMobileShowChat(true);
                                markRoomRead(room.id);
                              }}
                              className={`w-full min-h-[48px] flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-left transition-colors ${
                                active
                                  ? 'bg-zinc-950 text-white'
                                  : 'hover:bg-slate-200/60 text-zinc-900'
                              }`}
                            >
                              <UserAvatar
                                name={room.name}
                                src={room.avatarUrl}
                                sizeClass="w-8 h-8 text-xs rounded-sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  {room.visibility === 'private' ? (
                                    <Lock className={`w-3 h-3 shrink-0 ${active ? 'text-slate-300' : 'text-slate-400'}`} />
                                  ) : (
                                    <Hash className={`w-3 h-3 shrink-0 ${active ? 'text-slate-300' : 'text-slate-400'}`} />
                                  )}
                                  <span className="text-xs font-semibold truncate">{room.name}</span>
                                </div>
                                <p
                                  className={`text-[11px] truncate ${
                                    active ? 'text-slate-300' : 'text-slate-500'
                                  }`}
                                >
                                  {room.memberCount} member{room.memberCount === 1 ? '' : 's'}
                                </p>
                              </div>
                              {unread > 0 && !active && (
                                <span className="min-w-[20px] h-[20px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="p-2.5 space-y-1">
                      <div className="px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                        Direct Messages
                      </div>
                      {!user ? (
                        <button
                          type="button"
                          onClick={() => openAuthModal('signin')}
                          className="w-full px-2 py-2 text-left text-xs text-blue-700 hover:underline"
                        >
                          Sign in to send direct messages
                        </button>
                      ) : dmRooms.length === 0 ? (
                        <p className="px-2 py-2 text-xs text-slate-500">
                          Open the Members tab to message someone directly.
                        </p>
                      ) : (
                        dmRooms.map((dm) => {
                          const active = dm.id === selectedRoomId;
                          const unread = unreadByRoom[dm.id] || 0;
                          return (
                            <button
                              key={dm.id}
                              type="button"
                              onClick={() => {
                                setSelectedRoomId(dm.id);
                                setMobileShowChat(true);
                                markRoomRead(dm.id);
                              }}
                              className={`w-full min-h-[46px] flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-left transition-colors ${
                                active
                                  ? 'bg-zinc-950 text-white'
                                  : 'hover:bg-slate-200/60 text-zinc-900'
                              }`}
                            >
                              <UserAvatar
                                name={dm.name}
                                src={dm.avatarUrl}
                                sizeClass="w-8 h-8 text-xs rounded-sm"
                                online={dm.dmPeer ? onlineUserIds.has(dm.dmPeer.id) : undefined}
                              />
                              <span className="text-xs font-semibold truncate flex-1">{dm.name}</span>
                              {unread > 0 && !active && (
                                <span className="min-w-[20px] h-[20px] px-1 rounded-sm bg-blue-700 text-white text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                                  {unread > 99 ? '99+' : unread}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : (
                  <div className="p-2.5 space-y-1">
                    {profiles.length === 0 ? (
                      <p className="px-2 py-4 text-xs text-slate-500">
                        No member profiles yet. Save your profile to appear here.
                      </p>
                    ) : (
                      profiles.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setInspectProfile(p)}
                          className="w-full min-h-[48px] flex items-start gap-2.5 px-2.5 py-2 rounded-sm hover:bg-slate-200/60 text-left transition-colors"
                        >
                          <UserAvatar
                            name={p.displayName}
                            src={p.avatarUrl}
                            sizeClass="w-8 h-8 text-xs rounded-sm"
                            online={onlineUserIds.has(p.id) ? true : undefined}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-zinc-950 truncate">
                              {p.displayName}
                              {p.role === 'admin' && (
                                <span className="ml-1.5 text-[10px] font-mono text-blue-700">
                                  ADMIN
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              {p.bio || 'No bio yet'}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </aside>

            {/* Center Pane: Messages */}
            <section
              className={`${
                mobileShowChat ? 'flex' : 'hidden md:flex'
              } flex-1 min-w-0 flex-col bg-white`}
            >
              {activeRoom ? (
                <>
                  {/* Room Header */}
                  <div className="px-3 sm:px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-white shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobileShowChat(false)}
                        className="md:hidden min-h-[40px] min-w-[36px] flex items-center justify-center -ml-1 text-slate-600 hover:text-zinc-950"
                        aria-label="Back to rooms"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <UserAvatar
                        name={activeRoom.name}
                        src={activeRoom.avatarUrl}
                        sizeClass="w-9 h-9 text-xs rounded-sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {activeRoom.kind === 'group' &&
                            (activeRoom.visibility === 'private' ? (
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            ) : (
                              <Hash className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            ))}
                          <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 truncate">
                            {activeRoom.name}
                          </h2>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {activeRoom.description ||
                            (activeRoom.kind === 'dm'
                              ? 'Private direct message'
                              : `${onlineUsers.length} online`)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchOpen((prev) => {
                            if (prev) {
                              setSearchQuery('');
                              void loadActiveRoomData(activeRoom.id, '');
                            }
                            return !prev;
                          });
                        }}
                        className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm border transition-colors ${
                          searchOpen
                            ? 'border-zinc-950 bg-slate-100 text-zinc-950'
                            : 'border-slate-200 text-slate-600 hover:border-slate-400'
                        }`}
                        title="Search messages"
                        aria-label="Search messages"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>

                      {activeRoom.inviteCode && (
                        <button
                          type="button"
                          onClick={() => void copyInviteCode(activeRoom.inviteCode!)}
                          className="hidden sm:inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1 rounded-sm border border-slate-300 text-[11px] font-mono font-semibold text-zinc-800 hover:bg-slate-50"
                          title="Copy invite code"
                        >
                          {copiedCode ? (
                            <Check className="w-3 h-3 text-emerald-700" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{activeRoom.inviteCode}</span>
                        </button>
                      )}

                      {activeRoom.kind === 'group' && user && !activeRoom.isMember && (
                        <button
                          type="button"
                          onClick={() => void handleJoinRoom(activeRoom)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Join</span>
                        </button>
                      )}

                      {canManageRoom && (
                        <button
                          type="button"
                          onClick={() => setSettingsOpen(true)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm border border-slate-200 text-slate-600 hover:text-zinc-950 hover:border-slate-400"
                          title="Group settings"
                          aria-label="Group settings"
                        >
                          <Settings className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {activeRoom.kind === 'group' &&
                        user &&
                        activeRoom.isMember &&
                        activeRoom.myRole !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => void handleLeaveRoom(activeRoom)}
                            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-slate-300 hover:border-rose-300 text-xs font-medium text-slate-700 hover:text-rose-700"
                            title="Leave group"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Leave</span>
                          </button>
                        )}

                      {canManageRoom && activeRoom.slug !== 'general' && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteGroup(activeRoom)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-sm border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200"
                          title="Delete group"
                          aria-label="Delete group"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowMembersPane((v) => !v)}
                        className={`hidden lg:inline-flex min-h-[36px] items-center gap-1 px-2.5 py-1 rounded-sm border text-xs font-semibold transition-colors ${
                          showMembersPane
                            ? 'border-zinc-950 bg-slate-100 text-zinc-950'
                            : 'border-slate-300 bg-white text-slate-600'
                        }`}
                        title="Toggle members panel"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{members.length || onlineUsers.length}</span>
                      </button>
                    </div>
                  </div>

                  {/* In-Chat Search Bar */}
                  {searchOpen && (
                    <div className="px-3 sm:px-4 py-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        autoFocus
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search messages in this room..."
                        className="flex-1 bg-transparent text-xs text-zinc-950 placeholder-slate-400 focus:outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="text-slate-400 hover:text-zinc-950"
                          aria-label="Clear search"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Pinned Message Banner */}
                  {pinnedMessage && (
                    <div className="px-3 sm:px-4 py-2 border-b border-amber-200 bg-amber-50/70 flex items-center justify-between gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => scrollToMessage(pinnedMessage.id)}
                        className="flex items-center gap-2 min-w-0 text-left flex-1"
                      >
                        <Pin className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span className="text-xs text-amber-950 truncate">
                          <strong>{pinnedMessage.author.displayName}:</strong>{' '}
                          {pinnedMessage.body || pinnedMessage.attachmentName || 'Attachment'}
                        </span>
                      </button>
                      {canManageRoom && (
                        <button
                          type="button"
                          onClick={() => handleTogglePin(null)}
                          className="p-1 text-amber-700 hover:text-zinc-950 shrink-0"
                          title="Unpin message"
                          aria-label="Unpin message"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Message Feed */}
                  <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-4">
                    {loadingMessages ? (
                      <p className="text-xs text-slate-400 text-center py-8">Loading messages...</p>
                    ) : messages.length === 0 ? (
                      <div className="py-16 text-center space-y-2">
                        <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                        <p className="text-sm font-semibold text-zinc-950">
                          {searchQuery ? 'No matching messages' : 'No messages yet'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {searchQuery
                            ? 'Try a different keyword or clear search.'
                            : `Start the conversation in ${activeRoom.name}.`}
                        </p>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = Boolean(user && msg.userId === user.id);
                        const canEdit = Boolean(isMine || isAdmin);
                        const canDelete = Boolean(isMine || isAdmin);
                        const isPinned = activeRoom.pinnedMessageId === msg.id;
                        const replied = msg.replyToId
                          ? messages.find((m) => m.id === msg.replyToId)
                          : null;
                        const safeAttachment = isSafeDisplayUrl(msg.attachmentUrl)
                          ? msg.attachmentUrl
                          : '';
                        const isImage = Boolean(safeAttachment && IMAGE_EXT_RE.test(safeAttachment));
                        const reactions = msg.reactions || [];

                        return (
                          <div
                            key={msg.id}
                            id={`chat-msg-${msg.id}`}
                            className="group flex items-start gap-2.5 sm:gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => setInspectProfile(msg.author)}
                              className="shrink-0 mt-0.5 focus:outline-none"
                              aria-label={`View ${msg.author.displayName}'s profile`}
                            >
                              <UserAvatar
                                name={msg.author.displayName}
                                src={msg.author.avatarUrl}
                                sizeClass="w-8 h-8 sm:w-9 sm:h-9 text-xs rounded-sm"
                                online={onlineUserIds.has(msg.author.id) ? true : undefined}
                              />
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-baseline gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setInspectProfile(msg.author)}
                                  className="text-xs font-bold text-zinc-950 hover:text-blue-700"
                                >
                                  {msg.author.displayName}
                                </button>
                                {msg.author.role === 'admin' && (
                                  <span className="text-[10px] font-mono font-semibold text-blue-700">
                                    ADMIN
                                  </span>
                                )}
                                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  {new Date(msg.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                                {msg.editedAt && (
                                  <span className="text-[10px] italic text-slate-400">(edited)</span>
                                )}
                                {isPinned && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-amber-700">
                                    <Pin className="w-2.5 h-2.5" />
                                    PINNED
                                  </span>
                                )}

                                <div className="ml-auto opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 flex items-center gap-0.5 transition-opacity">
                                  {user && (
                                    <>
                                      <div className="relative">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReactionPickerFor((prev) =>
                                              prev === msg.id ? null : msg.id
                                            )
                                          }
                                          className="p-1 text-slate-400 hover:text-blue-700"
                                          title="Add reaction"
                                          aria-label="Add reaction"
                                        >
                                          <Smile className="w-3.5 h-3.5" />
                                        </button>
                                        {reactionPickerFor === msg.id && (
                                          <div className="absolute right-0 bottom-full mb-1 z-20 flex items-center gap-0.5 p-1 rounded-sm bg-white border border-slate-300 shadow-md">
                                            {REACTION_EMOJIS.map((emoji) => (
                                              <button
                                                key={emoji}
                                                type="button"
                                                onClick={() => handleToggleReaction(msg.id, emoji)}
                                                className="w-7 h-7 flex items-center justify-center rounded-sm hover:bg-slate-100 text-sm"
                                              >
                                                {emoji}
                                              </button>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => setReplyTo(msg)}
                                        className="p-1 text-slate-400 hover:text-blue-700"
                                        title="Reply"
                                        aria-label="Reply"
                                      >
                                        <Reply className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}

                                  {canManageRoom && (
                                    <button
                                      type="button"
                                      onClick={() => handleTogglePin(isPinned ? null : msg.id)}
                                      className={`p-1 ${
                                        isPinned
                                          ? 'text-amber-700'
                                          : 'text-slate-400 hover:text-amber-700'
                                      }`}
                                      title={isPinned ? 'Unpin message' : 'Pin message'}
                                      aria-label={isPinned ? 'Unpin message' : 'Pin message'}
                                    >
                                      <Pin className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessageId(msg.id);
                                        setEditingDraft(msg.body);
                                      }}
                                      className="p-1 text-slate-400 hover:text-blue-700"
                                      title="Edit message"
                                      aria-label="Edit message"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMessage(msg.id)}
                                      className="p-1 text-slate-400 hover:text-rose-700"
                                      title="Delete message"
                                      aria-label="Delete message"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {replied && (
                                <div className="pl-2.5 border-l-2 border-slate-300 text-[11px] text-slate-500 truncate">
                                  <span className="font-semibold text-slate-700">
                                    {replied.author.displayName}:
                                  </span>{' '}
                                  {replied.body || replied.attachmentName || 'Attachment'}
                                </div>
                              )}

                              {editingMessageId === msg.id ? (
                                <div className="flex items-center gap-2 pt-0.5">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingDraft}
                                    onChange={(e) => setEditingDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSaveEdit(msg.id);
                                      } else if (e.key === 'Escape') {
                                        setEditingMessageId(null);
                                      }
                                    }}
                                    className="flex-1 min-h-[34px] px-2.5 py-1 rounded-sm border border-blue-700 text-sm text-zinc-950 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveEdit(msg.id)}
                                    className="min-h-[34px] px-3 rounded-sm bg-zinc-950 text-white text-xs font-semibold"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMessageId(null)}
                                    className="min-h-[34px] px-2.5 rounded-sm border border-slate-300 text-xs text-slate-600"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                msg.body && (
                                  <p className="text-sm text-zinc-900 leading-relaxed whitespace-pre-wrap break-words">
                                    {msg.body}
                                  </p>
                                )
                              )}

                              {safeAttachment &&
                                (isImage ? (
                                  <a
                                    href={safeAttachment}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block mt-1"
                                  >
                                    <img
                                      src={safeAttachment}
                                      alt={msg.attachmentName || 'Attachment'}
                                      referrerPolicy="no-referrer"
                                      className="max-w-full sm:max-w-xs max-h-60 rounded-sm border border-slate-200 object-cover"
                                    />
                                  </a>
                                ) : (
                                  <a
                                    href={safeAttachment}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-2 mt-1 px-3 py-2 rounded-sm border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-blue-700"
                                  >
                                    <FileText className="w-4 h-4 shrink-0" />
                                    <span className="truncate max-w-[200px]">
                                      {msg.attachmentName || 'Download attachment'}
                                    </span>
                                  </a>
                                ))}

                              {reactions.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  {reactions.map((r) => {
                                    const reactedByMe = Boolean(user && r.userIds.includes(user.id));
                                    return (
                                      <button
                                        key={r.emoji}
                                        type="button"
                                        onClick={() => handleToggleReaction(msg.id, r.emoji)}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border text-xs tabular-nums transition-colors ${
                                          reactedByMe
                                            ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                                            : 'border-slate-200 bg-slate-50 hover:border-slate-300 text-zinc-800'
                                        }`}
                                      >
                                        <span>{r.emoji}</span>
                                        <span className="font-mono text-[11px]">{r.count}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Typing Indicator */}
                  {typingList.length > 0 && (
                    <div className="px-4 py-1 text-[11px] text-slate-500 border-t border-slate-100">
                      {typingList.join(', ')} {typingList.length === 1 ? 'is' : 'are'} typing...
                    </div>
                  )}

                  {/* Composer */}
                  {user ? (
                    myActiveMute ? (
                      <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-2.5 shrink-0">
                        <VolumeX className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-900">
                          <p className="font-semibold">
                            You are muted {myActiveMute.groupId ? 'in this room' : 'across chat'}
                            {myActiveMute.mutedUntil
                              ? ` until ${new Date(myActiveMute.mutedUntil).toLocaleString()}`
                              : ' indefinitely'}
                            .
                          </p>
                          {myActiveMute.reason && (
                            <p className="text-amber-800 mt-0.5">Reason: {myActiveMute.reason}</p>
                          )}
                        </div>
                      </div>
                    ) : (
                    <form
                      onSubmit={handleSendMessage}
                      className="border-t border-slate-200 p-2.5 sm:p-3 bg-white space-y-2 shrink-0"
                    >
                      {(replyTo || pendingAttachment) && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {replyTo && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-slate-100 text-slate-700">
                              <Reply className="w-3 h-3" />
                              <span>
                                Replying to <strong>{replyTo.author.displayName}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => setReplyTo(null)}
                                className="text-slate-400 hover:text-zinc-950"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          {pendingAttachment && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-blue-50 text-blue-800 border border-blue-200">
                              <Paperclip className="w-3 h-3" />
                              <span className="truncate max-w-[180px]">{pendingAttachment.name}</span>
                              <button
                                type="button"
                                onClick={() => setPendingAttachment(null)}
                                className="text-blue-700 hover:text-zinc-950"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          disabled={uploadingFile}
                          onClick={() => attachInputRef.current?.click()}
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-sm border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50"
                          title="Attach image or file (up to 6 MB)"
                          aria-label="Attach file"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                        <input
                          ref={attachInputRef}
                          type="file"
                          onChange={(e) => void handleAttachmentPick(e)}
                          className="hidden"
                        />
                        <input
                          type="text"
                          value={composerText}
                          onChange={(e) => handleComposerChange(e.target.value)}
                          maxLength={2000}
                          placeholder={
                            uploadingFile
                              ? 'Uploading attachment...'
                              : `Message ${activeRoom.kind === 'dm' ? activeRoom.name : `#${activeRoom.name}`}...`
                          }
                          className="flex-1 min-h-[42px] px-3 py-2 rounded-sm border border-slate-300 text-sm text-zinc-950 focus:outline-none focus:border-blue-700"
                        />
                        <button
                          type="submit"
                          disabled={(!composerText.trim() && !pendingAttachment) || uploadingFile}
                          className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Send</span>
                        </button>
                      </div>
                    </form>
                    )
                  ) : (
                    <div className="border-t border-slate-200 p-3.5 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
                      <p className="text-xs text-slate-600">
                        Sign in to send messages, react, share files, and create groups.
                      </p>
                      <button
                        type="button"
                        onClick={() => openAuthModal('signin')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-sm bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign In</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <MessageSquare className="w-8 h-8 text-slate-300" />
                  <p className="text-sm font-semibold text-zinc-950">Select or create a group</p>
                  <p className="text-xs text-slate-500 max-w-sm">
                    Pick a room from the sidebar or start a new community group to chat in real time.
                  </p>
                </div>
              )}
            </section>

            {/* Right Pane: Online & Group Members */}
            {showMembersPane && activeRoom && (
              <aside className="hidden lg:flex w-64 shrink-0 flex-col border-l border-slate-200 bg-slate-50/40 overflow-y-auto p-3 space-y-5">
                <div className="space-y-2">
                  <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 px-1">
                    Online Now ({onlineUsers.length})
                  </h3>
                  {onlineUsers.length === 0 ? (
                    <p className="text-xs text-slate-400 px-1">No signed-in users here yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {onlineUsers.map((ou) => (
                        <button
                          key={ou.id}
                          type="button"
                          onClick={() =>
                            setInspectProfile({
                              ...ou,
                              createdAt: new Date().toISOString(),
                            })
                          }
                          className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-sm hover:bg-slate-200/60 text-left"
                        >
                          <UserAvatar
                            name={ou.displayName}
                            src={ou.avatarUrl}
                            sizeClass="w-7 h-7 text-[10px] rounded-sm"
                            online={true}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-zinc-950 truncate">
                              {ou.displayName}
                            </p>
                            {ou.bio && (
                              <p className="text-[10px] text-slate-500 truncate">{ou.bio}</p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-4">
                  <h3 className="text-[11px] font-mono uppercase tracking-wider text-slate-500 px-1">
                    Members ({members.length})
                  </h3>
                  {members.length === 0 ? (
                    <p className="text-xs text-slate-400 px-1">No members listed yet.</p>
                  ) : (
                    <div className="space-y-1">
                      {members.map((m) => (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() => setInspectProfile(m.profile)}
                          className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-sm hover:bg-slate-200/60 text-left"
                        >
                          <UserAvatar
                            name={m.profile.displayName}
                            src={m.profile.avatarUrl}
                            sizeClass="w-7 h-7 text-[10px] rounded-sm"
                            online={onlineUserIds.has(m.userId) ? true : undefined}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-zinc-950 truncate flex items-center gap-1">
                              <span className="truncate">{m.profile.displayName}</span>
                              {mutedUserIdsInRoom.has(m.userId) && (
                                <VolumeX className="w-3 h-3 text-amber-700 shrink-0" aria-label="Muted" />
                              )}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 uppercase">
                              {mutedUserIdsInRoom.has(m.userId) ? `${m.role} · muted` : m.role}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
        </>
      )}

      <CreateGroupModal
        isOpen={createGroupOpen}
        token={token}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={(room) => {
          setRooms((prev) => [room, ...prev.filter((r) => r.id !== room.id)]);
          setSelectedRoomId(room.id);
          setActiveSection('chat');
          setMobileShowChat(true);
          showToast(`Group "${room.name}" created.`, 'success');
        }}
      />

      <JoinGroupModal
        isOpen={joinGroupOpen}
        token={token}
        onClose={() => setJoinGroupOpen(false)}
        onJoined={async (groupId, name) => {
          await loadRoomsAndProfiles();
          setSelectedRoomId(groupId);
          setActiveSection('chat');
          setMobileShowChat(true);
          showToast(`Joined "${name}".`, 'success');
        }}
      />

      <GroupSettingsModal
        isOpen={settingsOpen}
        room={activeRoom}
        members={members}
        token={token}
        currentUserId={user?.id}
        onClose={() => setSettingsOpen(false)}
        onUpdated={(patch) => {
          if (!activeRoom) return;
          setRooms((prev) => prev.map((r) => (r.id === activeRoom.id ? { ...r, ...patch } : r)));
          showToast('Group settings updated.', 'success');
        }}
        onMemberKicked={(kickedId) => {
          setMembers((prev) => prev.filter((m) => m.userId !== kickedId));
          showToast('Member removed from group.', 'info');
        }}
      />

      <MemberProfileModal
        profile={inspectProfile}
        currentUserId={user?.id}
        isOnline={inspectProfile ? onlineUserIds.has(inspectProfile.id) : undefined}
        onClose={() => setInspectProfile(null)}
        onStartDm={(uid) => void handleStartDm(uid)}
        onOpenProfile={(uid) => onNavigate?.('user', { userId: uid })}
      />

      {pendingDeleteGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60"
          onClick={() => setPendingDeleteGroup(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="animate-modal-pop w-full max-w-sm rounded-sm bg-white border border-slate-300 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-zinc-950">Delete Group?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently remove{' '}
              <strong className="text-zinc-950">{pendingDeleteGroup.name}</strong> and its message
              history.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteGroup(null)}
                className="min-h-[36px] px-3.5 py-1.5 rounded-sm border border-slate-300 bg-white text-xs font-semibold text-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteGroup()}
                className="min-h-[36px] px-4 py-1.5 rounded-sm bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Delete Group
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
