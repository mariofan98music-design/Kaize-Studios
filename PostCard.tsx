import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Heart,
  Layers,
  MessageCircle,
  Mic,
  Repeat2,
  Send,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { PlayableTrack } from '../context/AudioPlayerContext';
import { useAuth } from '../context/AuthContext';
import { useSavedPosts } from '../lib/bookmarks';
import {
  addPostComment,
  checkPostReaction,
  deletePost,
  deletePostComment,
  fetchPostComments,
  recordPostPlay,
  toggleLikePost,
  toggleRepost,
} from '../lib/firestoreApi';
import { friendlyFirebaseError } from '../lib/validation';
import { Post, PostComment } from '../types/kaize';
import { Avatar } from './Avatar';
import { useToast } from './Toast';
import { WaveformPlayer } from './WaveformPlayer';

interface PostCardProps {
  post: Post;
  isFollowing: boolean;
  queue?: PlayableTrack[];
  onToggleFollow: (targetUid: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
  onUseBeatInStudio?: (post: Post) => void;
  onDeleted: (postId: string) => void;
}

const TYPE_LABEL: Record<Post['type'], string> = {
  song: 'Song',
  beat: 'Beat',
  video: 'Music Video',
  update: 'Studio Update',
  project: 'Project',
};

export const PostCard: React.FC<PostCardProps> = ({
  post,
  isFollowing,
  queue,
  onToggleFollow,
  onOpenProfile,
  onOpenProject,
  onUseBeatInStudio,
  onDeleted,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();
  const { savedIds, toggleSave } = useSavedPosts();
  const [liked, setLiked] = useState(false);
  const [reposted, setReposted] = useState(false);
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [repostsCount, setRepostsCount] = useState(post.repostsCount);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount);
  const [playsCount, setPlaysCount] = useState(post.playsCount);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loadingBeat, setLoadingBeat] = useState(false);

  const isSaved = savedIds.has(post.id);

  useEffect(() => {
    if (!profile) return;
    let mounted = true;
    checkPostReaction(post.id, profile.uid).then((r) => {
      if (mounted) {
        setLiked(r.liked);
        setReposted(r.reposted);
      }
    });
    return () => {
      mounted = false;
    };
  }, [post.id, profile]);

  const relativeTime = (() => {
    const ms = post.createdAt?.toMillis?.();
    if (!ms) return 'just now';
    const diffSec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  })();

  const handleLike = async () => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to like posts.', 'info');
      return;
    }
    const prev = liked;
    setLiked(!prev);
    setLikesCount((c) => Math.max(0, c + (prev ? -1 : 1)));
    try {
      await toggleLikePost(profile, post, prev);
    } catch (err) {
      setLiked(prev);
      setLikesCount((c) => Math.max(0, c + (prev ? 1 : -1)));
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleRepost = async () => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to repost.', 'info');
      return;
    }
    const prev = reposted;
    setReposted(!prev);
    setRepostsCount((c) => Math.max(0, c + (prev ? -1 : 1)));
    try {
      await toggleRepost(profile, post, prev);
    } catch (err) {
      setReposted(prev);
      setRepostsCount((c) => Math.max(0, c + (prev ? 1 : -1)));
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleToggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const list = await fetchPostComments(post.id);
        setComments(list);
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !commentText.trim()) return;
    if (!emailVerified) {
      notify('Verify your email to post comments.', 'info');
      return;
    }
    const text = commentText.trim();
    setCommentText('');
    try {
      const id = await addPostComment(profile, post, text);
      setComments((prev) => [
        ...prev,
        {
          id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          authorPhotoURL: profile.photoURL,
          text,
          createdAt: null,
        },
      ]);
      setCommentsCount((c) => c + 1);
    } catch (err) {
      setCommentText(text);
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify('Share link copied to clipboard.', 'success');
    } catch {
      notify('Could not copy link automatically.', 'info');
    }
  };

  const handleDelete = async () => {
    if (!profile || profile.uid !== post.authorId || deleting) return;
    setDeleting(true);
    try {
      await deletePost(profile.uid, post.id);
      notify('Post deleted.', 'success');
      onDeleted(post.id);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
      setDeleting(false);
    }
  };

  const handleUseBeat = async () => {
    if (!onUseBeatInStudio || loadingBeat) return;
    setLoadingBeat(true);
    try {
      await Promise.resolve(onUseBeatInStudio(post));
    } finally {
      setLoadingBeat(false);
    }
  };

  const isOwn = profile?.uid === post.authorId;

  const playableTrack: PlayableTrack | undefined =
    (post.type === 'song' || post.type === 'beat') && post.mediaUrl
      ? {
          id: post.id,
          title: post.title,
          subtitle: `${post.authorDisplayName} · @${post.authorUsername}`,
          src: post.mediaUrl,
          authorId: post.authorId,
          projectId: post.projectId || undefined,
          durationSec: post.durationSec,
        }
      : undefined;

  return (
    <article className="bg-[#121216] border border-[#24242D] rounded-xl p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => onOpenProfile(post.authorId)}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer group"
        >
          <Avatar src={post.authorPhotoURL} name={post.authorDisplayName} size="md" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#F5F5F7] group-hover:text-orange-400 transition-colors truncate">
              {post.authorDisplayName}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#8E8E99]">
              <span>@{post.authorUsername}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{post.authorType}</span>
              <span aria-hidden="true">·</span>
              <span>{relativeTime}</span>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {!isOwn && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.authorId)}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isFollowing
                  ? 'bg-[#1D1D25] border border-[#2F2F3B] text-[#C4C4CC] hover:text-white'
                  : 'bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-300'
              }`}
            >
              {isFollowing ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
              {isFollowing ? 'Following' : 'Follow'}
            </button>
          )}
          {isOwn && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              aria-label="Delete post"
              className="min-w-[36px] min-h-[36px] rounded-lg text-[#71717A] hover:text-red-400 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E8E99]">
          <span className="text-orange-400 font-medium">{TYPE_LABEL[post.type]}</span>
          {post.genre && (
            <>
              <span aria-hidden="true">·</span>
              <span>{post.genre}</span>
            </>
          )}
          {post.bpm ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{post.bpm} BPM</span>
            </>
          ) : null}
          {post.keySignature && (
            <>
              <span aria-hidden="true">·</span>
              <span>{post.keySignature}</span>
            </>
          )}
        </div>
        <h3 className="font-display text-lg font-semibold text-[#F5F5F7] leading-snug">
          {post.title}
        </h3>
        {post.description && (
          <p className="text-sm text-[#B4B4BE] leading-relaxed whitespace-pre-wrap break-words">
            {post.description}
          </p>
        )}
      </div>

      {(post.type === 'song' || post.type === 'beat') && post.mediaUrl && (
        <WaveformPlayer
          src={post.mediaUrl}
          peaks={post.waveformPeaks}
          durationSec={post.durationSec}
          title={post.title}
          track={playableTrack}
          queue={queue}
          onFirstPlay={() => {
            setPlaysCount((p) => p + 1);
            void recordPostPlay(post.id);
          }}
        />
      )}

      {post.type === 'video' && post.mediaUrl && (
        <div className="rounded-xl overflow-hidden bg-black border border-[#24242D]">
          <video
            src={post.mediaUrl}
            controls
            preload="metadata"
            onPlay={() => {
              setPlaysCount((p) => p + 1);
              void recordPostPlay(post.id);
            }}
            className="w-full max-h-[420px] object-contain"
          />
        </div>
      )}

      {(post.projectId || (post.type === 'beat' && post.mediaUrl && onUseBeatInStudio)) && (
        <div className="flex flex-wrap items-center gap-2">
          {post.type === 'beat' && post.mediaUrl && onUseBeatInStudio && (
            <button
              type="button"
              disabled={loadingBeat}
              onClick={() => void handleUseBeat()}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5" />
              {loadingBeat ? 'Loading beat...' : 'Record Over Beat'}
            </button>
          )}
          {post.projectId && (
            <button
              type="button"
              onClick={() => onOpenProject(post.projectId)}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#1A1A22] hover:bg-[#23232D] border border-[#2E2E3B] text-xs font-medium text-[#F5F5F7] cursor-pointer transition-colors whitespace-nowrap"
            >
              <Layers className="w-4 h-4 text-orange-400" />
              Open project in KAIZE Studio
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1F1F27]">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleLike}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer ${
              liked ? 'text-orange-400 bg-orange-500/10' : 'text-[#8E8E99] hover:text-white'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            {likesCount}
          </button>

          <button
            type="button"
            onClick={handleToggleComments}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-mono tabular-nums text-[#8E8E99] hover:text-white transition-colors cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            {commentsCount}
          </button>

          <button
            type="button"
            onClick={handleRepost}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer ${
              reposted ? 'text-emerald-400 bg-emerald-500/10' : 'text-[#8E8E99] hover:text-white'
            }`}
          >
            <Repeat2 className="w-4 h-4" />
            {repostsCount}
          </button>

          <button
            type="button"
            onClick={() => {
              const added = toggleSave(post.id);
              notify(added ? 'Saved to Bookmarks.' : 'Removed from Bookmarks.', 'success');
            }}
            aria-label={isSaved ? 'Remove bookmark' : 'Save bookmark'}
            title={isSaved ? 'Saved' : 'Save'}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
              isSaved ? 'text-[#FF8C3B] bg-orange-500/10' : 'text-[#8E8E99] hover:text-white'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share post"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-lg text-xs text-[#8E8E99] hover:text-white transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>

        {playsCount > 0 && (
          <span className="text-xs font-mono tabular-nums text-[#71717A]">
            {playsCount} {playsCount === 1 ? 'play' : 'plays'}
          </span>
        )}
      </div>

      {showComments && (
        <div className="pt-3 border-t border-[#1F1F27] space-y-3">
          <form onSubmit={handleAddComment} className="flex items-center gap-2">
            <input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              maxLength={1000}
              placeholder="Add feedback or a comment..."
              className="flex-1 min-h-[40px] px-3 py-2 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-xs outline-none"
            />
            <button
              type="submit"
              disabled={!commentText.trim()}
              aria-label="Send comment"
              className="min-w-[40px] min-h-[40px] rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          {loadingComments ? (
            <p className="text-xs text-[#71717A]">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-[#71717A]">No comments yet. Be the first to respond.</p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div key={c.id} className="flex items-start gap-2.5 text-xs">
                  <Avatar src={c.authorPhotoURL} name={c.authorDisplayName} size="xs" />
                  <div className="flex-1 min-w-0 bg-[#17171D] rounded-lg px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(c.authorId)}
                        className="font-semibold text-[#E4E4E7] hover:text-orange-400 cursor-pointer"
                      >
                        {c.authorDisplayName} <span className="font-normal text-[#71717A]">@{c.authorUsername}</span>
                      </button>
                      {(c.authorId === profile?.uid || isOwn) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deletePostComment(post.id, c.id);
                            setComments((prev) => prev.filter((item) => item.id !== c.id));
                            setCommentsCount((cnt) => Math.max(0, cnt - 1));
                          }}
                          className="text-[#6B6B76] hover:text-red-400 cursor-pointer"
                          aria-label="Delete comment"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <p className="text-[#C4C4CC] mt-1 break-words">{c.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
};
