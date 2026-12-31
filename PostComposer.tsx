import React, { useState } from 'react';
import {
  Disc3,
  FileAudio,
  FolderPlus,
  Layers,
  MessageSquare,
  Music,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { computeWaveformPeaks } from '../lib/audioCache';
import { createPost } from '../lib/firestoreApi';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import { friendlyFirebaseError } from '../lib/validation';
import { PostType, StudioProject } from '../types/kaize';
import { Avatar } from './Avatar';
import { useToast } from './Toast';

interface PostComposerProps {
  myProjects: StudioProject[];
  onPostCreated: () => void;
  onStartNewProject: () => void;
  initialOpen?: boolean;
  isModal?: boolean;
  onClose?: () => void;
}

const POST_OPTIONS: { type: PostType; label: string; icon: React.ReactNode }[] = [
  { type: 'song', label: 'Share a song', icon: <Music className="w-4 h-4" /> },
  { type: 'beat', label: 'Upload a beat', icon: <Disc3 className="w-4 h-4" /> },
  { type: 'video', label: 'Music video', icon: <Video className="w-4 h-4" /> },
  { type: 'update', label: 'Post update', icon: <MessageSquare className="w-4 h-4" /> },
  { type: 'project', label: 'Share project', icon: <Layers className="w-4 h-4" /> },
];

export const PostComposer: React.FC<PostComposerProps> = ({
  myProjects,
  onPostCreated,
  onStartNewProject,
  initialOpen = false,
  isModal = false,
  onClose,
}) => {
  const { profile, firebaseUser, emailVerified } = useAuth();
  const { notify } = useToast();
  const [expanded, setExpanded] = useState(initialOpen || isModal);
  const [postType, setPostType] = useState<PostType>('song');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [genre, setGenre] = useState('');
  const [bpm, setBpm] = useState('');
  const [keySignature, setKeySignature] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);

  if (!profile || !firebaseUser) return null;

  const needsMedia = postType === 'song' || postType === 'beat' || postType === 'video';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const kind = postType === 'video' ? 'video' : 'audio';
    const err = validateMediaFile(f, kind);
    if (err) {
      notify(err, 'error');
      return;
    }
    setFile(f);
    if (!title) {
      setTitle(f.name.replace(/\.[^.]+$/, '').slice(0, 80));
    }
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setGenre('');
    setBpm('');
    setKeySignature('');
    setSelectedProjectId('');
    setFile(null);
    setProgress(0);
    if (!isModal) setExpanded(false);
    onClose?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailVerified) {
      notify('Please verify your email address before publishing.', 'error');
      return;
    }
    if (!title.trim()) {
      notify('Enter a title for your post.', 'error');
      return;
    }
    if (needsMedia && !file) {
      notify(
        postType === 'video'
          ? 'Please attach a video file (MP4, MOV, or WebM).'
          : 'Please attach an audio file (WAV, MP3, M4A, AIFF, or OGG).',
        'error'
      );
      return;
    }
    if (postType === 'project' && !selectedProjectId) {
      notify('Select one of your projects to share.', 'error');
      return;
    }

    setBusy(true);
    setProgress(5);
    try {
      let mediaUrl = '';
      let mediaType = '';
      let mediaFileName = '';
      let durationSec = 0;
      let waveformPeaks: number[] = [];

      if (file && needsMedia) {
        mediaType = file.type || (postType === 'video' ? 'video/mp4' : 'audio/mpeg');
        mediaFileName = file.name;

        if (postType === 'song' || postType === 'beat') {
          try {
            const analysis = await computeWaveformPeaks(file, undefined, 96);
            waveformPeaks = analysis.peaks;
            durationSec = analysis.durationSec;
          } catch {
            // File may still play via browser HTMLAudio even if decodeAudioData fails on exotic codec
          }
        }

        mediaUrl = await uploadFileToStorage(
          `users/${firebaseUser.uid}/media`,
          file,
          file.name,
          (pct) => setProgress(pct)
        );
      }

      await createPost(profile, {
        type: postType,
        title,
        description,
        genre: genre || (postType === 'beat' ? 'Instrumental' : postType === 'update' ? 'Update' : 'Music'),
        bpm: bpm ? Number(bpm) : undefined,
        keySignature: keySignature || undefined,
        mediaUrl,
        mediaType,
        mediaFileName,
        durationSec,
        waveformPeaks,
        projectId: postType === 'project' ? selectedProjectId : '',
      });

      notify('Published to KAIZE STUDIOS.', 'success');
      resetForm();
      onPostCreated();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!expanded && !isModal) {
    return (
      <div className="bg-[#121216] border border-[#24242D] rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-3">
          <Avatar src={profile.photoURL} name={profile.displayName} size="md" />
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex-1 min-h-[44px] px-4 text-left text-sm text-[#8E8E99] hover:text-[#D4D4D8] bg-[#18181F] hover:bg-[#1E1E26] border border-[#272732] rounded-lg transition-colors cursor-pointer"
          >
            What&apos;s new in the studio, {profile.displayName.split(' ')[0]}?
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {POST_OPTIONS.map((opt) => (
            <button
              key={opt.type}
              type="button"
              onClick={() => {
                setPostType(opt.type);
                setExpanded(true);
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-[#C4C4CC] hover:text-white bg-[#18181F] hover:bg-[#23232C] border border-[#262630] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="text-orange-400">{opt.icon}</span>
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onStartNewProject}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-orange-300 hover:text-white bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            New Studio project
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#121216] border border-[#262630] rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar src={profile.photoURL} name={profile.displayName} size="sm" />
          <h3 className="font-display text-base font-semibold">What&apos;s New</h3>
        </div>
        <button
          type="button"
          onClick={resetForm}
          aria-label="Close composer"
          className="min-w-[36px] min-h-[36px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Type selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {POST_OPTIONS.map((opt) => (
          <button
            key={opt.type}
            type="button"
            onClick={() => {
              setPostType(opt.type);
              setFile(null);
            }}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              postType === opt.type
                ? 'bg-orange-500 text-white'
                : 'bg-[#191920] text-[#A1A1AA] hover:text-white border border-[#282833]'
            }`}
          >
            {opt.icon}
            {opt.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        <input
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={
            postType === 'beat'
              ? 'Beat title (e.g., Late Night 808)'
              : postType === 'song'
              ? 'Track title'
              : postType === 'video'
              ? 'Video title'
              : postType === 'project'
              ? 'Project headline'
              : 'Update title'
          }
          className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-sm outline-none"
        />

        <textarea
          rows={3}
          maxLength={1500}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add credits, studio notes, or context for listeners..."
          className="w-full px-3.5 py-2.5 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-sm outline-none resize-none"
        />

        {postType === 'project' ? (
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A1AA]">Select Studio project</label>
            {myProjects.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#18181F] border border-[#2A2A35] text-xs text-[#8E8E99] flex items-center justify-between gap-3">
                <span>No projects yet.</span>
                <button
                  type="button"
                  onClick={onStartNewProject}
                  className="text-orange-400 hover:text-orange-300 font-medium cursor-pointer"
                >
                  Create one in Studio
                </button>
              </div>
            ) : (
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  setSelectedProjectId(e.target.value);
                  const found = myProjects.find((p) => p.id === e.target.value);
                  if (found && !title) setTitle(found.title);
                }}
                className="w-full min-h-[44px] px-3 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-sm outline-none"
              >
                <option value="">Choose a project...</option>
                {myProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.bpm} BPM · {p.tracks.length} tracks)
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}

        {needsMedia && (
          <label className="flex items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-[#343442] hover:border-orange-500/60 bg-[#15151B] cursor-pointer transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              {postType === 'video' ? (
                <Video className="w-5 h-5 text-orange-400 shrink-0" />
              ) : (
                <FileAudio className="w-5 h-5 text-orange-400 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">
                  {file
                    ? file.name
                    : postType === 'video'
                    ? 'Choose video file (MP4, MOV, WebM)'
                    : 'Choose audio file (WAV, MP3, M4A, AIFF, OGG)'}
                </div>
                <div className="text-xs text-[#71717A]">
                  {file
                    ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
                    : postType === 'video'
                    ? 'Max 120 MB · Uploaded to cloud storage'
                    : 'Max 60 MB · Waveform generated automatically'}
                </div>
              </div>
            </div>
            <Upload className="w-4 h-4 text-[#8E8E99] shrink-0" />
            <input
              type="file"
              accept={
                postType === 'video'
                  ? 'video/mp4,video/quicktime,video/webm'
                  : 'audio/*,.wav,.mp3,.m4a,.aiff,.aif,.flac,.ogg,.webm'
              }
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            maxLength={40}
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            placeholder="Genre (e.g., Hip-Hop)"
            className="min-h-[42px] px-3 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-xs outline-none"
          />
          <input
            type="number"
            min={40}
            max={260}
            value={bpm}
            onChange={(e) => setBpm(e.target.value)}
            placeholder="BPM (optional)"
            className="min-h-[42px] px-3 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-xs font-mono tabular-nums outline-none"
          />
          <input
            maxLength={20}
            value={keySignature}
            onChange={(e) => setKeySignature(e.target.value)}
            placeholder="Key (e.g., C min)"
            className="min-h-[42px] px-3 bg-[#18181F] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-xs outline-none"
          />
        </div>
      </div>

      {busy && progress > 0 && (
        <div className="space-y-1">
          <div className="h-1.5 w-full bg-[#24242E] rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-500 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#8E8E99]">
            Uploading... {progress}%
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onStartNewProject}
          className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-orange-400 cursor-pointer"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          Open blank Studio project
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={resetForm}
            className="min-h-[40px] px-4 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] px-5 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>
    </form>
  );
};
