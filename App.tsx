import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Bell,
  FolderOpen,
  Home,
  LayoutGrid,
  Music,
  Package,
  Plus,
  PlusSquare,
  Search,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CommunityView } from './components/CommunityView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeFeed } from './components/HomeFeed';
import { KaizeLogo } from './components/KaizeLogo';
import { LoadingScreen } from './components/LoadingScreen';
import { MiniPlayerBar } from './components/MiniPlayerBar';
import { NotificationsView } from './components/NotificationsView';
import { OnboardingModal } from './components/OnboardingModal';
import { PostComposer } from './components/PostComposer';
import { PresetsView } from './components/PresetsView';
import { ProfileView } from './components/ProfileView';
import { ProjectDetailView } from './components/ProjectDetailView';
import { ProjectsView } from './components/ProjectsView';
import { SearchView } from './components/SearchView';
import { ServicesView } from './components/ServicesView';
import { SoundsView } from './components/SoundsView';
import { StudioDAW } from './components/StudioDAW';
import { ToastProvider, useToast } from './components/Toast';
import { VerifyEmailBanner } from './components/VerifyEmailBanner';
import { AudioPlayerProvider, useAudioPlayer } from './context/AudioPlayerContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { computeWaveformPeaks } from './lib/audioCache';
import {
  createStudioProject,
  fetchAllUsers,
  fetchMyFollowingIds,
  fetchMyInvitations,
  fetchMyProjects,
  fetchNotifications,
  fetchProjectById,
  fetchPublicPosts,
  fetchPublicPresets,
  fetchPublicProjects,
  fetchUserByUsername,
  fetchUserPresets,
  fetchUserSamples,
  toggleFollowUser,
} from './lib/firestoreApi';
import { friendlyFirebaseError } from './lib/validation';
import {
  AppNotification,
  AppRoute,
  AudioPreset,
  Invitation,
  Post,
  SoundSample,
  StudioProject,
  UserProfile,
} from './types/kaize';

const KaizeShell: React.FC = () => {
  const { authReady, firebaseUser, profile, needsOnboarding, emailVerified } = useAuth();
  const { notify } = useToast();
  const { currentTrack, stopAndClear } = useAudioPlayer();

  const [route, setRoute] = useState<AppRoute>('home');
  const [profileTargetUid, setProfileTargetUid] = useState<string>('');
  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showAppSwitcher, setShowAppSwitcher] = useState(false);
  const [showTierModal, setShowTierModal] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [studioTransition, setStudioTransition] = useState<{
    title: string;
    subtitle: string;
  } | null>(null);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const studioTimerRef = useRef<number | null>(null);

  const [pendingSampleImport, setPendingSampleImport] = useState<{
    name: string;
    blob: Blob;
    peaks: number[];
    durationSec: number;
  } | null>(null);
  const [pendingPresetImport, setPendingPresetImport] = useState<AudioPreset | null>(null);

  // Real cloud data states
  const [posts, setPosts] = useState<Post[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [publicProjects, setPublicProjects] = useState<StudioProject[]>([]);
  const [myProjects, setMyProjects] = useState<StudioProject[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [userPresets, setUserPresets] = useState<AudioPreset[]>([]);
  const [publicPresets, setPublicPresets] = useState<AudioPreset[]>([]);
  const [userSamples, setUserSamples] = useState<SoundSample[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  useEffect(() => {
    return () => {
      if (studioTimerRef.current !== null) {
        window.clearTimeout(studioTimerRef.current);
      }
    };
  }, []);

  // Stop global feed mini-player when entering the full Studio DAW
  useEffect(() => {
    if (route === 'studio' && activeProject !== null) {
      stopAndClear();
    }
  }, [route, activeProject, stopAndClear]);

  // Close app switcher on outside click
  useEffect(() => {
    if (!showAppSwitcher) return;
    const onDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setShowAppSwitcher(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [showAppSwitcher]);

  const loadAllData = useCallback(async () => {
    if (!profile) return;
    setLoadingData(true);
    try {
      const [
        postsRes,
        usersRes,
        pubProjRes,
        myProjRes,
        followRes,
        notifRes,
        invRes,
        uPresRes,
        pubPresRes,
        uSampRes,
      ] = await Promise.all([
        fetchPublicPosts(50).catch(() => [] as Post[]),
        fetchAllUsers(60).catch(() => [] as UserProfile[]),
        fetchPublicProjects(40).catch(() => [] as StudioProject[]),
        fetchMyProjects(profile.uid).catch(() => [] as StudioProject[]),
        fetchMyFollowingIds(profile.uid).catch(() => new Set<string>()),
        fetchNotifications(profile.uid).catch(() => [] as AppNotification[]),
        fetchMyInvitations(profile.uid, firebaseUser?.email || null).catch(() => [] as Invitation[]),
        fetchUserPresets(profile.uid).catch(() => [] as AudioPreset[]),
        fetchPublicPresets().catch(() => [] as AudioPreset[]),
        fetchUserSamples(profile.uid).catch(() => [] as SoundSample[]),
      ]);

      setPosts(postsRes);
      setUsers(usersRes);
      setPublicProjects(pubProjRes);
      setMyProjects(myProjRes);
      setFollowingIds(followRes);
      setNotifications(notifRes);
      setInvitations(invRes);
      setUserPresets(uPresRes);
      setPublicPresets(pubPresRes);
      setUserSamples(uSampRes);
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser?.email, profile]);

  useEffect(() => {
    if (!profile) return;
    setProfileTargetUid((prev) => prev || profile.uid);
    void loadAllData();
  }, [profile, loadAllData]);

  // Handle deep links (?project=... or ?u=...)
  useEffect(() => {
    if (!profile) return;
    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    const handle = params.get('u');
    if (projectId) {
      fetchProjectById(projectId)
        .then((proj) => {
          if (proj) {
            setActiveProject(proj);
            setRoute('project_detail');
          }
        })
        .catch(() => {});
    } else if (handle) {
      fetchUserByUsername(handle)
        .then((u) => {
          if (u) {
            setProfileTargetUid(u.uid);
            setRoute('profile');
          }
        })
        .catch(() => {});
    }
  }, [profile]);

  const handleToggleFollow = async (targetUid: string) => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to follow artists.', 'info');
      return;
    }
    const isFollowing = followingIds.has(targetUid);
    const next = new Set(followingIds);
    if (isFollowing) next.delete(targetUid);
    else next.add(targetUid);
    setFollowingIds(next);

    try {
      await toggleFollowUser(profile, targetUid, isFollowing);
      setUsers((prev) =>
        prev.map((u) =>
          u.uid === targetUid
            ? { ...u, followersCount: Math.max(0, u.followersCount + (isFollowing ? -1 : 1)) }
            : u
        )
      );
    } catch (err) {
      setFollowingIds(followingIds);
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleOpenProfile = (uid: string) => {
    setProfileTargetUid(uid);
    setRoute('profile');
  };

  const handleOpenProjectById = async (projectId: string) => {
    const cached = [...myProjects, ...publicProjects].find((p) => p.id === projectId);
    if (cached) {
      setActiveProject(cached);
      setRoute('project_detail');
      return;
    }
    try {
      const remote = await fetchProjectById(projectId);
      if (remote) {
        setActiveProject(remote);
        setRoute('project_detail');
      } else {
        notify('Project not found or private.', 'error');
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const launchStudio = useCallback(
    (proj: StudioProject, subtitle = 'Initializing multitrack DSP engine...') => {
      if (studioTimerRef.current !== null) {
        window.clearTimeout(studioTimerRef.current);
      }
      stopAndClear();
      setStudioTransition({
        title: proj.title || 'KAIZE Studio',
        subtitle,
      });
      setActiveProject(proj);
      setRoute('studio');
      studioTimerRef.current = window.setTimeout(() => {
        setStudioTransition(null);
        studioTimerRef.current = null;
      }, 420);
    },
    [stopAndClear]
  );

  const handleStartNewProject = async () => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to create cloud projects.', 'error');
      return;
    }
    try {
      const created = await createStudioProject(profile, { title: 'Untitled Session', bpm: 120 });
      setMyProjects((prev) => [created, ...prev]);
      launchStudio(created, 'Creating blank multitrack session...');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleUseBeatInStudio = async (post: Post) => {
    if (!post.mediaUrl) {
      notify('This beat has no downloadable audio file.', 'error');
      return;
    }
    if (!profile) return;
    if (!emailVerified && myProjects.length === 0) {
      notify('Verify your email to start a new Studio project.', 'info');
      return;
    }
    try {
      setStudioTransition({
        title: post.title,
        subtitle: 'Downloading instrumental & building waveform...',
      });
      const resp = await fetch(post.mediaUrl);
      if (!resp.ok) throw new Error('Unable to fetch beat audio.');
      const blob = await resp.blob();
      const { peaks, durationSec } = await computeWaveformPeaks(blob, undefined, 96);
      setPendingSampleImport({
        name: `${post.title} (Beat)`,
        blob,
        peaks,
        durationSec,
      });

      if (emailVerified) {
        const created = await createStudioProject(profile, {
          title: `${post.title} — Recording`,
          bpm: post.bpm || 130,
          musicalKey: post.keySignature || 'C min',
          genre: post.genre || 'Trap',
        });
        setMyProjects((prev) => [created, ...prev]);
        launchStudio(created, 'Loading beat into Studio timeline...');
      } else if (myProjects.length > 0) {
        launchStudio(myProjects[0], 'Loading beat into Studio timeline...');
      }
      notify(`Loaded "${post.title}" into Studio. Arm Vocal track to record!`, 'success');
    } catch (err) {
      setStudioTransition(null);
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleAddSampleToStudio = async (
    sample: SoundSample,
    blob: Blob,
    peaks: number[],
    durationSec: number
  ) => {
    setPendingSampleImport({ name: sample.name, blob, peaks, durationSec });
    if (activeProject) {
      launchStudio(activeProject, `Importing ${sample.name} into timeline...`);
      return;
    }
    if (myProjects.length > 0) {
      launchStudio(myProjects[0], `Importing ${sample.name} into timeline...`);
      return;
    }
    if (profile && emailVerified) {
      try {
        const created = await createStudioProject(profile, { title: 'Beat Session', bpm: sample.bpm || 120 });
        setMyProjects((prev) => [created, ...prev]);
        launchStudio(created, `Importing ${sample.name} into new session...`);
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      }
    } else {
      notify('Verify your email and create a Studio project first.', 'info');
    }
  };

  const handleApplyPresetToStudio = async (preset: AudioPreset) => {
    setPendingPresetImport(preset);
    if (activeProject) {
      launchStudio(activeProject, `Applying ${preset.name} vocal chain...`);
      return;
    }
    if (myProjects.length > 0) {
      launchStudio(myProjects[0], `Applying ${preset.name} vocal chain...`);
      return;
    }
    if (profile && emailVerified) {
      try {
        const created = await createStudioProject(profile, { title: 'Vocal Session', bpm: 140 });
        setMyProjects((prev) => [created, ...prev]);
        launchStudio(created, `Applying ${preset.name} vocal chain...`);
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      }
    } else {
      notify('Verify your email and create a Studio project first.', 'info');
    }
  };

  const unreadCount =
    notifications.filter((n) => !n.read).length +
    invitations.filter((i) => i.status === 'pending').length;

  // Loading gate
  if (!authReady) {
    return (
      <LoadingScreen
        mode="boot"
        title="KAIZE STUDIOS"
        subtitle="Signing in & syncing your workspace..."
      />
    );
  }

  // Unauthenticated gate
  if (!firebaseUser) return <AuthScreen />;

  // First-time onboarding
  if (needsOnboarding || !profile) return <OnboardingModal />;

  // Studio full-width DAW view
  const inFullDaw = route === 'studio' && activeProject !== null;

  const topNavLinks: { id: AppRoute; label: string; isActive: boolean }[] = [
    { id: 'home', label: 'Home', isActive: route === 'home' },
    { id: 'community', label: 'Feed', isActive: route === 'community' },
    {
      id: 'services',
      label: 'Services',
      isActive: route === 'services' || route === 'sounds' || route === 'presets' || route === 'beat_packs',
    },
    { id: 'projects', label: 'Library', isActive: route === 'projects' || route === 'project_detail' },
  ];

  const appSwitcherItems: { label: string; icon: React.ReactNode; onClick: () => void }[] = [
    {
      label: 'Studio DAW',
      icon: <AudioLines className="w-4 h-4 text-[#FF6A00]" />,
      onClick: () => {
        const target = activeProject || myProjects[0];
        if (target) launchStudio(target);
        else setRoute('projects');
      },
    },
    {
      label: 'Tuner & Tools',
      icon: <SlidersHorizontal className="w-4 h-4 text-[#FF8C3B]" />,
      onClick: () => setRoute('services'),
    },
    {
      label: 'Sounds',
      icon: <Music className="w-4 h-4 text-[#FF8C3B]" />,
      onClick: () => setRoute('sounds'),
    },
    {
      label: 'Presets',
      icon: <Sliders className="w-4 h-4 text-[#FF8C3B]" />,
      onClick: () => setRoute('presets'),
    },
    {
      label: 'Beat Packs',
      icon: <Package className="w-4 h-4 text-[#FF8C3B]" />,
      onClick: () => setRoute('beat_packs'),
    },
    {
      label: 'Community',
      icon: <Users className="w-4 h-4 text-[#A1A1AA]" />,
      onClick: () => setRoute('community'),
    },
    {
      label: 'Library',
      icon: <FolderOpen className="w-4 h-4 text-[#A1A1AA]" />,
      onClick: () => setRoute('projects'),
    },
    {
      label: 'Profile',
      icon: <User className="w-4 h-4 text-[#A1A1AA]" />,
      onClick: () => handleOpenProfile(profile.uid),
    },
  ];

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRoute('search');
  };

  return (
    <div className="min-h-screen bg-[#08080A] text-[#F5F5F7] flex flex-col">
      {!inFullDaw && (
        <header className="sticky top-0 z-40 h-14 bg-[#0a0a0a]/95 backdrop-blur-md border-b border-white/[0.08] px-3 sm:px-5 flex items-center justify-between gap-3 pt-safe">
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setRoute('home')}
                className="flex items-center cursor-pointer"
                aria-label="KAIZE STUDIOS Home"
              >
                <KaizeLogo size="md" />
              </button>

              <div className="relative" ref={switcherRef}>
                <button
                  type="button"
                  aria-label="Open studio tools menu"
                  onClick={() => setShowAppSwitcher((v) => !v)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    showAppSwitcher
                      ? 'bg-white/12 text-white'
                      : 'text-[#8E8E99] hover:text-white hover:bg-white/[0.07]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>

                {showAppSwitcher && (
                  <div className="absolute left-0 top-full mt-2 w-60 rounded-2xl bg-[#131318] border border-[#282834] shadow-2xl p-2 z-50">
                    <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#71717A] uppercase tracking-wider">
                      KAIZE Workspace
                    </div>
                    <div className="grid grid-cols-2 gap-1 mt-1">
                      {appSwitcherItems.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            setShowAppSwitcher(false);
                            item.onClick();
                          }}
                          className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-medium text-[#E4E4E7] hover:bg-[#1E1E28] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <nav aria-label="Main navigation" className="hidden md:flex items-center h-14 gap-1">
              {topNavLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => setRoute(link.id)}
                  className={`relative h-14 px-3 flex items-center text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    link.isActive ? 'text-white' : 'text-[#8E8E99] hover:text-white'
                  }`}
                >
                  {link.label}
                  {link.isActive && (
                    <span className="absolute left-3 right-3 bottom-0 h-[2px] bg-[#FF5722] rounded-full nav-underline-in" />
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <form onSubmit={handleGlobalSearchSubmit} className="hidden sm:flex items-center relative">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={globalSearchQuery}
                onChange={(e) => {
                  setGlobalSearchQuery(e.target.value);
                  if (route !== 'search') setRoute('search');
                }}
                onFocus={() => {
                  if (route !== 'search') setRoute('search');
                }}
                placeholder="Search..."
                aria-label="Search tracks, beats, and artists"
                className="w-40 lg:w-56 h-8 pl-8 pr-3 rounded-full bg-[#17171D] border border-white/[0.08] focus:border-[#FF5722] text-xs text-white placeholder-[#71717A] outline-none transition-all"
              />
            </form>

            <button
              type="button"
              onClick={() => setRoute('notifications')}
              aria-label="Notifications"
              title="Notifications"
              className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                route === 'notifications'
                  ? 'bg-white/15 text-white'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#FF4D1C] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setRoute('search')}
              aria-label="Open search"
              title="Search"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                route === 'search'
                  ? 'bg-white/15 text-white'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowTierModal(true)}
              className="hidden lg:inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-[#E4E4E7] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF8C3B]" />
              Studio Tier
            </button>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1 h-8 px-3.5 rounded-full bg-gradient-to-r from-[#FF5722] to-[#E11D48] hover:brightness-110 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              Create
            </button>

            <button
              type="button"
              onClick={() => handleOpenProfile(profile.uid)}
              aria-label="My profile"
              className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ring-1 ring-white/15 hover:ring-[#FF5722] transition-all"
            >
              <Avatar src={profile.photoURL} name={profile.displayName} size="sm" />
            </button>
          </div>
        </header>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <VerifyEmailBanner />

        <main
          className={`flex-1 flex flex-col ${
            inFullDaw ? '' : currentTrack ? 'pb-36 md:pb-24' : 'pb-20 md:pb-10'
          }`}
        >
          <div
            key={
              inFullDaw
                ? `studio-${activeProject?.id}`
                : route === 'profile'
                ? `profile-${profileTargetUid}`
                : route === 'project_detail'
                ? `detail-${activeProject?.id}`
                : route
            }
            className={inFullDaw ? 'studio-enter flex-1 flex flex-col' : 'route-enter flex-1 flex flex-col'}
          >
          {route === 'home' && (
            <HomeFeed
              posts={posts}
              loading={loadingData}
              myProjects={myProjects}
              followingIds={followingIds}
              onToggleFollow={handleToggleFollow}
              onRefresh={loadAllData}
              onOpenProfile={handleOpenProfile}
              onOpenProject={handleOpenProjectById}
              onStartNewProject={handleStartNewProject}
              onUseBeatInStudio={(post) => void handleUseBeatInStudio(post)}
              onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              onOpenCommunity={() => setRoute('community')}
              onNavigate={setRoute}
            />
          )}

          {route === 'search' && (
            <SearchView
              users={users}
              posts={posts}
              publicProjects={publicProjects}
              followingIds={followingIds}
              externalQuery={globalSearchQuery}
              onToggleFollow={handleToggleFollow}
              onOpenProfile={handleOpenProfile}
              onOpenProject={handleOpenProjectById}
              onUseBeatInStudio={(post) => void handleUseBeatInStudio(post)}
              onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
            />
          )}

          {route === 'community' && (
            <CommunityView
              users={users}
              posts={posts}
              publicProjects={publicProjects}
              followingIds={followingIds}
              onToggleFollow={handleToggleFollow}
              onOpenProfile={handleOpenProfile}
              onOpenProject={handleOpenProjectById}
              onUseBeatInStudio={(post) => void handleUseBeatInStudio(post)}
              onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              onOpenCreate={() => setShowCreateModal(true)}
            />
          )}

          {route === 'services' && (
            <ServicesView
              onNavigate={setRoute}
              onStartNewProject={() => void handleStartNewProject()}
            />
          )}

          {route === 'sounds' && (
            <SoundsView
              userSamples={userSamples}
              mode="sounds"
              initialCategory="all"
              onRefreshSamples={() => {
                if (profile) fetchUserSamples(profile.uid).then(setUserSamples).catch(() => {});
              }}
              onAddSampleToStudio={handleAddSampleToStudio}
            />
          )}

          {route === 'beat_packs' && (
            <SoundsView
              userSamples={userSamples}
              mode="beat_packs"
              initialCategory="drum_kit"
              onRefreshSamples={() => {
                if (profile) fetchUserSamples(profile.uid).then(setUserSamples).catch(() => {});
              }}
              onAddSampleToStudio={handleAddSampleToStudio}
            />
          )}

          {route === 'presets' && (
            <PresetsView
              userPresets={userPresets}
              publicPresets={publicPresets}
              onRefresh={() => {
                if (profile) {
                  Promise.all([fetchUserPresets(profile.uid), fetchPublicPresets()])
                    .then(([u, p]) => {
                      setUserPresets(u);
                      setPublicPresets(p);
                    })
                    .catch(() => {});
                }
              }}
              onApplyPresetToStudio={handleApplyPresetToStudio}
            />
          )}

          {route === 'projects' && (
            <ProjectsView
              projects={myProjects}
              loading={loadingData}
              onRefresh={() => {
                if (profile) fetchMyProjects(profile.uid).then(setMyProjects).catch(() => {});
              }}
              onOpenProject={(proj) => {
                setActiveProject(proj);
                setRoute('project_detail');
              }}
              onOpenStudioDirect={(proj) => launchStudio(proj)}
            />
          )}

          {route === 'project_detail' &&
            (activeProject ? (
              <ProjectDetailView
                project={activeProject}
                onOpenStudio={(proj) => launchStudio(proj)}
                onProjectUpdated={(updated) => {
                  setActiveProject(updated);
                  setMyProjects((prev) =>
                    prev.map((p) => (p.id === updated.id ? updated : p))
                  );
                  setPublicProjects((prev) =>
                    prev.map((p) => (p.id === updated.id ? updated : p))
                  );
                }}
                onProjectCreated={(created) => {
                  setMyProjects((prev) => [created, ...prev]);
                  setActiveProject(created);
                }}
                onProjectDeleted={(deletedId) => {
                  setMyProjects((prev) => prev.filter((p) => p.id !== deletedId));
                  setPublicProjects((prev) => prev.filter((p) => p.id !== deletedId));
                  setActiveProject(null);
                  setRoute('projects');
                }}
                onNavigate={setRoute}
                onOpenProfile={handleOpenProfile}
                onRefreshFeed={() => void loadAllData()}
              />
            ) : (
              <ProjectsView
                projects={myProjects}
                loading={loadingData}
                onRefresh={() => {
                  if (profile) fetchMyProjects(profile.uid).then(setMyProjects).catch(() => {});
                }}
                onOpenProject={(proj) => {
                  setActiveProject(proj);
                  setRoute('project_detail');
                }}
                onOpenStudioDirect={(proj) => {
                  setActiveProject(proj);
                  setRoute('studio');
                }}
              />
            ))}

          {route === 'studio' &&
            (activeProject ? (
              <StudioDAW
                key={activeProject.id}
                initialProject={activeProject}
                allProjects={myProjects}
                userSamples={userSamples}
                userPresets={userPresets}
                publicPresets={publicPresets}
                pendingSampleImport={pendingSampleImport}
                pendingPresetImport={pendingPresetImport}
                onClearPendingSample={() => setPendingSampleImport(null)}
                onClearPendingPreset={() => setPendingPresetImport(null)}
                onRefreshPresets={() => {
                  if (profile) {
                    Promise.all([fetchUserPresets(profile.uid), fetchPublicPresets()])
                      .then(([u, p]) => {
                        setUserPresets(u);
                        setPublicPresets(p);
                      })
                      .catch(() => {});
                  }
                }}
                onSwitchProject={(proj) => setActiveProject(proj)}
                onCreateProject={() => void handleStartNewProject()}
                onOpenSearch={() => setRoute('search')}
                onOpenProfile={() => handleOpenProfile(profile.uid)}
                onOpenBeatPacks={() => setRoute('beat_packs')}
                onBack={() => setRoute(activeProject ? 'project_detail' : 'projects')}
                onProjectSaved={(updated) => {
                  setActiveProject(updated);
                  setMyProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                }}
              />
            ) : (
              <ProjectsView
                projects={myProjects}
                loading={loadingData}
                onRefresh={() => {
                  if (profile) fetchMyProjects(profile.uid).then(setMyProjects).catch(() => {});
                }}
                onOpenProject={(proj) => {
                  setActiveProject(proj);
                  setRoute('project_detail');
                }}
                onOpenStudioDirect={(proj) => {
                  setActiveProject(proj);
                  setRoute('studio');
                }}
              />
            ))}

          {route === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              invitations={invitations}
              onRefresh={loadAllData}
              onOpenProfile={handleOpenProfile}
              onOpenProject={handleOpenProjectById}
            />
          )}

          {route === 'profile' && (
            <ProfileView
              targetUid={profileTargetUid || profile.uid}
              publicProjects={publicProjects}
              myProjects={myProjects}
              allPosts={posts}
              followingIds={followingIds}
              onToggleFollow={handleToggleFollow}
              onOpenProfile={handleOpenProfile}
              onOpenProject={handleOpenProjectById}
              onUseBeatInStudio={(post) => void handleUseBeatInStudio(post)}
              onPostDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
            />
          )}
          </div>
        </main>
      </div>

      {/* Persistent Global Audio Mini-Player */}
      {!inFullDaw && (
        <MiniPlayerBar
          onOpenProfile={handleOpenProfile}
          onOpenProject={(projectId) => void handleOpenProjectById(projectId)}
        />
      )}

      {/* Mobile Fixed Bottom Navigation */}
      {!inFullDaw && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#0E0E12]/95 backdrop-blur-md border-t border-[#22222B] grid grid-cols-5 items-center"
        >
          <MobileTab
            active={route === 'home'}
            label="Home"
            icon={<Home className="w-5 h-5" />}
            onClick={() => setRoute('home')}
          />
          <MobileTab
            active={route === 'community'}
            label="Feed"
            icon={<Users className="w-5 h-5" />}
            onClick={() => setRoute('community')}
          />
          <MobileTab
            active={false}
            label="Create"
            icon={<PlusSquare className="w-5 h-5 text-[#FF5722]" />}
            onClick={() => setShowCreateModal(true)}
          />
          <MobileTab
            active={route === 'projects' || route === 'project_detail'}
            label="Library"
            icon={<FolderOpen className="w-5 h-5" />}
            onClick={() => setRoute('projects')}
          />
          <MobileTab
            active={route === 'studio'}
            label="Studio"
            icon={<SlidersHorizontal className="w-5 h-5" />}
            onClick={() => {
              const target = activeProject || myProjects[0];
              if (target) launchStudio(target);
              else setRoute('projects');
            }}
          />
        </nav>
      )}

      {showTierModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FF8C3B]" />
                <h2 className="font-display text-lg font-semibold text-white">KAIZE Studio Tier</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTierModal(false)}
                aria-label="Close"
                className="text-[#8E8E99] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Your KAIZE creator workspace includes unlimited multitrack sessions, scale-locked AutoPitch, 17+ calibrated vocal presets, 24-bit WAV &amp; 320 kbps MP3 export, live tuner &amp; chord tools, and cloud collaboration.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTierModal(false)}
                className="min-h-[38px] px-4 rounded-lg text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTierModal(false);
                  const target = activeProject || myProjects[0];
                  if (target) launchStudio(target);
                  else setRoute('projects');
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[#FF5722] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer"
              >
                Launch Studio
              </button>
            </div>
          </div>
        </div>
      )}

      {studioTransition && (
        <LoadingScreen
          mode="studio"
          title={studioTransition.title}
          subtitle={studioTransition.subtitle}
        />
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl relative">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              aria-label="Close modal"
              className="sr-only"
            >
              <X className="w-4 h-4" />
            </button>
            <PostComposer
              myProjects={myProjects}
              isModal
              initialOpen
              onClose={() => setShowCreateModal(false)}
              onPostCreated={() => {
                setShowCreateModal(false);
                void loadAllData();
                setRoute('home');
              }}
              onStartNewProject={() => {
                setShowCreateModal(false);
                void handleStartNewProject();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

const MobileTab: React.FC<{
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}> = ({ active, label, icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
      active ? 'text-[#FF5722]' : 'text-[#8E8E99]'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AudioPlayerProvider>
            <KaizeShell />
          </AudioPlayerProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
