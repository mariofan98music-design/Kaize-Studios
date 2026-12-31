import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Search as SearchIcon, UserCheck, UserPlus } from 'lucide-react';
import { PlayableTrack } from '../context/AudioPlayerContext';
import { useAuth } from '../context/AuthContext';
import { Post, StudioProject, UserProfile } from '../types/kaize';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface SearchViewProps {
  users: UserProfile[];
  posts: Post[];
  publicProjects: StudioProject[];
  followingIds: Set<string>;
  externalQuery?: string;
  onToggleFollow: (targetUid: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
  onUseBeatInStudio?: (post: Post) => void;
  onPostDeleted: (postId: string) => void;
}

type Filter = 'all' | 'songs' | 'beats' | 'artists' | 'producers' | 'videos';

export const SearchView: React.FC<SearchViewProps> = ({
  users,
  posts,
  publicProjects,
  followingIds,
  externalQuery,
  onToggleFollow,
  onOpenProfile,
  onOpenProject,
  onUseBeatInStudio,
  onPostDeleted,
}) => {
  const { profile } = useAuth();
  const [queryText, setQueryText] = useState(externalQuery || '');
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (externalQuery !== undefined) {
      setQueryText(externalQuery);
    }
  }, [externalQuery]);

  const q = queryText.trim().toLowerCase().replace(/^@/, '');

  const matchedUsers = useMemo(() => {
    return users.filter((u) => {
      if (filter === 'artists' && u.accountType !== 'artist') return false;
      if (filter === 'producers' && u.accountType !== 'producer') return false;
      if (filter === 'songs' || filter === 'beats' || filter === 'videos') return false;
      if (!q) return true;
      return (
        u.usernameLower.includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.bio.toLowerCase().includes(q)
      );
    });
  }, [users, q, filter]);

  const matchedPosts = useMemo(() => {
    return posts.filter((p) => {
      if (filter === 'songs' && p.type !== 'song') return false;
      if (filter === 'beats' && p.type !== 'beat') return false;
      if (filter === 'videos' && p.type !== 'video') return false;
      if (filter === 'artists' || filter === 'producers') return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.genre.toLowerCase().includes(q) ||
        p.authorUsername.toLowerCase().includes(q) ||
        p.authorDisplayName.toLowerCase().includes(q)
      );
    });
  }, [posts, q, filter]);

  const audioQueue = useMemo<PlayableTrack[]>(
    () =>
      matchedPosts
        .filter((p) => (p.type === 'song' || p.type === 'beat') && Boolean(p.mediaUrl))
        .map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: `${p.authorDisplayName} · @${p.authorUsername}`,
          src: p.mediaUrl,
          authorId: p.authorId,
          projectId: p.projectId || undefined,
          durationSec: p.durationSec,
        })),
    [matchedPosts]
  );

  const matchedProjects = useMemo(() => {
    if (filter !== 'all') return [];
    return publicProjects.filter((pr) => {
      if (!q) return true;
      return (
        pr.title.toLowerCase().includes(q) ||
        pr.description.toLowerCase().includes(q) ||
        pr.ownerUsername.toLowerCase().includes(q)
      );
    });
  }, [publicProjects, q, filter]);

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'songs', label: 'Songs' },
    { id: 'beats', label: 'Beats' },
    { id: 'artists', label: 'Artists' },
    { id: 'producers', label: 'Producers' },
    { id: 'videos', label: 'Videos' },
  ];

  const nothingFound =
    matchedUsers.length === 0 && matchedPosts.length === 0 && matchedProjects.length === 0;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          Search &amp; Discovery
        </h1>

        <div className="relative">
          <SearchIcon className="w-5 h-5 text-[#71717A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search artists, producers, @usernames, songs, beats, projects..."
            className="w-full min-h-[48px] pl-12 pr-4 py-3 bg-[#141419] border border-[#282833] focus:border-orange-500 rounded-xl text-sm outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === f.id
                  ? 'bg-orange-500 text-white'
                  : 'bg-[#15151B] text-[#A1A1AA] hover:text-white border border-[#262631]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {nothingFound ? (
        <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-2">
          <h2 className="font-display text-lg font-semibold">
            {q ? `No matches for "${queryText}"` : 'Discover artists as they join KAIZE STUDIOS.'}
          </h2>
          <p className="text-sm text-[#8E8E99]">
            {q
              ? 'Try another keyword, username, or filter.'
              : 'Real registered profiles, uploaded songs, beats, videos, and public projects appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {matchedUsers.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold">Artists &amp; Producers</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {matchedUsers.map((u) => {
                  const isSelf = profile?.uid === u.uid;
                  const following = followingIds.has(u.uid);
                  return (
                    <div
                      key={u.uid}
                      className="bg-[#121216] border border-[#24242D] rounded-xl p-4 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProfile(u.uid)}
                        className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                      >
                        <Avatar src={u.photoURL} name={u.displayName} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold group-hover:text-orange-400 truncate">
                            {u.displayName}
                          </div>
                          <div className="text-xs text-[#8E8E99] truncate">
                            @{u.username} · <span className="capitalize">{u.accountType}</span>
                          </div>
                        </div>
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => onToggleFollow(u.uid)}
                          aria-label={following ? `Unfollow ${u.username}` : `Follow ${u.username}`}
                          className={`min-h-[36px] min-w-[36px] px-2.5 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                            following
                              ? 'bg-[#1D1D25] border border-[#2E2E3A] text-[#C4C4CC]'
                              : 'bg-orange-500/15 border border-orange-500/35 text-orange-300'
                          }`}
                        >
                          {following ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {matchedProjects.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold">Public Projects</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {matchedProjects.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => onOpenProject(pr.id)}
                    className="bg-[#121216] hover:bg-[#17171D] border border-[#24242D] rounded-xl p-4 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{pr.title}</div>
                      <div className="text-xs text-[#8E8E99] font-mono tabular-nums mt-0.5">
                        @{pr.ownerUsername} · {pr.bpm} BPM · {pr.tracks.length} tracks
                      </div>
                    </div>
                    <Layers className="w-4 h-4 text-orange-400 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {matchedPosts.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold">Releases &amp; Posts</h2>
              <div className="space-y-4">
                {matchedPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    queue={audioQueue}
                    isFollowing={followingIds.has(post.authorId)}
                    onToggleFollow={onToggleFollow}
                    onOpenProfile={onOpenProfile}
                    onOpenProject={onOpenProject}
                    onUseBeatInStudio={onUseBeatInStudio}
                    onDeleted={onPostDeleted}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
