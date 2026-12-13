import React, { useState, useMemo } from 'react';
import {
  Users,
  MessageSquare,
  Heart,
  Pin,
  Lock,
  Unlock,
  Plus,
  MessageCircle,
  Share2,
  Flag,
  ArrowLeft,
  Send,
  ExternalLink,
  Edit3,
  Trash2,
  Save,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Comment } from '../types';
import { CreateDiscussionModal } from '../components/CreateDiscussionModal';
import { UserAvatar } from '../components/UserAvatar';
import { RoleBadge } from '../components/RoleBadge';
import type { NavigateOptions } from '../App';
import { buildHref } from '../App';

interface CommunityViewProps {
  openAuth: () => void;
  onOpenReport: (targetId: string, title: string, type: 'discussion' | 'comment') => void;
  onOpenRules: () => void;
  selectedThreadId?: string | null;
  onThreadChange?: (threadId: string | null) => void;
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  openAuth,
  onOpenReport,
  onOpenRules,
  selectedThreadId = null,
  onThreadChange,
  onNavigate,
}) => {
  const {
    discussions,
    loading,
    likedDiscussionIds,
    toggleDiscussionLike,
    getCommentsForDiscussion,
    addComment,
    deleteComment,
    updateDiscussion,
    deleteDiscussion,
  } = useData();
  const { profile, user, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [localSelectedId, setLocalSelectedId] = useState<string | null>(selectedThreadId);
  const selectedDiscussionId = onThreadChange ? selectedThreadId : localSelectedId;
  const selectDiscussion = (id: string | null) => {
    setLocalSelectedId(id);
    onThreadChange?.(id);
  };
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const [isEditingThread, setIsEditingThread] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);

  const selectedDiscussion = useMemo(
    () => discussions.find((d) => d.id === selectedDiscussionId) || null,
    [discussions, selectedDiscussionId]
  );

  React.useEffect(() => {
    if (!selectedDiscussionId) {
      setComments([]);
      return;
    }
    const unsub = getCommentsForDiscussion(selectedDiscussionId, (loadedComments) => {
      setComments(loadedComments);
    });
    return () => unsub();
  }, [selectedDiscussionId, getCommentsForDiscussion]);

  const categories = ['All', 'General', 'Minecraft', 'Android', 'PC Tools', 'Support', 'Suggestions'];

  const filteredDiscussions = useMemo(() => {
    return discussions
      .filter((d) => (activeCategory === 'All' ? true : d.category === activeCategory))
      .sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [discussions, activeCategory]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) {
      openAuth();
      return;
    }
    if (!newCommentText.trim() || !selectedDiscussion) return;

    setSubmittingComment(true);
    try {
      await addComment(selectedDiscussion.id, newCommentText.trim());
      setNewCommentText('');
      showToast('Reply posted.', 'success');
    } catch {
      showToast('Could not post reply. Please try again.', 'error');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleLikeDiscussion = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!profile) {
      showToast('Sign in to like discussions.', 'info');
      openAuth();
      return;
    }
    try {
      const liked = await toggleDiscussionLike(id);
      showToast(liked ? 'Discussion liked.' : 'Like removed.', 'info');
    } catch {
      showToast('Could not update like.', 'error');
    }
  };

  const handleShareDiscussion = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (navigator.clipboard && selectedDiscussion) {
      const shareUrl = `${window.location.origin}${buildHref('community', { threadId: selectedDiscussion.id })}`;
      navigator.clipboard.writeText(shareUrl);
      showToast('Discussion link copied.', 'success');
    }
  };

  const handleSaveThreadEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDiscussion || !editTitle.trim() || !editContent.trim()) return;
    try {
      await updateDiscussion(selectedDiscussion.id, {
        title: editTitle.trim(),
        content: editContent.trim(),
      });
      setIsEditingThread(false);
      showToast('Discussion updated.', 'success');
    } catch {
      showToast('Could not update discussion.', 'error');
    }
  };

  const handleDeleteThread = async () => {
    if (!selectedDiscussion) return;
    try {
      await deleteDiscussion(selectedDiscussion.id);
      selectDiscussion(null);
      setConfirmDeleteThread(false);
      showToast('Discussion deleted.', 'info');
    } catch {
      showToast('Could not delete discussion.', 'error');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!selectedDiscussion) return;
    try {
      await deleteComment(selectedDiscussion.id, commentId);
      setConfirmDeleteCommentId(null);
      showToast('Reply deleted.', 'info');
    } catch {
      showToast('Could not delete reply.', 'error');
    }
  };

  // Thread Detail View
  if (selectedDiscussion) {
    const canModifyThread =
      isAdmin || (Boolean(user) && selectedDiscussion.authorId === user?.uid);
    const isLiked = likedDiscussionIds.has(selectedDiscussion.id);

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-up">
        <button
          onClick={() => {
            selectDiscussion(null);
            setIsEditingThread(false);
            setConfirmDeleteThread(false);
          }}
          className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-zinc-950 transition-colors px-3.5 py-2 rounded-md bg-white border border-slate-200 w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Discussions</span>
        </button>

        {/* Main Thread Card */}
        <div className="rounded-lg bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <UserAvatar
                src={selectedDiscussion.authorAvatar}
                name={selectedDiscussion.authorName}
                sizeClass="w-11 h-11 text-sm"
                className="rounded-lg border border-slate-200"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-zinc-950">
                    {selectedDiscussion.authorName}
                  </span>
                  <RoleBadge role={selectedDiscussion.authorRole} size="xs" />
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  Posted {new Date(selectedDiscussion.createdAt).toLocaleDateString()} in{' '}
                  <span className="text-blue-700 font-semibold">{selectedDiscussion.category}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {selectedDiscussion.pinned && (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                  <Pin className="w-3.5 h-3.5" /> Pinned
                </span>
              )}
              {selectedDiscussion.locked && (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                  <Lock className="w-3.5 h-3.5" /> Locked
                </span>
              )}

              {isAdmin && (
                <>
                  <button
                    onClick={() =>
                      updateDiscussion(selectedDiscussion.id, {
                        pinned: !selectedDiscussion.pinned,
                      })
                    }
                    className="p-2 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 transition-colors"
                    title={selectedDiscussion.pinned ? 'Unpin thread' : 'Pin thread'}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      updateDiscussion(selectedDiscussion.id, {
                        locked: !selectedDiscussion.locked,
                      })
                    }
                    className="p-2 rounded-md bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors"
                    title={selectedDiscussion.locked ? 'Unlock thread' : 'Lock thread'}
                  >
                    {selectedDiscussion.locked ? (
                      <Unlock className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                  </button>
                </>
              )}

              {canModifyThread && (!selectedDiscussion.locked || isAdmin) && (
                <button
                  onClick={() => {
                    setEditTitle(selectedDiscussion.title);
                    setEditContent(selectedDiscussion.content);
                    setIsEditingThread(!isEditingThread);
                  }}
                  className="p-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-zinc-950 transition-colors"
                  title="Edit thread"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              )}

              {canModifyThread && (
                confirmDeleteThread ? (
                  <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-md px-2 py-1">
                    <span className="text-xs text-rose-700 font-semibold">Delete?</span>
                    <button
                      onClick={handleDeleteThread}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-800 px-1.5"
                    >
                      Yes
                    </button>
                    <button
                      onClick={() => setConfirmDeleteThread(false)}
                      className="text-xs text-slate-500 hover:text-zinc-950 px-1"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteThread(true)}
                    className="p-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition-colors"
                    title="Delete thread"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )
              )}
            </div>
          </div>

          {isEditingThread ? (
            <form onSubmit={handleSaveThreadEdit} className="space-y-3">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={150}
                required
                className="w-full px-3.5 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-sm font-semibold focus:bg-white focus:outline-none focus:border-blue-700"
              />
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={4}
                maxLength={6000}
                required
                className="w-full px-3.5 py-2.5 rounded-md bg-slate-50 border border-slate-200 text-slate-800 text-xs focus:bg-white focus:outline-none focus:border-blue-700 resize-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingThread(false)}
                  className="px-4 py-2 rounded-md text-xs font-semibold text-slate-500 hover:text-zinc-950"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Changes
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 leading-snug">
                {selectedDiscussion.title}
              </h1>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {selectedDiscussion.content}
              </p>
            </div>
          )}

          {selectedDiscussion.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-2">
              {selectedDiscussion.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded text-xs bg-slate-100 text-slate-600 border border-slate-200"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={(e) => handleLikeDiscussion(selectedDiscussion.id, e)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-md border text-xs font-semibold transition-colors tabular-nums ${
                  isLiked
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-slate-50 hover:bg-blue-50 border-slate-200 text-slate-700 hover:text-blue-700'
                }`}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current text-white' : ''}`} />
                <span>{selectedDiscussion.likesCount || 0}</span>
              </button>

              <button
                onClick={handleShareDiscussion}
                className="p-2 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-slate-500 hover:text-blue-700 transition-colors"
                title="Share link"
              >
                <Share2 className="w-4 h-4" />
              </button>

              <button
                onClick={() =>
                  onOpenReport(selectedDiscussion.id, selectedDiscussion.title, 'discussion')
                }
                className="p-2 rounded-md bg-slate-50 hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-600 transition-colors"
                title="Report topic"
              >
                <Flag className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
              <MessageCircle className="w-4 h-4 text-blue-700" />
              <span>{comments.length} replies</span>
            </div>
          </div>
        </div>

        {/* Reply Box */}
        {!selectedDiscussion.locked ? (
          <div className="rounded-lg bg-white border border-slate-200 p-6 space-y-3">
            <h3 className="text-xs font-semibold text-slate-600">
              Leave a reply
            </h3>
            {profile ? (
              <form onSubmit={handlePostComment} className="space-y-3">
                <textarea
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder="Write a reply"
                  rows={3}
                  maxLength={2000}
                  className="w-full px-4 py-3 rounded-md bg-slate-50 border border-slate-200 text-zinc-950 text-xs placeholder-slate-400 focus:bg-white focus:outline-none focus:border-blue-700 resize-none"
                  required
                />
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Replying as <strong className="text-blue-700">{profile.displayName}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={submittingComment || !newCommentText.trim()}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{submittingComment ? 'Sending...' : 'Post Reply'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  Sign in to join the conversation.
                </span>
                <button
                  onClick={openAuth}
                  className="px-4 py-2 rounded-md bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors shrink-0"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <Lock className="w-4 h-4" />
            <span>This thread is locked. No further replies can be posted.</span>
          </div>
        )}

        {/* Comments Stream */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
            <span>Community Replies</span>
            <span className="px-2 py-0.5 rounded text-xs font-mono tabular-nums bg-slate-100 border border-slate-200 text-slate-700">
              {comments.length}
            </span>
          </h3>

          {comments.length === 0 ? (
            <div className="p-8 text-center rounded-lg bg-white border border-slate-200 text-xs text-slate-500">
              No replies yet.
            </div>
          ) : (
            <div className="space-y-3">
              {comments.map((comment) => {
                const canDeleteComment =
                  isAdmin || (Boolean(user) && comment.authorId === user?.uid);
                return (
                  <div
                    key={comment.id}
                    className="p-4 sm:p-5 rounded-lg bg-white border border-slate-200 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar
                          src={comment.authorAvatar}
                          name={comment.authorName}
                          sizeClass="w-7 h-7 text-xs"
                          className="rounded-md"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-zinc-950">
                              {comment.authorName}
                            </span>
                            <RoleBadge role={comment.authorRole} size="xs" />
                          </div>
                          <span className="text-xs text-slate-400 tabular-nums">
                            {new Date(comment.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canDeleteComment && (
                          confirmDeleteCommentId === comment.id ? (
                            <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-md px-2 py-0.5">
                              <button
                                onClick={() => handleDeleteComment(comment.id)}
                                className="text-xs font-semibold text-rose-600 hover:text-rose-800"
                              >
                                Delete
                              </button>
                              <button
                                onClick={() => setConfirmDeleteCommentId(null)}
                                className="text-xs text-slate-500 hover:text-zinc-950 ml-1"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteCommentId(comment.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                              title="Delete reply"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                        <button
                          onClick={() =>
                            onOpenReport(comment.id, comment.content.slice(0, 30), 'comment')
                          }
                          className="p-1 text-slate-400 hover:text-rose-600 transition-colors"
                          title="Report reply"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed pl-9 whitespace-pre-line">
                      {comment.content}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Discussions List View
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-blue-700">
            <Users className="w-4 h-4 text-blue-700" />
            <span>Community forum</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 tracking-tight">
            Discussions &amp; Support
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Exchange client setup tips, report bugs, discuss mod architecture, and collaborate with Obsidiuss.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={onOpenRules}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-zinc-900 font-semibold text-xs transition-colors"
          >
            <span>Community Rules</span>
          </button>

          <button
            onClick={() => {
              if (!profile) openAuth();
              else setIsCreateModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white font-semibold text-xs transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Discussion</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none w-full md:w-auto">
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white text-slate-600 hover:text-zinc-950 border border-slate-200 hover:border-slate-400'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <a
          href="https://discord.com/invite/aAgf7bnCNd"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-white hover:bg-slate-50 text-blue-700 border border-slate-300 text-xs font-semibold transition-colors shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Join Discord</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      {/* Discussions List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-20 rounded-lg bg-slate-50 border border-slate-200"
            />
          ))}
        </div>
      ) : filteredDiscussions.length === 0 ? (
        <div className="p-12 text-center rounded-lg border border-slate-200 bg-white space-y-3">
          <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-zinc-950">No discussions yet</p>
          <p className="text-xs text-slate-500">
            Start a discussion topic in this category.
          </p>
          <button
            onClick={() => {
              if (!profile) openAuth();
              else setIsCreateModalOpen(true);
            }}
            className="px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
          >
            Start First Thread
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDiscussions.map((disc) => {
            const isLiked = likedDiscussionIds.has(disc.id);
            return (
              <div
                key={disc.id}
                onClick={() => selectDiscussion(disc.id)}
                className="p-5 rounded-lg border border-slate-200 hover:border-zinc-400 bg-white cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-4">
                  <UserAvatar
                    src={disc.authorAvatar}
                    name={disc.authorName}
                    sizeClass="w-9 h-9 text-xs"
                    className="rounded-md border border-slate-200"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs font-mono tabular-nums">
                      {disc.pinned && (
                        <span className="flex items-center gap-1 font-semibold text-blue-700">
                          <Pin className="w-3 h-3 text-blue-700" /> Pinned
                        </span>
                      )}
                      {disc.pinned && <span className="text-slate-300">·</span>}
                      {disc.locked && (
                        <span className="flex items-center gap-1 font-semibold text-rose-700">
                          <Lock className="w-3 h-3" /> Locked
                        </span>
                      )}
                      {disc.locked && <span className="text-slate-300">·</span>}
                      <span className="font-semibold text-blue-700">
                        {disc.category}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        {disc.authorName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-400">
                        {new Date(disc.createdAt).toLocaleDateString()}
                      </span>
                    </div>

                    <h2 className="text-sm sm:text-base font-bold text-zinc-950 hover:text-blue-700 transition-colors">
                      {disc.title}
                    </h2>
                    <p className="text-xs text-slate-600 line-clamp-1 max-w-2xl">
                      {disc.content}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-0 border-slate-100">
                  <button
                    onClick={(e) => handleLikeDiscussion(disc.id, e)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors tabular-nums ${
                      isLiked
                        ? 'bg-blue-700 text-white border border-blue-700'
                        : 'bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current text-white' : ''}`} />
                    <span className="font-mono">{disc.likesCount || 0}</span>
                  </button>

                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold tabular-nums">
                    <MessageCircle className="w-3.5 h-3.5 text-blue-700" />
                    <span className="font-mono">{disc.repliesCount || 0}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateDiscussionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => {}}
      />

      {/* Related Internal Resources */}
      <div className="p-5 rounded-lg bg-white border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <p className="text-xs text-slate-600">
          Need downloads, latest patch notes, or private feedback channels?
        </p>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/resources"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('resources');
            }}
            className="px-3.5 py-2 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-zinc-900 transition-colors"
          >
            Browse Resources
          </a>
          <a
            href="/announcements"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('announcements');
            }}
            className="px-3.5 py-2 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-semibold text-zinc-900 transition-colors"
          >
            Platform Updates
          </a>
          <a
            href="/contact"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.('contact');
            }}
            className="px-3.5 py-2 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-700 transition-colors"
          >
            Contact Form
          </a>
        </div>
      </div>
    </div>
  );
};
