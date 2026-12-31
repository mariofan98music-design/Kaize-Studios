import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  FolderPlus,
  Mic,
  Music,
  Pause,
  Play,
  Sliders,
  TrendingUp,
  Users,
} from 'lucide-react';
import { PlayableTrack, useAudioPlayer } from '../context/AudioPlayerContext';
import { useSavedPosts } from '../lib/bookmarks';
import { recordPostPlay } from '../lib/firestoreApi';
import { computeTrendingScore } from '../lib/validation';
import { AppRoute, Post, StudioProject } from '../types/kaize';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';

interface HomeFeedProps {
  posts: Post[];
  loading: boolean;
  myProjects: StudioProject[];
  followingIds: Set<string>;
  onToggleFollow: (targetUid: string) => void;
  onRefresh: () => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
  onStartNewProject: () => void;
  onUseBeatInStudio: (post: Post) => void;
  onPostDeleted: (postId: string) => void;
  onOpenCommunity: () => void;
  onNavigate?: (route: AppRoute) => void;
}

type FeedTab = 'trending' | 'new' | 'following' | 'saved';
type FeedCategory = 'all' | 'song' | 'beat' | 'video' | 'Trap' | 'R&B' | 'Hip-Hop' | 'Drill' | 'Pop';

const CATEGORY_FILTERS: { id: FeedCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'song', label: 'Songs' },
  { id: 'beat', label: 'Beats' },
  { id: 'video', label: 'Videos' },
  { id: 'Trap', label: 'Trap' },
  { id: 'R&B', label: 'R&B' },
  { id: 'Hip-Hop', label: 'Hip-Hop' },
  { id: 'Drill', label: 'Drill' },
  { id: 'Pop', label: 'Pop' },
];

export const HomeFeed: React.FC<HomeFeedProps> = ({
  posts,
  loading,
  myProjects,
  followingIds,
  onToggleFollow,
  onRefresh,
  onOpenProfile,
  onOpenProject,
  onStartNewProject,
  onUseBeatInStudio,
  onPostDeleted,
  onOpenCommunity,
  onNavigate,
}) => {
  const [tab, setTab] = useState<FeedTab>('new');
  const [category, setCategory] = useState<FeedCategory>('all');
  const { savedIds } = useSavedPosts();
  const player = useAudioPlayer();

  const filteredPosts = useMemo(() => {
    let base = posts;
    if (tab === 'following') {
      base = posts.filter((p) => followingIds.has(p.authorId));
    } else if (tab === 'saved') {
      base = posts.filter((p) => savedIds.has(p.id));
    }

    if (category !== 'all') {
      base = base.filter((p) => {
        if (category === 'song' || category === 'beat' || category === 'video') {
          return p.type === category;
        }
        return p.genre?.toLowerCase().includes(category.toLowerCase());
      });
    }

    if (tab === 'trending') {
      return [...base].sort((a, b) => computeTrendingScore(b) - computeTrendingScore(a));
    }
    return [...base].sort(
      (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
  }, [posts, tab, category, followingIds, savedIds]);

  const audioQueue = useMemo<PlayableTrack[]>(
    () =>
      filteredPosts
        .filter((p) => (p.type === 'song' || p.type === 'beat') && p.mediaUrl)
        .map((p) => ({
          id: p.id,
          title: p.title,
          subtitle: `${p.authorDisplayName} · @${p.authorUsername}`,
          src: p.mediaUrl,
          authorId: p.authorId,
          projectId: p.projectId || undefined,
          durationSec: p.durationSec,
        })),
    [filteredPosts]
  );

  const trendingMusic = useMemo(() => {
    return posts
      .filter((p) => p.type === 'song' || p.type === 'beat')
      .sort((a, b) => computeTrendingScore(b) - computeTrendingScore(a))
      .slice(0, 5);
  }, [posts]);

  const trendingQueue = useMemo<PlayableTrack[]>(
    () =>
      trendingMusic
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
    [trendingMusic]
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-[#262632] studio-panel">
        <img
          src="/src/assets/images/kaize_auth_hero_1798627451279.jpg"
          alt="KAIZE STUDIOS recording suite"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0C] via-[#0A0A0C]/85 to-[#0A0A0C]/35" />
        <div className="absolute inset-0 studio-hero-grid pointer-events-none" />
        <div className="relative h-px w-full bg-gradient-to-r from-[#FF6A00] via-orange-400/40 to-transparent" />
        <div className="relative px-6 py-8 sm:px-8 sm:py-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.02] text-white">
              MAKE IT HIT <span className="text-[#FF6A00]">HARDER.</span>
            </h1>
            <p className="text-sm text-[#B4B4BE] leading-relaxed max-w-lg">
              Track live vocals, flip drum kits, dial in analog-style FX, and drop finished records directly to real artists.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onStartNewProject}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-sm font-semibold orange-glow transition-colors cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              Enter Studio
            </button>
            <button
              type="button"
              onClick={onOpenCommunity}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#14141B]/90 hover:bg-[#1E1E28] border border-[#2E2E3B] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4" />
              Explore Artists
            </button>
          </div>
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <PostComposer
            myProjects={myProjects}
            onPostCreated={onRefresh}
            onStartNewProject={onStartNewProject}
          />

          <div className="space-y-3 border-b border-[#22222A] pb-3">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-1 p-1 bg-[#141419] rounded-lg border border-[#24242D] overflow-x-auto">
                {(
                  [
                    { id: 'new', label: 'New Releases' },
                    { id: 'trending', label: 'Trending' },
                    { id: 'following', label: 'Following' },
                    { id: 'saved', label: `Saved (${savedIds.size})` },
                  ] as { id: FeedTab; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`min-h-[34px] px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      tab === item.id
                        ? 'bg-orange-500 text-white'
                        : 'text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="hidden sm:inline text-xs text-[#71717A] font-mono tabular-nums">
                {filteredPosts.length} {filteredPosts.length === 1 ? 'post' : 'posts'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CATEGORY_FILTERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`min-h-[30px] px-3 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    category === c.id
                      ? 'bg-[#252531] text-white border border-[#3E3E52]'
                      : 'text-[#8E8E99] hover:text-white border border-transparent'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div key={`${tab}-${category}`} className="daw-tab-in">
            {loading ? (
              <div className="space-y-4">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-44 rounded-xl bg-[#121216] border border-[#22222A] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="bg-[#121216] border border-[#24242D] rounded-xl p-8 sm:p-12 text-center space-y-4">
                <div className="w-12 h-12 rounded-full bg-orange-500/12 text-orange-400 flex items-center justify-center mx-auto">
                  {tab === 'saved' ? (
                    <Bookmark className="w-5 h-5" />
                  ) : tab === 'following' ? (
                    <Users className="w-5 h-5" />
                  ) : (
                    <Music className="w-5 h-5" />
                  )}
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-display text-xl font-semibold">
                    {tab === 'saved'
                      ? 'No saved posts yet'
                      : tab === 'following'
                      ? 'No posts from followed artists yet'
                      : category !== 'all'
                      ? `No ${category} posts matching right now`
                      : 'Your community starts here.'}
                  </h3>
                  <p className="text-sm text-[#8E8E99] leading-relaxed">
                    {tab === 'saved'
                      ? 'Tap the bookmark icon on any beat, song, or post to save it for quick access.'
                      : tab === 'following'
                      ? 'Follow artists and producers in Community to see their newest songs, beats, and sessions here.'
                      : category !== 'all'
                      ? 'Reset your category filter or drop the first record in this style.'
                      : 'KAIZE STUDIOS only displays real registered artists and real uploads. Be the first to upload a beat, drop a track, or start a studio project.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  {category !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => setCategory('all')}
                      className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#1A1A22] hover:bg-[#23232D] border border-[#2C2C38] text-sm font-medium cursor-pointer"
                    >
                      Show All Genres
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={onStartNewProject}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold cursor-pointer transition-colors"
                      >
                        <FolderPlus className="w-4 h-4" />
                        Start a Studio project
                      </button>
                      <button
                        type="button"
                        onClick={onOpenCommunity}
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#1A1A22] hover:bg-[#23232D] border border-[#2C2C38] text-sm font-medium cursor-pointer transition-colors"
                      >
                        Explore Community
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredPosts.map((post) => (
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
            )}
          </div>
        </div>

        <aside className="lg:col-span-4 space-y-5">
          {/* Creator Overview Card */}
          <div className="bg-[#121216] border border-[#24242D] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-white">Your Studio Hub</h2>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('services')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#FF8C3B] hover:text-orange-300 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Tuner &amp; Tools
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <button
                type="button"
                onClick={() => onNavigate?.('projects')}
                className="bg-[#17171D] hover:bg-[#1E1E27] border border-[#262632] rounded-lg p-2.5 cursor-pointer transition-colors"
              >
                <div className="text-base font-bold font-mono tabular-nums text-white">
                  {myProjects.length}
                </div>
                <div className="text-[11px] text-[#8E8E99]">Sessions</div>
              </button>
              <button
                type="button"
                onClick={() => setTab('saved')}
                className="bg-[#17171D] hover:bg-[#1E1E27] border border-[#262632] rounded-lg p-2.5 cursor-pointer transition-colors"
              >
                <div className="text-base font-bold font-mono tabular-nums text-white">
                  {savedIds.size}
                </div>
                <div className="text-[11px] text-[#8E8E99]">Saved</div>
              </button>
              <button
                type="button"
                onClick={() => setTab('following')}
                className="bg-[#17171D] hover:bg-[#1E1E27] border border-[#262632] rounded-lg p-2.5 cursor-pointer transition-colors"
              >
                <div className="text-base font-bold font-mono tabular-nums text-white">
                  {followingIds.size}
                </div>
                <div className="text-[11px] text-[#8E8E99]">Following</div>
              </button>
            </div>
          </div>

          <div className="bg-[#121216] border border-[#24242D] rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-orange-400" />
              <h2 className="font-display text-sm font-semibold">Trending Music</h2>
            </div>

            {trendingMusic.length === 0 ? (
              <p className="text-xs text-[#71717A] leading-relaxed">
                Trending ranks update automatically as real artists upload tracks and listeners engage.
              </p>
            ) : (
              <div className="divide-y divide-[#1E1E26]">
                {trendingMusic.map((item, idx) => {
                  const isActive = player.currentTrack?.id === item.id;
                  const playingNow = isActive && player.isPlaying;
                  return (
                    <div key={item.id} className="py-2.5 flex items-center gap-3">
                      <span className="text-xs font-mono tabular-nums text-[#71717A] w-5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {item.mediaUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            void player.playTrack(
                              {
                                id: item.id,
                                title: item.title,
                                subtitle: `${item.authorDisplayName} · @${item.authorUsername}`,
                                src: item.mediaUrl,
                                authorId: item.authorId,
                                projectId: item.projectId || undefined,
                                durationSec: item.durationSec,
                                onFirstPlay: () => void recordPostPlay(item.id),
                              },
                              trendingQueue
                            )
                          }
                          aria-label={playingNow ? `Pause ${item.title}` : `Play ${item.title}`}
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-[#FF6A00] text-white'
                              : 'bg-[#1B1B24] hover:bg-[#262633] text-[#E4E4E7]'
                          }`}
                        >
                          {playingNow ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </button>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate text-white">{item.title}</div>
                        <button
                          type="button"
                          onClick={() => onOpenProfile(item.authorId)}
                          className="text-xs text-[#8E8E99] hover:text-orange-400 truncate cursor-pointer text-left"
                        >
                          {item.authorDisplayName} · {item.type === 'beat' ? 'Beat' : 'Song'}
                        </button>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#71717A]">
                        {item.playsCount}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#121216] border border-[#24242D] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Mic className="w-4 h-4 text-orange-400" />
              <h2 className="font-display text-sm font-semibold">Studio Workspace</h2>
            </div>
            <p className="text-xs text-[#8E8E99] leading-relaxed">
              Record vocals over beats, run live EQ, compression, reverb, and export stereo WAV or MP3 mixdowns.
            </p>
            <button
              type="button"
              onClick={onStartNewProject}
              className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#1C1C24] hover:bg-[#252530] border border-[#2F2F3B] text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Open KAIZE Studio
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
