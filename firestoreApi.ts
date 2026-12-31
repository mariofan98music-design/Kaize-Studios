import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppNotification,
  AudioEffect,
  AudioPreset,
  Invitation,
  NotificationType,
  Post,
  PostComment,
  PostType,
  ProjectCollaborator,
  ProjectComment,
  SoundSample,
  StudioProject,
  Track,
  UserProfile,
} from '../types/kaize';
import { db, handleFirestoreError, OperationType } from './firebase';
import { LIMITS, makeSafeId, sanitizeText } from './validation';

// ------------------------------------------------------------------
// Notifications helper
// ------------------------------------------------------------------
async function pushNotification(
  actor: UserProfile,
  recipientId: string,
  type: NotificationType,
  targetId: string,
  targetTitle: string,
  message: string
): Promise<void> {
  if (!recipientId || recipientId === actor.uid) return;
  const notifId = makeSafeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      recipientId,
      actorId: actor.uid,
      actorUsername: actor.username.slice(0, 30),
      actorDisplayName: actor.displayName.slice(0, 60),
      actorPhotoURL: actor.photoURL.startsWith('https://') ? actor.photoURL.slice(0, 1000) : '',
      type,
      targetId: targetId.slice(0, 128),
      targetTitle: sanitizeText(targetTitle, 120),
      message: sanitizeText(message, 300),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Notification create skipped:', err);
  }
}

// ------------------------------------------------------------------
// Profiles & Follows
// ------------------------------------------------------------------
export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function fetchUserByUsername(username: string): Promise<UserProfile | null> {
  const lower = username.trim().replace(/^@/, '').toLowerCase();
  if (!lower) return null;
  try {
    const handleSnap = await getDoc(doc(db, 'usernames', lower));
    if (!handleSnap.exists()) return null;
    const uid = handleSnap.data().uid as string;
    return await fetchUserProfile(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${lower}`);
  }
}

export async function fetchAllUsers(maxCount = 50): Promise<UserProfile[]> {
  try {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(maxCount)));
    const q = query(collection(db, 'users'), limit(safeLimit));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function fetchMyFollowingIds(uid: string): Promise<Set<string>> {
  try {
    const q = query(
      collection(db, 'follows'),
      where('followerId', '==', uid),
      limit(200)
    );
    const snap = await getDocs(q);
    return new Set(snap.docs.map((d) => String(d.data().followingId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follows');
  }
}

export async function toggleFollowUser(
  actor: UserProfile,
  targetUserId: string,
  currentlyFollowing: boolean
): Promise<boolean> {
  if (actor.uid === targetUserId) return false;
  const followId = `${actor.uid}_${targetUserId}`;
  try {
    const batch = writeBatch(db);
    if (currentlyFollowing) {
      batch.delete(doc(db, 'follows', followId));
      batch.update(doc(db, 'users', targetUserId), {
        followersCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', actor.uid), {
        followingCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(doc(db, 'follows', followId), {
        followerId: actor.uid,
        followingId: targetUserId,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', targetUserId), {
        followersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', actor.uid), {
        followingCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await pushNotification(
        actor,
        targetUserId,
        'follow',
        actor.uid,
        actor.displayName,
        `${actor.displayName} (@${actor.username}) started following you.`
      );
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
  }
}

// ------------------------------------------------------------------
// Posts, Likes, Reposts, Comments
// ------------------------------------------------------------------
export async function fetchPublicPosts(maxCount = 50): Promise<Post[]> {
  try {
    const q = query(
      collection(db, 'posts'),
      where('isPublic', '==', true),
      orderBy('createdAt', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }));
  } catch (err) {
    // Fallback without orderBy if composite index is still building
    try {
      const qFallback = query(
        collection(db, 'posts'),
        where('isPublic', '==', true),
        limit(maxCount)
      );
      const snap = await getDocs(qFallback);
      const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }));
      return list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, 'posts');
    }
  }
}

export async function fetchUserPosts(uid: string, maxCount = 50): Promise<Post[]> {
  try {
    const q = query(
      collection(db, 'posts'),
      where('authorId', '==', uid),
      where('isPublic', '==', true),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'posts');
  }
}

export async function createPost(
  author: UserProfile,
  payload: {
    type: PostType;
    title: string;
    description: string;
    genre: string;
    bpm?: number;
    keySignature?: string;
    mediaUrl?: string;
    mediaType?: string;
    mediaFileName?: string;
    durationSec?: number;
    waveformPeaks?: number[];
    projectId?: string;
  }
): Promise<string> {
  const postId = makeSafeId('post');
  const peaks = (payload.waveformPeaks || []).slice(0, LIMITS.waveformMax).map((n) => Number(n.toFixed(3)));
  const mediaUrl = payload.mediaUrl && payload.mediaUrl.startsWith('https://')
    ? payload.mediaUrl.slice(0, LIMITS.urlMax)
    : '';

  try {
    const batch = writeBatch(db);
    const docData: Record<string, any> = {
      authorId: author.uid,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      authorPhotoURL: author.photoURL.startsWith('https://') ? author.photoURL.slice(0, 1000) : '',
      authorType: author.accountType,
      type: payload.type,
      title: sanitizeText(payload.title, LIMITS.postTitleMax),
      description: sanitizeText(payload.description, LIMITS.postDescMax),
      genre: sanitizeText(payload.genre, LIMITS.genreMax),
      mediaUrl,
      mediaType: (payload.mediaType || '').slice(0, 80),
      mediaFileName: (payload.mediaFileName || '').slice(0, 200),
      durationSec: Math.max(0, Math.min(7200, Number(payload.durationSec || 0))),
      waveformPeaks: peaks,
      projectId: (payload.projectId || '').slice(0, 128),
      likesCount: 0,
      commentsCount: 0,
      repostsCount: 0,
      playsCount: 0,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (payload.bpm && payload.bpm > 0 && payload.bpm <= 300) {
      docData.bpm = Math.round(payload.bpm);
    }
    if (payload.keySignature) {
      docData.keySignature = sanitizeText(payload.keySignature, 20);
    }

    batch.set(doc(db, 'posts', postId), docData);
    batch.update(doc(db, 'users', author.uid), {
      postsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
  }
}

export async function deletePost(authorUid: string, postId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'posts', postId));
    batch.update(doc(db, 'users', authorUid), {
      postsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
  }
}

export async function checkPostReaction(postId: string, uid: string): Promise<{ liked: boolean; reposted: boolean }> {
  try {
    const [likeSnap, repostSnap] = await Promise.all([
      getDoc(doc(db, 'posts', postId, 'likes', uid)),
      getDoc(doc(db, 'posts', postId, 'reposts', uid)),
    ]);
    return { liked: likeSnap.exists(), reposted: repostSnap.exists() };
  } catch {
    return { liked: false, reposted: false };
  }
}

export async function toggleLikePost(
  actor: UserProfile,
  post: Post,
  currentlyLiked: boolean
): Promise<boolean> {
  const ref = doc(db, 'posts', post.id, 'likes', actor.uid);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(ref);
      batch.update(doc(db, 'posts', post.id), {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(ref, {
        userId: actor.uid,
        postId: post.id,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'posts', post.id), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await pushNotification(
        actor,
        post.authorId,
        'like',
        post.id,
        post.title,
        `${actor.displayName} liked "${post.title}".`
      );
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/likes/${actor.uid}`);
  }
}

export async function toggleRepost(
  actor: UserProfile,
  post: Post,
  currentlyReposted: boolean
): Promise<boolean> {
  const ref = doc(db, 'posts', post.id, 'reposts', actor.uid);
  try {
    const batch = writeBatch(db);
    if (currentlyReposted) {
      batch.delete(ref);
      batch.update(doc(db, 'posts', post.id), {
        repostsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(ref, {
        userId: actor.uid,
        postId: post.id,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'posts', post.id), {
        repostsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await pushNotification(
        actor,
        post.authorId,
        'repost',
        post.id,
        post.title,
        `${actor.displayName} reposted "${post.title}".`
      );
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${post.id}/reposts/${actor.uid}`);
  }
}

export async function recordPostPlay(postId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'posts', postId), {
      playsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not increment play count:', err);
  }
}

export async function fetchPostComments(postId: string): Promise<PostComment[]> {
  try {
    const q = query(
      collection(db, 'posts', postId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PostComment, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `posts/${postId}/comments`);
  }
}

export async function addPostComment(actor: UserProfile, post: Post, text: string): Promise<string> {
  const commentId = makeSafeId('cmt');
  const cleaned = sanitizeText(text, LIMITS.commentMax);
  if (!cleaned) throw new Error('Comment cannot be empty.');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'posts', post.id, 'comments', commentId), {
      authorId: actor.uid,
      authorUsername: actor.username,
      authorDisplayName: actor.displayName,
      authorPhotoURL: actor.photoURL.startsWith('https://') ? actor.photoURL.slice(0, 1000) : '',
      text: cleaned,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'posts', post.id), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await pushNotification(
      actor,
      post.authorId,
      'comment',
      post.id,
      post.title,
      `${actor.displayName} commented on "${post.title}": ${cleaned.slice(0, 80)}`
    );
    return commentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments/${commentId}`);
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'posts', postId, 'comments', commentId));
    batch.update(doc(db, 'posts', postId), {
      commentsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
  }
}

// ------------------------------------------------------------------
// Projects & Collaboration
// ------------------------------------------------------------------
function stripUndefinedTracks(tracks: Track[]): any[] {
  return tracks.slice(0, LIMITS.tracksMax).map((t) => ({
    id: t.id,
    name: t.name.slice(0, 60),
    color: t.color,
    type: t.type,
    volume: Number(t.volume.toFixed(3)),
    pan: Number(t.pan.toFixed(3)),
    muted: Boolean(t.muted),
    solo: Boolean(t.solo),
    armed: Boolean(t.armed),
    monitor: Boolean(t.monitor),
    inputGain: Number(t.inputGain.toFixed(3)),
    routing: t.routing,
    effects: t.effects.slice(0, LIMITS.effectsMax),
    clips: t.clips.slice(0, 64).map((c) => ({
      id: c.id,
      name: c.name.slice(0, 80),
      startTime: Number(c.startTime.toFixed(3)),
      duration: Number(c.duration.toFixed(3)),
      offset: Number(c.offset.toFixed(3)),
      sourceDuration: Number(c.sourceDuration.toFixed(3)),
      volume: Number(c.volume.toFixed(3)),
      fadeIn: Number(c.fadeIn.toFixed(3)),
      fadeOut: Number(c.fadeOut.toFixed(3)),
      audioUrl: c.audioUrl && c.audioUrl.startsWith('https://') ? c.audioUrl : '',
      localKey: c.localKey,
      peaks: c.peaks.slice(0, 96).map((p) => Number(p.toFixed(2))),
    })),
  }));
}

export async function createStudioProject(
  owner: UserProfile,
  opts?: Partial<
    Pick<
      StudioProject,
      'title' | 'description' | 'bpm' | 'timeSignature' | 'musicalKey' | 'isPublic' | 'genre' | 'coverUrl' | 'durationSec'
    >
  > & {
    tracks?: Track[];
  }
): Promise<StudioProject> {
  const projectId = makeSafeId('prj');
  const title = sanitizeText(opts?.title || 'Untitled Session', LIMITS.projectTitleMax);
  const defaultTracks: Track[] =
    opts?.tracks || [
      {
        id: makeSafeId('trk'),
        name: 'Drums',
        color: '#38BDF8',
        type: 'beat',
        volume: 0.9,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'drum_bus',
        effects: [],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: '808',
        color: '#A855F7',
        type: 'audio',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'drum_bus',
        effects: [],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Keys',
        color: '#F59E0B',
        type: 'instrument',
        volume: 0.78,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'master',
        effects: [],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Lead Vocal',
        color: '#EF4444',
        type: 'vocal',
        volume: 1.0,
        pan: 0,
        muted: false,
        solo: false,
        armed: true,
        monitor: false,
        inputGain: 1,
        routing: 'vocal_bus',
        effects: [],
        clips: [],
      },
    ];

  const coverUrl =
    opts?.coverUrl && opts.coverUrl.startsWith('https://') ? opts.coverUrl.slice(0, LIMITS.urlMax) : '';
  const genre = sanitizeText(opts?.genre || 'Other', LIMITS.genreMax) || 'Other';
  const durationSec = Math.max(0, Math.min(7200, Number(opts?.durationSec || 0)));

  const payload = {
    ownerId: owner.uid,
    ownerUsername: owner.username,
    title,
    description: sanitizeText(opts?.description || '', LIMITS.projectDescMax),
    bpm: Math.min(260, Math.max(40, Math.round(opts?.bpm || 120))),
    timeSignature: (opts?.timeSignature || '4/4').slice(0, 10),
    musicalKey: (opts?.musicalKey || 'C min').slice(0, 20),
    isPublic: Boolean(opts?.isPublic ?? false),
    collaboratorIds: [owner.uid],
    masterVolume: 0.9,
    masterEffects: [] as AudioEffect[],
    tracks: stripUndefinedTracks(defaultTracks),
    genre,
    coverUrl,
    durationSec,
    version: 1,
    lastEditedBy: owner.uid,
    lastEditedByName: owner.displayName.slice(0, 60),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'projects', projectId), payload);
    batch.set(doc(db, 'projects', projectId, 'collaborators', owner.uid), {
      userId: owner.uid,
      username: owner.username,
      displayName: owner.displayName,
      photoURL: owner.photoURL.startsWith('https://') ? owner.photoURL.slice(0, 1000) : '',
      role: 'owner',
      addedBy: owner.uid,
      addedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', owner.uid), {
      projectsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { id: projectId, ...payload } as StudioProject;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}`);
  }
}

export async function saveStudioProject(
  editor: UserProfile,
  project: StudioProject,
  expectedVersion: number,
  isOwnerEditingMeta = false
): Promise<{ version: number; conflict?: StudioProject }> {
  const projRef = doc(db, 'projects', project.id);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(projRef);
      if (!snap.exists()) throw new Error('Project no longer exists.');
      const current = snap.data() as Omit<StudioProject, 'id'>;
      if (current.version !== expectedVersion) {
        return {
          version: current.version,
          conflict: { id: project.id, ...current },
        };
      }
      const nextVersion = current.version + 1;
      const computedDuration = Math.max(
        0,
        Math.min(
          7200,
          Number(
            project.durationSec ??
              project.tracks.reduce(
                (mx, t) => Math.max(mx, ...t.clips.map((c) => c.startTime + c.duration), 0),
                0
              )
          )
        )
      );
      const updates: Record<string, any> = {
        bpm: Math.min(260, Math.max(40, Math.round(project.bpm))),
        timeSignature: project.timeSignature.slice(0, 10),
        musicalKey: project.musicalKey.slice(0, 20),
        masterVolume: Math.max(0, Math.min(2, project.masterVolume)),
        masterEffects: project.masterEffects.slice(0, LIMITS.effectsMax),
        tracks: stripUndefinedTracks(project.tracks),
        durationSec: Number(computedDuration.toFixed(2)),
        version: nextVersion,
        lastEditedBy: editor.uid,
        lastEditedByName: editor.displayName.slice(0, 60),
        updatedAt: serverTimestamp(),
      };
      if (isOwnerEditingMeta && current.ownerId === editor.uid) {
        updates.title = sanitizeText(project.title, LIMITS.projectTitleMax);
        updates.description = sanitizeText(project.description, LIMITS.projectDescMax);
        updates.isPublic = Boolean(project.isPublic);
        if (project.genre !== undefined) {
          updates.genre = sanitizeText(project.genre || 'Other', LIMITS.genreMax) || 'Other';
        }
        if (project.coverUrl !== undefined) {
          updates.coverUrl =
            project.coverUrl && project.coverUrl.startsWith('https://')
              ? project.coverUrl.slice(0, LIMITS.urlMax)
              : '';
        }
      }
      tx.update(projRef, updates);
      return { version: nextVersion };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${project.id}`);
  }
}

export async function fetchMyProjects(uid: string): Promise<StudioProject[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('collaboratorIds', 'array-contains', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StudioProject, 'id'>) }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'projects');
  }
}

export async function fetchPublicProjects(maxCount = 40): Promise<StudioProject[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('isPublic', '==', true),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StudioProject, 'id'>) }))
      .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'projects');
  }
}

export async function fetchProjectById(projectId: string): Promise<StudioProject | null> {
  try {
    const snap = await getDoc(doc(db, 'projects', projectId));
    return snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<StudioProject, 'id'>) }) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `projects/${projectId}`);
  }
}

export async function deleteStudioProject(ownerUid: string, projectId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'projects', projectId));
    batch.update(doc(db, 'users', ownerUid), {
      projectsCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
  }
}

export async function fetchProjectCollaborators(projectId: string): Promise<ProjectCollaborator[]> {
  try {
    const snap = await getDocs(collection(db, 'projects', projectId, 'collaborators'));
    return snap.docs.map((d) => d.data() as ProjectCollaborator);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `projects/${projectId}/collaborators`);
  }
}

export async function updateCollaboratorRole(
  projectId: string,
  collab: ProjectCollaborator,
  role: 'editor' | 'viewer'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'projects', projectId, 'collaborators', collab.userId), {
      role,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/collaborators/${collab.userId}`);
  }
}

export async function sendCollaborationInvite(
  inviter: UserProfile,
  project: StudioProject,
  target: { usernameOrEmail: string; role: 'editor' | 'viewer' }
): Promise<Invitation> {
  const input = target.usernameOrEmail.trim();
  const isEmail = input.includes('@') && !input.startsWith('@');
  let inviteeId = '';
  let inviteeUsername = '';
  let inviteeEmail = '';

  if (isEmail) {
    inviteeEmail = input.toLowerCase();
  } else {
    const user = await fetchUserByUsername(input);
    if (!user) throw new Error(`No KAIZE user found with username "${input}".`);
    if (user.uid === inviter.uid) throw new Error('You are already the owner of this project.');
    inviteeId = user.uid;
    inviteeUsername = user.username;
  }

  const inviteId = inviteeId ? `${project.id}_${inviteeId}` : makeSafeId('inv');
  const inviteCode = makeSafeId('code').slice(0, 16);

  const invData = {
    projectId: project.id,
    projectTitle: sanitizeText(project.title, 100),
    inviterId: inviter.uid,
    inviterUsername: inviter.username,
    inviteeId,
    inviteeUsername,
    inviteeEmail,
    role: target.role,
    status: 'pending' as const,
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'invitations', inviteId), invData);
    if (inviteeId) {
      await pushNotification(
        inviter,
        inviteeId,
        'collab_invite',
        project.id,
        project.title,
        `${inviter.displayName} invited you to collaborate on "${project.title}" as ${target.role}.`
      );
    }
    return { id: inviteId, ...invData };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invitations/${inviteId}`);
  }
}

export async function fetchMyInvitations(uid: string, email: string | null): Promise<Invitation[]> {
  const results = new Map<string, Invitation>();
  try {
    const q1 = query(
      collection(db, 'invitations'),
      where('inviteeId', '==', uid),
      limit(50)
    );
    const snap1 = await getDocs(q1);
    snap1.docs.forEach((d) => results.set(d.id, { id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }));

    if (email) {
      const q2 = query(
        collection(db, 'invitations'),
        where('inviteeEmail', '==', email.toLowerCase()),
        limit(50)
      );
      const snap2 = await getDocs(q2);
      snap2.docs.forEach((d) => results.set(d.id, { id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }));
    }
    return Array.from(results.values()).sort(
      (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'invitations');
  }
}

export async function respondToInvitation(
  user: UserProfile,
  invite: Invitation,
  accept: boolean
): Promise<void> {
  try {
    if (!accept) {
      await updateDoc(doc(db, 'invitations', invite.id), {
        status: 'declined',
        inviteeId: user.uid,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', invite.id), {
      status: 'accepted',
      inviteeId: user.uid,
      updatedAt: serverTimestamp(),
    });

    const projRef = doc(db, 'projects', invite.projectId);
    const projSnap = await getDoc(projRef);
    if (projSnap.exists()) {
      const currentCollabs: string[] = Array.isArray(projSnap.data().collaboratorIds)
        ? projSnap.data().collaboratorIds
        : [];
      if (!currentCollabs.includes(user.uid)) {
        batch.update(projRef, {
          collaboratorIds: [...currentCollabs, user.uid],
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.set(doc(db, 'projects', invite.projectId, 'collaborators', user.uid), {
      userId: user.uid,
      username: user.username,
      displayName: user.displayName,
      photoURL: user.photoURL.startsWith('https://') ? user.photoURL.slice(0, 1000) : '',
      role: invite.role,
      addedBy: invite.inviterId,
      addedAt: serverTimestamp(),
    });

    await batch.commit();
    await pushNotification(
      user,
      invite.inviterId,
      'collab_accepted',
      invite.projectId,
      invite.projectTitle,
      `${user.displayName} accepted your invite to "${invite.projectTitle}".`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invitations/${invite.id}`);
  }
}

export async function fetchProjectComments(projectId: string): Promise<ProjectComment[]> {
  try {
    const q = query(
      collection(db, 'projects', projectId, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectComment, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `projects/${projectId}/comments`);
  }
}

export async function addProjectComment(
  author: UserProfile,
  projectId: string,
  timeSec: number,
  text: string
): Promise<string> {
  const commentId = makeSafeId('pcmt');
  try {
    await setDoc(doc(db, 'projects', projectId, 'comments', commentId), {
      authorId: author.uid,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      timeSec: Math.max(0, Number(timeSec.toFixed(2))),
      text: sanitizeText(text, LIMITS.commentMax),
      createdAt: serverTimestamp(),
    });
    return commentId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/comments/${commentId}`);
  }
}

export async function deleteProjectComment(projectId: string, commentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/comments/${commentId}`);
  }
}

// ------------------------------------------------------------------
// Notifications
// ------------------------------------------------------------------
export async function fetchNotifications(uid: string): Promise<AppNotification[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(items: AppNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 40).forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// ------------------------------------------------------------------
// Audio Presets
// ------------------------------------------------------------------
export async function fetchUserPresets(uid: string): Promise<AudioPreset[]> {
  try {
    const q = query(collection(db, 'presets'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AudioPreset, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'presets');
  }
}

export async function fetchPublicPresets(): Promise<AudioPreset[]> {
  try {
    const q = query(collection(db, 'presets'), where('isPublic', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AudioPreset, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'presets');
  }
}

export async function saveAudioPreset(
  owner: UserProfile,
  preset: Omit<AudioPreset, 'id' | 'ownerId' | 'ownerUsername'>
): Promise<AudioPreset> {
  const id = makeSafeId('prs');
  const data = {
    ownerId: owner.uid,
    ownerUsername: owner.username,
    name: sanitizeText(preset.name, LIMITS.presetNameMax),
    category: preset.category,
    description: sanitizeText(preset.description, LIMITS.presetDescMax),
    effects: preset.effects.slice(0, LIMITS.effectsMax),
    isPublic: Boolean(preset.isPublic),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'presets', id), data);
    return { id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `presets/${id}`);
  }
}

export async function renameAudioPreset(id: string, name: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'presets', id), {
      name: sanitizeText(name, LIMITS.presetNameMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `presets/${id}`);
  }
}

export async function deleteAudioPreset(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'presets', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `presets/${id}`);
  }
}

// ------------------------------------------------------------------
// User Samples Metadata
// ------------------------------------------------------------------
export async function fetchUserSamples(uid: string): Promise<SoundSample[]> {
  try {
    const q = query(collection(db, 'samples'), where('ownerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SoundSample, 'id'>),
      isUserSample: true,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'samples');
  }
}

export async function createUserSampleMeta(
  ownerId: string,
  sample: Omit<SoundSample, 'id' | 'ownerId' | 'isUserSample'>
): Promise<SoundSample> {
  const id = makeSafeId('smp');
  const data = {
    ownerId,
    name: sanitizeText(sample.name, LIMITS.sampleNameMax),
    category: sample.category,
    packName: sanitizeText(sample.packName || 'My Imports', 80),
    bpm: Math.max(0, Math.min(300, Math.round(sample.bpm || 0))),
    keySignature: sanitizeText(sample.keySignature || '—', 20),
    durationSec: Math.max(0, Math.min(600, Number(sample.durationSec || 0))),
    audioUrl: sample.audioUrl && sample.audioUrl.startsWith('https://') ? sample.audioUrl : '',
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'samples', id), data);
    return { id, ...data, isUserSample: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `samples/${id}`);
  }
}

export async function deleteUserSampleMeta(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'samples', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `samples/${id}`);
  }
}
