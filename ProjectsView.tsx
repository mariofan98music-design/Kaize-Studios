import React, { useMemo, useState } from 'react';
import {
  Copy,
  Disc3,
  Edit2,
  FolderPlus,
  Globe,
  Layers,
  Lock,
  Mic,
  Radio,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { createEffect } from '../lib/audioEffects';
import {
  createStudioProject,
  deleteStudioProject,
  saveStudioProject,
} from '../lib/firestoreApi';
import { BEAT_FX_PRESETS, RAP_FX_PRESETS, SINGING_FX_PRESETS } from '../lib/presets';
import { computeProjectMixSummary, DEFAULT_PROJECT_COVER } from '../lib/projectMix';
import { formatDuration, friendlyFirebaseError, makeSafeId } from '../lib/validation';
import { StudioProject, Track } from '../types/kaize';
import { CollabModal } from './CollabModal';
import { useToast } from './Toast';

interface ProjectsViewProps {
  projects: StudioProject[];
  loading: boolean;
  onRefresh: () => void;
  onOpenProject: (project: StudioProject) => void;
  onOpenStudioDirect?: (project: StudioProject) => void;
}

type LibraryFilter = 'all' | 'mine' | 'collabs' | 'public' | 'private';
type LibrarySort = 'updated' | 'title' | 'bpm';

interface SessionTemplate {
  id: string;
  name: string;
  genre: string;
  bpm: number;
  musicalKey: string;
  description: string;
  icon: React.ReactNode;
  buildTracks: () => Track[];
}

const EMPTY_STUDIO_IMG = '/src/assets/images/kaize_studio_empty_1798627451969.jpg';

const SESSION_TEMPLATES: SessionTemplate[] = [
  {
    id: 'trap_vocal_beat',
    name: 'Trap Vocal + Beat',
    genre: 'Trap',
    bpm: 142,
    musicalKey: 'C min',
    description: 'Beat bus, Melodic Drip lead vocal chain & Stereo Ad-Lib track.',
    icon: <Mic className="w-4 h-4 text-[#FF6A00]" />,
    buildTracks: () => [
      {
        id: makeSafeId('trk'),
        name: 'Beat Instrumental',
        color: '#38BDF8',
        type: 'beat',
        volume: 0.85,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'drum_bus',
        effects: [...(BEAT_FX_PRESETS[2]?.effects || [])],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Lead Vocal (Drip)',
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
        effects: [...(RAP_FX_PRESETS[0]?.effects || [])],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Ad-Libs Wide',
        color: '#A855F7',
        type: 'vocal',
        volume: 0.78,
        pan: 0.12,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'vocal_bus',
        effects: [
          createEffect('eq', { lowCut: 220, mudFreq: 320, mudGain: -3, highCut: 8000 }),
          createEffect('chorus', { rate: 0.9, depth: 0.0026, mix: 0.28 }),
          createEffect('reverb', { decay: 2.4, preDelayMs: 36, mix: 0.18, tone: 3800 }),
          createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
        ],
        clips: [],
      },
    ],
  },
  {
    id: 'rnb_silk_acoustic',
    name: 'R&B Silk Session',
    genre: 'R&B',
    bpm: 96,
    musicalKey: 'F min',
    description: 'Warm analog sample track + Trapsoul Silk vocal & lush harmonies.',
    icon: <Sparkles className="w-4 h-4 text-[#FF8C3B]" />,
    buildTracks: () => [
      {
        id: makeSafeId('trk'),
        name: 'Music / Sample',
        color: '#F59E0B',
        type: 'instrument',
        volume: 0.82,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'master',
        effects: [...(BEAT_FX_PRESETS[2]?.effects || [])],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Lead Vocal (Silk)',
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
        effects: [...(SINGING_FX_PRESETS[0]?.effects || [])],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Harmony L/R',
        color: '#EC4899',
        type: 'vocal',
        volume: 0.72,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        monitor: false,
        inputGain: 1,
        routing: 'vocal_bus',
        effects: [
          createEffect('vocal_doubler', { spreadMs: 26, mix: 0.24 }),
          createEffect('reverb', { decay: 2.2, preDelayMs: 34, mix: 0.16, tone: 4400 }),
          createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
        ],
        clips: [],
      },
    ],
  },
  {
    id: 'rage_hyperpop',
    name: 'Rage / Hyperpop',
    genre: 'Rage',
    bpm: 156,
    musicalKey: 'G min',
    description: '808 knock bus, drums, and 0ms Rage Grit AutoPitch vocal chain.',
    icon: <Zap className="w-4 h-4 text-rose-400" />,
    buildTracks: () => [
      {
        id: makeSafeId('trk'),
        name: 'Drums & 808',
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
        effects: [...(BEAT_FX_PRESETS[0]?.effects || [])],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Rage Vocal',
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
        effects: [...(RAP_FX_PRESETS[2]?.effects || [])],
        clips: [],
      },
    ],
  },
  {
    id: 'podcast_voice',
    name: 'Podcast & Voiceover',
    genre: 'Spoken',
    bpm: 100,
    musicalKey: 'C maj',
    description: 'Broadcast clarity EQ, 3.5:1 compression, de-esser & background bed.',
    icon: <Radio className="w-4 h-4 text-emerald-400" />,
    buildTracks: () => [
      {
        id: makeSafeId('trk'),
        name: 'Host Mic',
        color: '#10B981',
        type: 'vocal',
        volume: 1.0,
        pan: 0,
        muted: false,
        solo: false,
        armed: true,
        monitor: false,
        inputGain: 1,
        routing: 'vocal_bus',
        effects: [
          createEffect('eq', { lowCut: 90, lowFreq: 140, lowGain: 1.2, mudFreq: 300, mudGain: -3.0, midFreq: 3200, midGain: 1.8, highFreq: 11000, highGain: 1.5 }),
          createEffect('compressor', { threshold: -19, ratio: 3.5, attack: 0.01, release: 0.07, makeup: 3.5 }),
          createEffect('deesser', { frequency: 6600, amount: 0.45 }),
          createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
        ],
        clips: [],
      },
      {
        id: makeSafeId('trk'),
        name: 'Intro / Bed',
        color: '#38BDF8',
        type: 'beat',
        volume: 0.55,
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
    ],
  },
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  loading,
  onRefresh,
  onOpenProject,
  onOpenStudioDirect,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();
  const [creating, setCreating] = useState(false);
  const [creatingTplId, setCreatingTplId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newBpm, setNewBpm] = useState(120);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sortBy, setSortBy] = useState<LibrarySort>('updated');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [collabProject, setCollabProject] = useState<StudioProject | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const visibleProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => {
        const isOwner = p.ownerId === profile?.uid;
        if (filter === 'mine' && !isOwner) return false;
        if (filter === 'collabs' && isOwner && p.collaboratorIds.length <= 1) return false;
        if (filter === 'collabs' && !isOwner) {
          // shared with me -> keep
        }
        if (filter === 'public' && !p.isPublic) return false;
        if (filter === 'private' && p.isPublic) return false;

        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          (p.genre || '').toLowerCase().includes(q) ||
          (p.musicalKey || '').toLowerCase().includes(q) ||
          p.ownerUsername.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.title.localeCompare(b.title);
        if (sortBy === 'bpm') return b.bpm - a.bpm;
        return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
      });
  }, [projects, profile?.uid, filter, searchQuery, sortBy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to create cloud projects.', 'error');
      return;
    }
    setCreating(true);
    try {
      const created = await createStudioProject(profile, {
        title: newTitle.trim() || 'Untitled Session',
        bpm: newBpm,
      });
      setNewTitle('');
      notify('Project created.', 'success');
      onRefresh();
      onOpenProject(created);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateFromTemplate = async (tpl: SessionTemplate) => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to create cloud projects.', 'error');
      return;
    }
    setCreatingTplId(tpl.id);
    try {
      const created = await createStudioProject(profile, {
        title: tpl.name,
        genre: tpl.genre,
        bpm: tpl.bpm,
        musicalKey: tpl.musicalKey,
        description: tpl.description,
        tracks: tpl.buildTracks(),
      });
      notify(`${tpl.name} session created.`, 'success');
      onRefresh();
      if (onOpenStudioDirect) onOpenStudioDirect(created);
      else onOpenProject(created);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setCreatingTplId(null);
    }
  };

  const handleRename = async (proj: StudioProject) => {
    if (!profile || !renameVal.trim()) return;
    try {
      await saveStudioProject(
        profile,
        { ...proj, title: renameVal.trim() },
        proj.version,
        true
      );
      setRenamingId(null);
      notify('Project renamed.', 'success');
      onRefresh();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleDuplicate = async (proj: StudioProject) => {
    if (!profile) return;
    try {
      await createStudioProject(profile, {
        title: `${proj.title} (Copy)`,
        description: proj.description,
        bpm: proj.bpm,
        timeSignature: proj.timeSignature,
        musicalKey: proj.musicalKey,
        isPublic: false,
        genre: proj.genre || 'Other',
        coverUrl: proj.coverUrl || '',
        durationSec: proj.durationSec || 0,
        tracks: proj.tracks,
      });
      notify('Project duplicated.', 'success');
      onRefresh();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleTogglePublic = async (proj: StudioProject) => {
    if (!profile || proj.ownerId !== profile.uid) return;
    try {
      await saveStudioProject(
        profile,
        { ...proj, isPublic: !proj.isPublic },
        proj.version,
        true
      );
      notify(!proj.isPublic ? 'Project is now public.' : 'Project set to private.', 'success');
      onRefresh();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleDelete = async (proj: StudioProject) => {
    if (!profile || proj.ownerId !== profile.uid) return;
    try {
      await deleteStudioProject(profile.uid, proj.id);
      notify('Project deleted.', 'success');
      onRefresh();
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Library</h1>
          <p className="text-sm text-[#8E8E99]">
            Synced sessions with stem playback, cover art, collaborator roles, and calibrated starter chains.
          </p>
        </div>

        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2">
          <input
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            maxLength={100}
            placeholder="New session title..."
            className="min-h-[42px] px-3.5 bg-[#141419] border border-[#282833] focus:border-orange-500 rounded-lg text-sm outline-none w-52"
          />
          <input
            type="number"
            min={40}
            max={260}
            value={newBpm}
            onChange={(e) => setNewBpm(Number(e.target.value) || 120)}
            className="min-h-[42px] w-20 px-2.5 bg-[#141419] border border-[#282833] focus:border-orange-500 rounded-lg text-xs font-mono tabular-nums outline-none"
            aria-label="BPM"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            {creating ? 'Creating...' : 'Create project'}
          </button>
        </form>
      </div>

      {/* Starter Session Templates Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#8E8E99] flex items-center gap-1.5">
            <Disc3 className="w-3.5 h-3.5 text-[#FF6A00]" />
            Quick-Start Templates
          </h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {SESSION_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={creatingTplId !== null}
              onClick={() => void handleCreateFromTemplate(tpl)}
              className="bg-[#121217] hover:bg-[#181820] border border-[#24242F] hover:border-[#FF6A00]/60 rounded-xl p-3.5 text-left space-y-1.5 transition-all cursor-pointer disabled:opacity-60 group"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#1B1B24] border border-[#2C2C3A] flex items-center justify-center">
                  {tpl.icon}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#8E8E99] group-hover:text-white">
                  {tpl.bpm} BPM · {tpl.musicalKey}
                </span>
              </div>
              <div className="text-sm font-semibold text-white group-hover:text-[#FF8C3B]">
                {creatingTplId === tpl.id ? 'Creating...' : tpl.name}
              </div>
              <p className="text-[11px] text-[#8E8E99] line-clamp-2 leading-relaxed">
                {tpl.description}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Search, Filter Tabs & Sort Bar */}
      {projects.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1 border-t border-[#22222A]">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: `All (${projects.length})` },
                { id: 'mine', label: 'My Projects' },
                { id: 'collabs', label: 'Collaborations' },
                { id: 'public', label: 'Public' },
                { id: 'private', label: 'Private' },
              ] as { id: LibraryFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  filter === f.id
                    ? 'bg-[#FF6A00] text-white'
                    : 'bg-[#141419] text-[#A1A1AA] hover:text-white border border-[#24242D]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, key, genre..."
                className="w-full min-h-[36px] pl-8 pr-3 bg-[#141419] border border-[#262632] focus:border-orange-500 rounded-lg text-xs text-white outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as LibrarySort)}
              aria-label="Sort projects"
              className="min-h-[36px] px-2.5 bg-[#141419] border border-[#262632] rounded-lg text-xs text-[#E4E4E7] outline-none cursor-pointer"
            >
              <option value="updated">Recent</option>
              <option value="title">A–Z</option>
              <option value="bpm">BPM</option>
            </select>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-[#121216] border border-[#24242D] animate-pulse" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="relative overflow-hidden rounded-2xl border border-[#24242D] bg-[#111115] min-h-[280px] flex items-center p-8 sm:p-12">
          {!imgFailed && (
            <img
              src={EMPTY_STUDIO_IMG}
              alt="Condenser microphone and studio headphones on dark desk"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0C] via-[#0A0A0C]/85 to-transparent" />
          <div className="relative z-10 max-w-md space-y-3">
            <h2 className="font-display text-2xl font-bold">Start your first multitrack session</h2>
            <p className="text-sm text-[#B4B4BE] leading-relaxed">
              Import beats, record vocals, mix with calibrated vocal chains, or launch a template above.
            </p>
            <button
              type="button"
              onClick={handleCreate}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-sm font-semibold cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              Create blank project
            </button>
          </div>
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="bg-[#121216] border border-[#24242D] rounded-xl p-10 text-center space-y-2">
          <h3 className="font-display text-base font-semibold text-white">No sessions match this filter</h3>
          <p className="text-xs text-[#8E8E99]">Clear your search text or switch tabs to see all sessions.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilter('all');
            }}
            className="min-h-[36px] px-4 rounded-lg bg-[#1E1E27] hover:bg-[#282834] text-xs font-medium text-white cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div key={`${filter}-${sortBy}`} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 daw-tab-in">
          {visibleProjects.map((p) => {
            const isOwner = p.ownerId === profile?.uid;
            const summary = computeProjectMixSummary(p, undefined, 24);
            const cover = p.coverUrl || DEFAULT_PROJECT_COVER;
            return (
              <div
                key={p.id}
                className="bg-[#121216] hover:border-[#343442] border border-[#24242D] rounded-xl p-4 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    onClick={() => onOpenProject(p)}
                    className="w-16 h-16 rounded-lg overflow-hidden bg-[#1A1A22] border border-[#2B2B36] shrink-0 cursor-pointer group"
                    aria-label={`Open ${p.title} track details`}
                  >
                    <img
                      src={cover}
                      alt={`${p.title} cover`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    {renamingId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          autoFocus
                          value={renameVal}
                          onChange={(e) => setRenameVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleRename(p);
                            } else if (e.key === 'Escape') {
                              setRenamingId(null);
                            }
                          }}
                          className="flex-1 min-w-0 min-h-[34px] px-2.5 bg-[#191921] border border-orange-500 rounded-md text-xs outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRename(p)}
                          className="px-2.5 min-h-[34px] rounded-md bg-[#FF6A00] text-white text-xs font-medium cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(p)}
                          className="font-display text-base font-semibold text-white hover:text-[#FF8C3B] truncate text-left cursor-pointer"
                        >
                          {p.title}
                        </button>
                        <span className="text-[11px] text-[#8E8E99] flex items-center gap-1 shrink-0">
                          {p.isPublic ? (
                            <Globe className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          {p.isPublic ? 'Public' : 'Private'}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums text-[#8E8E99]">
                      <span>{formatDuration(summary.durationSec)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.tracks.length} tracks</span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-[#8E8E99]">
                      <span>{p.genre || 'Other'}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => setCollabProject(p)}
                        className="inline-flex items-center gap-1 text-orange-300 hover:text-[#FF8C3B] cursor-pointer"
                      >
                        <Users className="w-3 h-3" />
                        {p.collaboratorIds.length}{' '}
                        {p.collaboratorIds.length === 1 ? 'member' : 'collaborators'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1F1F27]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProject(p)}
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-[#1C1C25] hover:bg-[#252532] border border-[#2E2E3B] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Open
                    </button>
                    {onOpenStudioDirect && (
                      <button
                        type="button"
                        onClick={() => onOpenStudioDirect(p)}
                        className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        Studio
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCollabProject(p)}
                      className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-lg bg-[#1C1C25] hover:bg-[#252532] border border-[#2E2E3B] text-[#FF8C3B] hover:text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      title="Invite & manage collaborators"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Collab
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(p.id);
                            setRenameVal(p.title);
                          }}
                          aria-label="Rename project"
                          className="min-w-[30px] min-h-[30px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePublic(p)}
                          aria-label="Toggle visibility"
                          className="min-w-[30px] min-h-[30px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDuplicate(p)}
                      aria-label="Duplicate project"
                      className="min-w-[30px] min-h-[30px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => handleDelete(p)}
                        aria-label="Delete project"
                        className="min-w-[30px] min-h-[30px] rounded-lg text-[#8E8E99] hover:text-red-400 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {collabProject && (
        <CollabModal
          project={collabProject}
          currentTimeSec={0}
          onClose={() => {
            setCollabProject(null);
            onRefresh();
          }}
        />
      )}
    </div>
  );
};
