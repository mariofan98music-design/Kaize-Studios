import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Edit3,
  FolderPlus,
  Layers,
  LogOut,
  Send,
  Share2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { PlayableTrack } from '../context/AudioPlayerContext';
import { useAuth } from '../context/AuthContext';
import { useSavedPosts } from '../lib/bookmarks';
import {
  fetchUserPosts,
  fetchUserProfile,
  sendCollaborationInvite,
} from '../lib/firestoreApi';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import { friendlyFirebaseError } from '../lib/validation';
import { AccountType, Post, StudioProject, UserProfile } from '../types/kaize';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { useToast } from './Toast';

interface ProfileViewProps {
  targetUid: string;
  publicProjects: StudioProject[];
  myProjects: StudioProject[];
  allPosts?: Post[];
  followingIds: Set<string>;
  onToggleFollow: (targetUid: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenProject: (projectId: string) => void;
  onUseBeatInStudio?: (post: Post) => void;
  onPostDeleted: (postId: string) => void;
}

type ProfileTab = 'songs' | 'beats' | 'videos' | 'projects' | 'activity' | 'saved';

export const ProfileView: React.FC<ProfileViewProps> = ({
  targetUid,
  publicProjects,
  myProjects,
  allPosts = [],
  followingIds,
  onToggleFollow,
  onOpenProfile,
  onOpenProject,
  onUseBeatInStudio,
  onPostDeleted,
}) => {
  const { profile: me, firebaseUser, updateUserProfile, logout } = useAuth();
  const { notify } = useToast();
  const { savedIds } = useSavedPosts();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ProfileTab>('songs');
  const [editing, setEditing] = useState(false);

  // Edit state
  const [editUsername, setEditUsername] = useState('');
  const [editDisplay, setEditDisplay] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editType, setEditType] = useState<AccountType>('artist');
  const [editPhoto, setEditPhoto] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Invite to project modal state (when viewing someone else's profile)
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteProjectId, setInviteProjectId] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [sendingInvite, setSendingInvite] = useState(false);

  const isSelf = me?.uid === targetUid;

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    Promise.all([fetchUserProfile(targetUid), fetchUserPosts(targetUid)])
      .then(([u, p]) => {
        if (!mounted) return;
        setUser(u);
        setPosts(p);
      })
      .catch((err) => notify(friendlyFirebaseError(err), 'error'))
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [targetUid, notify]);

  const ownedProjects = useMemo(
    () => myProjects.filter((p) => p.ownerId === me?.uid),
    [myProjects, me?.uid]
  );

  useEffect(() => {
    if (ownedProjects.length > 0 && !inviteProjectId) {
      setInviteProjectId(ownedProjects[0].id);
    }
  }, [ownedProjects, inviteProjectId]);

  const savedPosts = useMemo(
    () => (isSelf ? allPosts.filter((p) => savedIds.has(p.id)) : []),
    [allPosts, isSelf, savedIds]
  );

  const openEdit = () => {
    if (!user) return;
    setEditUsername(user.username);
    setEditDisplay(user.displayName);
    setEditBio(user.bio);
    setEditType(user.accountType);
    setEditPhoto(user.photoURL);
    setEditing(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    const err = validateMediaFile(file, 'image');
    if (err) {
      notify(err, 'error');
      return;
    }
    setUploading(true);
    try {
      const url = await uploadFileToStorage(`users/${firebaseUser.uid}/avatars`, file, file.name);
      setEditPhoto(url);
      notify('Photo uploaded. Save profile to apply.', 'info');
    } catch (uploadErr) {
      notify(friendlyFirebaseError(uploadErr), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateUserProfile({
        username: editUsername,
        displayName: editDisplay,
        bio: editBio,
        accountType: editType,
        photoURL: editPhoto,
      });
      const updated = await fetchUserProfile(targetUid);
      if (updated) setUser(updated);
      setEditing(false);
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleShareProfile = async () => {
    if (!user) return;
    const url = `${window.location.origin}/?u=${encodeURIComponent(user.username)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`Profile link copied (@${user.username}).`, 'success');
    } catch {
      notify('Could not copy link automatically.', 'info');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || !user || !inviteProjectId || sendingInvite) return;
    const targetProj = ownedProjects.find((p) => p.id === inviteProjectId);
    if (!targetProj) return;
    setSendingInvite(true);
    try {
      await sendCollaborationInvite(me, targetProj, {
        usernameOrEmail: user.username,
        role: inviteRole,
      });
      notify(`Invited @${user.username} to "${targetProj.title}".`, 'success');
      setShowInviteModal(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-44 rounded-xl bg-[#121216] border border-[#24242D] animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-center space-y-2">
        <h1 className="font-display text-xl font-semibold">Profile not found</h1>
        <p className="text-sm text-[#8E8E99]">This user may have deleted their account.</p>
      </div>
    );
  }

  const projectsList = isSelf
    ? myProjects
    : publicProjects.filter((p) => p.ownerId === user.uid);

  const visiblePosts =
    tab === 'saved'
      ? savedPosts
      : posts.filter((p) => {
          if (tab === 'songs') return p.type === 'song';
          if (tab === 'beats') return p.type === 'beat';
          if (tab === 'videos') return p.type === 'video';
          if (tab === 'activity') return p.type === 'update' || p.type === 'project';
          return false;
        });

  const audioQueue: PlayableTrack[] = visiblePosts
    .filter((p) => (p.type === 'song' || p.type === 'beat') && Boolean(p.mediaUrl))
    .map((p) => ({
      id: p.id,
      title: p.title,
      subtitle: `${p.authorDisplayName} · @${p.authorUsername}`,
      src: p.mediaUrl,
      authorId: p.authorId,
      projectId: p.projectId || undefined,
      durationSec: p.durationSec,
    }));

  const following = followingIds.has(user.uid);

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'songs', label: 'Songs' },
    { id: 'beats', label: 'Beats' },
    { id: 'videos', label: 'Videos' },
    { id: 'projects', label: 'Projects' },
    { id: 'activity', label: 'Updates' },
    ...(isSelf ? [{ id: 'saved' as ProfileTab, label: `Saved (${savedPosts.length})` }] : []),
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="bg-[#121216] border border-[#24242D] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar src={user.photoURL} name={user.displayName} size="xl" />
            <div className="min-w-0 space-y-1">
              <h1 className="font-display text-2xl font-bold truncate">{user.displayName}</h1>
              <div className="text-xs text-[#8E8E99]">
                @{user.username} · <span className="capitalize text-orange-400">{user.accountType}</span>
              </div>
              {user.bio && <p className="text-sm text-[#C4C4CC] max-w-xl leading-relaxed pt-1">{user.bio}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShareProfile}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#1C1C24] hover:bg-[#252530] border border-[#2F2F3B] text-xs font-medium cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
            {isSelf ? (
              <>
                <button
                  type="button"
                  onClick={openEdit}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit profile
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-[#1C1C24] hover:bg-red-500/15 border border-[#2F2F3B] text-xs text-[#A1A1AA] hover:text-red-300 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Log out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowInviteModal(true)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#1C1C24] hover:bg-[#252530] border border-[#2F2F3B] text-xs font-semibold text-[#FF8C3B] cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Invite to Project
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFollow(user.uid)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg text-xs font-semibold cursor-pointer ${
                    following
                      ? 'bg-[#1C1C24] border border-[#2F2F3B] text-[#C4C4CC]'
                      : 'bg-orange-500 hover:bg-orange-600 text-white'
                  }`}
                >
                  {following ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                  {following ? 'Following' : 'Follow'}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 border-t border-[#1F1F27] text-xs font-mono tabular-nums">
          <div>
            <span className="text-base font-semibold text-white mr-1.5">{user.followersCount}</span>
            <span className="text-[#8E8E99] font-sans">Followers</span>
          </div>
          <div>
            <span className="text-base font-semibold text-white mr-1.5">{user.followingCount}</span>
            <span className="text-[#8E8E99] font-sans">Following</span>
          </div>
          <div>
            <span className="text-base font-semibold text-white mr-1.5">{user.postsCount}</span>
            <span className="text-[#8E8E99] font-sans">Uploads</span>
          </div>
          <div>
            <span className="text-base font-semibold text-white mr-1.5">{user.projectsCount}</span>
            <span className="text-[#8E8E99] font-sans">Projects</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#22222A]">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[40px] px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
              tab === item.id
                ? 'border-orange-500 text-white'
                : 'border-transparent text-[#8E8E99] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div key={tab} className="daw-tab-in">
      {tab === 'projects' ? (
        projectsList.length === 0 ? (
          <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center text-sm text-[#8E8E99]">
            No projects published yet.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            {projectsList.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => onOpenProject(pr.id)}
                className="bg-[#121216] hover:bg-[#17171D] border border-[#24242D] rounded-xl p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{pr.title}</div>
                  <div className="text-xs font-mono tabular-nums text-[#8E8E99] mt-0.5">
                    {pr.bpm} BPM · {pr.tracks.length} tracks · {pr.isPublic ? 'Public' : 'Private'}
                  </div>
                </div>
                <Layers className="w-4 h-4 text-orange-400 shrink-0" />
              </button>
            ))}
          </div>
        )
      ) : visiblePosts.length === 0 ? (
        <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-2 text-sm text-[#8E8E99]">
          {tab === 'saved' ? (
            <>
              <Bookmark className="w-5 h-5 text-orange-400 mx-auto" />
              <div>No bookmarked tracks or beats yet.</div>
            </>
          ) : (
            <div>No {tab} uploaded yet.</div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visiblePosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              queue={audioQueue}
              isFollowing={followingIds.has(post.authorId)}
              onToggleFollow={onToggleFollow}
              onOpenProfile={onOpenProfile}
              onOpenProject={onOpenProject}
              onUseBeatInStudio={onUseBeatInStudio}
              onDeleted={(id) => {
                setPosts((prev) => prev.filter((p) => p.id !== id));
                onPostDeleted(id);
              }}
            />
          ))}
        </div>
      )}
      </div>

      {/* Invite to Project Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSendInvite(e)}
            className="w-full max-w-md bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">
                Invite @{user.username} to collaborate
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="text-[#8E8E99] hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {ownedProjects.length === 0 ? (
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Create a studio project in Library first, then invite @{user.username} directly from here.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Select Session</label>
                  <select
                    value={inviteProjectId}
                    onChange={(e) => setInviteProjectId(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-[#18181F] border border-[#2C2C38] focus:border-orange-500 rounded-lg text-sm text-white outline-none cursor-pointer"
                  >
                    {ownedProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.bpm} BPM)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1">Collaborator Role</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['editor', 'viewer'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setInviteRole(r)}
                        className={`min-h-[40px] rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                          inviteRole === r
                            ? 'bg-orange-500/15 border-orange-500 text-white'
                            : 'bg-[#18181F] border-[#2C2C38] text-[#A1A1AA]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="min-h-[40px] px-4 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              {ownedProjects.length > 0 && (
                <button
                  type="submit"
                  disabled={sendingInvite}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingInvite ? 'Sending...' : 'Send Invite'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Edit Profile</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-[#8E8E99] hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <Avatar src={editPhoto} name={editDisplay || editUsername} size="lg" />
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1D1D25] hover:bg-[#262632] border border-[#30303D] text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-orange-400" />
                {uploading ? 'Uploading...' : 'Change photo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleAvatarUpload}
                  className="hidden"
                  disabled={uploading}
                />
              </label>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Username</label>
                <input
                  required
                  maxLength={30}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                  className="w-full min-h-[42px] px-3 bg-[#18181F] border border-[#2C2C38] focus:border-orange-500 rounded-lg text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Display name</label>
                <input
                  required
                  maxLength={60}
                  value={editDisplay}
                  onChange={(e) => setEditDisplay(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-[#18181F] border border-[#2C2C38] focus:border-orange-500 rounded-lg text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Account type</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['artist', 'producer'] as AccountType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setEditType(t)}
                      className={`min-h-[40px] rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                        editType === t
                          ? 'bg-orange-500/15 border-orange-500 text-white'
                          : 'bg-[#18181F] border-[#2C2C38] text-[#A1A1AA]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Bio</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-3 py-2 bg-[#18181F] border border-[#2C2C38] focus:border-orange-500 rounded-lg text-sm outline-none resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[40px] px-4 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="min-h-[40px] px-5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
