import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc3,
  Download,
  Edit2,
  ExternalLink,
  GitFork,
  Globe,
  Link2,
  Lock,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Play,
  Radio,
  Send,
  Share2,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { audioBufferToMp3Blob, audioBufferToWavBlob } from '../lib/audioCache';
import { buildEffectChain } from '../lib/audioEffects';
import { bounceTrackToBuffer } from '../lib/audioProcessing';
import { ensureAutoTuneWorklet } from '../lib/autoTuneWorklet';
import {
  addProjectComment,
  createPost,
  createStudioProject,
  deleteProjectComment,
  deleteStudioProject,
  fetchProjectCollaborators,
  fetchProjectComments,
  saveStudioProject,
} from '../lib/firestoreApi';
import {
  computeProjectMixSummary,
  DEFAULT_PROJECT_COVER,
  extractCoverTintPalette,
  HeroTintPalette,
  hydrateProjectBuffers,
  PROMO_SPOTLIGHT_IMG,
  renderProjectMixBuffer,
} from '../lib/projectMix';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import { formatDuration, friendlyFirebaseError } from '../lib/validation';
import {
  AppRoute,
  ProjectCollaborator,
  ProjectComment,
  StudioProject,
} from '../types/kaize';
import { Avatar } from './Avatar';
import { CollabModal } from './CollabModal';
import { useToast } from './Toast';

interface ProjectDetailViewProps {
  project: StudioProject;
  onOpenStudio: (project: StudioProject) => void;
  onProjectUpdated: (project: StudioProject) => void;
  onProjectCreated: (project: StudioProject) => void;
  onProjectDeleted: (projectId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenProfile: (uid: string) => void;
  onRefreshFeed: () => void;
}

const GENRE_OPTIONS = [
  'Other',
  'Trap',
  'Hip-Hop',
  'R&B',
  'Pop',
  'Drill',
  'Afrobeats',
  'Melodic Rap',
  'Electronic',
  'Lo-Fi',
  'Rock',
];

function formatProjectDate(ts: any): string {
  const ms = ts?.toMillis ? ts.toMillis() : ts instanceof Date ? ts.getTime() : Date.now();
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  project,
  onOpenStudio,
  onProjectUpdated,
  onProjectCreated,
  onProjectDeleted,
  onNavigate,
  onOpenProfile,
  onRefreshFeed,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();

  const isOwner = profile?.uid === project.ownerId;
  const coverSrc = project.coverUrl || DEFAULT_PROJECT_COVER;

  // Dynamic cover palette
  const [palette, setPalette] = useState<HeroTintPalette>({
    heroBackground:
      'linear-gradient(135deg, rgba(102, 34, 56, 0.92) 0%, rgba(56, 20, 34, 0.95) 52%, rgba(22, 13, 19, 0.98) 100%)',
    accentHex: '#FB7185',
    borderColor: 'rgba(244, 114, 182, 0.22)',
    barActive: 'rgba(255, 255, 255, 0.96)',
  });

  useEffect(() => {
    let active = true;
    extractCoverTintPalette(coverSrc).then((next) => {
      if (active) setPalette(next);
    });
    return () => {
      active = false;
    };
  }, [coverSrc]);

  // Buffers & Waveform
  const [buffers, setBuffers] = useState<Map<string, AudioBuffer>>(new Map());
  const [loadingAudio, setLoadingAudio] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoadingAudio(true);
    hydrateProjectBuffers(project)
      .then((map) => {
        if (!cancelled) setBuffers(map);
      })
      .finally(() => {
        if (!cancelled) setLoadingAudio(false);
      });
    return () => {
      cancelled = true;
    };
  }, [project.id, project.version]);

  const mixSummary = useMemo(
    () => computeProjectMixSummary(project, buffers, 84),
    [project, buffers]
  );

  // Multitrack Web Audio Playback State
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [hoverTime, setHoverTime] = useState<{ sec: number; xPct: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<AudioScheduledSourceNode[]>([]);
  const rafRef = useRef<number | null>(null);
  const startCtxTimeRef = useRef(0);
  const startOffsetRef = useRef(0);
  const playheadRef = useRef(0);
  const waveContainerRef = useRef<HTMLDivElement | null>(null);

  const stopPlayback = useCallback((resetZero = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    activeSourcesRef.current.forEach((n) => {
      try {
        n.stop();
        n.disconnect();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    setIsPlaying(false);
    if (resetZero) {
      playheadRef.current = 0;
      setPlayheadSec(0);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback(false);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPlayback]);

  // Reset playhead if project ID changes
  useEffect(() => {
    stopPlayback(true);
  }, [project.id, stopPlayback]);

  const startPlaybackAt = useCallback(
    async (offsetSec: number) => {
      if (mixSummary.durationSec <= 0.05 || buffers.size === 0) {
        notify('This session has no audio clips yet. Click Studio to record or add stems.', 'info');
        return;
      }

      stopPlayback(false);

      const safeOffset = Math.max(0, Math.min(offsetSec, Math.max(0, mixSummary.durationSec - 0.05)));
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContext({ latencyHint: 'playback' });
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      await ensureAutoTuneWorklet(ctx);

      const hasAnySolo = project.tracks.some((t) => t.solo);
      const activeTracks = project.tracks.filter((t) => !t.muted && (!hasAnySolo || t.solo));

      const cleanupNodes: AudioScheduledSourceNode[] = [];
      const masterIn = ctx.createGain();
      masterIn.gain.value = project.masterVolume;
      const masterOut = buildEffectChain(
        ctx,
        masterIn,
        project.masterEffects,
        cleanupNodes,
        undefined,
        project.bpm
      );
      masterOut.connect(ctx.destination);

      const baseTime = ctx.currentTime + 0.03;

      for (const track of activeTracks) {
        const preFxBus = ctx.createGain();
        preFxBus.channelCount = 2;
        preFxBus.channelCountMode = 'explicit';

        const trGain = ctx.createGain();
        trGain.gain.value = track.volume;
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, track.pan));

        const fxOut = buildEffectChain(
          ctx,
          preFxBus,
          track.effects,
          cleanupNodes,
          undefined,
          project.bpm
        );
        fxOut.connect(trGain);
        trGain.connect(panner);
        panner.connect(masterIn);

        for (const clip of track.clips) {
          if (clip.muted) continue;
          const buf = buffers.get(clip.localKey);
          if (!buf) continue;
          const clipEnd = clip.startTime + clip.duration;
          if (clipEnd <= safeOffset) continue;

          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = Boolean(clip.looped);

          const clipGain = ctx.createGain();
          const remainingFromOffset = Math.max(0, clip.startTime - safeOffset);
          const alreadyElapsedInClip = Math.max(0, safeOffset - clip.startTime);
          const startAt = baseTime + remainingFromOffset;
          const sourceOffset = clip.looped
            ? (clip.offset + alreadyElapsedInClip) % buf.duration
            : Math.max(0, clip.offset + alreadyElapsedInClip);
          const playDur = clip.looped
            ? Math.max(0.01, clip.duration - alreadyElapsedInClip)
            : Math.max(
                0.01,
                Math.min(clip.duration - alreadyElapsedInClip, buf.duration - sourceOffset)
              );

          clipGain.gain.setValueAtTime(clip.volume, startAt);
          if (clip.fadeIn > 0 && alreadyElapsedInClip < clip.fadeIn) {
            const fadeRemaining = Math.min(clip.fadeIn - alreadyElapsedInClip, playDur);
            clipGain.gain.setValueAtTime(Math.max(0.0001, clip.volume * (alreadyElapsedInClip / clip.fadeIn)), startAt);
            clipGain.gain.linearRampToValueAtTime(clip.volume, startAt + fadeRemaining);
          }
          if (clip.fadeOut > 0 && playDur > 0.02) {
            const fadeOutStart = Math.max(startAt, startAt + playDur - clip.fadeOut);
            clipGain.gain.setValueAtTime(clip.volume, fadeOutStart);
            clipGain.gain.linearRampToValueAtTime(0.0001, startAt + playDur);
          }

          src.connect(clipGain);
          clipGain.connect(preFxBus);
          src.start(startAt, sourceOffset, playDur);
          cleanupNodes.push(src);
        }
      }

      activeSourcesRef.current = cleanupNodes;
      startCtxTimeRef.current = baseTime;
      startOffsetRef.current = safeOffset;
      playheadRef.current = safeOffset;
      setPlayheadSec(safeOffset);
      setIsPlaying(true);

      const tick = () => {
        if (!audioCtxRef.current) return;
        const elapsed = Math.max(0, audioCtxRef.current.currentTime - startCtxTimeRef.current);
        const pos = startOffsetRef.current + elapsed;
        if (pos >= mixSummary.durationSec) {
          stopPlayback(true);
          return;
        }
        playheadRef.current = pos;
        setPlayheadSec(pos);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [buffers, mixSummary.durationSec, notify, project, stopPlayback]
  );

  const togglePlayback = () => {
    if (isPlaying) {
      stopPlayback(false);
    } else {
      const startPos = playheadSec >= Math.max(0, mixSummary.durationSec - 0.1) ? 0 : playheadSec;
      void startPlaybackAt(startPos);
    }
  };

  const seekToClientX = useCallback(
    (clientX: number, commitPlay = false) => {
      const el = waveContainerRef.current;
      if (!el || mixSummary.durationSec <= 0.05) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const targetSec = ratio * mixSummary.durationSec;
      playheadRef.current = targetSec;
      setPlayheadSec(targetSec);
      if (commitPlay || isPlaying) {
        void startPlaybackAt(targetSec);
      }
    },
    [isPlaying, mixSummary.durationSec, startPlaybackAt]
  );

  // Project Metadata, Cover Upload, Rename, Duplicate, Delete
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(project.title);
  const [savingMeta, setSavingMeta] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTitleDraft(project.title);
  }, [project.title]);

  const persistMetaPatch = async (patch: Partial<StudioProject>, successMsg?: string) => {
    if (!profile || !isOwner) return;
    if (!emailVerified) {
      notify('Verify your email to save project changes.', 'error');
      return;
    }
    setSavingMeta(true);
    try {
      const candidate: StudioProject = { ...project, ...patch };
      const res = await saveStudioProject(profile, candidate, project.version, true);
      if (res.conflict) {
        onProjectUpdated(res.conflict);
        notify('Project updated remotely. Reloaded latest version.', 'info');
      } else {
        onProjectUpdated({ ...candidate, version: res.version });
        if (successMsg) notify(successMsg, 'success');
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleCoverFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !profile || !isOwner) return;
    const errMsg = validateMediaFile(file, 'image');
    if (errMsg) {
      notify(errMsg, 'error');
      return;
    }
    setUploadingCover(true);
    try {
      const url = await uploadFileToStorage(`covers/${profile.uid}/${project.id}`, file, file.name);
      await persistMetaPatch({ coverUrl: url }, 'Cover artwork updated.');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleCopyShareLink = async (label = 'Private share link copied.') => {
    const url = `${window.location.origin}/?project=${encodeURIComponent(project.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(label, 'success');
    } catch {
      notify('Unable to copy link automatically.', 'info');
    }
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDownloadMix = async (mode: 'wav' | 'mp3' | 'stems') => {
    setShowDownloadMenu(false);
    const safeTitle = project.title.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60) || 'kaize_track';

    try {
      if (mode === 'wav') {
        setExportStatus('Rendering 24-bit WAV mixdown...');
        const buf = await renderProjectMixBuffer(project, buffers, 44100);
        const blob = audioBufferToWavBlob(buf, 24);
        triggerBlobDownload(blob, `${safeTitle}.wav`);
        notify(`Downloaded ${safeTitle}.wav`, 'success');
      } else if (mode === 'mp3') {
        setExportStatus('Encoding 320 kbps MP3...');
        const buf = await renderProjectMixBuffer(project, buffers, 44100);
        const blob = await audioBufferToMp3Blob(buf, 320);
        triggerBlobDownload(blob, `${safeTitle}.mp3`);
        notify(`Downloaded ${safeTitle}.mp3`, 'success');
      } else {
        const nonEmptyTracks = project.tracks.filter(
          (tr) => !tr.muted && tr.clips.some((c) => !c.muted && buffers.has(c.localKey))
        );
        if (nonEmptyTracks.length === 0) {
          notify('No active tracks with audio clips found to export stems.', 'info');
          return;
        }
        setExportStatus(`Rendering ${nonEmptyTracks.length} WAV stems...`);
        for (const tr of nonEmptyTracks) {
          const stemBuf = await bounceTrackToBuffer(tr, buffers, 44100);
          const stemBlob = audioBufferToWavBlob(stemBuf, 24);
          const safeTrack = tr.name.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 32) || tr.id;
          triggerBlobDownload(stemBlob, `${safeTitle}_${safeTrack}.wav`);
        }
        notify(`Downloaded ${nonEmptyTracks.length} stem WAV files.`, 'success');
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setExportStatus(null);
    }
  };

  const handleDuplicate = async (asFork = false) => {
    setShowMoreMenu(false);
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to duplicate sessions.', 'error');
      return;
    }
    try {
      const created = await createStudioProject(profile, {
        title: asFork ? `${project.title} (Rev v${project.version + 1})` : `${project.title} (Copy)`,
        description: project.description,
        bpm: project.bpm,
        timeSignature: project.timeSignature,
        musicalKey: project.musicalKey,
        isPublic: false,
        genre: project.genre || 'Other',
        coverUrl: project.coverUrl || '',
        durationSec: mixSummary.durationSec,
        tracks: project.tracks,
      });
      onProjectCreated(created);
      notify(asFork ? 'Revision snapshot created.' : 'Project duplicated.', 'success');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleDeleteProject = async () => {
    if (!profile || !isOwner) return;
    try {
      stopPlayback(true);
      await deleteStudioProject(profile.uid, project.id);
      setShowDeleteConfirm(false);
      notify('Project deleted.', 'success');
      onProjectDeleted(project.id);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  // Publish Modal State
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [pubTitle, setPubTitle] = useState(project.title);
  const [pubGenre, setPubGenre] = useState(project.genre || 'Trap');
  const [pubDescription, setPubDescription] = useState(project.description || '');
  const [pubMakeProjectPublic, setPubMakeProjectPublic] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const openPublishModal = () => {
    setPubTitle(project.title);
    setPubGenre(project.genre || 'Trap');
    setPubDescription(project.description || '');
    setPubMakeProjectPublic(true);
    setShowPublishModal(true);
  };

  const handlePublishRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to publish tracks.', 'error');
      return;
    }
    setPublishing(true);
    try {
      let mediaUrl = '';
      let durationSec = mixSummary.durationSec;
      const peaks = mixSummary.peaks;

      if (buffers.size > 0 && mixSummary.durationSec > 0.05) {
        const rendered = await renderProjectMixBuffer(project, buffers, 44100);
        durationSec = rendered.duration;
        const mp3Blob = await audioBufferToMp3Blob(rendered, 192);
        const safeName = `${(pubTitle || project.title).replace(/[^a-zA-Z0-9_\-]/g, '_')}.mp3`;
        mediaUrl = await uploadFileToStorage(`releases/${profile.uid}`, mp3Blob, safeName);
      }

      await createPost(profile, {
        type: 'song',
        title: pubTitle.trim() || project.title,
        description: pubDescription.trim(),
        genre: pubGenre || 'Other',
        bpm: project.bpm,
        keySignature: project.musicalKey,
        mediaUrl,
        mediaType: mediaUrl ? 'audio/mpeg' : '',
        mediaFileName: mediaUrl ? `${project.id}.mp3` : '',
        durationSec,
        waveformPeaks: peaks,
        projectId: project.id,
      });

      if (isOwner && (pubMakeProjectPublic !== project.isPublic || pubGenre !== project.genre)) {
        await persistMetaPatch({
          isPublic: pubMakeProjectPublic || project.isPublic,
          genre: pubGenre,
        });
      }

      setShowPublishModal(false);
      notify('Published to the KAIZE Feed!', 'success');
      onRefreshFeed();
      onNavigate('community');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setPublishing(false);
    }
  };

  // Left Workspace Tabs: Comments | Lyrics/Notes
  const [workspaceTab, setWorkspaceTab] = useState<'comments' | 'lyrics'>('comments');
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [lyricsDraft, setLyricsDraft] = useState(project.description || '');
  const [lyricsDirty, setLyricsDirty] = useState(false);

  useEffect(() => {
    setLyricsDraft(project.description || '');
    setLyricsDirty(false);
  }, [project.id, project.description]);

  // Collaborators
  const [collaborators, setCollaborators] = useState<ProjectCollaborator[]>([]);
  const [showCollabModal, setShowCollabModal] = useState(false);

  const refreshSidebarLists = useCallback(async () => {
    setLoadingComments(true);
    try {
      const [collabs, cmts] = await Promise.all([
        fetchProjectCollaborators(project.id).catch(() => [] as ProjectCollaborator[]),
        fetchProjectComments(project.id).catch(() => [] as ProjectComment[]),
      ]);
      setCollaborators(collabs);
      setComments(cmts);
    } finally {
      setLoadingComments(false);
    }
  }, [project.id]);

  useEffect(() => {
    void refreshSidebarLists();
  }, [refreshSidebarLists]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !commentText.trim()) return;
    if (!emailVerified) {
      notify('Verify your email to post comments.', 'error');
      return;
    }
    const text = commentText.trim();
    const stampSec = playheadSec;
    setPostingComment(true);
    setCommentText('');
    try {
      const id = await addProjectComment(profile, project.id, stampSec, text);
      setComments((prev) => [
        ...prev,
        {
          id,
          authorId: profile.uid,
          authorUsername: profile.username,
          authorDisplayName: profile.displayName,
          timeSec: stampSec,
          text,
          createdAt: null,
        },
      ]);
    } catch (err) {
      setCommentText(text);
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteProjectComment(project.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      notify('Comment removed.', 'info');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  // Promo Carousel State
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [promoSlide, setPromoSlide] = useState(0);

  const promoSlides = [
    {
      title: 'Studio Mastering & Feed Releases',
      body: 'Bounce a crisp 24-bit WAV or 320 kbps MP3 mixdown and drop it straight onto the KAIZE Feed.',
      cta: 'Publish Release',
      onAction: openPublishModal,
    },
    {
      title: 'Calibrated Vocal Chains',
      body: 'Open Studio to audition 17+ zero-lag AutoPitch, EQ, De-Esser, and tube warmth presets live.',
      cta: 'Browse Presets',
      onAction: () => onNavigate('presets'),
    },
    {
      title: 'Real-Time Session Collabs',
      body: 'Invite producers, engineers, or vocalists directly with editor or viewer role permissions.',
      cta: 'Invite Collaborators',
      onAction: () => setShowCollabModal(true),
    },
  ];

  const activePromo = promoSlides[promoSlide];
  const progressRatio =
    mixSummary.durationSec > 0.05
      ? Math.max(0, Math.min(1, playheadSec / mixSummary.durationSec))
      : 0;
  const otherCollabsCount = Math.max(0, collaborators.length - 1);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={handleCoverFileSelected}
      />

      {/* HERO BANNER */}
      <section
        className="relative rounded-2xl border p-5 sm:p-6 shadow-2xl overflow-visible transition-colors duration-300"
        style={{
          background: palette.heroBackground,
          borderColor: palette.borderColor,
        }}
      >
        <div className="flex flex-col md:flex-row gap-5 sm:gap-6 items-start">
          {/* Left Cover Art + Play Button */}
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-xl overflow-hidden bg-[#121217] border border-white/15 shrink-0 group shadow-xl">
            <img
              src={coverSrc}
              alt={`${project.title} cover artwork`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors" />

            {/* Centered Play/Pause Overlay */}
            <button
              type="button"
              onClick={togglePlayback}
              disabled={loadingAudio}
              aria-label={isPlaying ? 'Pause mixdown' : 'Play mixdown'}
              className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-white text-[#0B0B0F] hover:scale-105 active:scale-95 transition-transform flex items-center justify-center shadow-lg cursor-pointer disabled:opacity-60"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            {/* Owner Cover Upload Overlay */}
            {isOwner && (
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={uploadingCover}
                title="Change cover art"
                className="absolute bottom-2 right-2 px-2.5 py-1 rounded-md bg-black/75 hover:bg-black text-white text-[11px] font-medium flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3 h-3" />
                {uploadingCover ? 'Uploading...' : 'Cover'}
              </button>
            )}
          </div>

          {/* Center / Right Details + Waveform */}
          <div className="flex-1 min-w-0 w-full flex flex-col justify-between gap-4">
            {/* Top Row: Title + Privacy | Genre */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  {editingTitle ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setEditingTitle(false);
                        if (titleDraft.trim() && titleDraft.trim() !== project.title) {
                          void persistMetaPatch({ title: titleDraft.trim() }, 'Track renamed.');
                        }
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        autoFocus
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        maxLength={100}
                        className="h-9 px-3 rounded-lg bg-black/50 border border-white/30 text-white font-display text-lg font-bold outline-none focus:border-[#FF6A00]"
                      />
                      <button
                        type="submit"
                        disabled={savingMeta}
                        className="h-9 px-3 rounded-lg bg-[#FF6A00] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTitle(false);
                          setTitleDraft(project.title);
                        }}
                        className="h-9 px-2.5 rounded-lg bg-white/10 text-white/80 text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2 min-w-0">
                      <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                        {project.title}
                      </h1>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setEditingTitle(true)}
                          aria-label="Rename track"
                          className="p-1 text-white/60 hover:text-white transition-colors cursor-pointer shrink-0"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Privacy Toggle */}
                  <button
                    type="button"
                    disabled={!isOwner || savingMeta}
                    onClick={() =>
                      void persistMetaPatch(
                        { isPublic: !project.isPublic },
                        !project.isPublic ? 'Track set to Public.' : 'Track set to Private.'
                      )
                    }
                    className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      isOwner ? 'hover:bg-white/10 cursor-pointer' : 'cursor-default'
                    } ${project.isPublic ? 'text-emerald-300' : 'text-white/75'}`}
                  >
                    {project.isPublic ? (
                      <Globe className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    {project.isPublic ? 'Public' : 'Private'}
                  </button>
                </div>

                {/* Credits + Timestamp */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/75">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(project.ownerId)}
                    className="font-semibold text-white hover:underline cursor-pointer"
                  >
                    {project.ownerUsername}
                  </button>
                  {otherCollabsCount > 0 && (
                    <span>
                      &amp; {otherCollabsCount} {otherCollabsCount === 1 ? 'other' : 'others'}
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{formatProjectDate(project.updatedAt || project.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-white/65">
                    {project.bpm} BPM · {project.musicalKey}
                  </span>
                </div>
              </div>

              {/* Right Genre Selector + Duration */}
              <div className="flex items-center gap-3 shrink-0">
                <div className="relative">
                  <select
                    aria-label="Track genre"
                    disabled={!isOwner || savingMeta}
                    value={project.genre || 'Other'}
                    onChange={(e) =>
                      void persistMetaPatch({ genre: e.target.value }, `Genre set to ${e.target.value}.`)
                    }
                    className="h-8 pl-3 pr-7 rounded-full bg-white/12 hover:bg-white/18 border border-white/15 text-xs font-medium text-white outline-none appearance-none cursor-pointer disabled:opacity-80"
                  >
                    {GENRE_OPTIONS.map((g) => (
                      <option key={g} value={g} className="bg-[#15151B] text-white">
                        {g}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-white/70 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            {/* Waveform Scrubber + Duration */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/70">
                <span>
                  {isPlaying || playheadSec > 0 ? formatDuration(playheadSec) : '0:00'}
                </span>
                <span>{formatDuration(mixSummary.durationSec)}</span>
              </div>

              <div
                ref={waveContainerRef}
                role="slider"
                tabIndex={0}
                aria-label="Track mixdown scrubber"
                aria-valuemin={0}
                aria-valuemax={Math.round(mixSummary.durationSec)}
                aria-valuenow={Math.round(playheadSec)}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setIsScrubbing(true);
                  seekToClientX(e.clientX, true);
                }}
                onPointerMove={(e) => {
                  const el = waveContainerRef.current;
                  if (!el) return;
                  const rect = el.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  setHoverTime({
                    sec: ratio * mixSummary.durationSec,
                    xPct: ratio * 100,
                  });
                  if (isScrubbing) {
                    seekToClientX(e.clientX, false);
                  }
                }}
                onPointerUp={(e) => {
                  if (isScrubbing) {
                    setIsScrubbing(false);
                    seekToClientX(e.clientX, true);
                  }
                }}
                onPointerLeave={() => {
                  setHoverTime(null);
                  setIsScrubbing(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') {
                    const next = Math.min(mixSummary.durationSec, playheadSec + 5);
                    setPlayheadSec(next);
                    if (isPlaying) void startPlaybackAt(next);
                  } else if (e.key === 'ArrowLeft') {
                    const next = Math.max(0, playheadSec - 5);
                    setPlayheadSec(next);
                    if (isPlaying) void startPlaybackAt(next);
                  } else if (e.key === ' ') {
                    e.preventDefault();
                    togglePlayback();
                  }
                }}
                className="relative h-14 flex items-center gap-[3px] cursor-pointer select-none group/wave"
              >
                {mixSummary.peaks.map((pk, idx) => {
                  const barRatio = (idx + 0.5) / mixSummary.peaks.length;
                  const played = barRatio <= progressRatio;
                  const hPct = Math.max(14, Math.min(100, Math.round(pk * 100)));
                  return (
                    <div
                      key={idx}
                      className="flex-1 h-full flex items-center"
                    >
                      <div
                        className="w-full rounded-full transition-colors duration-75"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: played
                            ? palette.barActive
                            : 'rgba(255, 255, 255, 0.34)',
                        }}
                      />
                    </div>
                  );
                })}

                {/* Hover vertical marker & timecode tooltip */}
                {hoverTime && mixSummary.durationSec > 0.05 && (
                  <div
                    className="absolute top-0 bottom-0 w-[1.5px] bg-white/80 pointer-events-none"
                    style={{ left: `${hoverTime.xPct}%` }}
                  >
                    <div className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[10px] font-mono tabular-nums whitespace-nowrap shadow">
                      {formatDuration(hoverTime.sec)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Hero Bottom Action Row */}
        <div className="mt-5 pt-4 border-t border-white/12 flex flex-wrap items-center justify-between gap-3">
          {/* Left Action Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openPublishModal}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-white text-[#0B0B0F] hover:bg-white/90 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              Publish
            </button>

            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share privately
            </button>

            {/* Download Dropdown */}
            <div className="relative">
              <button
                type="button"
                disabled={Boolean(exportStatus)}
                onClick={() => {
                  setShowDownloadMenu((v) => !v);
                  setShowMoreMenu(false);
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {exportStatus || 'Download'}
                <ChevronDown className="w-3.5 h-3.5 text-white/75" />
              </button>

              {showDownloadMenu && (
                <div className="absolute left-0 top-full mt-2 w-56 rounded-xl bg-[#15151C] border border-[#2C2C38] shadow-2xl py-1.5 z-40">
                  <button
                    type="button"
                    onClick={() => void handleDownloadMix('wav')}
                    className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center justify-between cursor-pointer"
                  >
                    <span>WAV Mixdown (24-bit)</span>
                    <span className="text-[10px] font-mono text-[#8E8E99]">Lossless</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadMix('mp3')}
                    className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center justify-between cursor-pointer"
                  >
                    <span>MP3 Mixdown (320 kbps)</span>
                    <span className="text-[10px] font-mono text-[#8E8E99]">Stereo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadMix('stems')}
                    className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center justify-between cursor-pointer"
                  >
                    <span>All Stems (WAV)</span>
                    <span className="text-[10px] font-mono text-[#8E8E99]">Multitrack</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Studio CTA & Overflow Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                stopPlayback(false);
                onOpenStudio(project);
              }}
              className="inline-flex items-center gap-2 min-h-[38px] px-5 rounded-full bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sliders className="w-3.5 h-3.5" />
              Studio
            </button>

            <div className="relative">
              <button
                type="button"
                aria-label="More project options"
                onClick={() => {
                  setShowMoreMenu((v) => !v);
                  setShowDownloadMenu(false);
                }}
                className="min-w-[38px] min-h-[38px] rounded-full bg-white/10 hover:bg-white/18 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showMoreMenu && (
                <div className="absolute right-0 top-full mt-2 w-52 rounded-xl bg-[#15151C] border border-[#2C2C38] shadow-2xl py-1.5 z-40">
                  {isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setEditingTitle(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5 text-[#8E8E99]" />
                        Rename track
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          coverInputRef.current?.click();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center gap-2.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#8E8E99]" />
                        Change cover art
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(false)}
                    className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#8E8E99]" />
                    Duplicate session
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(true)}
                    className="w-full px-3.5 py-2 text-left text-xs text-white hover:bg-[#22222E] flex items-center gap-2.5 cursor-pointer"
                  >
                    <GitFork className="w-3.5 h-3.5 text-[#8E8E99]" />
                    Fork / Save revision
                  </button>
                  {isOwner && (
                    <>
                      <div className="my-1 border-t border-[#24242F]" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          setShowDeleteConfirm(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete project
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* TWO-COLUMN WORKSPACE BELOW HERO */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* LEFT MAIN COLUMN (~67%) */}
        <div className="lg:col-span-8 bg-[#111115] border border-[#23232C] rounded-2xl overflow-hidden">
          {/* Tabs Header */}
          <div className="px-5 border-b border-[#22222B] flex items-center gap-6">
            <button
              type="button"
              onClick={() => setWorkspaceTab('comments')}
              className={`relative py-3.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                workspaceTab === 'comments' ? 'text-white' : 'text-[#8E8E99] hover:text-white'
              }`}
            >
              Comments
              {comments.length > 0 && (
                <span className="ml-1.5 text-xs font-mono tabular-nums text-[#8E8E99]">
                  ({comments.length})
                </span>
              )}
              {workspaceTab === 'comments' && (
                <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#FF6A00] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceTab('lyrics')}
              className={`relative py-3.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                workspaceTab === 'lyrics' ? 'text-white' : 'text-[#8E8E99] hover:text-white'
              }`}
            >
              Lyrics / Notes
              {workspaceTab === 'lyrics' && (
                <span className="absolute left-0 right-0 bottom-0 h-0.5 bg-[#FF6A00] rounded-full" />
              )}
            </button>
          </div>

          {/* Tab Body */}
          <div className="p-5 sm:p-6">
            {workspaceTab === 'comments' ? (
              !project.isPublic ? (
                <div className="py-10 px-4 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-[#1B1B23] border border-[#2A2A35] mx-auto flex items-center justify-center text-[#9E9EA8]">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 max-w-sm mx-auto">
                    <h2 className="font-display text-base font-semibold text-white">
                      Make your track public to get feedback
                    </h2>
                    <p className="text-xs text-[#8E8E99] leading-relaxed">
                      Listeners can leave timestamped feedback on your waveform once the track visibility is set to Public.
                    </p>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      disabled={savingMeta}
                      onClick={() =>
                        void persistMetaPatch({ isPublic: true }, 'Track is now Public.')
                      }
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-full bg-white text-[#0B0B0F] hover:bg-white/90 text-xs font-semibold cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      Make Public
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <form onSubmit={handleAddComment} className="flex items-center gap-2.5">
                    {profile && (
                      <Avatar src={profile.photoURL} name={profile.displayName} size="sm" />
                    )}
                    <div className="flex-1 relative">
                      <input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        maxLength={1000}
                        placeholder={`Add timestamped comment at ${formatDuration(playheadSec)}...`}
                        className="w-full min-h-[42px] pl-3.5 pr-20 bg-[#17171E] border border-[#2B2B36] focus:border-[#FF6A00] rounded-xl text-xs text-white outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono tabular-nums text-[#FF8C3B] pointer-events-none">
                        @{formatDuration(playheadSec)}
                      </span>
                    </div>
                    <button
                      type="submit"
                      disabled={postingComment || !commentText.trim()}
                      aria-label="Send comment"
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-[#FF6A00] hover:bg-orange-500 disabled:opacity-45 text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>

                  {loadingComments ? (
                    <div className="space-y-2.5">
                      {[1, 2].map((i) => (
                        <div key={i} className="h-14 rounded-xl bg-[#17171E] animate-pulse" />
                      ))}
                    </div>
                  ) : comments.length === 0 ? (
                    <div className="py-8 text-center space-y-1.5">
                      <MessageSquare className="w-5 h-5 text-[#71717A] mx-auto" />
                      <p className="text-xs text-[#8E8E99]">
                        No comments yet. Scrub the waveform and drop the first timestamped note.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {comments.map((cm) => {
                        const canDelete = profile?.uid === cm.authorId || isOwner;
                        return (
                          <div
                            key={cm.id}
                            className="p-3.5 rounded-xl bg-[#16161D] border border-[#23232D] flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => onOpenProfile(cm.authorId)}
                                  className="font-semibold text-white hover:text-[#FF8C3B] cursor-pointer"
                                >
                                  {cm.authorDisplayName}
                                </button>
                                <span className="text-[#71717A]">@{cm.authorUsername}</span>
                                <button
                                  type="button"
                                  onClick={() => void startPlaybackAt(cm.timeSec)}
                                  className="font-mono tabular-nums text-[11px] text-[#FF8C3B] hover:underline cursor-pointer"
                                  title="Jump playback to this timestamp"
                                >
                                  at {formatDuration(cm.timeSec)}
                                </button>
                              </div>
                              <p className="text-xs text-[#D4D4DC] leading-relaxed">{cm.text}</p>
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(cm.id)}
                                aria-label="Delete comment"
                                className="p-1 text-[#71717A] hover:text-red-400 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-[#8E8E99]">
                    Synced directly with Studio Lyrics Pad and session notes.
                  </p>
                  {isOwner && lyricsDirty && (
                    <button
                      type="button"
                      disabled={savingMeta}
                      onClick={() => {
                        setLyricsDirty(false);
                        void persistMetaPatch(
                          { description: lyricsDraft },
                          'Lyrics & notes saved.'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save Notes
                    </button>
                  )}
                </div>
                <textarea
                  value={lyricsDraft}
                  readOnly={!isOwner}
                  onChange={(e) => {
                    setLyricsDraft(e.target.value);
                    setLyricsDirty(true);
                  }}
                  maxLength={600}
                  rows={8}
                  placeholder={
                    isOwner
                      ? 'Write verse lyrics, hook ideas, vocal chain settings, or mix notes...'
                      : 'No lyrics or notes saved for this session.'
                  }
                  className="w-full p-3.5 rounded-xl bg-[#16161D] border border-[#262632] focus:border-[#FF6A00] text-xs text-white leading-relaxed outline-none resize-y"
                />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDEBAR COLUMN (~33%) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Dismissible Promo / Release Spotlight Carousel */}
          {!promoDismissed && (
            <div className="relative rounded-2xl border border-[#252530] bg-[#111115] overflow-hidden">
              <div className="relative h-28 w-full overflow-hidden">
                <img
                  src={PROMO_SPOTLIGHT_IMG}
                  alt="Studio mastering spotlight"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111115] via-[#111115]/45 to-transparent" />
                <button
                  type="button"
                  aria-label="Dismiss spotlight"
                  onClick={() => setPromoDismissed(true)}
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 hover:bg-black/85 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 pt-1 space-y-3">
                <div className="space-y-1">
                  <div className="text-sm font-display font-semibold text-white">
                    {activePromo.title}
                  </div>
                  <p className="text-xs text-[#9E9EA8] leading-relaxed">{activePromo.body}</p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={activePromo.onAction}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-full bg-white text-[#0B0B0F] hover:bg-white/90 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FF6A00]" />
                    {activePromo.cta}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Previous spotlight"
                      onClick={() =>
                        setPromoSlide((s) => (s - 1 + promoSlides.length) % promoSlides.length)
                      }
                      className="w-6 h-6 rounded-full hover:bg-[#1D1D26] text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    {promoSlides.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        aria-label={`Spotlight slide ${idx + 1}`}
                        onClick={() => setPromoSlide(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          promoSlide === idx ? 'w-4 bg-[#FF6A00]' : 'w-1.5 bg-[#383846]'
                        }`}
                      />
                    ))}
                    <button
                      type="button"
                      aria-label="Next spotlight"
                      onClick={() => setPromoSlide((s) => (s + 1) % promoSlides.length)}
                      className="w-6 h-6 rounded-full hover:bg-[#1D1D26] text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* What's Next Card */}
          <div className="rounded-2xl border border-[#23232C] bg-[#111115] p-4 space-y-3">
            <h2 className="font-display text-sm font-semibold text-white">What&apos;s next</h2>
            <div className="grid grid-cols-4 gap-2">
              <NextTile
                icon={<Megaphone className="w-4 h-4 text-[#FF8C3B]" />}
                label="Boost your post"
                onClick={openPublishModal}
              />
              <NextTile
                icon={<Disc3 className="w-4 h-4 text-[#FF8C3B]" />}
                label="Release your track"
                onClick={openPublishModal}
              />
              <NextTile
                icon={<Radio className="w-4 h-4 text-[#FF8C3B]" />}
                label="Reach your fans"
                onClick={() => {
                  void handleCopyShareLink('Track link copied! Share it on your KAIZE Feed.');
                  onNavigate('community');
                }}
              />
              <NextTile
                icon={<Link2 className="w-4 h-4 text-[#FF8C3B]" />}
                label="Create a song link"
                onClick={() => void handleCopyShareLink('Song link copied to clipboard.')}
              />
            </div>
          </div>

          {/* Collaborators Card */}
          <div className="rounded-2xl border border-[#23232C] bg-[#111115] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#FF6A00]" />
                <h2 className="font-display text-sm font-semibold text-white">Collaborators</h2>
                <span className="text-xs font-mono tabular-nums text-[#8E8E99]">
                  {collaborators.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowCollabModal(true)}
                className="text-xs font-semibold text-[#FF8C3B] hover:text-[#FF6A00] cursor-pointer whitespace-nowrap"
              >
                Manage
              </button>
            </div>

            {collaborators.length === 0 ? (
              <p className="text-xs text-[#8E8E99]">@{project.ownerUsername} · Owner</p>
            ) : (
              <div className="space-y-2.5">
                {collaborators.map((c) => (
                  <div
                    key={c.userId}
                    className="flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(c.userId)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                    >
                      <Avatar src={c.photoURL} name={c.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white group-hover:text-[#FF8C3B] truncate">
                          {c.displayName}
                        </div>
                        <div className="text-[11px] text-[#8E8E99] truncate">
                          @{c.username}
                        </div>
                      </div>
                    </button>
                    <span className="text-[11px] capitalize text-[#A1A1AA] shrink-0">
                      {c.role}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PUBLISH MODAL */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handlePublishRelease}
            className="w-full max-w-md bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Publish to Feed</h2>
              <button
                type="button"
                disabled={publishing}
                onClick={() => setShowPublishModal(false)}
                aria-label="Close publish dialog"
                className="text-[#8E8E99] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Track Title</label>
                <input
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  required
                  maxLength={120}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#191921] border border-[#2B2B37] focus:border-[#FF6A00] text-sm text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Genre</label>
                <select
                  value={pubGenre}
                  onChange={(e) => setPubGenre(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#191921] border border-[#2B2B37] text-xs text-white outline-none"
                >
                  {GENRE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">Release Caption</label>
                <textarea
                  value={pubDescription}
                  onChange={(e) => setPubDescription(e.target.value)}
                  rows={3}
                  maxLength={1500}
                  placeholder="Share beat credits, studio notes, or shoutouts..."
                  className="w-full p-3 rounded-lg bg-[#191921] border border-[#2B2B37] focus:border-[#FF6A00] text-xs text-white outline-none"
                />
              </div>

              {isOwner && !project.isPublic && (
                <label className="flex items-center gap-2 text-xs text-[#C4C4CC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pubMakeProjectPublic}
                    onChange={(e) => setPubMakeProjectPublic(e.target.checked)}
                    className="accent-[#FF6A00]"
                  />
                  Also make this project session Public for feedback
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={publishing}
                onClick={() => setShowPublishModal(false)}
                className="min-h-[40px] px-4 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={publishing}
                className="inline-flex items-center gap-2 min-h-[40px] px-5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {publishing ? 'Rendering & Publishing...' : 'Publish Track'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#131318] border border-[#2A2A35] rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Delete &ldquo;{project.title}&rdquo;?
            </h2>
            <p className="text-xs text-[#9E9EA8] leading-relaxed">
              This removes the cloud session and collaborator access permanently.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="min-h-[38px] px-4 rounded-lg text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteProject()}
                className="min-h-[38px] px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COLLABORATORS MODAL */}
      {showCollabModal && (
        <CollabModal
          project={project}
          currentTimeSec={playheadSec}
          onClose={() => {
            setShowCollabModal(false);
            void refreshSidebarLists();
          }}
        />
      )}
    </div>
  );
};

const NextTile: React.FC<{
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}> = ({ icon, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="group flex flex-col items-center gap-2 p-2.5 rounded-xl bg-[#16161D] hover:bg-[#1E1E28] border border-[#252531] text-center transition-colors cursor-pointer"
  >
    <div className="w-9 h-9 rounded-full bg-[#221A17] border border-[#38271E] flex items-center justify-center group-hover:scale-105 transition-transform">
      {icon}
    </div>
    <span className="text-[11px] font-medium text-[#D4D4DC] leading-tight">{label}</span>
  </button>
);
