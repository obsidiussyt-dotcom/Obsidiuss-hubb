import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Hash,
  Mail,
  Send,
  Trash2,
  Reply,
  X,
  Plus,
  Search,
  Lock,
  Flag,
  MessageSquare,
  Users,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import {
  ChatChannelId,
  ChatMessage,
  DMMessage,
  PublicProfile,
} from '../types';
import { UserAvatar } from '../components/UserAvatar';
import { RoleBadge } from '../components/RoleBadge';

interface ChatViewProps {
  initialMode?: 'chat' | 'dms';
  initialDmThreadId?: string | null;
  openAuth: () => void;
  onOpenReport?: (
    targetId: string,
    targetTitle: string,
    targetType?: 'resource' | 'discussion' | 'comment' | 'review' | 'reel' | 'chat'
  ) => void;
  onModeChange?: (mode: 'chat' | 'dms') => void;
}

const CHANNELS: { id: ChatChannelId; label: string; topic: string }[] = [
  { id: 'general', label: 'general-lounge', topic: 'Live community hangouts, introductions, and platform updates' },
  { id: 'minecraft-dev', label: 'minecraft-dev', topic: 'Fabric, Mixins, JVM tuning, and high-FPS client engineering' },
  { id: 'android-hub', label: 'android-hub', topic: 'Kotlin, Jetpack Compose, NDK, and mobile game launchers' },
  { id: 'help-desk', label: 'help-desk', topic: 'Quick installation troubleshooting and setup support' },
];

function renderFormattedMessageContent(text: string, isMine: boolean) {
  const lines = text.split('\n');
  let inCodeBlock = false;
  let codeBlockBuffer: string[] = [];
  const elements: React.ReactNode[] = [];

  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        elements.push(
          <pre key={`code-${idx}`} className={`my-2 p-2.5 rounded text-xs font-mono overflow-x-auto ${isMine ? 'bg-blue-900/60 text-blue-50' : 'bg-slate-900 text-slate-100'}`}>
            <code>{codeBlockBuffer.join('\n')}</code>
          </pre>
        );
        codeBlockBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeBlockBuffer.push(line);
      return;
    }

    const urlMatch = line.trim().match(/^(https?:\/\/[^\s]+|\bdata:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]+)$/);
    if (urlMatch) {
      const url = urlMatch[1];
      if (/\.(png|jpg|jpeg|webp|gif)(\?.*)?$/i.test(url) || url.startsWith('data:image/')) {
        elements.push(
          <div key={`img-${idx}`} className="my-2 max-w-xs sm:max-w-sm rounded overflow-hidden border border-slate-200/50">
            <img src={url} alt="User upload preview" className="w-full h-auto object-cover max-h-60" referrerPolicy="no-referrer" />
          </div>
        );
        return;
      }
    }

    const parts = line.split(/(`[^`]+`)/g);
    elements.push(
      <div key={`line-${idx}`} className="min-h-[1.25rem]">
        {parts.map((part, pIdx) => {
          if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
            const codeText = part.slice(1, -1);
            return (
              <code key={`inline-${pIdx}`} className={`px-1.5 py-0.5 rounded text-xs font-mono ${isMine ? 'bg-blue-900/50 text-blue-100' : 'bg-slate-100 text-blue-700'}`}>
                {codeText}
              </code>
            );
          }
          return <span key={`text-${pIdx}`}>{part}</span>;
        })}
      </div>
    );
  });

  if (inCodeBlock && codeBlockBuffer.length > 0) {
    elements.push(
      <pre key="code-end" className={`my-2 p-2.5 rounded text-xs font-mono overflow-x-auto ${isMine ? 'bg-blue-900/60 text-blue-50' : 'bg-slate-900 text-slate-100'}`}>
        <code>{codeBlockBuffer.join('\n')}</code>
      </pre>
    );
  }

  return <div className="space-y-0.5">{elements}</div>;
}

export const ChatView: React.FC<ChatViewProps> = ({
  initialMode = 'chat',
  initialDmThreadId = null,
  openAuth,
  onOpenReport,
  onModeChange,
}) => {
  const { user, profile, isAdmin } = useAuth();
  const {
    publicProfiles,
    dmThreads,
    subscribeChannelMessages,
    sendChannelMessage,
    deleteChannelMessage,
    startOrGetDMThread,
    subscribeDMMessages,
    sendDMMessage,
    deleteDMMessage,
  } = useData();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'chat' | 'dms'>(initialMode);
  const [activeChannel, setActiveChannel] = useState<ChatChannelId>('general');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialDmThreadId);

  const [channelMessages, setChannelMessages] = useState<ChatMessage[]>([]);
  const [dmMessages, setDmMessages] = useState<DMMessage[]>([]);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTarget, setReplyTarget] = useState<{ id: string; preview: string } | null>(null);

  const [isNewDMOpen, setIsNewDMOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [pendingPartner, setPendingPartner] = useState<{
    uid: string;
    displayName: string;
    photoURL?: string;
    role?: string;
  } | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [dmError, setDmError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialDmThreadId) {
      setMode('dms');
      setActiveThreadId(initialDmThreadId);
    }
  }, [initialDmThreadId]);

  useEffect(() => {
    if (mode === 'dms' && !activeThreadId && dmThreads.length > 0) {
      setActiveThreadId(dmThreads[0].id);
    }
  }, [mode, activeThreadId, dmThreads]);

  useEffect(() => {
    if (mode !== 'chat' || !user) {
      setChannelMessages([]);
      setChatError(null);
      return;
    }
    setChatError(null);
    const unsub = subscribeChannelMessages(
      activeChannel,
      (msgs) => {
        setChatError(null);
        setChannelMessages(msgs);
      },
      (err) => {
        setChatError(err?.message || 'Unable to load channel messages.');
      }
    );
    return () => unsub();
  }, [mode, activeChannel, user, subscribeChannelMessages]);

  useEffect(() => {
    if (mode !== 'dms' || !activeThreadId || !user) {
      setDmMessages([]);
      setDmError(null);
      return;
    }
    setDmError(null);
    const unsub = subscribeDMMessages(
      activeThreadId,
      (msgs) => {
        setDmError(null);
        setDmMessages(msgs);
      },
      (err) => {
        setDmError(err?.message || 'Unable to load direct messages.');
      }
    );
    return () => unsub();
  }, [mode, activeThreadId, user, subscribeDMMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [channelMessages.length, dmMessages.length, mode, activeChannel, activeThreadId]);

  const switchMode = (nextMode: 'chat' | 'dms') => {
    setMode(nextMode);
    setReplyTarget(null);
    onModeChange?.(nextMode);
  };

  const activeThread = useMemo(
    () => dmThreads.find((t) => t.id === activeThreadId) || null,
    [dmThreads, activeThreadId]
  );

  const getThreadPartner = (thread: typeof dmThreads[number]) => {
    const partnerUid = thread.participantIds.find((id) => id !== user?.uid) || '';
    const directoryMatch = publicProfiles.find((p) => p.uid === partnerUid);
    return {
      uid: partnerUid,
      name: directoryMatch?.displayName || thread.participantNames?.[partnerUid] || 'Member',
      avatar: directoryMatch?.photoURL || thread.participantAvatars?.[partnerUid] || '',
      role: directoryMatch?.role || 'Member',
    };
  };

  const activePartner = useMemo(() => {
    if (activeThread) {
      return getThreadPartner(activeThread);
    }
    if (!activeThreadId || !user) return null;
    const partnerUid = activeThreadId.split('_').find((id) => id !== user.uid) || '';
    const directoryMatch = publicProfiles.find((p) => p.uid === partnerUid);
    if (directoryMatch) {
      return {
        uid: directoryMatch.uid,
        name: directoryMatch.displayName || 'Member',
        avatar: directoryMatch.photoURL || '',
        role: directoryMatch.role || 'Member',
      };
    }
    if (pendingPartner && pendingPartner.uid === partnerUid) {
      return {
        uid: pendingPartner.uid,
        name: pendingPartner.displayName || 'Member',
        avatar: pendingPartner.photoURL || '',
        role: pendingPartner.role || 'Member',
      };
    }
    if (!partnerUid) return null;
    return {
      uid: partnerUid,
      name: 'Community Member',
      avatar: '',
      role: 'Member',
    };
  }, [activeThread, activeThreadId, user, publicProfiles, pendingPartner]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerText.trim()) return;
    if (!user) {
      openAuth();
      return;
    }

    setSending(true);
    try {
      if (mode === 'chat') {
        await sendChannelMessage(
          activeChannel,
          composerText.trim(),
          replyTarget ? { id: replyTarget.id, preview: replyTarget.preview } : undefined
        );
        setComposerText('');
        setReplyTarget(null);
      } else if (mode === 'dms' && activeThreadId) {
        await sendDMMessage(activeThreadId, composerText.trim());
        setComposerText('');
      }
    } catch {
      showToast('Failed to send message. Please check connection.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleStartDM = async (target: {
    uid: string;
    displayName: string;
    photoURL?: string;
    role?: string;
  }) => {
    if (!user) {
      openAuth();
      return;
    }
    if (target.uid === user.uid) {
      showToast("You can't start a direct message with yourself.", 'info');
      return;
    }
    try {
      setPendingPartner(target);
      const threadId = await startOrGetDMThread(target);
      setActiveThreadId(threadId);
      switchMode('dms');
      setIsNewDMOpen(false);
      showToast(`Conversation with ${target.displayName} opened.`, 'success');
    } catch {
      showToast('Could not start direct message.', 'error');
    }
  };

  const otherMembers = useMemo(
    () => publicProfiles.filter((p) => p.uid !== user?.uid),
    [publicProfiles, user?.uid]
  );

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return otherMembers.filter(
      (p) =>
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q) ||
        (p.bio || '').toLowerCase().includes(q)
    );
  }, [otherMembers, memberSearch]);

  const currentChannelInfo = CHANNELS.find((c) => c.id === activeChannel) || CHANNELS[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-fade-up">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <h1 className="font-display text-3xl font-bold text-zinc-950 tracking-tight">
          {mode === 'chat' ? 'Live Chat' : 'Direct Messages'}
        </h1>

        {/* Mode Toggle */}
        <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 border border-slate-200 w-fit">
          <button
            type="button"
            onClick={() => switchMode('chat')}
            className={`flex items-center gap-2 px-4 py-2 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'chat'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-zinc-950'
            }`}
          >
            <Hash className="w-3.5 h-3.5" />
            <span>Live Channels</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('dms')}
            className={`flex items-center gap-2 px-4 py-2 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
              mode === 'dms'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 hover:text-zinc-950'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Direct Messages</span>
            {dmThreads.length > 0 && (
              <span className="font-mono text-xs tabular-nums opacity-85">({dmThreads.length})</span>
            )}
          </button>
        </div>
      </div>

      {/* Guest Gate: Can browse website, must sign in to chat or send DMs */}
      {!user ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 sm:p-12 text-center space-y-5">
          <div className="w-12 h-12 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="font-display text-xl font-bold text-zinc-950">
              Sign in to chat
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Sign in to join live channels and direct messages.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={openAuth}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Sign In to Unlock Chat</span>
            </button>
          </div>
        </div>
      ) : (
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:min-h-[640px]">
        {/* Left Navigation Column */}
        <aside className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 p-3 sm:p-4 flex flex-col justify-between gap-3 sm:gap-6 bg-slate-50">
          {mode === 'chat' ? (
            <div className="space-y-2.5 sm:space-y-4">
              <div className="hidden lg:flex items-center justify-between px-2">
                <span className="text-xs font-semibold text-slate-500">
                  Channels
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-400">{CHANNELS.length}</span>
              </div>
              <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
                {CHANNELS.map((ch) => {
                  const active = activeChannel === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        setActiveChannel(ch.id);
                        setReplyTarget(null);
                      }}
                      className={`lg:w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 rounded-md text-left transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-blue-700 text-white font-semibold'
                          : 'text-slate-700 hover:text-zinc-950 hover:bg-white border border-transparent'
                      }`}
                    >
                      <Hash className={`w-4 h-4 shrink-0 ${active ? 'text-blue-200' : 'text-slate-400'}`} />
                      <div className="min-w-0">
                        <span className="text-xs truncate block">{ch.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-600">
                  Direct Messages
                </span>
                {user && (
                  <button
                    type="button"
                    onClick={() => setIsNewDMOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>New DM</span>
                  </button>
                )}
              </div>

              {dmThreads.length > 0 && (
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
                  {dmThreads.map((thread) => {
                    const partner = getThreadPartner(thread);
                    const active = activeThreadId === thread.id;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setActiveThreadId(thread.id)}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-md text-left transition-colors ${
                          active
                            ? 'bg-blue-50 border border-blue-200 text-zinc-950'
                            : 'text-slate-700 hover:bg-white border border-transparent'
                        }`}
                      >
                        <UserAvatar
                          src={partner.avatar}
                          name={partner.name}
                          sizeClass="w-9 h-9 text-xs"
                          className="rounded-md shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-zinc-950 truncate">{partner.name}</p>
                            {thread.lastMessageAt && (
                              <span className="text-xs text-slate-400 shrink-0 font-mono tabular-nums">
                                {new Date(thread.lastMessageAt).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <RoleBadge role={partner.role} size="xs" />
                            <p className="text-xs text-slate-500 truncate">
                              {thread.lastMessage || 'Open conversation'}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Registered Members Quick List in DM Sidebar */}
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-500">
                    Registered Members ({otherMembers.length})
                  </span>
                </div>
                {otherMembers.length === 0 ? (
                  <p className="px-1 py-2 text-xs text-slate-500">
                    No other signed-in members found yet. Other accounts appear here once they sign in.
                  </p>
                ) : (
                  <div className="space-y-1 max-h-[220px] overflow-y-auto">
                    {otherMembers.slice(0, 20).map((member) => (
                      <button
                        key={member.uid}
                        type="button"
                        onClick={() => handleStartDM(member)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-md hover:bg-white border border-transparent hover:border-slate-200 text-left transition-colors"
                      >
                        <UserAvatar
                          src={member.photoURL}
                          name={member.displayName}
                          sizeClass="w-8 h-8 text-xs"
                          className="rounded-md shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold text-zinc-950 truncate">
                              {member.displayName}
                            </span>
                            <RoleBadge role={member.role} size="xs" />
                          </div>
                          {member.bio && (
                            <p className="text-[11px] text-slate-500 truncate">{member.bio}</p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Member Directory Quick Access */}
          {user && (
            <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 tabular-nums">
              <span className="flex items-center gap-1.5 font-medium">
                <Users className="w-3.5 h-3.5 text-blue-700" />
                <span>{publicProfiles.length} Members</span>
              </span>
              <button
                type="button"
                onClick={() => setIsNewDMOpen(true)}
                className="text-blue-700 hover:text-blue-800 font-semibold"
              >
                Directory
              </button>
            </div>
          )}
        </aside>

        {/* Right Conversation Stage */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col h-[calc(100dvh-17rem)] min-h-[440px] lg:h-[640px] bg-white">
          {/* Conversation Header */}
          <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
            {mode === 'chat' ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Hash className="w-4 h-4 text-blue-700 shrink-0" />
                  <h2 className="font-display text-sm font-bold text-zinc-950 truncate">
                    #{currentChannelInfo.label}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {currentChannelInfo.topic}
                </p>
              </div>
            ) : activePartner ? (
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar
                  src={activePartner.avatar}
                  name={activePartner.name}
                  sizeClass="w-9 h-9 text-xs"
                  className="rounded-md shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-sm font-bold text-zinc-950 truncate">
                      {activePartner.name}
                    </h2>
                    <RoleBadge role={activePartner.role} size="xs" />
                  </div>
                  <p className="text-xs text-slate-500 truncate">
                    Private Direct Message
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <h2 className="font-display text-sm font-bold text-zinc-950">Direct Messages</h2>
                <p className="text-xs text-slate-500">
                  Select a member to start a private conversation
                </p>
              </div>
            )}

            {mode === 'dms' && user && (
              <button
                type="button"
                onClick={() => setIsNewDMOpen(true)}
                className="px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 transition-colors shrink-0"
              >
                + New Chat
              </button>
            )}
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-white">
            {mode === 'chat' ? (
              chatError ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-rose-600 px-4">
                  <AlertCircle className="w-8 h-8 text-rose-400" />
                  <p className="text-sm font-bold text-zinc-900">Unable to load channel messages</p>
                  <p className="text-xs text-slate-600 max-w-md">{chatError}</p>
                </div>
              ) : channelMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
                  <Hash className="w-8 h-8 text-blue-300" />
                  <p className="text-sm font-bold text-zinc-900">
                    No messages in #{currentChannelInfo.label} yet
                  </p>
                  <p className="text-xs text-slate-500">
                    Send a message to start the conversation.
                  </p>
                </div>
              ) : (
                channelMessages.map((msg) => {
                  const isMine = user && msg.senderId === user.uid;
                  const canDelete = isAdmin || isMine;
                  const canDM = user && !isMine;
                  return (
                    <div
                      key={msg.id}
                      className={`group flex items-start gap-3 p-3 rounded-lg transition-colors border ${
                        isMine
                          ? 'bg-blue-50/40 border-blue-100 hover:bg-blue-50/70'
                          : 'bg-white border-slate-100 hover:border-slate-200 hover:bg-slate-50/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (canDM) {
                            handleStartDM({
                              uid: msg.senderId,
                              displayName: msg.senderName,
                              photoURL: msg.senderAvatar,
                              role: msg.senderRole,
                            });
                          }
                        }}
                        disabled={!canDM}
                        className="shrink-0 focus:outline-none"
                        title={canDM ? `Message ${msg.senderName}` : msg.senderName}
                      >
                        <UserAvatar
                          src={msg.senderAvatar}
                          name={msg.senderName}
                          sizeClass="w-9 h-9 text-xs"
                          className="rounded-md"
                        />
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-zinc-950">{msg.senderName}</span>
                          <RoleBadge role={msg.senderRole} size="xs" />
                          <span className="text-slate-300">·</span>
                          <span className="text-xs font-mono tabular-nums text-slate-400">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {msg.replyToPreview && (
                          <div className="mt-1 mb-1.5 pl-2.5 border-l-2 border-blue-400 text-xs text-slate-500 truncate bg-slate-50 py-0.5 rounded-r">
                            Replying to: {msg.replyToPreview}
                          </div>
                        )}

                        <div className="text-xs sm:text-sm text-slate-800 leading-relaxed mt-1">
                          {renderFormattedMessageContent(msg.content, false)}
                        </div>
                      </div>

                      <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1 transition-opacity shrink-0">
                        {user && (
                          <button
                            type="button"
                            onClick={() =>
                              setReplyTarget({
                                id: msg.id,
                                preview: `${msg.senderName}: ${msg.content.slice(0, 80)}`,
                              })
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                            title="Reply"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDM && (
                          <button
                            type="button"
                            onClick={() =>
                              handleStartDM({
                                uid: msg.senderId,
                                displayName: msg.senderName,
                                photoURL: msg.senderAvatar,
                                role: msg.senderRole,
                              })
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                            title={`Direct message ${msg.senderName}`}
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onOpenReport && user && msg.senderId !== user.uid && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenReport(
                                msg.id,
                                `Chat message by ${msg.senderName}`,
                                'chat'
                              )
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="Report message"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => deleteChannelMessage(activeChannel, msg.id)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            title="Delete message"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )
            ) : !user ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3">
                <Lock className="w-8 h-8 text-slate-300" />
                <p className="text-sm font-bold text-zinc-950">Sign in for Private Direct Messages</p>
                <button
                  type="button"
                  onClick={openAuth}
                  className="px-5 py-2.5 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
                >
                  Sign In to Obsidiuss Hub
                </button>
              </div>
            ) : !activeThreadId ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-3 text-slate-500">
                <Mail className="w-8 h-8 text-slate-300" />
                <p className="text-sm font-semibold text-zinc-800">
                  Select a member to start messaging
                </p>
                <button
                  type="button"
                  onClick={() => setIsNewDMOpen(true)}
                  className="px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  Browse Member Directory
                </button>
              </div>
            ) : dmError ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-rose-600 px-4">
                <AlertCircle className="w-8 h-8 text-rose-400" />
                <p className="text-sm font-bold text-zinc-900">Unable to load direct messages</p>
                <p className="text-xs text-slate-600 max-w-md">{dmError}</p>
              </div>
            ) : dmMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
                <Mail className="w-8 h-8 text-blue-300" />
                <p className="text-sm font-bold text-zinc-900">Private Thread Started</p>
                <p className="text-xs text-slate-500">
                  Send your first message below. Only you and the recipient can read this conversation.
                </p>
              </div>
            ) : (
              dmMessages.map((msg) => {
                const isMine = msg.senderId === user.uid;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`group relative max-w-[80%] sm:max-w-[70%] px-4 py-2.5 rounded-lg text-xs sm:text-sm leading-relaxed ${
                        isMine
                          ? 'bg-blue-700 text-white'
                          : 'bg-white border border-slate-200 text-zinc-900'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words">
                        {renderFormattedMessageContent(msg.content, isMine)}
                      </div>
                      {(isMine || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => deleteDMMessage(activeThreadId, msg.id)}
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 absolute -top-2 -right-2 p-1.5 rounded-md bg-white border border-slate-200 text-slate-500 hover:text-rose-600 transition-opacity"
                          title="Delete message"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-400 mt-1 px-1">
                      {msg.senderName} ·{' '}
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Composer Footer */}
          <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-white">
            {!user ? (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md bg-slate-50 border border-slate-200">
                <span className="text-xs text-slate-600">
                  Sign in to participate in live chat and direct messages.
                </span>
                <button
                  type="button"
                  onClick={openAuth}
                  className="px-4 py-1.5 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors shrink-0"
                >
                  Sign In
                </button>
              </div>
            ) : mode === 'dms' && !activeThreadId ? (
              <div className="text-center text-xs text-slate-500 py-2">
                Choose or start a conversation from the left panel to send a direct message.
              </div>
            ) : (
              <form onSubmit={handleSend} className="space-y-2">
                {/* Reply Indicator */}
                {replyTarget && mode === 'chat' && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-md bg-blue-50 border border-blue-200 text-xs text-blue-800 animate-fade-up">
                    <span className="truncate">Replying to: {replyTarget.preview}</span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="p-0.5 text-blue-700 hover:text-blue-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2.5">
                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      mode === 'chat'
                        ? `Message #${currentChannelInfo.label} as ${profile?.displayName || 'Member'}`
                        : 'Write a private message'
                    }
                    maxLength={mode === 'chat' ? 1000 : 2000}
                    className="flex-1 px-4 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs sm:text-sm placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={sending || !composerText.trim()}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-40 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>
      )}

      {/* Member Directory / New DM Modal */}
      {isNewDMOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setIsNewDMOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-slate-200 bg-white text-slate-800 overflow-hidden shadow-lg animate-modal-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-zinc-950">Start Direct Message</h3>
                <p className="text-xs text-slate-500">
                  Select a verified member to chat privately
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewDMOpen(false)}
                className="p-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-zinc-950 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members by name or role"
                  className="w-full pl-9 pr-3.5 py-2 rounded-md bg-slate-50 border border-slate-200 text-xs text-zinc-950 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            <div className="p-3 max-h-80 overflow-y-auto space-y-1">
              {filteredMembers.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {publicProfiles.length <= 1
                    ? 'No other members have joined yet.'
                    : 'No members matched your search.'}
                </div>
              ) : (
                filteredMembers.map((member) => (
                  <button
                    key={member.uid}
                    type="button"
                    onClick={() => handleStartDM(member)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-md hover:bg-blue-50/70 border border-transparent hover:border-blue-200 text-left transition-colors"
                  >
                    <UserAvatar
                      src={member.photoURL}
                      name={member.displayName}
                      sizeClass="w-9 h-9 text-xs"
                      className="rounded-md shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-zinc-950 truncate">
                          {member.displayName}
                        </p>
                        <RoleBadge role={member.role} size="xs" />
                      </div>
                      {member.bio && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {member.bio}
                        </p>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
