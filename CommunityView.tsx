import React, { useMemo, useState } from 'react';
import { Disc3, Layers, Mic, MessageSquare, Search, UserCheck, UserPlus } from 'lucide-react';
import { PlayableTrack } from '../context/AudioPlayerContext';
import { useAuth } from '../context/AuthContext';
import { computeTrendingScore } from '../lib/validation';
import { Post, StudioProject, UserProfile } from '../types/kaize';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface CommunityViewProps {
  users: UserProfile[];
  posts: Post[];
  publicProjects: StudioProject[];
  followingIds: Set<string>;
  onToggleFollow: (targetUid: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
  onUseBeatInStudio?: (post: Post) => void;
  onPostDeleted: (postId: string) => void;
  onOpenCreate: () => void;
}

type CommunityTab = 'artists' | 'beats' | 'releases' | 'projects' | 'discussions';
const GENRES = ['All', 'Trap', 'R&B', 'Hip-Hop', 'Drill', 'Pop'];

export const CommunityView: React.FC<CommunityViewProps> = ({
  users,
  posts,
  publicProjects,
  followingIds,
  onToggleFollow,
  onOpenProfile,
  onOpenProject,
  onUseBeatInStudio,
  onPostDeleted,
  onOpenCreate,
}) => {
  const { profile } = useAuth();
  const [tab, setTab] = useState<CommunityTab>('artists');
  const [filterText, setFilterText] = useState('');
  const [genre, setGenre] = useState('All');

  const q = filterText.trim().toLowerCase();

  const matchesPost = (p: Post) => {
    if (genre !== 'All' && !p.genre?.toLowerCase().includes(genre.toLowerCase())) return false;
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.genre.toLowerCase().includes(q) ||
      p.authorDisplayName.toLowerCase().includes(q) ||
      p.authorUsername.toLowerCase().includes(q)
    );
  };

  const trendingBeats = useMemo(
    () =>
      posts
        .filter((p) => p.type === 'beat' && matchesPost(p))
        .sort((a, b) => computeTrendingScore(b) - computeTrendingScore(a)),
    [posts, q, genre]
  );

  const beatsQueue = useMemo<PlayableTrack[]>(
    () =>
      trendingBeats
        .filter((p) => Boolean(p.mediaUrl))
        .map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: `${p.authorDisplayName} · @${p.authorUsername}`,
          src: p.mediaUrl,
          authorId: p.authorId,
          projectId: p.projectId || undefined,
          durationSec: p.durationSec,
        })),
    [trendingBeats]
  );

  const releases = useMemo(
    () => posts.filter((p) => (p.type === 'song' || p.type === 'video') && matchesPost(p)),
    [posts, q, genre]
  );

  const releasesQueue = useMemo<PlayableTrack[]>(
    () =>
      releases
        .filter((p) => p.type === 'song' && Boolean(p.mediaUrl))
        .map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: `${p.authorDisplayName} · @${p.authorUsername}`,
          src: p.mediaUrl,
          authorId: p.authorId,
          projectId: p.projectId || undefined,
          durationSec: p.durationSec,
        })),
    [releases]
  );

  const discussions = useMemo(() => posts.filter((p) => p.type === 'update' && matchesPost(p)), [
    posts,
    q,
    genre,
  ]);

  const sortedUsers = useMemo(
    () =>
      users
        .filter((u) => {
          if (!q) return true;
          return (
            u.displayName.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.accountType.toLowerCase().includes(q) ||
            u.bio.toLowerCase().includes(q)
          );
        })
        .sort((a, b) => b.followersCount - a.followersCount),
    [users, q]
  );

  const filteredProjects = useMemo(
    () =>
      publicProjects.filter((pr) => {
        if (genre !== 'All' && !(pr.genre || '').toLowerCase().includes(genre.toLowerCase())) {
          return false;
        }
        if (!q) return true;
        return (
          pr.title.toLowerCase().includes(q) ||
          pr.ownerUsername.toLowerCase().includes(q) ||
          pr.description.toLowerCase().includes(q)
        );
      }),
    [publicProjects, q, genre]
  );

  const tabs: { id: CommunityTab; label: string; icon: React.ReactNode }[] = [
    { id: 'artists', label: 'Artists & Producers', icon: <Mic className="w-3.5 h-3.5" /> },
    { id: 'beats', label: 'Trending Beats', icon: <Disc3 className="w-3.5 h-3.5" /> },
    { id: 'releases', label: 'New Releases', icon: <Disc3 className="w-3.5 h-3.5" /> },
    { id: 'projects', label: 'Open Projects', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'discussions', label: 'Discussions', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Community</h1>
          <p className="text-sm text-[#8E8E99]">
            Real registered musicians, producers, open sessions, and feedback threads.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreate}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
        >
          Share something
        </button>
      </div>

      {/* Filter & Genre Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter artists, beats, or genres..."
            className="w-full min-h-[38px] pl-9 pr-3 bg-[#141419] border border-[#262632] focus:border-orange-500 rounded-lg text-xs text-white outline-none"
          />
        </div>
        {tab !== 'artists' && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGenre(g)}
                className={`min-h-[30px] px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  genre === g
                    ? 'bg-orange-500 text-white'
                    : 'bg-[#15151B] text-[#8E8E99] hover:text-white border border-[#252530]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#22222A]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-orange-500 text-white'
                : 'border-transparent text-[#8E8E99] hover:text-white'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      <div key={`${tab}-${genre}`} className="daw-tab-in">
      {tab === 'artists' &&
        (sortedUsers.length === 0 ? (
          <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-2">
            <h2 className="font-display text-lg font-semibold">
              {q ? 'No matching artists found' : 'Discover artists as they join KAIZE STUDIOS.'}
            </h2>
            <p className="text-sm text-[#8E8E99]">
              {q ? 'Try a different name or username.' : 'Share your profile link to invite collaborators.'}
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedUsers.map((u) => {
              const isSelf = profile?.uid === u.uid;
              const following = followingIds.has(u.uid);
              return (
                <div
                  key={u.uid}
                  className="bg-[#121216] border border-[#24242D] rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(u.uid)}
                      className="flex items-center gap-3 text-left w-full cursor-pointer group"
                    >
                      <Avatar src={u.photoURL} name={u.displayName} size="lg" />
                      <div className="min-w-0">
                        <div className="font-display text-base font-semibold group-hover:text-orange-400 truncate">
                          {u.displayName}
                        </div>
                        <div className="text-xs text-[#8E8E99] truncate">
                          @{u.username} · <span className="capitalize">{u.accountType}</span>
                        </div>
                      </div>
                    </button>
                    {u.bio && <p className="text-xs text-[#A1A1AA] line-clamp-2 leading-relaxed">{u.bio}</p>}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#1F1F27]">
                    <div className="text-xs font-mono tabular-nums text-[#8E8E99]">
                      {u.followersCount} followers · {u.postsCount} posts
                    </div>
                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => onToggleFollow(u.uid)}
                        className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                          following
                            ? 'bg-[#1D1D25] border border-[#2F2F3B] text-[#C4C4CC]'
                            : 'bg-orange-500 text-white hover:bg-orange-600'
                        }`}
                      >
                        {following ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        {following ? 'Following' : 'Follow'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'beats' &&
        (trendingBeats.length === 0 ? (
          <EmptyState
            title="Be the first to upload a beat."
            text="Producers can upload WAV, MP3, M4A, or AIFF instrumentals for artists to discover and record over."
            cta="Upload a beat"
            onAction={onOpenCreate}
          />
        ) : (
          <div className="space-y-4">
            {trendingBeats.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                queue={beatsQueue}
                isFollowing={followingIds.has(p.authorId)}
                onToggleFollow={onToggleFollow}
                onOpenProfile={onOpenProfile}
                onOpenProject={onOpenProject}
                onUseBeatInStudio={onUseBeatInStudio}
                onDeleted={onPostDeleted}
              />
            ))}
          </div>
        ))}

      {tab === 'releases' &&
        (releases.length === 0 ? (
          <EmptyState
            title="No releases yet."
            text="Finished songs and music videos published by KAIZE members appear here."
            cta="Share a release"
            onAction={onOpenCreate}
          />
        ) : (
          <div className="space-y-4">
            {releases.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                queue={releasesQueue}
                isFollowing={followingIds.has(p.authorId)}
                onToggleFollow={onToggleFollow}
                onOpenProfile={onOpenProfile}
                onOpenProject={onOpenProject}
                onUseBeatInStudio={onUseBeatInStudio}
                onDeleted={onPostDeleted}
              />
            ))}
          </div>
        ))}

      {tab === 'projects' &&
        (filteredProjects.length === 0 ? (
          <EmptyState
            title="No public projects shared yet."
            text="Set any Studio project to Public in Projects to invite remixers and listeners."
            cta="Share a project"
            onAction={onOpenCreate}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProjects.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => onOpenProject(pr.id)}
                className="bg-[#121216] hover:bg-[#17171D] border border-[#24242D] rounded-xl p-5 text-left space-y-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-semibold truncate">{pr.title}</span>
                  <Layers className="w-4 h-4 text-orange-400 shrink-0" />
                </div>
                {pr.description && <p className="text-xs text-[#8E8E99] line-clamp-2">{pr.description}</p>}
                <div className="text-xs font-mono tabular-nums text-[#71717A] pt-1">
                  @{pr.ownerUsername} · {pr.bpm} BPM · {pr.timeSignature} · {pr.tracks.length} tracks
                </div>
              </button>
            ))}
          </div>
        ))}

      {tab === 'discussions' &&
        (discussions.length === 0 ? (
          <EmptyState
            title="Start a music discussion."
            text="Share studio tips, mixing questions, or collaboration calls with the community."
            cta="Post an update"
            onAction={onOpenCreate}
          />
        ) : (
          <div className="space-y-4">
            {discussions.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                isFollowing={followingIds.has(p.authorId)}
                onToggleFollow={onToggleFollow}
                onOpenProfile={onOpenProfile}
                onOpenProject={onOpenProject}
                onDeleted={onPostDeleted}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

const EmptyState: React.FC<{ title: string; text: string; cta: string; onAction: () => void }> = ({
  title,
  text,
  cta,
  onAction,
}) => (
  <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-3">
    <h2 className="font-display text-lg font-semibold">{title}</h2>
    <p className="text-sm text-[#8E8E99] max-w-md mx-auto">{text}</p>
    <button
      type="button"
      onClick={onAction}
      className="min-h-[42px] px-5 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
    >
      {cta}
    </button>
  </div>
);
