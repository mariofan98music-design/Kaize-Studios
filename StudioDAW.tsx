import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioWaveform,
  ChevronDown,
  ClipboardPaste,
  Clock,
  Cloud,
  Copy,
  Download,
  FileText,
  FolderPlus,
  GripVertical,
  Headphones,
  LayoutGrid,
  Magnet,
  Menu,
  Mic,
  Music,
  Pause,
  Piano,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  Search,
  SkipBack,
  Sliders,
  Sparkles,
  Square,
  Star,
  Trash2,
  Undo2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  audioBufferToMp3Blob,
  audioBufferToWavBlob,
  computeWaveformPeaks,
  extractPeaksFromBuffer,
  getAudioBlob,
  saveAudioBlob,
} from '../lib/audioCache';
import { buildLiveEffectChain, LiveChainHandle } from '../lib/audioEffects';
import {
  ensureAutoTuneWorklet,
  isAutoTuneWorkletReady,
  setActiveAutoTuneKey,
} from '../lib/autoTuneWorklet';
import {
  bounceTrackToBuffer,
  denoiseAudioBuffer,
  normalizeAudioBuffer,
  pitchShiftBuffer,
  reverseAudioBuffer,
  timeStretchBuffer,
} from '../lib/audioProcessing';
import { db } from '../lib/firebase';
import { saveStudioProject } from '../lib/firestoreApi';
import { MASTERING_PRESETS, MasteringPreset } from '../lib/masteringPresets';
import { BUILT_IN_PRESETS } from '../lib/presets';
import { renderSynthSample, STUDIO_SOUND_PACK } from '../lib/soundLibrary';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import {
  formatTimecode,
  friendlyFirebaseError,
  makeSafeId,
} from '../lib/validation';
import {
  AudioClip,
  AudioEffect,
  AudioPreset,
  SoundSample,
  StudioProject,
  Track,
} from '../types/kaize';
import { AddTrackModal } from './AddTrackModal';
import { AudioIOPopover, AudioIOSettings } from './AudioIOPopover';
import { AutoPitchPanel } from './AutoPitchPanel';
import { Avatar } from './Avatar';
import { CollabModal } from './CollabModal';
import { DrumMachinePanel } from './DrumMachinePanel';
import { EffectsRack } from './EffectsRack';
import { ExportModal } from './ExportModal';
import { FxPedalStrip } from './FxPedalStrip';
import { KaizeLogo } from './KaizeLogo';
import { LyricsPad } from './LyricsPad';
import { MasteringPopover } from './MasteringPopover';
import { MixerPanel } from './MixerPanel';
import { PeakMeterBar } from './PeakMeterBar';
import { RotaryKnob } from './RotaryKnob';
import { SpectrumVisualizer } from './SpectrumVisualizer';
import { ContextMenuState, StudioContextMenu } from './StudioContextMenu';
import { useToast } from './Toast';
import { VirtualKeysPanel } from './VirtualKeysPanel';

interface StudioDAWProps {
  initialProject: StudioProject;
  allProjects: StudioProject[];
  userSamples: SoundSample[];
  userPresets: AudioPreset[];
  publicPresets: AudioPreset[];
  pendingSampleImport?: {
    name: string;
    blob: Blob;
    peaks: number[];
    durationSec: number;
  } | null;
  pendingPresetImport?: AudioPreset | null;
  onClearPendingSample?: () => void;
  onClearPendingPreset?: () => void;
  onRefreshPresets: () => void;
  onSwitchProject: (project: StudioProject) => void;
  onCreateProject: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenBeatPacks: () => void;
  onBack: () => void;
  onProjectSaved: (updated: StudioProject) => void;
}

type RightDockTab = 'sounds' | 'packs' | 'presets';
type SoundFilterPill = 'all' | 'drums' | 'melodies' | 'vocals' | 'fx';

const TRACK_COLORS = ['#2DD4BF', '#FF6A00', '#38BDF8', '#A855F7', '#F43F5E', '#F59E0B'];

const MUSICAL_KEYS = [
  'C Minor',
  'C# Minor',
  'D Minor',
  'Eb Minor',
  'E Minor',
  'F Minor',
  'F# Minor',
  'G Minor',
  'Ab Minor',
  'A Minor',
  'Bb Minor',
  'B Minor',
  'C Harmonic Minor',
  'D Harmonic Minor',
  'E Harmonic Minor',
  'F Harmonic Minor',
  'G Harmonic Minor',
  'A Harmonic Minor',
  'C Pentatonic',
  'D Pentatonic',
  'E Pentatonic',
  'F Pentatonic',
  'G Pentatonic',
  'A Pentatonic',
  'C Major',
  'D Major',
  'E Major',
  'F Major',
  'G Major',
  'A Major',
  'B Major',
];

// Deterministic mini waveform bars for right dock sound rows
function getMiniWaveBars(seed: string, count = 22): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= i * 73;
    h = Math.imul(h, 16777619);
    const r = Math.abs(h % 100) / 100;
    const envelope = Math.sin((i / (count - 1)) * Math.PI);
    bars.push(Math.max(0.18, Math.min(1, (0.28 + r * 0.72) * (0.45 + 0.55 * envelope))));
  }
  return bars;
}

function getSoundAccentColor(sample: SoundSample): string {
  switch (sample.category) {
    case 'melody':
      return '#38BDF8';
    case 'sample':
      return '#A855F7';
    case 'fx':
      return '#F59E0B';
    default:
      return '#D4D4DC';
  }
}

function getSoundSubtitle(sample: SoundSample): string {
  const catMap: Record<string, string> = {
    '808': '808 · 808',
    kick: 'Drums · Kick',
    snare: 'Drums · Snare',
    hihat: 'Drums · Hi-Hat',
    percussion: 'Drums · Percussion',
    drum_kit: 'Drums · Kit',
    melody: 'Melody · Loop',
    loop: 'Drums · Loop',
    sample: 'Vocals · Chop',
    fx: 'FX · Impact',
  };
  return catMap[sample.category] || sample.packName;
}

function getTrackIcon(type: Track['type'], color: string) {
  switch (type) {
    case 'beat':
      return <LayoutGrid className="w-4 h-4" style={{ color }} />;
    case 'instrument':
      return <Piano className="w-4 h-4" style={{ color }} />;
    case 'vocal':
      return <Mic className="w-4 h-4" style={{ color }} />;
    default:
      return <AudioWaveform className="w-4 h-4" style={{ color }} />;
  }
}

export const StudioDAW: React.FC<StudioDAWProps> = ({
  initialProject,
  allProjects,
  userSamples,
  userPresets,
  publicPresets,
  pendingSampleImport,
  pendingPresetImport,
  onClearPendingSample,
  onClearPendingPreset,
  onRefreshPresets,
  onSwitchProject,
  onCreateProject,
  onOpenSearch,
  onOpenProfile,
  onOpenBeatPacks,
  onBack,
  onProjectSaved,
}) => {
  const { profile, firebaseUser, emailVerified } = useAuth();
  const { notify } = useToast();

  const [project, setProject] = useState<StudioProject>(initialProject);
  const [history, setHistory] = useState<StudioProject[]>([]);
  const [future, setFuture] = useState<StudioProject[]>([]);
  const projectRef = useRef(project);
  projectRef.current = project;
  const historyRef = useRef(history);
  historyRef.current = history;
  const futureRef = useRef(future);
  futureRef.current = future;
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>('Never');
  const [conflictProject, setConflictProject] = useState<StudioProject | null>(null);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState<StudioProject | null>(null);

  // Playback & Transport (60fps+ decoupled playhead via refs + GPU translateX)
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const playheadSecRef = useRef(0);
  const playheadLineRef = useRef<HTMLDivElement | null>(null);
  const playheadCapRef = useRef<HTMLDivElement | null>(null);
  const timecodeTextRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const trackListRef = useRef<HTMLDivElement | null>(null);
  const lanesContainerRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);
  const lastMeterTsRef = useRef(0);

  const [zoomPxPerSec, setZoomPxPerSec] = useState(48);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStart, setLoopStart] = useState(0);
  const [loopEnd, setLoopEnd] = useState(8);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [recordingTimerMode, setRecordingTimerMode] = useState<'off' | '1bar' | '2bar' | '3s' | '5s'>(() => {
    try {
      const saved = window.localStorage.getItem('kaize_rec_timer_mode');
      if (saved === 'off' || saved === '1bar' || saved === '2bar' || saved === '3s' || saved === '5s') {
        return saved;
      }
    } catch {
      // ignore
    }
    return '1bar';
  });
  const countInOn = recordingTimerMode !== 'off';
  const [countInBeat, setCountInBeat] = useState<string | number | null>(null);
  const countInAbortRef = useRef(false);
  const [preMuteVol, setPreMuteVol] = useState<number>(0.9);

  // Selection, Clipboard, Context Menu & Drag states
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    initialProject.tracks[0]?.id || ''
  );
  const [selectedClip, setSelectedClip] = useState<{ trackId: string; clipId: string } | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [clipboardClip, setClipboardClip] = useState<AudioClip | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [processingAudio, setProcessingAudio] = useState(false);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [dragTargetTrackId, setDragTargetTrackId] = useState<string | null>(null);
  const [trackDrag, setTrackDrag] = useState<{
    trackId: string;
    fromIndex: number;
    overIndex: number;
  } | null>(null);
  const trackDragRef = useRef<{
    trackId: string;
    fromIndex: number;
    overIndex: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [fileDropGhost, setFileDropGhost] = useState<{
    trackId: string;
    startTime: number;
    label: string;
  } | null>(null);
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);
  const marqueeRef = useRef<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
  } | null>(null);

  const [fxTarget, setFxTarget] = useState<'master' | string | null>(null);
  const [showMasteringMenu, setShowMasteringMenu] = useState(false);
  const [showAudioIO, setShowAudioIO] = useState(false);
  const [audioIO, setAudioIO] = useState<AudioIOSettings>({
    inputDeviceId: 'default',
    outputDeviceId: 'default',
    inputChannel: 'mono1',
    inputGain: 1.0,
    lowLatency: true,
  });
  const [activeMasterPresetId, setActiveMasterPresetId] = useState<string | null>(null);
  const [masterBypassed, setMasterBypassed] = useState(false);
  const [masterGrDb, setMasterGrDb] = useState(0);
  const [trackGrDb, setTrackGrDb] = useState<Record<string, number>>({});
  const masterDynNodesRef = useRef<DynamicsCompressorNode[]>([]);
  const livePlaybackTracksRef = useRef<
    Map<string, { gain: GainNode; pan: StereoPannerNode; chain: LiveChainHandle }>
  >(new Map());
  const livePlaybackMasterRef = useRef<{ gain: GainNode; chain: LiveChainHandle } | null>(null);
  const playbackClipsSigRef = useRef('');
  const [liveMicAnalyser, setLiveMicAnalyser] = useState<AnalyserNode | null>(null);
  const monitorStreamRef = useRef<MediaStream | null>(null);
  const monitorCleanupRef = useRef<AudioScheduledSourceNode[]>([]);
  const monitorRafRef = useRef<number | null>(null);
  const monitorSwapTimerRef = useRef<number | null>(null);
  const recRafRef = useRef<number | null>(null);
  const recOutNodeRef = useRef<AudioNode | null>(null);
  const recLiveChainRef = useRef<LiveChainHandle | null>(null);
  const monitorNodesRef = useRef<{
    source?: AudioNode;
    stereoRouter?: AudioNode;
    inputGain?: GainNode;
    fxIn?: GainNode;
    liveChain?: LiveChainHandle;
    out?: GainNode;
  }>({});
  const tracksRef = useRef(project.tracks);
  tracksRef.current = project.tracks;
  const [activeReadout, setActiveReadout] = useState<{ key: string; label: string } | null>(null);
  const [clippedTracks, setClippedTracks] = useState<Record<string, boolean>>({});
  const liveRecPeaksRef = useRef<number[]>([]);
  const liveRecRegionRef = useRef<HTMLDivElement | null>(null);
  const liveRecCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [liveRecState, setLiveRecState] = useState<{ trackId: string; startSec: number } | null>(null);
  const [showCollab, setShowCollab] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showMetroMenu, setShowMetroMenu] = useState(false);
  const [showTimerMenu, setShowTimerMenu] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const metroMenuRef = useRef<HTMLDivElement | null>(null);
  const timerMenuRef = useRef<HTMLDivElement | null>(null);
  const [showAddTrackMenu, setShowAddTrackMenu] = useState(false);
  const [showRightDock, setShowRightDock] = useState(false);
  const [showMobileDock, setShowMobileDock] = useState(false);
  const [bottomTab, setBottomTab] = useState<'mixer' | 'fx' | 'autopitch' | 'drums' | 'keys' | 'lyrics'>('mixer');
  const [bottomCollapsed, setBottomCollapsed] = useState(true);
  const dropFileInputRef = useRef<HTMLInputElement | null>(null);

  // Right Dock state
  const [rightTab, setRightTab] = useState<RightDockTab>('sounds');
  const [soundSearch, setSoundSearch] = useState('');
  const [soundFilter, setSoundFilter] = useState<SoundFilterPill>('all');
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  // Live meters
  const [trackLevels, setTrackLevels] = useState<Record<string, number>>({});
  const [masterLevelL, setMasterLevelL] = useState(0);
  const [masterLevelR, setMasterLevelR] = useState(0);
  const [masterClipped, setMasterClipped] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [masterSpectrumNode, setMasterSpectrumNode] = useState<AnalyserNode | null>(null);
  const [loadingStarter, setLoadingStarter] = useState(false);
  const tapTimesRef = useRef<number[]>([]);

  // Audio refs
  const buffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const fullPeaksRef = useRef<Map<string, { peaks: number[]; duration: number }>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const trackAnalysersRef = useRef<Map<string, AnalyserNode>>(new Map());
  const masterAnalyserLRef = useRef<AnalyserNode | null>(null);
  const masterAnalyserRRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartCtxTimeRef = useRef(0);
  const playStartOffsetRef = useRef(0);
  const metroTimerRef = useRef<number | null>(null);
  const metroBeatRef = useRef(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const recordStartPosRef = useRef(0);
  const recordTrackIdRef = useRef<string | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const loopDragRef = useRef<{
    mode: 'move' | 'start' | 'end';
    startX: number;
    origStart: number;
    origEnd: number;
  } | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'trim-left' | 'trim-right' | 'fade-in' | 'fade-out';
    trackId: string;
    currentTrackId: string;
    clipId: string;
    startX: number;
    startY: number;
    origStart: number;
    origDuration: number;
    origOffset: number;
    origFadeIn: number;
    origFadeOut: number;
    sourceDuration: number;
    looped: boolean;
    historyPushed: boolean;
  } | null>(null);
  const isMountedRef = useRef(true);

  const TRACK_ROW_HEIGHT = 78;

  // Direct DOM GPU playhead updater (60fps+ without React re-renders!)
  const applyPlayheadVisual = useCallback(
    (sec: number, zoom = zoomPxPerSec) => {
      const clamped = Math.max(0, sec);
      playheadSecRef.current = clamped;
      const px = clamped * zoom;
      if (playheadLineRef.current) {
        playheadLineRef.current.style.transform = `translate3d(${px}px, 0, 0)`;
      }
      if (playheadCapRef.current) {
        playheadCapRef.current.style.transform = `translate3d(${px}px, 0, 0)`;
      }
      if (timecodeTextRef.current) {
        timecodeTextRef.current.textContent = formatTimecode(clamped);
      }
    },
    [zoomPxPerSec]
  );

  // Sync playhead DOM transform when zoom or static playhead state updates
  useEffect(() => {
    applyPlayheadVisual(playheadSecRef.current, zoomPxPerSec);
  }, [zoomPxPerSec, applyPlayheadVisual]);

  const snapTimeSec = useCallback(
    (sec: number) => {
      if (!snapToGrid) return Math.max(0, sec);
      const beatsPerBar = Number(project.timeSignature.split('/')[0]) || 4;
      const beatSec = 60 / (project.bpm || 120);
      const subStep = beatsPerBar >= 6 ? beatSec / 3 : beatSec / 2;
      return Math.max(0, Math.round(sec / subStep) * subStep);
    },
    [project.bpm, project.timeSignature, snapToGrid]
  );

  const canEdit =
    profile?.uid === project.ownerId || project.collaboratorIds.includes(profile?.uid || '');

  useEffect(() => {
    setActiveAutoTuneKey(project.musicalKey || 'C Minor');
  }, [project.musicalKey]);

  const getAudioCtx = useCallback((): AudioContext => {
    if (!audioCtxRef.current) {
      const latencyHint = audioIO.lowLatency ? 'interactive' : 'playback';
      audioCtxRef.current = new AudioContext({ latencyHint });
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    void ensureAutoTuneWorklet(audioCtxRef.current);
    return audioCtxRef.current;
  }, [audioIO.lowLatency]);

  const playMetronomeClick = useCallback(
    (accent: boolean) => {
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(accent ? 1320 : 880, ctx.currentTime);
      gain.gain.setValueAtTime(accent ? 0.22 : 0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.05);
    },
    [getAudioCtx]
  );

  // Sync metronome click track cleanly while playing (or preview single beat on enable)
  useEffect(() => {
    if (metroTimerRef.current) {
      window.clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    }
    if (!metronomeOn || !isPlaying) return;

    const beatsPerBar = Number(project.timeSignature.split('/')[0]) || 4;
    const intervalMs = Math.max(180, (60 / (project.bpm || 120)) * 1000);
    metroBeatRef.current = 0;
    playMetronomeClick(true);

    metroTimerRef.current = window.setInterval(() => {
      metroBeatRef.current = (metroBeatRef.current + 1) % beatsPerBar;
      playMetronomeClick(metroBeatRef.current === 0);
    }, intervalMs);

    return () => {
      if (metroTimerRef.current) {
        window.clearInterval(metroTimerRef.current);
        metroTimerRef.current = null;
      }
    };
  }, [isPlaying, metronomeOn, playMetronomeClick, project.bpm, project.timeSignature]);

  useEffect(() => {
    try {
      window.localStorage.setItem('kaize_rec_timer_mode', recordingTimerMode);
    } catch {
      // ignore
    }
  }, [recordingTimerMode]);

  useEffect(() => {
    if (!showProjectMenu && !showMetroMenu && !showTimerMenu) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (showProjectMenu && projectMenuRef.current && !projectMenuRef.current.contains(target)) {
        setShowProjectMenu(false);
      }
      if (showMetroMenu && metroMenuRef.current && !metroMenuRef.current.contains(target)) {
        setShowMetroMenu(false);
      }
      if (showTimerMenu && timerMenuRef.current && !timerMenuRef.current.contains(target)) {
        setShowTimerMenu(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowProjectMenu(false);
        setShowMetroMenu(false);
        setShowTimerMenu(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showMetroMenu, showProjectMenu, showTimerMenu]);

  const mutateProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject, pushHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (pushHistory) {
          setHistory((h) => [...h.slice(-29), prev]);
          setFuture([]);
        }
        return next;
      });
      setDirty(true);
    },
    []
  );

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.length === 0) return;
    const last = h[h.length - 1];
    const current = projectRef.current;
    setHistory(h.slice(0, -1));
    setFuture((f) => [current, ...f.slice(0, 29)]);
    setProject(last);
    setDirty(true);
  }, []);

  const handleRedo = useCallback(() => {
    const f = futureRef.current;
    if (f.length === 0) return;
    const next = f[0];
    const current = projectRef.current;
    setFuture(f.slice(1));
    setHistory((h) => [...h.slice(-29), current]);
    setProject(next);
    setDirty(true);
  }, []);

  // Hydrate AudioBuffers from IndexedDB or remote Storage URLs
  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      const ctx = new AudioContext();
      for (const tr of project.tracks) {
        for (const clip of tr.clips) {
          if (buffersRef.current.has(clip.localKey)) continue;
          try {
            let blob = await getAudioBlob(clip.localKey);
            if (!blob && clip.audioUrl) {
              const res = await fetch(clip.audioUrl);
              if (res.ok) {
                blob = await res.blob();
                await saveAudioBlob(clip.localKey, blob);
              }
            }
            if (blob && active) {
              const arr = await blob.arrayBuffer();
              const decoded = await ctx.decodeAudioData(arr.slice(0));
              buffersRef.current.set(clip.localKey, decoded);
              fullPeaksRef.current.set(clip.localKey, {
                peaks: extractPeaksFromBuffer(decoded, 120),
                duration: decoded.duration,
              });
            }
          } catch (err) {
            console.warn('Could not hydrate clip buffer:', clip.name, err);
          }
        }
      }
      await ctx.close().catch(() => {});
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, [project.tracks]);

  // Live Firestore collaboration listener
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'projects', project.id),
      (snap) => {
        if (!snap.exists()) return;
        const remote = { id: snap.id, ...(snap.data() as Omit<StudioProject, 'id'>) };
        if (remote.version > project.version && remote.lastEditedBy !== profile?.uid) {
          setRemoteUpdateNotice(remote);
        }
      },
      () => {}
    );
    return unsub;
  }, [project.id, project.version, profile?.uid]);

  // Insert helper shared by pendingSampleImport and Right Dock +
  const insertClipOntoTrack = useCallback(
    async (
      name: string,
      blob: Blob,
      peaks: number[],
      durationSec: number,
      preferredTrackId?: string,
      startTimeSec?: number
    ) => {
      const localKey = makeSafeId('clip_smp');
      await saveAudioBlob(localKey, blob);
      const ctx = getAudioCtx();
      const decoded = await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
      buffersRef.current.set(localKey, decoded);
      fullPeaksRef.current.set(localKey, {
        peaks: peaks.length ? peaks : extractPeaksFromBuffer(decoded, 120),
        duration: decoded.duration,
      });

      const newClip: AudioClip = {
        id: makeSafeId('clip'),
        name: name.slice(0, 60),
        startTime: startTimeSec !== undefined ? Math.max(0, startTimeSec) : playheadSecRef.current,
        duration: durationSec || decoded.duration,
        offset: 0,
        sourceDuration: durationSec || decoded.duration,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
        localKey,
        peaks,
      };

      mutateProject((prev) => {
        const destId = preferredTrackId || selectedTrackId || prev.tracks[0]?.id;
        if (!destId || !prev.tracks.some((t) => t.id === destId)) {
          const newTr: Track = {
            id: makeSafeId('trk'),
            name: 'Samples',
            color: TRACK_COLORS[prev.tracks.length % TRACK_COLORS.length],
            type: 'audio',
            volume: 0.9,
            pan: 0,
            muted: false,
            solo: false,
            armed: false,
            monitor: false,
            inputGain: 1,
            routing: 'master',
            effects: [],
            clips: [newClip],
          };
          setSelectedTrackId(newTr.id);
          return { ...prev, tracks: [...prev.tracks, newTr] };
        }
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === destId ? { ...t, clips: [...t.clips, newClip] } : t
          ),
        };
      });
    },
    [getAudioCtx, mutateProject, selectedTrackId]
  );

  // Import sample sent from SoundsView
  useEffect(() => {
    if (!pendingSampleImport) return;
    const ingest = async () => {
      try {
        await insertClipOntoTrack(
          pendingSampleImport.name,
          pendingSampleImport.blob,
          pendingSampleImport.peaks,
          pendingSampleImport.durationSec
        );
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        onClearPendingSample?.();
      }
    };
    void ingest();
  }, [pendingSampleImport, onClearPendingSample, insertClipOntoTrack, notify]);

  // Apply preset sent from PresetsView
  useEffect(() => {
    if (!pendingPresetImport) return;
    const targetId = selectedTrackId || project.tracks[0]?.id;
    if (targetId) {
      const clonedEffects = pendingPresetImport.effects.map((e) => ({
        ...e,
        id: makeSafeId('fx'),
      }));
      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === targetId ? { ...t, effects: clonedEffects } : t
        ),
      }));
      notify(`Loaded preset "${pendingPresetImport.name}" onto active track.`, 'success');
    }
    onClearPendingPreset?.();
  }, [pendingPresetImport, onClearPendingPreset, mutateProject, notify, project.tracks, selectedTrackId]);

  const stopPlayback = useCallback(() => {
    activeNodesRef.current.forEach((node) => {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    });
    activeNodesRef.current = [];
    livePlaybackTracksRef.current.forEach((h) => h.chain.cleanup());
    livePlaybackTracksRef.current.clear();
    if (livePlaybackMasterRef.current) {
      livePlaybackMasterRef.current.chain.cleanup();
      livePlaybackMasterRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
    setTrackLevels({});
    setTrackGrDb({});
    setMasterLevelL(0);
    setMasterLevelR(0);
    setMasterGrDb(0);
    masterDynNodesRef.current = [];
  }, []);

  const getProjectClipsSig = useCallback((tracks: Track[]) => {
    return tracks
      .map(
        (t) =>
          `${t.id}:` +
          t.clips
            .map(
              (c) =>
                `${c.id}@${c.startTime.toFixed(3)}:${c.duration.toFixed(3)}:${c.offset.toFixed(3)}:${c.volume}:${c.fadeIn}:${c.fadeOut}:${c.muted ? 1 : 0}:${c.looped ? 1 : 0}`
            )
            .join(',')
      )
      .join('|');
  }, []);

  const startPlayback = useCallback(
    (startOffset: number) => {
      stopPlayback();
      const ctx = getAudioCtx();
      const curProject = projectRef.current;
      const hasAnySolo = curProject.tracks.some((t) => t.solo);
      const needsAutoTune = curProject.tracks.some((t) =>
        t.effects.some((fx) => fx.enabled && fx.type === 'pitch_correction')
      );
      if (needsAutoTune && !isAutoTuneWorkletReady(ctx)) {
        void ensureAutoTuneWorklet(ctx).then((ok) => {
          if (ok && isMountedRef.current && rafRef.current !== null) {
            startPlayback(playheadSecRef.current);
          }
        });
      }
      const cleanup: AudioScheduledSourceNode[] = [];

      const masterInput = ctx.createGain();
      masterInput.gain.value = curProject.masterVolume;
      const dynNodes: DynamicsCompressorNode[] = [];
      const activeMasterFx = masterBypassed ? [] : curProject.masterEffects;
      const masterChain = buildLiveEffectChain(ctx, masterInput, activeMasterFx, {
        bpm: curProject.bpm,
        ensureSafetyLimiter: false,
        cleanupNodes: cleanup,
        onDynamicsNode: (node) => dynNodes.push(node),
      });
      masterDynNodesRef.current = dynNodes;
      livePlaybackMasterRef.current = { gain: masterInput, chain: masterChain };
      playbackClipsSigRef.current = getProjectClipsSig(curProject.tracks);

      const splitter = ctx.createChannelSplitter(2);
      const analyserL = ctx.createAnalyser();
      const analyserR = ctx.createAnalyser();
      const specAnalyser = ctx.createAnalyser();
      analyserL.fftSize = 256;
      analyserR.fftSize = 256;
      specAnalyser.fftSize = 256;
      specAnalyser.smoothingTimeConstant = 0.78;
      masterAnalyserLRef.current = analyserL;
      masterAnalyserRRef.current = analyserR;
      setMasterSpectrumNode(specAnalyser);

      masterChain.outputNode.connect(specAnalyser);
      specAnalyser.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);
      masterChain.outputNode.connect(ctx.destination);

      trackAnalysersRef.current.clear();

      let maxEnd = 0;
      for (const track of curProject.tracks) {
        const audible = !track.muted && (!hasAnySolo || track.solo);

        // Persistent Signal Flow:
        // Clip Source -> Pre-FX Bus -> AutoPitch/EQ/Comp/DeEsser/Sat/Aux -> Safety Limiter -> Track Gain -> StereoPanner -> Master Bus
        const preFxBus = ctx.createGain();
        preFxBus.channelCount = 2;
        preFxBus.channelCountMode = 'explicit';

        const trackChain = buildLiveEffectChain(ctx, preFxBus, track.effects, {
          bpm: curProject.bpm,
          ensureSafetyLimiter: true,
          cleanupNodes: cleanup,
        });

        const trGain = ctx.createGain();
        trGain.gain.value = audible ? track.volume : 0;
        const trPan = ctx.createStereoPanner();
        trPan.pan.value = Math.max(-1, Math.min(1, track.pan));
        const trAnalyser = ctx.createAnalyser();
        trAnalyser.fftSize = 256;
        trackAnalysersRef.current.set(track.id, trAnalyser);

        trackChain.outputNode.connect(trGain);
        trGain.connect(trPan);
        trPan.connect(trAnalyser);
        trAnalyser.connect(masterInput);

        livePlaybackTracksRef.current.set(track.id, {
          gain: trGain,
          pan: trPan,
          chain: trackChain,
        });

        for (const clip of track.clips) {
          if (clip.muted) continue;
          const buf = buffersRef.current.get(clip.localKey);
          if (!buf) continue;
          const clipEnd = clip.startTime + clip.duration;
          maxEnd = Math.max(maxEnd, clipEnd);
          if (clipEnd <= startOffset) continue;

          const src = ctx.createBufferSource();
          src.buffer = buf;
          const isLooped = Boolean(clip.looped);
          if (isLooped) {
            src.loop = true;
            src.loopStart = 0;
            src.loopEnd = buf.duration;
          }

          const cg = ctx.createGain();
          cg.gain.value = clip.volume;

          const whenOffset = Math.max(0, clip.startTime - startOffset);
          const skipIntoClip = Math.max(0, startOffset - clip.startTime);
          const rawBufOffset = Math.max(0, clip.offset + skipIntoClip);
          const bufferOffset = isLooped ? rawBufOffset % Math.max(0.01, buf.duration) : rawBufOffset;
          const playDur = isLooped
            ? Math.max(0.01, clip.duration - skipIntoClip)
            : Math.max(0.01, Math.min(clip.duration - skipIntoClip, buf.duration - bufferOffset));

          if (clip.fadeIn > 0 && skipIntoClip === 0) {
            cg.gain.setValueAtTime(0.0001, ctx.currentTime + whenOffset);
            cg.gain.linearRampToValueAtTime(
              clip.volume,
              ctx.currentTime + whenOffset + Math.min(clip.fadeIn, playDur)
            );
          }
          if (clip.fadeOut > 0) {
            const fadeAt = Math.max(whenOffset, whenOffset + playDur - clip.fadeOut);
            cg.gain.setValueAtTime(clip.volume, ctx.currentTime + fadeAt);
            cg.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + whenOffset + playDur);
          }

          src.connect(cg);
          cg.connect(preFxBus);
          src.start(ctx.currentTime + whenOffset, bufferOffset, playDur);
          cleanup.push(src);
        }
      }

      activeNodesRef.current = cleanup;
      playStartCtxTimeRef.current = ctx.currentTime;
      playStartOffsetRef.current = startOffset;
      lastMeterTsRef.current = 0;
      setIsPlaying(true);

      const measurePeak = (analyser: AnalyserNode): number => {
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const a = Math.abs(data[i]);
          if (a > peak) peak = a;
        }
        return Math.min(1.15, peak * 1.15);
      };

      const tick = (nowTs: number) => {
        if (!isMountedRef.current) return;
        const elapsed = ctx.currentTime - playStartCtxTimeRef.current;
        const pos = playStartOffsetRef.current + elapsed;

        if (loopEnabled && loopEnd > loopStart + 0.25 && pos >= loopEnd) {
          startPlayback(loopStart);
          return;
        }

        // Update GPU-composited playhead transform & timecode text at 60fps+ (zero React re-renders!)
        applyPlayheadVisual(pos);

        // Throttle React meter-bar & Gain Reduction updates to ~20fps so playback stays silky smooth
        if (nowTs - lastMeterTsRef.current >= 50) {
          lastMeterTsRef.current = nowTs;
          const nextLevels: Record<string, number> = {};
          trackAnalysersRef.current.forEach((an, tid) => {
            nextLevels[tid] = measurePeak(an);
          });
          setTrackLevels(nextLevels);

          const nextGr: Record<string, number> = {};
          livePlaybackTracksRef.current.forEach((handle, tid) => {
            let minRed = 0;
            for (const cn of handle.chain.compressorNodes) {
              if (cn.reduction < minRed) minRed = cn.reduction;
            }
            if (minRed < -0.05) nextGr[tid] = minRed;
          });
          setTrackGrDb(nextGr);

          if (masterAnalyserLRef.current && masterAnalyserRRef.current) {
            const l = measurePeak(masterAnalyserLRef.current);
            const r = measurePeak(masterAnalyserRRef.current);
            setMasterLevelL(l);
            setMasterLevelR(r);
            if (l > 0.99 || r > 0.99) setMasterClipped(true);
          }

          if (masterDynNodesRef.current.length > 0) {
            let maxGr = 0;
            for (const dn of masterDynNodesRef.current) {
              if (dn.reduction < maxGr) maxGr = dn.reduction;
            }
            setMasterGrDb(maxGr);
          } else {
            setMasterGrDb(0);
          }
        }

        if (!loopEnabled && maxEnd > 0 && pos > maxEnd + 1.2) {
          stopPlayback();
          applyPlayheadVisual(0);
          setPlayheadSec(0);
          return;
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [
      applyPlayheadVisual,
      getAudioCtx,
      getProjectClipsSig,
      loopEnabled,
      loopEnd,
      loopStart,
      masterBypassed,
      stopPlayback,
    ]
  );

  // Zero-Lag Live Audio Engine Synchronization during Playback:
  // Updates track gain/pan/mute/solo, master volume, and every FX plugin parameter via setTargetAtTime(..., 0.015) without pausing.
  // Only rebuilds playback graph if FX modules are added/removed/reordered or clips are edited.
  useEffect(() => {
    if (!isPlaying) return;
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    const now = ctx.currentTime;
    const nextClipsSig = getProjectClipsSig(project.tracks);
    if (
      nextClipsSig !== playbackClipsSigRef.current ||
      livePlaybackTracksRef.current.size !== project.tracks.length
    ) {
      startPlayback(playheadSecRef.current);
      return;
    }

    const hasAnySolo = project.tracks.some((t) => t.solo);
    let needsTopologyRebuild = false;

    for (const track of project.tracks) {
      const handle = livePlaybackTracksRef.current.get(track.id);
      if (!handle) {
        needsTopologyRebuild = true;
        break;
      }
      const audible = !track.muted && (!hasAnySolo || track.solo);
      handle.gain.gain.setTargetAtTime(audible ? track.volume : 0, now, 0.015);
      handle.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, track.pan)), now, 0.015);
      if (!handle.chain.updateEffects(track.effects, project.bpm)) {
        needsTopologyRebuild = true;
      }
    }

    if (livePlaybackMasterRef.current) {
      livePlaybackMasterRef.current.gain.gain.setTargetAtTime(project.masterVolume, now, 0.015);
      const activeMasterFx = masterBypassed ? [] : project.masterEffects;
      if (!livePlaybackMasterRef.current.chain.updateEffects(activeMasterFx, project.bpm)) {
        needsTopologyRebuild = true;
      }
    }

    if (needsTopologyRebuild) {
      startPlayback(playheadSecRef.current);
    }
  }, [
    getProjectClipsSig,
    isPlaying,
    masterBypassed,
    project.bpm,
    project.masterEffects,
    project.masterVolume,
    project.tracks,
    startPlayback,
  ]);

  const handleSelectMasteringPreset = useCallback(
    (preset: MasteringPreset) => {
      const cloned = preset.effects.map((e) => ({ ...e, id: makeSafeId('fx') }));
      setActiveMasterPresetId(preset.id);
      setMasterBypassed(false);
      mutateProject((p) => ({ ...p, masterEffects: cloned }));
      notify(`Master preset applied: ${preset.name}`, 'success');
    },
    [mutateProject, notify]
  );

  const handleToggleMasterBypass = useCallback(() => {
    setMasterBypassed((prev) => {
      const next = !prev;
      notify(next ? 'Mastering A/B: Bypassed (raw mix)' : 'Mastering A/B: Engaged', 'info');
      return next;
    });
  }, [notify]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
      setPlayheadSec(playheadSecRef.current);
    } else {
      startPlayback(playheadSecRef.current);
    }
  }, [isPlaying, startPlayback, stopPlayback]);

  // Raw studio mic capture (disables browser voice-call DSP with non-failing ideal hints & safe fallbacks)
  const openRawStudioMicStream = useCallback(async () => {
    const preferredCh = audioIO.inputChannel === 'stereo' ? 2 : 1;
    const devicePart =
      audioIO.inputDeviceId && audioIO.inputDeviceId !== 'default'
        ? { deviceId: { ideal: audioIO.inputDeviceId } }
        : {};
    const studioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: { ideal: preferredCh },
      sampleRate: { ideal: 48000 },
      ...devicePart,
    };
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: studioConstraints });
    } catch {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        return navigator.mediaDevices.getUserMedia({ audio: true });
      }
    }
  }, [audioIO.inputChannel, audioIO.inputDeviceId]);

  // Center mono mic input cleanly to symmetric L+R stereo before stereo FX plugins
  const routeMicToCenteredStereo = useCallback(
    (
      ctx: AudioContext,
      stream: MediaStream,
      source: MediaStreamAudioSourceNode,
      targetNode: AudioNode
    ) => {
      const stereoBus = ctx.createGain();
      stereoBus.channelCount = 2;
      stereoBus.channelCountMode = 'explicit';
      stereoBus.channelInterpretation = 'speakers';
      stereoBus.gain.value = 1;

      const trackCh = stream.getAudioTracks()[0]?.getSettings?.().channelCount;
      const srcChCount = Math.max(1, trackCh || source.channelCount || 1);

      if (audioIO.inputChannel === 'stereo' || (audioIO.inputChannel === 'mono1' && srcChCount === 1)) {
        // W3C speakers up-mixing natively centers 1-channel mono identically into L and R
        source.connect(stereoBus);
      } else {
        const splitter = ctx.createChannelSplitter(Math.max(2, srcChCount));
        const merger = ctx.createChannelMerger(2);
        const ch = audioIO.inputChannel === 'mono2' && srcChCount >= 2 ? 1 : 0;
        source.connect(splitter);
        splitter.connect(merger, ch, 0);
        splitter.connect(merger, ch, 1);
        merger.connect(stereoBus);
      }

      stereoBus.connect(targetNode);
      return stereoBus;
    },
    [audioIO.inputChannel]
  );

  // Standalone Zero/Low-Latency Live Mic Monitoring (100% exclusive wet track output)
  const stopLiveMonitor = useCallback(() => {
    if (monitorSwapTimerRef.current) {
      window.clearTimeout(monitorSwapTimerRef.current);
      monitorSwapTimerRef.current = null;
    }
    if (monitorRafRef.current) {
      cancelAnimationFrame(monitorRafRef.current);
      monitorRafRef.current = null;
    }
    monitorCleanupRef.current.forEach((n) => {
      try {
        n.stop();
      } catch {
        // ignore
      }
    });
    monitorCleanupRef.current = [];
    try {
      monitorNodesRef.current.liveChain?.cleanup();
      monitorNodesRef.current.source?.disconnect();
      monitorNodesRef.current.stereoRouter?.disconnect();
      monitorNodesRef.current.inputGain?.disconnect();
      monitorNodesRef.current.fxIn?.disconnect();
      monitorNodesRef.current.out?.disconnect();
    } catch {
      // ignore
    }
    monitorNodesRef.current = {};
    if (monitorStreamRef.current) {
      monitorStreamRef.current.getTracks().forEach((t) => t.stop());
      monitorStreamRef.current = null;
    }
    if (!micStreamRef.current) {
      setLiveMicAnalyser(null);
      setMicLevel(0);
    }
  }, []);

  const monitoredTrack = useMemo(
    () => project.tracks.find((t) => t.monitor) || null,
    [project.tracks]
  );
  const monitoredTrackId = monitoredTrack?.id || null;

  // 1) Open/close raw studio mic stream ONLY when monitored track ID, device, channel, output sink, or recording state changes
  useEffect(() => {
    if (!monitoredTrackId || isRecording) {
      stopLiveMonitor();
      return;
    }
    let cancelled = false;
    const startMonitor = async () => {
      stopLiveMonitor();
      const targetTrack = tracksRef.current.find((t) => t.id === monitoredTrackId);
      if (!targetTrack) return;
      try {
        const stream = await openRawStudioMicStream();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        monitorStreamRef.current = stream;

        const ctx = getAudioCtx() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        await ensureAutoTuneWorklet(ctx);
        if (audioIO.outputDeviceId !== 'default' && typeof ctx.setSinkId === 'function') {
          try {
            await ctx.setSinkId(audioIO.outputDeviceId);
          } catch {
            // fallback to default output
          }
        }

        const source = ctx.createMediaStreamSource(stream);
        const trimGain = ctx.createGain();
        trimGain.channelCount = 2;
        trimGain.channelCountMode = 'explicit';
        const initialTrim = Math.min(2.2, audioIO.inputGain * (targetTrack.inputGain || 1) * 0.9);
        trimGain.gain.value = initialTrim;

        const stereoRouter = routeMicToCenteredStereo(ctx, stream, source, trimGain);

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        trimGain.connect(analyser);
        setLiveMicAnalyser(analyser);

        const cleanup: AudioScheduledSourceNode[] = [];
        const latest = tracksRef.current.find((t) => t.id === monitoredTrackId) || targetTrack;
        const fxIn = ctx.createGain();
        fxIn.channelCount = 2;
        fxIn.channelCountMode = 'explicit';
        trimGain.connect(fxIn);

        // Route exclusively 100% through track FX + -0.5dB Brickwall safety limiter (zero dry bypass path!)
        const liveChain = buildLiveEffectChain(ctx, fxIn, latest.effects, {
          bpm: projectRef.current.bpm,
          ensureSafetyLimiter: true,
          cleanupNodes: cleanup,
        });
        const outGain = ctx.createGain();
        const targetVol = Math.min(1.05, latest.volume * 0.92);
        outGain.gain.value = targetVol;

        liveChain.outputNode.connect(outGain);
        outGain.connect(ctx.destination);

        monitorCleanupRef.current = cleanup;
        monitorNodesRef.current = {
          source,
          stereoRouter,
          inputGain: trimGain,
          fxIn,
          liveChain,
          out: outGain,
        };

        const data = new Float32Array(analyser.fftSize);
        let lastUi = 0;
        const loop = (ts: number) => {
          if (cancelled || !monitorStreamRef.current) return;
          if (ts - lastUi >= 45) {
            lastUi = ts;
            analyser.getFloatTimeDomainData(data);
            let peak = 0;
            for (let i = 0; i < data.length; i++) {
              const a = Math.abs(data[i]);
              if (a > peak) peak = a;
            }
            const lvl = Math.min(1.1, peak * 1.4);
            setMicLevel(lvl);
            setTrackLevels((prev) => ({ ...prev, [monitoredTrackId]: lvl }));
            if (lvl >= 0.99) {
              setClippedTracks((prev) => (prev[monitoredTrackId] ? prev : { ...prev, [monitoredTrackId]: true }));
            }
            const compNodes = monitorNodesRef.current.liveChain?.compressorNodes || [];
            let minGr = 0;
            for (const cn of compNodes) {
              if (cn.reduction < minGr) minGr = cn.reduction;
            }
            setTrackGrDb((prev) =>
              Math.abs((prev[monitoredTrackId] || 0) - minGr) < 0.05
                ? prev
                : { ...prev, [monitoredTrackId]: minGr }
            );
          }
          monitorRafRef.current = requestAnimationFrame(loop);
        };
        monitorRafRef.current = requestAnimationFrame(loop);
      } catch (err) {
        const msg = err instanceof Error && err.message ? ` (${err.message})` : '';
        notify(`Mic monitoring unavailable${msg}. Check microphone permissions & input device.`, 'error');
        mutateProject(
          (p) => ({
            ...p,
            tracks: p.tracks.map((t) => (t.id === monitoredTrackId ? { ...t, monitor: false } : t)),
          }),
          false
        );
      }
    };
    void startMonitor();
    return () => {
      cancelled = true;
      stopLiveMonitor();
    };
  }, [
    audioIO.inputChannel,
    audioIO.inputDeviceId,
    audioIO.outputDeviceId,
    getAudioCtx,
    isRecording,
    monitoredTrackId,
    mutateProject,
    notify,
    openRawStudioMicStream,
    routeMicToCenteredStereo,
    stopLiveMonitor,
  ]);

  const monitoredFxKey = monitoredTrack ? JSON.stringify(monitoredTrack.effects) : '';
  const monitoredVolume = monitoredTrack?.volume ?? 1;
  const monitoredTrackInputGain = monitoredTrack?.inputGain ?? 1;

  // 2) Smoothly update live monitor input trim & track volume via setTargetAtTime(..., 0.015)
  useEffect(() => {
    const nodes = monitorNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!monitoredTrackId || isRecording || !nodes.inputGain || !nodes.out || !ctx) return;
    const trim = Math.min(2.2, audioIO.inputGain * monitoredTrackInputGain * 0.85);
    nodes.inputGain.gain.setTargetAtTime(trim, ctx.currentTime, 0.015);
    nodes.out.gain.setTargetAtTime(
      Math.min(1.05, monitoredVolume * 0.9),
      ctx.currentTime,
      0.015
    );
  }, [audioIO.inputGain, isRecording, monitoredTrackId, monitoredTrackInputGain, monitoredVolume]);

  // 3) Zero-lag live FX knob update via setTargetAtTime; only cross-dip rebuild if modules were added/removed/toggled
  useEffect(() => {
    const nodes = monitorNodesRef.current;
    const ctx = audioCtxRef.current;
    if (!monitoredTrackId || isRecording || !nodes.inputGain || !nodes.out || !ctx) return;
    const latest = tracksRef.current.find((t) => t.id === monitoredTrackId);
    if (!latest) return;

    if (nodes.liveChain && nodes.liveChain.updateEffects(latest.effects, project.bpm)) {
      return;
    }

    if (monitorSwapTimerRef.current) {
      window.clearTimeout(monitorSwapTimerRef.current);
      monitorSwapTimerRef.current = null;
    }

    const now = ctx.currentTime;
    const outGain = nodes.out;
    outGain.gain.setTargetAtTime(0.0001, now, 0.015);

    monitorSwapTimerRef.current = window.setTimeout(() => {
      monitorSwapTimerRef.current = null;
      const curNodes = monitorNodesRef.current;
      const curCtx = audioCtxRef.current;
      const curTrack = tracksRef.current.find((t) => t.id === monitoredTrackId);
      if (!curCtx || !curNodes.inputGain || !curNodes.out || !curTrack || !monitorStreamRef.current) return;

      monitorCleanupRef.current.forEach((n) => {
        try {
          n.stop();
        } catch {
          // ignore
        }
      });
      curNodes.liveChain?.cleanup();
      if (curNodes.fxIn) {
        try {
          curNodes.inputGain.disconnect(curNodes.fxIn);
          curNodes.fxIn.disconnect();
        } catch {
          // ignore
        }
      }

      const nextCleanup: AudioScheduledSourceNode[] = [];
      const nextFxIn = curCtx.createGain();
      nextFxIn.channelCount = 2;
      nextFxIn.channelCountMode = 'explicit';
      curNodes.inputGain.connect(nextFxIn);

      const nextLiveChain = buildLiveEffectChain(curCtx, nextFxIn, curTrack.effects, {
        bpm: projectRef.current.bpm,
        ensureSafetyLimiter: true,
        cleanupNodes: nextCleanup,
      });
      nextLiveChain.outputNode.connect(curNodes.out);

      monitorCleanupRef.current = nextCleanup;
      monitorNodesRef.current.fxIn = nextFxIn;
      monitorNodesRef.current.liveChain = nextLiveChain;

      const targetVol = Math.min(1.05, curTrack.volume * 0.9);
      curNodes.out.gain.setTargetAtTime(targetVol, curCtx.currentTime, 0.015);
    }, 24);

    return () => {
      if (monitorSwapTimerRef.current) {
        window.clearTimeout(monitorSwapTimerRef.current);
        monitorSwapTimerRef.current = null;
      }
    };
  }, [isRecording, monitoredFxKey, monitoredTrackId, project.bpm]);

  // 4) Smoothly update live recording monitor gain & FX params without interrupting capture
  useEffect(() => {
    if (!isRecording || !recordTrackIdRef.current) return;
    const ctx = audioCtxRef.current;
    const recTrack = project.tracks.find((t) => t.id === recordTrackIdRef.current);
    if (!ctx || !recTrack) return;
    if (recOutNodeRef.current instanceof GainNode) {
      recOutNodeRef.current.gain.setTargetAtTime(
        recTrack.monitor ? Math.min(1.05, recTrack.volume * 0.9) : 0,
        ctx.currentTime,
        0.015
      );
    }
    recLiveChainRef.current?.updateEffects(recTrack.effects, project.bpm);
  }, [isRecording, project.bpm, project.tracks]);

  // Helper to format linear gain into crisp dB readout
  const formatGainDb = (gain: number) =>
    gain <= 0.005 ? '-∞ dB' : `${gain >= 1 ? '+' : ''}${(20 * Math.log10(gain)).toFixed(1)} dB`;

  const formatPanLabel = (pan: number) => {
    const pct = Math.round(pan * 100);
    if (Math.abs(pct) <= 2) return 'C';
    return pct < 0 ? `L${Math.abs(pct)}` : `R${pct}`;
  };

  const cancelRecordingCountdown = useCallback(() => {
    countInAbortRef.current = true;
    setCountInBeat(null);
  }, []);

  // Real microphone recording with live canvas peak waveform drawing
  const stopRecording = useCallback(() => {
    countInAbortRef.current = true;
    setCountInBeat(null);
    if (recRafRef.current) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }
    try {
      recOutNodeRef.current?.disconnect();
    } catch {
      // ignore
    }
      recLiveChainRef.current?.cleanup();
      recLiveChainRef.current = null;
      recOutNodeRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
      setIsRecording(false);
      setLiveRecState(null);
      liveRecPeaksRef.current = [];
      setLiveMicAnalyser(null);
      setMicLevel(0);
      stopPlayback();
    }, [stopPlayback]);

    const startRecording = useCallback(async () => {
      if (countInBeat !== null) {
        cancelRecordingCountdown();
        return;
      }
      const armedTrack =
        project.tracks.find((t) => t.armed) ||
        project.tracks.find((t) => t.id === selectedTrackId) ||
        project.tracks[0];
      if (!armedTrack) {
        notify('Add a track first before recording.', 'error');
        return;
      }

      // Unlock AudioContext right inside the user gesture before any count-in delay
      const ctx = getAudioCtx() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      countInAbortRef.current = false;

      // Optional cancellable recording countdown timer (Beats or Seconds or Off)
      if (recordingTimerMode !== 'off') {
        if (recordingTimerMode === '3s' || recordingTimerMode === '5s') {
          const totalSecs = recordingTimerMode === '5s' ? 5 : 3;
          for (let s = totalSecs; s >= 1; s--) {
            if (countInAbortRef.current || !isMountedRef.current) {
              setCountInBeat(null);
              return;
            }
            setCountInBeat(`${s}s`);
            playMetronomeClick(s === totalSecs);
            await new Promise((r) => window.setTimeout(r, 1000));
          }
        } else {
          const beatsPerBar = Number(project.timeSignature.split('/')[0]) || 4;
          const totalBeats = recordingTimerMode === '2bar' ? beatsPerBar * 2 : beatsPerBar;
          const beatMs = Math.max(240, (60 / (project.bpm || 120)) * 1000);
          for (let i = 1; i <= totalBeats; i++) {
            if (countInAbortRef.current || !isMountedRef.current) {
              setCountInBeat(null);
              return;
            }
            setCountInBeat(i);
            playMetronomeClick((i - 1) % beatsPerBar === 0);
            await new Promise((r) => window.setTimeout(r, beatMs));
          }
        }
        if (countInAbortRef.current || !isMountedRef.current) {
          setCountInBeat(null);
          return;
        }
        setCountInBeat(null);
      }

      stopLiveMonitor();

      try {
        const stream = await openRawStudioMicStream();
        micStreamRef.current = stream;

        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        await ensureAutoTuneWorklet(ctx);
        if (audioIO.outputDeviceId !== 'default' && typeof ctx.setSinkId === 'function') {
          try {
            await ctx.setSinkId(audioIO.outputDeviceId);
          } catch {
            // fallback to system default
          }
        }
        const source = ctx.createMediaStreamSource(stream);
        const inputGainNode = ctx.createGain();
        inputGainNode.channelCount = 2;
        inputGainNode.channelCountMode = 'explicit';
        inputGainNode.gain.value = Math.min(2.2, audioIO.inputGain * (armedTrack.inputGain || 1) * 0.9);

        routeMicToCenteredStereo(ctx, stream, source, inputGainNode);

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        const monitorGain = ctx.createGain();
        monitorGain.gain.value = armedTrack.monitor ? 0.9 : 0;

        inputGainNode.connect(analyser);
        setLiveMicAnalyser(analyser);

        // Route live mic monitor exclusively 100% through track FX + -0.5dB Brickwall limiter
        const recCleanup: AudioScheduledSourceNode[] = [];
        const recChain = buildLiveEffectChain(ctx, inputGainNode, armedTrack.effects, {
          bpm: projectRef.current.bpm,
          ensureSafetyLimiter: true,
          cleanupNodes: recCleanup,
        });
        recChain.outputNode.connect(monitorGain);
        monitorGain.connect(ctx.destination);
        recOutNodeRef.current = monitorGain;
        recLiveChainRef.current = recChain;

        const rec = new MediaRecorder(stream);
        mediaRecorderRef.current = rec;
        micChunksRef.current = [];
        const startPos = playheadSecRef.current;
        recordStartPosRef.current = startPos;
        recordTrackIdRef.current = armedTrack.id;
        liveRecPeaksRef.current = [];
        setLiveRecState({ trackId: armedTrack.id, startSec: startPos });

        rec.ondataavailable = (evt) => {
          if (evt.data.size > 0) micChunksRef.current.push(evt.data);
        };

        rec.onstop = async () => {
          recCleanup.forEach((n) => {
            try {
              n.stop();
            } catch {
              // ignore
            }
          });
          recLiveChainRef.current?.cleanup();
          recLiveChainRef.current = null;
        const blob = new Blob(micChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        const localKey = makeSafeId('rec');
        await saveAudioBlob(localKey, blob);
        try {
          const analysis = await computeWaveformPeaks(blob, getAudioCtx(), 120);
          buffersRef.current.set(localKey, analysis.buffer);
          fullPeaksRef.current.set(localKey, {
            peaks: analysis.peaks,
            duration: analysis.buffer.duration,
          });
          const takeTrack = tracksRef.current.find((t) => t.id === recordTrackIdRef.current);
          const takeNum = (takeTrack?.clips.length || 0) + 1;

          let audioUrl = '';
          if (firebaseUser && emailVerified) {
            uploadFileToStorage(`projects/${project.id}/audio`, blob, `take_${takeNum}.webm`)
              .then((url) => {
                setProject((prev) => ({
                  ...prev,
                  tracks: prev.tracks.map((tr) => ({
                    ...tr,
                    clips: tr.clips.map((c) => (c.localKey === localKey ? { ...c, audioUrl: url } : c)),
                  })),
                }));
              })
              .catch(() => {});
          }

          const newClip: AudioClip = {
            id: makeSafeId('clip'),
            name: `${armedTrack.name} Take ${takeNum}`,
            startTime: recordStartPosRef.current,
            duration: analysis.durationSec,
            offset: 0,
            sourceDuration: analysis.durationSec,
            volume: 1,
            fadeIn: 0.02,
            fadeOut: 0.02,
            localKey,
            audioUrl,
            peaks: analysis.peaks,
          };

          mutateProject((prev) => ({
            ...prev,
            tracks: prev.tracks.map((t) =>
              t.id === recordTrackIdRef.current ? { ...t, clips: [...t.clips, newClip] } : t
            ),
          }));
          notify(`Recorded Take ${takeNum} (${analysis.durationSec.toFixed(1)}s).`, 'success');
        } catch (err) {
          notify(friendlyFirebaseError(err), 'error');
        }
      };

      const data = new Float32Array(analyser.fftSize);
      let lastPeakSample = 0;
      const meterLoop = (ts: number) => {
        if (!micStreamRef.current) return;
        analyser.getFloatTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const a = Math.abs(data[i]);
          if (a > peak) peak = a;
        }
        const lvl = Math.min(1.1, peak * 1.65);
        setMicLevel(lvl);
        setTrackLevels((prev) => ({ ...prev, [armedTrack.id]: lvl }));
        if (lvl >= 0.99) {
          setClippedTracks((prev) => (prev[armedTrack.id] ? prev : { ...prev, [armedTrack.id]: true }));
        }

        // Sample real-time peak bars into live canvas clip region growing with playhead
        if (ts - lastPeakSample >= 40) {
          lastPeakSample = ts;
          liveRecPeaksRef.current.push(Math.max(0.06, Math.min(1, peak * 2.2)));
          const dur = Math.max(0.15, playheadSecRef.current - recordStartPosRef.current);
          const clipWidthPx = Math.max(12, Math.round(dur * zoomPxPerSec));
          if (liveRecRegionRef.current) {
            liveRecRegionRef.current.style.width = `${clipWidthPx}px`;
          }
          const canvas = liveRecCanvasRef.current;
          if (canvas) {
            if (Math.abs(canvas.width - clipWidthPx) > 8) {
              canvas.width = Math.min(2400, clipWidthPx);
            }
            const cCtx = canvas.getContext('2d');
            if (cCtx) {
              const peaks = liveRecPeaksRef.current;
              const w = canvas.width;
              const h = canvas.height;
              cCtx.clearRect(0, 0, w, h);
              const count = peaks.length;
              const step = w / Math.max(1, count);
              const barW = Math.max(1.5, Math.min(4, step - 1));
              cCtx.fillStyle = '#FB923C';
              for (let i = 0; i < count; i++) {
                const bh = Math.max(3, peaks[i] * (h - 6));
                const x = i * step;
                cCtx.fillRect(x, (h - bh) / 2, barW, bh);
              }
            }
          }
        }

        recRafRef.current = requestAnimationFrame(meterLoop);
      };

      rec.start(100);
      setIsRecording(true);
      recRafRef.current = requestAnimationFrame(meterLoop);
      startPlayback(startPos);
    } catch (err) {
      const msg = err instanceof Error && err.message ? ` (${err.message})` : '';
      notify(`Microphone access unavailable${msg}. Check browser permissions & input device.`, 'error');
    }
  }, [
    audioIO.inputGain,
    audioIO.outputDeviceId,
    cancelRecordingCountdown,
    countInBeat,
    emailVerified,
    firebaseUser,
    getAudioCtx,
    mutateProject,
    notify,
    openRawStudioMicStream,
    playMetronomeClick,
    project.bpm,
    project.id,
    project.timeSignature,
    project.tracks,
    recordingTimerMode,
    routeMicToCenteredStereo,
    selectedTrackId,
    startPlayback,
    stopLiveMonitor,
    zoomPxPerSec,
  ]);

  // Import local audio file onto any track lane & exact bar position
  const importAudioFile = async (file: File, targetTrackId?: string, startTimeSec?: number) => {
    const err = validateMediaFile(file, 'audio');
    if (err) {
      notify(err, 'error');
      return;
    }
    try {
      const localKey = makeSafeId('imp');
      await saveAudioBlob(localKey, file);
      const analysis = await computeWaveformPeaks(file, getAudioCtx(), 120);
      buffersRef.current.set(localKey, analysis.buffer);
      fullPeaksRef.current.set(localKey, {
        peaks: analysis.peaks,
        duration: analysis.buffer.duration,
      });

      let audioUrl = '';
      if (firebaseUser && emailVerified) {
        try {
          audioUrl = await uploadFileToStorage(`projects/${project.id}/audio`, file, file.name);
        } catch {
          notify('Loaded locally in Studio (cloud sync requires Storage rules).', 'info');
        }
      }

      const dropPos = startTimeSec !== undefined ? Math.max(0, startTimeSec) : playheadSecRef.current;
      const clip: AudioClip = {
        id: makeSafeId('clip'),
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 60),
        startTime: dropPos,
        duration: analysis.durationSec,
        offset: 0,
        sourceDuration: analysis.durationSec,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
        localKey,
        audioUrl,
        peaks: analysis.peaks,
      };

      mutateProject((prev) => {
        const destId = targetTrackId || selectedTrackId || prev.tracks[0]?.id;
        if (!destId) {
          const created: Track = {
            id: makeSafeId('trk'),
            name: clip.name.slice(0, 24),
            color: TRACK_COLORS[0],
            type: 'beat',
            volume: 0.9,
            pan: 0,
            muted: false,
            solo: false,
            armed: false,
            monitor: false,
            inputGain: 1,
            routing: 'master',
            effects: [],
            clips: [clip],
          };
          setSelectedTrackId(created.id);
          return { ...prev, tracks: [created] };
        }
        return {
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === destId ? { ...t, clips: [...t.clips, clip] } : t
          ),
        };
      });
      notify(`Imported "${file.name}" (${analysis.durationSec.toFixed(1)}s).`, 'success');
    } catch (importErr) {
      notify(friendlyFirebaseError(importErr), 'error');
    }
  };

  // Save to Firestore
  const handleSave = useCallback(async () => {
    if (!profile) return;
    if (!emailVerified) {
      notify('Verify your email to save cloud changes.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await saveStudioProject(
        profile,
        project,
        project.version,
        profile.uid === project.ownerId
      );
      if (res.conflict) {
        setConflictProject(res.conflict);
        notify('Another collaborator saved a newer version.', 'info');
      } else {
        const updated = { ...project, version: res.version };
        setProject(updated);
        setDirty(false);
        setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        onProjectSaved(updated);
        notify(`Saved to cloud (v${res.version}).`, 'success');
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setSaving(false);
    }
  }, [emailVerified, notify, onProjectSaved, profile, project]);

  // Clip Editing, Clipboard & Real Web Audio DSP Actions
  const splitSelectedClip = useCallback(
    (target?: { trackId: string; clipId: string }) => {
      const splitAt = playheadSecRef.current;
      let resolvedRef = target || selectedClip;

      // Auto-resolve clip under playhead if none explicitly selected
      if (!resolvedRef) {
        const activeTr = project.tracks.find((t) => t.id === selectedTrackId);
        const onActive = activeTr?.clips.find(
          (c) => splitAt > c.startTime + 0.08 && splitAt < c.startTime + c.duration - 0.08
        );
        if (activeTr && onActive) {
          resolvedRef = { trackId: activeTr.id, clipId: onActive.id };
        } else {
          for (const tr of project.tracks) {
            const hit = tr.clips.find(
              (c) => splitAt > c.startTime + 0.08 && splitAt < c.startTime + c.duration - 0.08
            );
            if (hit) {
              resolvedRef = { trackId: tr.id, clipId: hit.id };
              break;
            }
          }
        }
      }

      if (!resolvedRef) {
        notify('Place the playhead inside a clip to split it.', 'info');
        return;
      }

      const targetTr = project.tracks.find((t) => t.id === resolvedRef!.trackId);
      const targetClip = targetTr?.clips.find((c) => c.id === resolvedRef!.clipId);
      if (!targetClip) return;
      if (
        splitAt <= targetClip.startTime + 0.08 ||
        splitAt >= targetClip.startTime + targetClip.duration - 0.08
      ) {
        notify('Move the playhead inside the clip to split it.', 'info');
        return;
      }

      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => {
          if (t.id !== resolvedRef!.trackId) return t;
          const idx = t.clips.findIndex((c) => c.id === resolvedRef!.clipId);
          if (idx === -1) return t;
          const c = t.clips[idx];
          const splitOffset = splitAt - c.startTime;
          const fullInfo = fullPeaksRef.current.get(c.localKey);
          const fullDuration =
            buffersRef.current.get(c.localKey)?.duration ||
            fullInfo?.duration ||
            c.sourceDuration ||
            c.offset + c.duration;
          const fullPeaks = fullInfo?.peaks || c.peaks;

          const left: AudioClip = {
            ...c,
            duration: splitOffset,
            sourceDuration: fullDuration,
            peaks: fullPeaks,
          };
          const right: AudioClip = {
            ...c,
            id: makeSafeId('clip'),
            name: `${c.name} (2)`,
            startTime: splitAt,
            offset: c.offset + splitOffset,
            duration: c.duration - splitOffset,
            sourceDuration: fullDuration,
            peaks: fullPeaks,
          };
          const nextClips = [...t.clips];
          nextClips.splice(idx, 1, left, right);
          return { ...t, clips: nextClips };
        }),
      }));
      notify(`Split "${targetClip.name}" at ${formatTimecode(splitAt)}.`, 'success');
    },
    [mutateProject, notify, project.tracks, selectedClip, selectedTrackId]
  );

  const duplicateSelectedClip = useCallback(
    (target?: { trackId: string; clipId: string }) => {
      const ref = target || selectedClip;
      const ids = selectedClipIds.size > 0 && !target ? selectedClipIds : ref ? new Set([ref.clipId]) : new Set<string>();
      if (ids.size === 0) return;
      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => {
          const copies: AudioClip[] = [];
          t.clips.forEach((orig) => {
            if (!ids.has(orig.id)) return;
            copies.push({
              ...orig,
              id: makeSafeId('clip'),
              name: `${orig.name} Copy`,
              startTime: orig.startTime + orig.duration + 0.05,
            });
          });
          return copies.length ? { ...t, clips: [...t.clips, ...copies] } : t;
        }),
      }));
    },
    [mutateProject, selectedClip, selectedClipIds]
  );

  const deleteSelectedClip = useCallback(
    (target?: { trackId: string; clipId: string }) => {
      const ref = target || selectedClip;
      const ids = selectedClipIds.size > 0 && !target ? selectedClipIds : ref ? new Set([ref.clipId]) : new Set<string>();
      if (ids.size === 0) return;
      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({
          ...t,
          clips: t.clips.filter((c) => !ids.has(c.id)),
        })),
      }));
      setSelectedClip(null);
      setSelectedClipIds(new Set());
    },
    [mutateProject, selectedClip, selectedClipIds]
  );

  const copySelectedClip = useCallback(
    (target?: { trackId: string; clipId: string }) => {
      const ref = target || selectedClip;
      if (!ref) return;
      const tr = project.tracks.find((t) => t.id === ref.trackId);
      const cl = tr?.clips.find((c) => c.id === ref.clipId);
      if (!cl) return;
      setClipboardClip({ ...cl });
      notify(`Copied "${cl.name}". Press ⌘/Ctrl+V to paste at playhead.`, 'info');
    },
    [notify, project.tracks, selectedClip]
  );

  const cutSelectedClip = useCallback(
    (target?: { trackId: string; clipId: string }) => {
      const ref = target || selectedClip;
      if (!ref) return;
      const tr = project.tracks.find((t) => t.id === ref.trackId);
      const cl = tr?.clips.find((c) => c.id === ref.clipId);
      if (!cl) return;
      setClipboardClip({ ...cl });
      deleteSelectedClip(ref);
      notify(`Cut "${cl.name}".`, 'info');
    },
    [deleteSelectedClip, notify, project.tracks, selectedClip]
  );

  const pasteClipAtPlayhead = useCallback(() => {
    if (!clipboardClip) return;
    const destTrackId = selectedTrackId || project.tracks[0]?.id;
    if (!destTrackId) return;
    const pasted: AudioClip = {
      ...clipboardClip,
      id: makeSafeId('clip'),
      startTime: snapTimeSec(playheadSecRef.current),
    };
    mutateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) =>
        t.id === destTrackId ? { ...t, clips: [...t.clips, pasted] } : t
      ),
    }));
    setSelectedClip({ trackId: destTrackId, clipId: pasted.id });
    setSelectedClipIds(new Set([pasted.id]));
    notify(`Pasted "${pasted.name}".`, 'success');
  }, [clipboardClip, mutateProject, notify, project.tracks, selectedTrackId, snapTimeSec]);

  const updateClipProps = useCallback(
    (trackId: string, clipId: string, patch: Partial<AudioClip>) => {
      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId
            ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)) }
            : t
        ),
      }));
    },
    [mutateProject]
  );

  const processClipAudio = useCallback(
    async (
      trackId: string,
      clipId: string,
      label: string,
      processor: (buf: AudioBuffer, ctx: AudioContext) => Promise<AudioBuffer> | AudioBuffer,
      metaPatch?: (nextBuf: AudioBuffer, prevClip: AudioClip) => Partial<AudioClip>
    ) => {
      const tr = project.tracks.find((t) => t.id === trackId);
      const cl = tr?.clips.find((c) => c.id === clipId);
      if (!cl) return;
      const srcBuf = buffersRef.current.get(cl.localKey);
      if (!srcBuf) {
        notify('Audio buffer is still loading — try again in a moment.', 'info');
        return;
      }
      setProcessingAudio(true);
      try {
        const ctx = getAudioCtx();
        const nextBuf = await processor(srcBuf, ctx);
        const newKey = makeSafeId('dsp');
        const wavBlob = audioBufferToWavBlob(nextBuf, 16);
        await saveAudioBlob(newKey, wavBlob);
        buffersRef.current.set(newKey, nextBuf);
        const nextPeaks = extractPeaksFromBuffer(nextBuf, 120);
        fullPeaksRef.current.set(newKey, { peaks: nextPeaks, duration: nextBuf.duration });
        const extra = metaPatch ? metaPatch(nextBuf, cl) : {};

        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === trackId
              ? {
                  ...t,
                  clips: t.clips.map((c) =>
                    c.id === clipId
                      ? {
                          ...c,
                          localKey: newKey,
                          peaks: nextPeaks,
                          sourceDuration: nextBuf.duration,
                          ...extra,
                        }
                      : c
                  ),
                }
              : t
          ),
        }));
        notify(`${label} applied to "${cl.name}".`, 'success');
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        setProcessingAudio(false);
      }
    },
    [getAudioCtx, mutateProject, notify, project.tracks]
  );

  // Track Management & Bounce/Export Actions
  const reorderTrack = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || toIndex < 0) return;
      mutateProject((prev) => {
        if (fromIndex >= prev.tracks.length || toIndex >= prev.tracks.length) return prev;
        const nextTracks = [...prev.tracks];
        const [moved] = nextTracks.splice(fromIndex, 1);
        nextTracks.splice(toIndex, 0, moved);
        return { ...prev, tracks: nextTracks };
      });
    },
    [mutateProject]
  );

  const duplicateTrack = useCallback(
    (trackId: string) => {
      mutateProject((prev) => {
        const idx = prev.tracks.findIndex((t) => t.id === trackId);
        if (idx === -1) return prev;
        const src = prev.tracks[idx];
        const copy: Track = {
          ...src,
          id: makeSafeId('trk'),
          name: `${src.name} Copy`,
          clips: src.clips.map((c) => ({ ...c, id: makeSafeId('clip') })),
          effects: src.effects.map((e) => ({ ...e, id: makeSafeId('fx') })),
        };
        const nextTracks = [...prev.tracks];
        nextTracks.splice(idx + 1, 0, copy);
        setSelectedTrackId(copy.id);
        return { ...prev, tracks: nextTracks };
      });
      notify('Track duplicated.', 'success');
    },
    [mutateProject, notify]
  );

  const clearTrack = useCallback(
    (trackId: string) => {
      mutateProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, clips: [] } : t)),
      }));
      setSelectedClip((prev) => (prev?.trackId === trackId ? null : prev));
      notify('Cleared all clips from track.', 'info');
    },
    [mutateProject, notify]
  );

  const deleteTrack = useCallback(
    (trackId: string) => {
      mutateProject((prev) => {
        if (prev.tracks.length <= 1) return prev;
        const remaining = prev.tracks.filter((t) => t.id !== trackId);
        setSelectedTrackId(remaining[0]?.id || '');
        return { ...prev, tracks: remaining };
      });
      setSelectedClip((prev) => (prev?.trackId === trackId ? null : prev));
      notify('Track deleted.', 'info');
    },
    [mutateProject, notify]
  );

  const freezeBounceTrack = useCallback(
    async (trackId: string) => {
      const tr = project.tracks.find((t) => t.id === trackId);
      if (!tr || tr.clips.length === 0) return;
      setProcessingAudio(true);
      try {
        const rendered = await bounceTrackToBuffer(tr, buffersRef.current);
        const wavBlob = audioBufferToWavBlob(rendered, 16);
        const localKey = makeSafeId('bounce');
        await saveAudioBlob(localKey, wavBlob);
        buffersRef.current.set(localKey, rendered);
        const peaks = extractPeaksFromBuffer(rendered, 120);
        fullPeaksRef.current.set(localKey, { peaks, duration: rendered.duration });
        const bouncedClip: AudioClip = {
          id: makeSafeId('clip'),
          name: `${tr.name} (Bounced)`,
          startTime: 0,
          duration: rendered.duration,
          offset: 0,
          sourceDuration: rendered.duration,
          volume: 1,
          fadeIn: 0,
          fadeOut: 0,
          localKey,
          peaks,
        };
        mutateProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === trackId
              ? { ...t, clips: [bouncedClip], effects: [], volume: 1, pan: 0 }
              : t
          ),
        }));
        notify(`Bounced "${tr.name}" into a single stereo stem!`, 'success');
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        setProcessingAudio(false);
      }
    },
    [mutateProject, notify, project.tracks]
  );

  const exportTrackAudio = useCallback(
    async (trackId: string, format: 'wav' | 'mp3') => {
      const tr = project.tracks.find((t) => t.id === trackId);
      if (!tr || tr.clips.length === 0) return;
      setProcessingAudio(true);
      try {
        const rendered = await bounceTrackToBuffer(tr, buffersRef.current);
        const blob =
          format === 'mp3'
            ? await audioBufferToMp3Blob(rendered, 192)
            : audioBufferToWavBlob(rendered, 16);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${tr.name.replace(/[^a-zA-Z0-9_\-]/g, '_')}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
        notify(`Exported "${tr.name}.${format}".`, 'success');
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        setProcessingAudio(false);
      }
    },
    [notify, project.tracks]
  );

  // Right Dock sound preview, add, download
  const stopSamplePreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewingId(null);
  };

  const resolveSampleAudio = async (sample: SoundSample) => {
    if (sample.synthType) {
      const rendered = await renderSynthSample(sample.synthType);
      return {
        blob: rendered.blob,
        peaks: rendered.peaks,
        durationSec: rendered.durationSec,
      };
    }
    if (sample.localKey) {
      const local = await getAudioBlob(sample.localKey);
      if (local) {
        const res = await computeWaveformPeaks(local, undefined, 64);
        return { blob: local, peaks: res.peaks, durationSec: res.durationSec };
      }
    }
    if (sample.audioUrl) {
      const resp = await fetch(sample.audioUrl);
      const blob = await resp.blob();
      const res = await computeWaveformPeaks(blob, undefined, 64);
      return { blob, peaks: res.peaks, durationSec: res.durationSec };
    }
    throw new Error('Sample audio unavailable.');
  };

  const handlePreviewSample = async (sample: SoundSample) => {
    if (previewingId === sample.id) {
      stopSamplePreview();
      return;
    }
    stopSamplePreview();
    setPreviewingId(sample.id);
    try {
      let src = '';
      if (sample.synthType) {
        const { blob } = await renderSynthSample(sample.synthType);
        src = URL.createObjectURL(blob);
        previewUrlRef.current = src;
      } else if (sample.audioUrl) {
        src = sample.audioUrl;
      } else if (sample.localKey) {
        const local = await getAudioBlob(sample.localKey);
        if (local) {
          src = URL.createObjectURL(local);
          previewUrlRef.current = src;
        }
      }
      if (!src) throw new Error('Audio preview unavailable.');
      const el = new Audio(src);
      previewAudioRef.current = el;
      el.onended = () => stopSamplePreview();
      await el.play();
    } catch (err) {
      stopSamplePreview();
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleAddDockSample = async (sample: SoundSample) => {
    setLoadingSampleId(sample.id);
    try {
      const data = await resolveSampleAudio(sample);
      // Route smartly to matching track if present
      const matchTrack =
        (sample.category === '808' && project.tracks.find((t) => /808|bass/i.test(t.name))) ||
        (sample.category === 'melody' &&
          project.tracks.find((t) => t.type === 'instrument' || /key|melod|synth/i.test(t.name))) ||
        (sample.category === 'sample' &&
          project.tracks.find((t) => t.type === 'vocal' || /vocal/i.test(t.name))) ||
        (['kick', 'snare', 'hihat', 'percussion', 'drum_kit', 'loop'].includes(sample.category) &&
          project.tracks.find((t) => t.type === 'beat' || /drum|beat/i.test(t.name))) ||
        project.tracks.find((t) => t.id === selectedTrackId) ||
        project.tracks[0];

      await insertClipOntoTrack(
        sample.name,
        data.blob,
        data.peaks,
        data.durationSec,
        matchTrack?.id
      );
      if (matchTrack) setSelectedTrackId(matchTrack.id);
      notify(`Added "${sample.name}" to ${matchTrack?.name || 'timeline'}.`, 'success');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setLoadingSampleId(null);
    }
  };

  const handleDownloadSample = async (sample: SoundSample) => {
    try {
      const data = await resolveSampleAudio(sample);
      const url = URL.createObjectURL(data.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sample.name.replace(/[^a-zA-Z0-9_\-]/g, '_')}.wav`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  // Drag / trim clips horizontally AND vertically across tracks + live snap guide
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      // 1) Ruler / Playhead smooth scrubbing
      if (isScrubbingRef.current && rulerRef.current) {
        const rect = rulerRef.current.getBoundingClientRect();
        const rawSec = Math.max(0, (e.clientX - rect.left) / zoomPxPerSec);
        const snapped = snapTimeSec(rawSec);
        applyPlayheadVisual(snapped);
        if (snapToGrid) setSnapGuideSec(snapped);
        return;
      }

      // 1b) Loop Bracket Dragging in Bar Ruler
      const ld = loopDragRef.current;
      if (ld) {
        const dt = (e.clientX - ld.startX) / zoomPxPerSec;
        if (ld.mode === 'move') {
          const span = Math.max(0.5, ld.origEnd - ld.origStart);
          const nextStart = snapTimeSec(Math.max(0, ld.origStart + dt));
          setLoopStart(nextStart);
          setLoopEnd(nextStart + span);
          setSnapGuideSec(nextStart);
        } else if (ld.mode === 'start') {
          const nextStart = Math.min(ld.origEnd - 0.5, snapTimeSec(Math.max(0, ld.origStart + dt)));
          setLoopStart(nextStart);
          setSnapGuideSec(nextStart);
        } else {
          const nextEnd = Math.max(ld.origStart + 0.5, snapTimeSec(ld.origEnd + dt));
          setLoopEnd(nextEnd);
          setSnapGuideSec(nextEnd);
        }
        return;
      }

      // 2) Vertical Track Reordering
      const td = trackDragRef.current;
      if (td && trackListRef.current) {
        const dy = e.clientY - td.startY;
        if (Math.abs(dy) > 5) td.moved = true;
        if (!td.moved) return;
        const listRect = trackListRef.current.getBoundingClientRect();
        const relY = e.clientY - listRect.top;
        const rawIdx = Math.floor(relY / TRACK_ROW_HEIGHT);
        const overIdx = Math.max(0, Math.min(project.tracks.length - 1, rawIdx));
        if (overIdx !== td.overIndex) {
          td.overIndex = overIdx;
          setTrackDrag({ trackId: td.trackId, fromIndex: td.fromIndex, overIndex: overIdx });
        } else if (!trackDrag) {
          setTrackDrag({ trackId: td.trackId, fromIndex: td.fromIndex, overIndex: overIdx });
        }
        return;
      }

      // 3) Marquee Box Selection
      const mq = marqueeRef.current;
      if (mq && lanesContainerRef.current) {
        const rect = lanesContainerRef.current.getBoundingClientRect();
        const nextMq = {
          ...mq,
          curX: Math.max(0, e.clientX - rect.left),
          curY: Math.max(0, e.clientY - rect.top),
        };
        marqueeRef.current = nextMq;
        setMarquee(nextMq);

        const minX = Math.min(nextMq.startX, nextMq.curX);
        const maxX = Math.max(nextMq.startX, nextMq.curX);
        const minY = Math.min(nextMq.startY, nextMq.curY);
        const maxY = Math.max(nextMq.startY, nextMq.curY);
        const hits = new Set<string>();
        project.tracks.forEach((tr, rowIdx) => {
          const rTop = rowIdx * TRACK_ROW_HEIGHT;
          const rBot = rTop + TRACK_ROW_HEIGHT;
          if (rBot < minY || rTop > maxY) return;
          tr.clips.forEach((cl) => {
            const cLeft = cl.startTime * zoomPxPerSec;
            const cRight = cLeft + Math.max(24, cl.duration * zoomPxPerSec);
            if (cRight >= minX && cLeft <= maxX) hits.add(cl.id);
          });
        });
        setSelectedClipIds(hits);
        return;
      }

      // 4) Clip move (horizontal + cross-track vertical!), trim left/right, loop extend & fade handles
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = e.clientX - ds.startX;
      const dt = dx / zoomPxPerSec;

      if (!ds.historyPushed && Math.abs(dx) > 2) {
        setHistory((h) => [...h.slice(-29), projectRef.current]);
        setFuture([]);
        ds.historyPushed = true;
      }

      if (ds.mode === 'move') {
        const nextStart = snapTimeSec(Math.max(0, ds.origStart + dt));
        setSnapGuideSec(nextStart);
        setActiveReadout({ key: `clip_${ds.clipId}`, label: formatTimecode(nextStart) });

        let destTrackId = ds.currentTrackId;
        if (lanesContainerRef.current) {
          const rect = lanesContainerRef.current.getBoundingClientRect();
          const rowIdx = Math.floor((e.clientY - rect.top) / TRACK_ROW_HEIGHT);
          if (rowIdx >= 0 && rowIdx < project.tracks.length) {
            destTrackId = project.tracks[rowIdx].id;
          }
        }
        setDragTargetTrackId(destTrackId !== ds.trackId ? destTrackId : null);

        setProject((prev) => {
          if (destTrackId === ds.currentTrackId) {
            return {
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id !== ds.currentTrackId
                  ? t
                  : {
                      ...t,
                      clips: t.clips.map((c) =>
                        c.id === ds.clipId ? { ...c, startTime: nextStart } : c
                      ),
                    }
              ),
            };
          }
          let movingClip: AudioClip | null = null;
          const stripped = prev.tracks.map((t) => {
            if (t.id !== ds.currentTrackId) return t;
            const found = t.clips.find((c) => c.id === ds.clipId);
            if (found) movingClip = { ...found, startTime: nextStart };
            return { ...t, clips: t.clips.filter((c) => c.id !== ds.clipId) };
          });
          if (!movingClip) return prev;
          const placed = movingClip;
          return {
            ...prev,
            tracks: stripped.map((t) =>
              t.id === destTrackId ? { ...t, clips: [...t.clips, placed] } : t
            ),
          };
        });
        ds.currentTrackId = destTrackId;
        setSelectedClip({ trackId: destTrackId, clipId: ds.clipId });
        setSelectedTrackId(destTrackId);
        setDirty(true);
        return;
      }

      // Interactive Fade In / Fade Out corner handles
      if (ds.mode === 'fade-in') {
        const nextFade = Math.max(0, Math.min(ds.origDuration * 0.5, Number((ds.origFadeIn + dt).toFixed(2))));
        setActiveReadout({ key: `clip_${ds.clipId}`, label: `Fade In ${nextFade.toFixed(2)}s` });
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== ds.currentTrackId
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) => (c.id === ds.clipId ? { ...c, fadeIn: nextFade } : c)),
                }
          ),
        }));
        setDirty(true);
        return;
      }

      if (ds.mode === 'fade-out') {
        const nextFade = Math.max(0, Math.min(ds.origDuration * 0.5, Number((ds.origFadeOut - dt).toFixed(2))));
        setActiveReadout({ key: `clip_${ds.clipId}`, label: `Fade Out ${nextFade.toFixed(2)}s` });
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== ds.currentTrackId
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) => (c.id === ds.clipId ? { ...c, fadeOut: nextFade } : c)),
                }
          ),
        }));
        setDirty(true);
        return;
      }

      // Trim right (snaps clip END edge to grid; extends infinitely when clip.looped is enabled!)
      if (ds.mode === 'trim-right') {
        const snappedEnd = snapTimeSec(Math.max(ds.origStart + 0.15, ds.origStart + ds.origDuration + dt));
        const maxDur = ds.looped ? 600 : Math.max(0.15, ds.sourceDuration - ds.origOffset);
        const nextDur = Math.max(0.15, Math.min(maxDur, snappedEnd - ds.origStart));
        setSnapGuideSec(ds.origStart + nextDur);
        setActiveReadout({
          key: `clip_${ds.clipId}`,
          label: `${ds.looped && nextDur > ds.sourceDuration - ds.origOffset ? 'Loop ' : 'Len '}${nextDur.toFixed(2)}s`,
        });
        setProject((prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id !== ds.currentTrackId
              ? t
              : {
                  ...t,
                  clips: t.clips.map((c) => (c.id === ds.clipId ? { ...c, duration: nextDur } : c)),
                }
          ),
        }));
        setDirty(true);
        return;
      }

      // Trim left (pins right edge accurately even with grid snapping!)
      const rawStart = Math.max(0, ds.origStart + dt);
      const snappedStart = snapTimeSec(rawStart);
      const minStart = Math.max(0, ds.origStart - ds.origOffset);
      const maxStart = ds.origStart + ds.origDuration - 0.15;
      const nextStart = Math.max(minStart, Math.min(maxStart, snappedStart));
      const appliedDt = nextStart - ds.origStart;
      const nextOffset = Math.max(0, ds.origOffset + appliedDt);
      const nextDur = Math.max(0.15, ds.origDuration - appliedDt);

      setSnapGuideSec(nextStart);
      setActiveReadout({ key: `clip_${ds.clipId}`, label: `In ${nextOffset.toFixed(2)}s · ${nextDur.toFixed(2)}s` });
      setProject((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id !== ds.currentTrackId
            ? t
            : {
                ...t,
                clips: t.clips.map((c) =>
                  c.id === ds.clipId
                    ? {
                        ...c,
                        startTime: nextStart,
                        offset: nextOffset,
                        duration: nextDur,
                      }
                    : c
                ),
              }
        ),
      }));
      setDirty(true);
    };

    const onUp = () => {
      if (isScrubbingRef.current) {
        isScrubbingRef.current = false;
        setPlayheadSec(playheadSecRef.current);
        setSnapGuideSec(null);
        if (isPlaying) startPlayback(playheadSecRef.current);
      }
      if (loopDragRef.current) {
        loopDragRef.current = null;
        setSnapGuideSec(null);
      }
      if (trackDragRef.current) {
        const { fromIndex, overIndex, moved } = trackDragRef.current;
        if (moved && fromIndex !== overIndex) {
          reorderTrack(fromIndex, overIndex);
        }
        trackDragRef.current = null;
        setTrackDrag(null);
      }
      if (marqueeRef.current) {
        marqueeRef.current = null;
        setMarquee(null);
      }
      if (dragStateRef.current) {
        dragStateRef.current = null;
        setDragTargetTrackId(null);
        setSnapGuideSec(null);
        setActiveReadout(null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [
    applyPlayheadVisual,
    isPlaying,
    project,
    reorderTrack,
    snapTimeSec,
    snapToGrid,
    startPlayback,
    trackDrag,
    zoomPxPerSec,
  ]);

  // Desktop keyboard shortcuts (Space, R record, Ctrl/Cmd +/- zoom, Undo/Redo, Save, Copy/Cut/Paste/Duplicate, Split, Delete, Loop)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        Boolean(target?.isContentEditable) ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName || '');

      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      // Timeline zoom: Ctrl/Cmd + '-' / '+' / '=' (works globally inside studio & prevents browser page zoom)
      if (
        mod &&
        (e.key === '+' ||
          e.key === '=' ||
          e.code === 'Equal' ||
          e.code === 'NumpadAdd' ||
          e.key === '-' ||
          e.key === '_' ||
          e.code === 'Minus' ||
          e.code === 'NumpadSubtract')
      ) {
        e.preventDefault();
        const isZoomIn =
          e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd';
        setZoomPxPerSec((z) => (isZoomIn ? Math.min(180, z + 12) : Math.max(18, z - 12)));
        return;
      }

      if (mod && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
        e.preventDefault();
        setZoomPxPerSec(48);
        return;
      }

      if (isEditingText) return;

      if (e.key === 'Escape' && countInBeat !== null) {
        e.preventDefault();
        cancelRecordingCountdown();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (countInBeat !== null) cancelRecordingCountdown();
        else togglePlay();
      } else if (k === 'r' && !mod && !e.altKey && !e.repeat) {
        e.preventDefault();
        if (countInBeat !== null) {
          cancelRecordingCountdown();
        } else if (isRecording) {
          stopRecording();
        } else {
          void startRecording();
        }
      } else if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && k === 's') {
        e.preventDefault();
        void handleSave();
      } else if (mod && k === 'c' && selectedClip) {
        e.preventDefault();
        copySelectedClip();
      } else if (mod && k === 'x' && selectedClip) {
        e.preventDefault();
        cutSelectedClip();
      } else if (mod && k === 'v' && clipboardClip) {
        e.preventDefault();
        pasteClipAtPlayhead();
      } else if (mod && k === 'd' && (selectedClip || selectedClipIds.size > 0)) {
        e.preventDefault();
        duplicateSelectedClip();
      } else if (k === 's' && !mod) {
        splitSelectedClip();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedClip || selectedClipIds.size > 0)) {
        deleteSelectedClip();
      } else if (k === 'l' && !mod) {
        setLoopEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    cancelRecordingCountdown,
    clipboardClip,
    copySelectedClip,
    countInBeat,
    cutSelectedClip,
    deleteSelectedClip,
    duplicateSelectedClip,
    handleRedo,
    handleSave,
    handleUndo,
    isRecording,
    pasteClipAtPlayhead,
    selectedClip,
    selectedClipIds,
    splitSelectedClip,
    startRecording,
    stopRecording,
    togglePlay,
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopRecording();
      stopPlayback();
      stopSamplePreview();
      if (metroTimerRef.current) window.clearInterval(metroTimerRef.current);
      void audioCtxRef.current?.close();
    };
  }, [stopPlayback, stopRecording]);

  const addTrack = (type: Track['type'], openTool?: 'drums' | 'keys' | 'autopitch') => {
    const newTr: Track = {
      id: makeSafeId('trk'),
      name:
        type === 'vocal'
          ? `Vocal ${project.tracks.length + 1}`
          : type === 'beat'
          ? `Drums ${project.tracks.length + 1}`
          : type === 'instrument'
          ? `Keys ${project.tracks.length + 1}`
          : `Audio ${project.tracks.length + 1}`,
      color: TRACK_COLORS[project.tracks.length % TRACK_COLORS.length],
      type,
      volume: 0.9,
      pan: 0,
      muted: false,
      solo: false,
      armed: type === 'vocal',
      monitor: false,
      inputGain: 1,
      routing: type === 'vocal' ? 'vocal_bus' : type === 'beat' ? 'drum_bus' : 'master',
      effects: [],
      clips: [],
    };
    mutateProject((prev) => ({ ...prev, tracks: [...prev.tracks, newTr] }));
    setSelectedTrackId(newTr.id);
    setShowAddTrackMenu(false);
    if (openTool) {
      setBottomCollapsed(false);
      setBottomTab(openTool);
    }
  };

  const updateTrack = (trackId: string, patch: Partial<Track>) => {
    mutateProject(
      (prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
      }),
      false
    );
  };

  const updateTrackEffects = (trackId: string, effects: AudioEffect[]) => {
    mutateProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, effects } : t)),
    }));
  };

  const applyPresetToActiveTrack = (preset: AudioPreset) => {
    const destId = selectedTrackId || project.tracks[0]?.id;
    if (!destId) return;
    const cloned = preset.effects.map((e) => ({ ...e, id: makeSafeId('fx') }));
    updateTrackEffects(destId, cloned);
    notify(`Applied "${preset.name}".`, 'success');
  };

  // Filtered sounds & packs for Right Dock
  const allDockSamples = useMemo(() => [...userSamples, ...STUDIO_SOUND_PACK], [userSamples]);
  const filteredDockSamples = useMemo(() => {
    const q = soundSearch.trim().toLowerCase();
    return allDockSamples.filter((s) => {
      if (soundFilter === 'drums') {
        if (!['808', 'kick', 'snare', 'hihat', 'percussion', 'drum_kit', 'loop'].includes(s.category)) {
          return false;
        }
      } else if (soundFilter === 'melodies') {
        if (s.category !== 'melody') return false;
      } else if (soundFilter === 'vocals') {
        if (s.category !== 'sample') return false;
      } else if (soundFilter === 'fx') {
        if (s.category !== 'fx') return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.packName.toLowerCase().includes(q)
      );
    });
  }, [allDockSamples, soundFilter, soundSearch]);

  const beatPacks = useMemo(() => {
    const map = new Map<string, SoundSample[]>();
    allDockSamples.forEach((s) => {
      const list = map.get(s.packName) || [];
      list.push(s);
      map.set(s.packName, list);
    });
    return Array.from(map.entries());
  }, [allDockSamples]);

  const allPresets = useMemo(
    () => [
      ...BUILT_IN_PRESETS,
      ...userPresets,
      ...publicPresets.filter((p) => p.ownerId !== profile?.uid),
    ],
    [publicPresets, userPresets, profile?.uid]
  );

  // Timeline math
  const maxClipEnd = Math.max(
    0,
    ...project.tracks.flatMap((t) => t.clips.map((c) => c.startTime + c.duration))
  );
  const timelineDurationSec = Math.max(36, maxClipEnd + 16);
  const timelineWidthPx = Math.round(timelineDurationSec * zoomPxPerSec);
  const beatSec = 60 / (project.bpm || 120);
  const beatsPerBar = Number(project.timeSignature.split('/')[0]) || 4;
  const barSec = beatSec * beatsPerBar;
  const numBars = Math.ceil(timelineDurationSec / barSec);
  const zoomPct = Math.round((zoomPxPerSec / 48) * 100);

  const fxTrack =
    fxTarget && fxTarget !== 'master' ? project.tracks.find((t) => t.id === fxTarget) || null : null;

  const seekFromRuler = (clientX: number) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left);
    const sec = snapTimeSec(x / zoomPxPerSec);
    applyPlayheadVisual(sec);
    setPlayheadSec(sec);
    if (isPlaying) startPlayback(sec);
  };

  // Shared Right Dock content renderer (desktop sidebar + mobile slide-over)
  const renderRightDockContent = () => (
    <>
      {/* Dock Tabs */}
      <div className="flex items-center border-b border-[#22222B] px-3 pt-2 shrink-0">
        {(
          [
            { id: 'sounds', label: 'Sounds' },
            { id: 'packs', label: 'Beat Packs' },
            { id: 'presets', label: 'Presets' },
          ] as { id: RightDockTab; label: string }[]
        ).map((tab) => {
          const active = rightTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRightTab(tab.id)}
              className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#FF6A00] text-[#FF6A00]'
                  : 'border-transparent text-[#8E8E99] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            setShowRightDock(false);
            setShowMobileDock(false);
          }}
          aria-label="Close sounds panel"
          className="ml-1 mb-2 p-1 rounded text-[#8E8E99] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search & Filter Pills (for Sounds tab) */}
      {rightTab === 'sounds' && (
        <div className="p-3 space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={soundSearch}
              onChange={(e) => setSoundSearch(e.target.value)}
              placeholder="Search sounds..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#16161C] border border-[#262632] focus:border-[#FF6A00] text-xs text-white placeholder-[#71717A] outline-none"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'drums', label: 'Drums' },
                { id: 'melodies', label: 'Melodies' },
                { id: 'vocals', label: 'Vocals' },
                { id: 'fx', label: 'FX' },
              ] as { id: SoundFilterPill; label: string }[]
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setSoundFilter(pill.id)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  soundFilter === pill.id
                    ? 'bg-[#FF6A00] text-white'
                    : 'bg-[#17171E] border border-[#262631] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-1 min-h-0">
        {rightTab === 'sounds' &&
          (filteredDockSamples.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#71717A]">No sounds match your filter.</div>
          ) : (
            filteredDockSamples.map((s) => {
              const color = getSoundAccentColor(s);
              const bars = getMiniWaveBars(s.id, 22);
              const isPrev = previewingId === s.id;
              return (
                <div
                  key={s.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-kaize-sample-id', s.id);
                    e.dataTransfer.setData('text/plain', s.name);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  title="Drag onto any track lane & bar, or click + to add"
                  className={`daw-btn group flex items-center gap-2.5 px-2 py-2 rounded-lg cursor-grab active:cursor-grabbing ${
                    isPrev ? 'bg-[#1C1C26] ring-1 ring-[#FF6A00]/35' : 'hover:bg-[#16161D]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handlePreviewSample(s)}
                    title={isPrev ? `Stop ${s.name}` : `Preview ${s.name}`}
                    className="w-11 h-8 rounded bg-[#111116] border border-[#23232C] flex items-center justify-center gap-[1.5px] px-1 shrink-0 cursor-pointer relative overflow-hidden"
                  >
                    {isPrev ? (
                      <Square className="w-3 h-3 text-[#FF6A00] fill-[#FF6A00]" />
                    ) : (
                      bars.map((b, i) => (
                        <span
                          key={i}
                          className="w-[1.5px] rounded-full"
                          style={{
                            height: `${Math.round(b * 22)}px`,
                            backgroundColor: color,
                            opacity: 0.85,
                          }}
                        />
                      ))
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePreviewSample(s)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="text-[12px] font-medium text-[#F0F0F5] truncate leading-tight">
                      {s.name}
                    </div>
                    <div className="text-[10px] text-[#7D7D89] truncate mt-0.5">
                      {getSoundSubtitle(s)}
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={loadingSampleId === s.id}
                      onClick={() => void handleAddDockSample(s)}
                      aria-label={`Add ${s.name} to track`}
                      className="w-6 h-6 rounded hover:bg-[#FF6A00] text-[#B4B4BE] hover:text-white flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSample(s)}
                      aria-label={`Download ${s.name} WAV`}
                      className="w-6 h-6 rounded hover:bg-[#23232E] text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          ))}

        {rightTab === 'packs' && (
          <div className="pt-3 space-y-2">
            {beatPacks.map(([packName, items]) => (
              <div
                key={packName}
                className="p-3 rounded-xl bg-[#15151C] border border-[#24242E] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{packName}</div>
                    <div className="text-[10px] text-[#7D7D89]">{items.length} sounds</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRightTab('sounds');
                      setSoundSearch(packName);
                    }}
                    className="h-7 px-2.5 rounded-md bg-[#22222D] hover:bg-[#FF6A00] text-[10px] font-semibold text-white cursor-pointer transition-colors"
                  >
                    Browse
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {rightTab === 'presets' && (
          <div className="pt-3 space-y-1.5">
            {allPresets.map((p) => (
              <div
                key={p.id}
                className="p-2.5 rounded-lg bg-[#15151C] border border-[#23232E] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Star className="w-3 h-3 text-[#FBBF24] fill-[#FBBF24] shrink-0" />
                    <span className="text-xs font-medium text-white truncate">{p.name}</span>
                  </div>
                  <div className="text-[10px] text-[#7D7D89] capitalize mt-0.5">
                    {p.category} · {p.effects.length} FX
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => applyPresetToActiveTrack(p)}
                  className="h-7 px-2.5 rounded-md bg-[#23232E] hover:bg-[#FF6A00] text-[10px] font-semibold text-white cursor-pointer transition-colors shrink-0"
                >
                  Apply
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Promo Card: Create Your Own Beat Packs (wired to real Beat Packs view) */}
      <div className="p-3 shrink-0">
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#16161C] to-[#0D0D11] border border-[#252530] p-3.5">
          <div className="relative z-10 max-w-[155px] space-y-2">
            <h3 className="font-display text-xs font-bold leading-snug text-white">
              Create Your Own
              <br />
              Beat Packs
            </h3>
            <p className="text-[10px] leading-relaxed text-[#9A9AA6]">
              Upload, organize and share your own sounds.
            </p>
            <button
              type="button"
              onClick={onOpenBeatPacks}
              className="h-7 px-3 rounded-md bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-semibold cursor-pointer transition-colors"
            >
              Create Pack
            </button>
          </div>
          {/* Stylized 3D pack box graphic */}
          <div className="absolute -right-2 -bottom-2 w-[78px] h-[88px] rounded-lg bg-gradient-to-br from-[#23232C] to-[#0A0A0D] border border-[#323240] rotate-[-8deg] shadow-2xl flex items-center justify-center pointer-events-none">
            <svg viewBox="0 0 36 36" className="w-9 h-9">
              <path
                d="M7 6h6l-3 12L21 6h7L16 18l9 12h-7l-9-11-2 11H1L7 6z"
                fill="#FF6A00"
              />
            </svg>
          </div>
        </div>
      </div>
    </>
  );

  const masterDbLabel =
    project.masterVolume <= 0.005
      ? '-∞ dB'
      : `${project.masterVolume >= 1 ? '+' : ''}${(20 * Math.log10(project.masterVolume)).toFixed(1)} dB`;

  const toggleBottomTool = (tool: 'mixer' | 'fx' | 'autopitch' | 'drums' | 'keys' | 'lyrics') => {
    if (!bottomCollapsed && bottomTab === tool) {
      setBottomCollapsed(true);
    } else {
      setBottomTab(tool);
      setBottomCollapsed(false);
    }
  };

  const handleToggleMasterMute = () => {
    if (project.masterVolume > 0.005) {
      setPreMuteVol(project.masterVolume);
      mutateProject((p) => ({ ...p, masterVolume: 0 }), false);
    } else {
      mutateProject((p) => ({ ...p, masterVolume: preMuteVol || 0.9 }), false);
    }
  };

  const handleLoadStarter = () => {
    setLoadingStarter(true);
    void (async () => {
      try {
        const [drum, bass, mel] = await Promise.all([
          renderSynthSample('loop_trap'),
          renderSynthSample('808_sub'),
          renderSynthSample('mel_pad'),
        ]);
        const drumTr = project.tracks.find((t) => t.type === 'beat') || project.tracks[0];
        const bassTr =
          project.tracks.find((t) => /808|bass/i.test(t.name)) || project.tracks[1] || project.tracks[0];
        const keysTr =
          project.tracks.find((t) => t.type === 'instrument') || project.tracks[2] || project.tracks[0];

        if (drumTr) await insertClipOntoTrack('Trap Drum Loop', drum.blob, drum.peaks, drum.durationSec, drumTr.id);
        if (bassTr) await insertClipOntoTrack('808 Sub Hit', bass.blob, bass.peaks, bass.durationSec, bassTr.id);
        if (keysTr) await insertClipOntoTrack('Obsidian Chords', mel.blob, mel.peaks, mel.durationSec, keysTr.id);

        mutateProject((p) => ({ ...p, bpm: 140 }), false);
        notify('Loaded real 140 BPM Trap starter groove — hit Play!', 'success');
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      } finally {
        setLoadingStarter(false);
      }
    })();
  };

  const handlePublishToggle = () => {
    if (!profile || !emailVerified) {
      notify('Verify your email to publish your project.', 'error');
      return;
    }
    const nextPublic = !project.isPublic;
    const nextProj = { ...project, isPublic: nextPublic };
    setProject(nextProj);
    void saveStudioProject(profile, nextProj, project.version, profile.uid === project.ownerId)
      .then((res) => {
        if (!res.conflict) {
          const updated = { ...nextProj, version: res.version };
          setProject(updated);
          setDirty(false);
          setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
          onProjectSaved(updated);
          notify(nextPublic ? 'Published publicly!' : 'Set back to private.', 'success');
        }
      })
      .catch((err) => notify(friendlyFirebaseError(err), 'error'));
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2400);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);
    if (tapTimesRef.current.length >= 2) {
      let sum = 0;
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        sum += tapTimesRef.current[i] - tapTimesRef.current[i - 1];
      }
      const avg = sum / (tapTimesRef.current.length - 1);
      const nextBpm = Math.max(40, Math.min(260, Math.round(60000 / avg)));
      mutateProject((p) => ({ ...p, bpm: nextBpm }), false);
    }
  };

  const buildSlicedPolygon = (slicePeaks: number[]) => {
    const n = slicePeaks.length;
    if (n === 0) return '';
    const topPoints: string[] = [];
    const botPoints: string[] = [];
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 50 : (i / (n - 1)) * 100;
      const amp = Math.max(4, Math.min(44, slicePeaks[i] * 43));
      topPoints.push(`${x.toFixed(1)},${(50 - amp).toFixed(1)}`);
      botPoints.unshift(`${x.toFixed(1)},${(50 + amp).toFixed(1)}`);
    }
    return [...topPoints, ...botPoints].join(' ');
  };

  const renderClipWaveform = (
    fullPeaks: number[],
    color: string,
    offsetSec: number,
    clipDurationSec: number,
    sourceDurationSec: number,
    looped: boolean
  ) => {
    const n = fullPeaks.length;
    if (n === 0) return null;
    const totalDur = Math.max(0.15, sourceDurationSec || clipDurationSec || 1);
    const safeOffset = Math.max(0, Math.min(totalDur - 0.05, offsetSec || 0));

    // When looped extends beyond one cycle of source, tile each loop cycle accurately
    if (looped && safeOffset + clipDurationSec > totalDur + 0.02) {
      const segments: { startPct: number; widthPct: number; pts: string }[] = [];
      let cursor = 0;
      let cycleOffset = safeOffset;
      while (cursor < clipDurationSec - 0.01 && segments.length < 40) {
        const availInCycle = Math.max(0.05, totalDur - cycleOffset);
        const segDur = Math.min(availInCycle, clipDurationSec - cursor);
        const idx0 = Math.max(0, Math.min(n - 1, Math.floor((cycleOffset / totalDur) * n)));
        const idx1 = Math.max(
          idx0 + 1,
          Math.min(n, Math.ceil(((cycleOffset + segDur) / totalDur) * n))
        );
        const segPeaks = fullPeaks.slice(idx0, idx1);
        segments.push({
          startPct: (cursor / clipDurationSec) * 100,
          widthPct: (segDur / clipDurationSec) * 100,
          pts: buildSlicedPolygon(segPeaks.length ? segPeaks : fullPeaks),
        });
        cursor += segDur;
        cycleOffset = 0;
      }

      return (
        <div className="relative w-full h-full">
          {segments.map((seg, i) => (
            <div
              key={i}
              style={{ left: `${seg.startPct}%`, width: `${seg.widthPct}%` }}
              className={`absolute top-0 bottom-0 overflow-hidden ${
                i > 0 ? 'border-l border-white/20' : ''
              }`}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full block" aria-hidden="true">
                <polygon points={seg.pts} fill={color} fillOpacity="0.9" />
              </svg>
            </div>
          ))}
        </div>
      );
    }

    const startRatio = Math.max(0, Math.min(0.99, safeOffset / totalDur));
    const endRatio = Math.max(startRatio + 0.01, Math.min(1, (safeOffset + clipDurationSec) / totalDur));
    const idx0 = Math.max(0, Math.min(n - 1, Math.floor(startRatio * n)));
    const idx1 = Math.max(idx0 + 1, Math.min(n, Math.ceil(endRatio * n)));
    const sliced = fullPeaks.slice(idx0, idx1);
    const pts = buildSlicedPolygon(sliced.length ? sliced : fullPeaks);
    return (
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <polygon points={pts} fill={color} fillOpacity="0.9" />
      </svg>
    );
  };

  return (
    <div className="h-screen flex flex-col bg-[#030305] text-[#F5F5F7] overflow-hidden select-none">
      {/* Row 1: Ultra-slim Glassmorphic Top Chrome */}
      <header className="h-11 px-3 daw-glass border-b border-white/[0.06] grid grid-cols-3 items-center gap-2 shrink-0">
        {/* Left */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            title="Back to workspace"
            aria-label="Back to workspace"
            className="daw-btn w-8 h-8 rounded-lg hover:bg-[#1C1C24] flex items-center justify-center text-[#C4C4CC] hover:text-white cursor-pointer shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onBack}
            className="flex items-center cursor-pointer shrink-0"
            aria-label="Back to KAIZE workspace"
          >
            <KaizeLogo size="sm" />
          </button>
        </div>

        {/* Center: Project Title Dropdown */}
        <div ref={projectMenuRef} className="flex justify-center min-w-0 relative">
          <button
            type="button"
            onClick={() => setShowProjectMenu((v) => !v)}
            className="h-8 px-3 rounded-lg hover:bg-[#1A1A22] flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-white max-w-full cursor-pointer"
          >
            <span className="truncate">{project.title}</span>
            {dirty && <span className="w-1.5 h-1.5 rounded-full bg-[#FF6A00] shrink-0" />}
            <ChevronDown className="w-3.5 h-3.5 text-[#7D7D89] shrink-0" />
          </button>

          {showProjectMenu && (
            <div className="absolute top-full mt-1.5 w-64 bg-[#14141A] border border-[#282834] rounded-xl shadow-2xl p-2 z-50 space-y-2 text-left">
              <div className="px-2 pt-1">
                <label className="block text-[10px] uppercase tracking-wider text-[#71717A] mb-1">
                  Rename Session
                </label>
                <input
                  value={project.title}
                  disabled={!canEdit}
                  onChange={(e) => mutateProject((p) => ({ ...p, title: e.target.value }), false)}
                  className="w-full h-8 px-2.5 rounded-lg bg-[#0D0D12] border border-[#292935] text-xs text-white outline-none focus:border-[#FF6A00]"
                />
              </div>
              <div className="border-t border-[#22222D] pt-1.5 max-h-48 overflow-y-auto space-y-0.5">
                {allProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setShowProjectMenu(false);
                      if (p.id !== project.id) onSwitchProject(p);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
                      p.id === project.id
                        ? 'bg-[#FF6A00]/15 text-[#FF6A00] font-semibold'
                        : 'text-[#C4C4CC] hover:bg-[#1D1D26]'
                    }`}
                  >
                    <span className="truncate">{p.title}</span>
                    <span className="text-[10px] font-mono opacity-70">{p.bpm}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowProjectMenu(false);
                    onCreateProject();
                  }}
                  className="h-8 px-2 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  New
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProjectMenu(false);
                    setShowExport(true);
                  }}
                  className="h-8 px-2 rounded-lg bg-[#1F1F29] hover:bg-[#2A2A37] text-white text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Last Saved + Save Pill + White Publish Pill */}
        <div className="flex items-center justify-end gap-2 shrink-0">
          <div className="hidden md:flex flex-col items-end leading-tight mr-0.5">
            <span className="text-[9px] text-[#7D7D89]">Last Saved</span>
            <span className="text-[10px] font-medium text-[#B4B4BE] tabular-nums">
              {dirty ? 'Unsaved' : lastSavedAt}
            </span>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !canEdit}
            className="daw-btn h-8 px-3.5 rounded-full bg-[#1C1C23] hover:bg-[#262630] border border-[#2C2C38] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
          >
            <Cloud className="w-3.5 h-3.5 text-[#D4D4DC]" />
            <span>{saving ? 'Saving' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={handlePublishToggle}
            disabled={!canEdit}
            title={project.isPublic ? 'Published publicly — click to unpublish' : 'Publish project to community'}
            className={`daw-btn h-8 px-4 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap ${
              project.isPublic
                ? 'bg-emerald-400 hover:bg-emerald-300 text-[#0A0A0C]'
                : 'bg-white hover:bg-[#E4E4EC] text-[#0A0A0C]'
            }`}
          >
            <span>{project.isPublic ? 'Published' : 'Publish'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Profile"
            className="hidden sm:flex items-center justify-center cursor-pointer ml-0.5"
          >
            <Avatar src={profile?.photoURL || ''} name={profile?.displayName || 'U'} size="xs" />
          </button>
        </div>
      </header>

      {/* Row 2: BandLab-Style Session & Transport Bar */}
      <div className="h-12 px-3 bg-[#111115] border-b border-[#1D1D25] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        {/* Left: Undo/Redo + Virtual Keys + Metronome / BPM / Time Sig / Key */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-full bg-[#191920] border border-[#252530] p-0.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              aria-label="Undo"
              className="daw-btn w-7 h-7 rounded-full hover:bg-[#252530] disabled:opacity-30 flex items-center justify-center text-[#C4C4CC] cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              aria-label="Redo"
              className="daw-btn w-7 h-7 rounded-full hover:bg-[#252530] disabled:opacity-30 flex items-center justify-center text-[#C4C4CC] cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => toggleBottomTool('keys')}
            title="Virtual Keys"
            aria-label="Toggle Virtual Keys"
            className={`daw-btn w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${
              !bottomCollapsed && bottomTab === 'keys'
                ? 'bg-[#FF6A00]/20 border-[#FF6A00] text-[#FF6A00]'
                : 'bg-[#191920] border-[#252530] text-[#A1A1AA] hover:text-white'
            }`}
          >
            <Piano className="w-3.5 h-3.5" />
          </button>

          {/* Grouped Metronome + BPM + Time Sig Pill */}
          <div ref={metroMenuRef} className="relative h-8 rounded-full bg-[#191920] border border-[#252530] flex items-center px-1 gap-1">
            <button
              type="button"
              onClick={() => {
                const next = !metronomeOn;
                setMetronomeOn(next);
                if (next) playMetronomeClick(true);
              }}
              aria-label={metronomeOn ? 'Disable metronome' : 'Enable metronome'}
              title="Metronome click"
              className={`daw-btn h-6 w-7 rounded-full flex items-center justify-center cursor-pointer ${
                metronomeOn ? 'bg-[#FF6A00]/25 text-[#FF6A00]' : 'text-[#D4D4DC] hover:bg-[#252530]'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 20L10 4h4l4 16H6z" strokeLinejoin="round" />
                <path d="M12 16l4.5-9" strokeLinecap="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowMetroMenu((v) => !v)}
              aria-label="Metronome options"
              className="h-6 px-0.5 text-[#7D7D89] hover:text-white cursor-pointer"
            >
              <ChevronDown className="w-3 h-3" />
            </button>

            {showMetroMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-48 rounded-xl bg-[#16161D] border border-[#292935] p-2 shadow-2xl z-50 space-y-1.5">
                <button
                  type="button"
                  onClick={() => setRecordingTimerMode((m) => (m === 'off' ? '1bar' : 'off'))}
                  className="w-full px-2 py-1.5 rounded-lg hover:bg-[#22222D] text-xs flex items-center justify-between cursor-pointer"
                >
                  <span>Pre-Rec Count-In</span>
                  <span className={countInOn ? 'text-[#FF6A00] font-bold' : 'text-[#71717A]'}>
                    {recordingTimerMode === 'off'
                      ? 'OFF'
                      : recordingTimerMode === '1bar'
                      ? '1 BAR'
                      : recordingTimerMode === '2bar'
                      ? '2 BARS'
                      : recordingTimerMode.toUpperCase()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleTapTempo();
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#22222D] hover:bg-[#FF6A00] text-xs font-semibold text-white text-center cursor-pointer transition-colors"
                >
                  Tap Tempo ({project.bpm} bpm)
                </button>
              </div>
            )}

            <span className="w-px h-4 bg-[#2A2A35]" />

            <div className="flex items-center px-1 gap-1">
              <input
                type="number"
                min={40}
                max={260}
                value={project.bpm}
                onChange={(e) =>
                  mutateProject(
                    (p) => ({ ...p, bpm: Math.max(40, Math.min(260, Number(e.target.value) || 120)) }),
                    false
                  )
                }
                aria-label="BPM"
                className="w-9 bg-transparent text-center text-xs font-semibold font-mono text-white outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={handleTapTempo}
                title="Click repeatedly to tap tempo"
                className="text-[10px] text-[#8E8E99] hover:text-[#FF6A00] font-medium cursor-pointer"
              >
                bpm
              </button>
            </div>

            <span className="w-px h-4 bg-[#2A2A35]" />

            <select
              value={project.timeSignature}
              onChange={(e) => mutateProject((p) => ({ ...p, timeSignature: e.target.value }), false)}
              aria-label="Time signature"
              className="bg-transparent text-xs font-medium text-[#E4E4EC] px-1.5 outline-none cursor-pointer"
            >
              <option value="4/4" className="bg-[#141418]">4 / 4</option>
              <option value="3/4" className="bg-[#141418]">3 / 4</option>
              <option value="6/8" className="bg-[#141418]">6 / 8</option>
            </select>
          </div>

          <select
            value={project.musicalKey || 'C Minor'}
            onChange={(e) => mutateProject((p) => ({ ...p, musicalKey: e.target.value }), false)}
            aria-label="Musical key"
            className="hidden sm:block h-8 px-3 rounded-full bg-[#191920] border border-[#252530] text-xs font-medium text-[#E4E4EC] outline-none cursor-pointer"
          >
            {MUSICAL_KEYS.map((k) => (
              <option key={k} value={k} className="bg-[#141418]">
                {k}
              </option>
            ))}
          </select>

          {countInBeat !== null && (
            <button
              type="button"
              onClick={cancelRecordingCountdown}
              title="Click or press Esc to cancel recording countdown"
              className="h-7 px-2.5 rounded-full bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-mono font-bold flex items-center gap-1.5 animate-pulse cursor-pointer"
            >
              <span>Rec in {countInBeat}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Center: Play, Return, Red Record Circle, Recording Start Timer, Loop, Monospace Timecode Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className={`daw-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
              isPlaying ? 'bg-[#FF6A00]/20 text-[#FF8C3B]' : 'hover:bg-[#1E1E27] text-white'
            }`}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              applyPlayheadVisual(0);
              setPlayheadSec(0);
              if (isPlaying) startPlayback(0);
            }}
            aria-label="Return to start"
            className="daw-btn w-7 h-7 rounded-full hover:bg-[#1E1E27] text-[#C4C4CC] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <SkipBack className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            title={
              isRecording
                ? 'Stop Recording (R)'
                : countInBeat !== null
                ? 'Cancel Recording Countdown (Esc)'
                : 'Record Microphone (R)'
            }
            aria-label={isRecording ? 'Stop recording' : 'Record'}
            className={`daw-btn w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
              isRecording || countInBeat !== null
                ? 'bg-red-500/25 ring-2 ring-red-500 rec-glow animate-pulse'
                : 'hover:bg-[#1E1E27]'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-[#EF4444]" />
          </button>

          {/* Recording Start Timer / Count-In Selector */}
          <div ref={timerMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowTimerMenu((v) => !v)}
              title="Recording Start Timer (Count-in before recording)"
              aria-label="Recording start timer"
              className={`daw-btn h-7 px-2 rounded-full border flex items-center gap-1 text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                recordingTimerMode !== 'off'
                  ? 'bg-[#FF6A00]/18 border-[#FF6A00]/55 text-[#FF8C3B]'
                  : 'bg-[#191920] border-[#252530] text-[#9A9AA6] hover:text-white'
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">
                {recordingTimerMode === 'off'
                  ? 'No Timer'
                  : recordingTimerMode === '1bar'
                  ? '1 Bar'
                  : recordingTimerMode === '2bar'
                  ? '2 Bars'
                  : recordingTimerMode}
              </span>
              <ChevronDown className="w-2.5 h-2.5 opacity-70" />
            </button>

            {showTimerMenu && (
              <div className="absolute left-0 top-full mt-1.5 w-52 rounded-xl bg-[#15151C] border border-[#2A2A38] p-1.5 shadow-2xl z-50 space-y-0.5">
                <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-[#71717A] font-semibold">
                  Recording Start Timer
                </div>
                {(
                  [
                    { id: 'off', label: 'Off (Record Immediately)', badge: 'Instant' },
                    { id: '1bar', label: '1 Bar Count-In', badge: `${Number(project.timeSignature.split('/')[0]) || 4} beats` },
                    { id: '2bar', label: '2 Bars Count-In', badge: `${(Number(project.timeSignature.split('/')[0]) || 4) * 2} beats` },
                    { id: '3s', label: '3s Countdown', badge: '3 sec' },
                    { id: '5s', label: '5s Countdown', badge: '5 sec' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setRecordingTimerMode(opt.id);
                      setShowTimerMenu(false);
                      notify(
                        opt.id === 'off'
                          ? 'Recording timer OFF — recording starts immediately.'
                          : `Recording timer set to ${opt.label}.`,
                        'info'
                      );
                    }}
                    className={`w-full px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between cursor-pointer transition-colors ${
                      recordingTimerMode === opt.id
                        ? 'bg-[#FF6A00]/20 text-[#FF8C3B] font-semibold'
                        : 'text-[#D4D4DC] hover:bg-[#22222D]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="text-[9px] font-mono opacity-75">{opt.badge}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setLoopEnabled((v) => !v)}
            title="Toggle Loop"
            aria-label="Toggle Loop"
            className={`daw-btn w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
              loopEnabled ? 'bg-[#FF6A00]/20 text-[#FF6A00]' : 'text-[#9A9AA6] hover:text-white hover:bg-[#1E1E27]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          <div
            ref={timecodeTextRef}
            className="h-8 px-3 rounded-full bg-[#191920] border border-[#252530] flex items-center text-xs font-mono tabular-nums text-[#E4E4EC] min-w-[78px] justify-center"
          >
            {formatTimecode(playheadSec)}
          </div>
        </div>

        {/* Right: Mastering Preset + Master Volume Slider & dB + Invite + Export */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasteringMenu((v) => !v)}
            className={`daw-btn h-8 px-3 rounded-full border flex items-center gap-2 cursor-pointer ${
              showMasteringMenu || (!masterBypassed && project.masterEffects.length > 0)
                ? 'bg-[#FF6A00]/16 border-[#FF6A00]/55 orange-glow'
                : 'bg-[#191920] hover:bg-[#22222D] border-white/[0.08]'
            }`}
          >
            <Sliders
              className={`w-3.5 h-3.5 ${
                !masterBypassed && project.masterEffects.length > 0
                  ? 'text-[#FF8C3B]'
                  : 'text-[#A1A1AA]'
              }`}
            />
            <div className="flex flex-col items-start leading-none text-left">
              <span className="text-[10px] font-semibold text-white">Mastering</span>
              <span className="text-[9px] text-[#8E8E99] max-w-[110px] truncate">
                {masterBypassed
                  ? 'Bypassed (A/B) ›'
                  : activeMasterPresetId
                  ? `${MASTERING_PRESETS.find((p) => p.id === activeMasterPresetId)?.name || 'Preset'} ›`
                  : project.masterEffects.length > 0
                  ? `${project.masterEffects.length} active ›`
                  : 'Select Preset ›'}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1.5 relative">
            <button
              type="button"
              onClick={() => setShowAudioIO((v) => !v)}
              title="Audio I/O (Mic & Headphone Devices)"
              aria-label="Audio I/O settings"
              className={`daw-btn w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer ${
                showAudioIO || Boolean(monitoredTrack)
                  ? 'bg-[#38BDF8]/18 border-[#38BDF8]/55 text-[#38BDF8] blue-glow'
                  : 'bg-[#191920] border-white/[0.08] text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleToggleMasterMute}
              aria-label={project.masterVolume <= 0.005 ? 'Unmute master' : 'Mute master'}
              className="daw-btn text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              {project.masterVolume <= 0.005 ? (
                <VolumeX className="w-3.5 h-3.5 text-red-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            <div className="flex flex-col gap-0.5 w-24">
              <input
                type="range"
                min={0}
                max={1.4}
                step={0.01}
                value={project.masterVolume}
                onDoubleClick={() => mutateProject((p) => ({ ...p, masterVolume: 1 }), false)}
                onPointerDown={() =>
                  setActiveReadout({ key: 'master_vol', label: formatGainDb(project.masterVolume) })
                }
                onPointerUp={() => setActiveReadout(null)}
                onMouseEnter={() =>
                  setActiveReadout({ key: 'master_vol', label: formatGainDb(project.masterVolume) })
                }
                onMouseLeave={() => setActiveReadout(null)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  mutateProject((p) => ({ ...p, masterVolume: v }), false);
                  setActiveReadout({ key: 'master_vol', label: formatGainDb(v) });
                }}
                aria-label="Master volume"
                title="Double-click to reset to 0.0 dB"
                className="w-full studio-slider"
              />
              <PeakMeterBar
                level={Math.max(masterLevelL, masterLevelR)}
                clipped={masterClipped}
                onResetClip={() => setMasterClipped(false)}
                size="xs"
                showClipBadge
              />
            </div>

            <span className="text-[10px] font-mono tabular-nums text-[#C4C4CC] w-11 text-right">
              {masterDbLabel}
            </span>

            {activeReadout?.key === 'master_vol' && (
              <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0E0E14] border border-[#FF6A00]/60 text-[9px] font-mono font-bold text-[#FF8C3B] shadow-xl pointer-events-none z-50 whitespace-nowrap">
                {activeReadout.label}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowCollab(true)}
            className="daw-btn h-8 px-3 rounded-full bg-[#191920] hover:bg-[#23232F] border border-[#282834] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3 h-3 text-[#C4C4CC]" />
            <span>Invite</span>
          </button>

          <button
            type="button"
            onClick={() => setShowExport(true)}
            title="Export WAV / MP3 Mixdown"
            aria-label="Export mixdown"
            className="daw-btn w-8 h-8 rounded-full bg-[#191920] hover:bg-[#FF6A00] border border-[#282834] text-[#D4D4DC] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Compact mobile / tablet quick-access controls */}
        <div className="flex lg:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMasteringMenu((v) => !v)}
            title="Mastering Presets"
            aria-label="Mastering Presets"
            className={`daw-btn w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${
              showMasteringMenu || (!masterBypassed && project.masterEffects.length > 0)
                ? 'bg-[#FF6A00]/20 border-[#FF6A00]/60 text-[#FF8C3B]'
                : 'bg-[#191920] border-[#252530] text-[#D4D4DC]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAudioIO((v) => !v)}
            title="Audio I/O (Mic & Output)"
            aria-label="Audio I/O settings"
            className={`daw-btn w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${
              showAudioIO || Boolean(monitoredTrack)
                ? 'bg-[#38BDF8]/20 border-[#38BDF8]/60 text-[#38BDF8]'
                : 'bg-[#191920] border-[#252530] text-[#D4D4DC]'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowExport(true)}
            title="Export WAV / MP3"
            aria-label="Export mixdown"
            className="daw-btn w-8 h-8 rounded-full bg-[#191920] border border-[#252530] flex items-center justify-center text-[#D4D4DC] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowCollab(true)}
            aria-label="Invite collaborators"
            className="daw-btn w-8 h-8 rounded-full bg-[#191920] border border-[#252530] flex items-center justify-center text-[#D4D4DC] cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search"
            className="daw-btn w-8 h-8 rounded-full bg-[#191920] border border-[#252530] flex items-center justify-center text-[#D4D4DC] cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Sync / Conflict Notice */}
      {(conflictProject || remoteUpdateNotice) && (
        <div className="bg-amber-500/12 border-b border-amber-500/35 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              {conflictProject
                ? `Save conflict: ${conflictProject.lastEditedByName} saved version v${conflictProject.version}.`
                : `${remoteUpdateNotice?.lastEditedByName} updated this session to v${remoteUpdateNotice?.version}.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const target = conflictProject || remoteUpdateNotice;
                if (target) {
                  setProject(target);
                  setDirty(false);
                }
                setConflictProject(null);
                setRemoteUpdateNotice(null);
              }}
              className="px-2.5 py-1 rounded bg-amber-500 text-[#0A0A0C] font-semibold cursor-pointer"
            >
              Load latest
            </button>
            <button
              type="button"
              onClick={() => {
                setConflictProject(null);
                setRemoteUpdateNotice(null);
              }}
              className="px-2 py-1 text-amber-200 hover:text-white cursor-pointer"
            >
              Keep editing
            </button>
          </div>
        </div>
      )}

      {/* Row 3: Full-Bleed Obsidian Arrangement Canvas + Optional Collapsible Right Sounds Dock */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <div
            className="flex-1 flex flex-col min-h-0 overflow-hidden relative"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              setFileDropGhost(null);
              setSnapGuideSec(null);
              const f = e.dataTransfer.files?.[0];
              if (f) void importAudioFile(f);
            }}
          >
            {/* Hidden file input for Drop Zone click */}
            <input
              ref={dropFileInputRef}
              type="file"
              accept="audio/*,.wav,.mp3,.m4a,.aiff,.aif,.flac,.ogg,.webm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importAudioFile(f);
                e.target.value = '';
              }}
              className="hidden"
            />

            {/* Floating top-right ruler zoom & snap toolbar */}
            <div className="absolute right-0 top-0 h-8 px-1.5 bg-[#0E0E12]/95 border-b border-l border-[#1E1E26] flex items-center gap-0.5 z-30">
              {processingAudio && (
                <span className="mr-1.5 px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 text-[9px] font-mono animate-pulse whitespace-nowrap">
                  Processing...
                </span>
              )}
              <button
                type="button"
                onClick={() => setSnapToGrid((s) => !s)}
                title={snapToGrid ? 'Snap to grid: ON' : 'Snap to grid: OFF'}
                aria-label="Toggle snap to grid"
                className={`daw-btn w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
                  snapToGrid ? 'text-[#38BDF8] bg-[#38BDF8]/15' : 'text-[#8E8E99] hover:text-white'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPxPerSec((z) => Math.max(18, z - 12))}
                title={`Zoom out (${zoomPct}%) — Ctrl -`}
                aria-label="Zoom out"
                className="daw-btn w-6 h-6 rounded hover:bg-[#1E1E28] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomPxPerSec((z) => Math.min(180, z + 12))}
                title={`Zoom in (${zoomPct}%) — Ctrl +`}
                aria-label="Zoom in"
                className="daw-btn w-6 h-6 rounded hover:bg-[#1E1E28] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              ref={timelineScrollRef}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 10 : -10;
                  setZoomPxPerSec((z) => Math.max(18, Math.min(180, z + delta)));
                } else if (e.shiftKey && timelineScrollRef.current) {
                  timelineScrollRef.current.scrollLeft += e.deltaY;
                }
              }}
              className="flex-1 overflow-auto relative bg-[#030305]"
            >
              <div className="flex min-w-max min-h-full">
                {/* Sticky Track Headers Column (BandLab Dark Left Rail) */}
                <div className="w-[222px] sm:w-[238px] shrink-0 sticky left-0 z-20 bg-[#0A0A0D] border-r border-[#1C1C24] flex flex-col">
                  {/* Top "+ Add Track" Header Strip */}
                  <div className="h-8 px-2 bg-[#111115] border-b border-[#1D1D25] flex items-center justify-between gap-1 sticky top-0 z-20">
                    <button
                      type="button"
                      onClick={() => setShowAddTrackMenu(true)}
                      className="daw-btn h-6 px-2.5 rounded-full bg-[#1C1C24] hover:bg-[#282834] border border-[#2C2C38] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      Add Track
                    </button>

                    <div className="flex items-center gap-0.5">
                      {(selectedClip || selectedClipIds.size > 0) && (
                        <>
                          <button
                            type="button"
                            onClick={() => duplicateSelectedClip()}
                            title="Duplicate Clip (⌘D)"
                            aria-label="Duplicate clip"
                            className="daw-btn w-6 h-6 rounded hover:bg-[#1F1F28] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const ids =
                                selectedClipIds.size > 0
                                  ? selectedClipIds
                                  : selectedClip
                                  ? new Set([selectedClip.clipId])
                                  : new Set<string>();
                              if (ids.size === 0) return;
                              mutateProject((prev) => ({
                                ...prev,
                                tracks: prev.tracks.map((t) => ({
                                  ...t,
                                  clips: t.clips.map((c) =>
                                    ids.has(c.id) ? { ...c, looped: !c.looped } : c
                                  ),
                                })),
                              }));
                            }}
                            title="Toggle Loop Extend on Selected Clip(s)"
                            aria-label="Toggle Loop Extend"
                            className="daw-btn w-6 h-6 rounded hover:bg-[#1F1F28] text-[#A1A1AA] hover:text-[#38BDF8] flex items-center justify-center cursor-pointer"
                          >
                            <Repeat className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSelectedClip()}
                            title="Delete Clip (Del)"
                            aria-label="Delete clip"
                            className="daw-btn w-6 h-6 rounded hover:bg-red-500/20 text-red-400 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {clipboardClip && (
                        <button
                          type="button"
                          onClick={pasteClipAtPlayhead}
                          title={`Paste "${clipboardClip.name}" at Playhead (⌘V)`}
                          aria-label="Paste clip"
                          className="daw-btn w-6 h-6 rounded hover:bg-[#1F1F28] text-[#38BDF8] flex items-center justify-center cursor-pointer"
                        >
                          <ClipboardPaste className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => splitSelectedClip()}
                        title="Split Clip at Playhead (S)"
                        aria-label="Split clip"
                        className="daw-btn w-6 h-6 rounded hover:bg-[#1F1F28] text-[#9A9AA6] hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Scissors className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleBottomTool('mixer')}
                        title="Open Mixer"
                        aria-label="Toggle Mixer"
                        className={`daw-btn w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
                          !bottomCollapsed && bottomTab === 'mixer'
                            ? 'text-[#FF6A00] bg-[#FF6A00]/15'
                            : 'text-[#9A9AA6] hover:text-white hover:bg-[#1F1F28]'
                        }`}
                      >
                        <Sliders className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Track Header Rows (Draggable Vertically for BandLab-Style Reordering) */}
                  <div ref={trackListRef} className="relative flex flex-col">
                    {project.tracks.map((tr, idx) => {
                      const isSelected = tr.id === selectedTrackId;
                      const isDragged = trackDrag?.trackId === tr.id;
                      let shiftY = 0;
                      if (trackDrag && !isDragged) {
                        if (trackDrag.fromIndex < trackDrag.overIndex && idx > trackDrag.fromIndex && idx <= trackDrag.overIndex) {
                          shiftY = -TRACK_ROW_HEIGHT;
                        } else if (trackDrag.fromIndex > trackDrag.overIndex && idx >= trackDrag.overIndex && idx < trackDrag.fromIndex) {
                          shiftY = TRACK_ROW_HEIGHT;
                        }
                      }
                      return (
                        <div
                          key={tr.id}
                          onClick={() => setSelectedTrackId(tr.id)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setSelectedTrackId(tr.id);
                            setContextMenu({ kind: 'track', x: e.clientX, y: e.clientY, trackId: tr.id });
                          }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            const tgt = e.target as HTMLElement;
                            if (tgt.closest('button, input, select')) return;
                            trackDragRef.current = {
                              trackId: tr.id,
                              fromIndex: idx,
                              overIndex: idx,
                              startY: e.clientY,
                              moved: false,
                            };
                          }}
                          style={{
                            transform: shiftY ? `translate3d(0, ${shiftY}px, 0)` : undefined,
                            opacity: isDragged ? 0.52 : 1,
                          }}
                          className={`daw-track-row h-[78px] border-b border-[#191922] px-2 py-2 flex flex-col justify-between relative cursor-grab active:cursor-grabbing ${
                            isSelected ? 'bg-[#14141A]' : 'bg-[#0C0C10] hover:bg-[#111116]'
                          } ${isDragged ? 'z-30 ring-1 ring-[#FF6A00]/70 shadow-2xl' : 'z-10'}`}
                        >
                        {/* Colored right accent border on active track (BandLab style!) */}
                        {isSelected && (
                          <span
                            className="w-[2.5px] absolute right-0 top-0 bottom-0"
                            style={{ backgroundColor: tr.color }}
                          />
                        )}

                        {/* Row A: Icon + Index + Name + M/S */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1 min-w-0 flex-1">
                            <GripVertical className="w-3 h-3 text-[#4F4F5C] hover:text-[#B4B4BE] shrink-0" />
                            <span className="shrink-0">{getTrackIcon(tr.type, tr.color)}</span>
                            <span className="text-[10px] font-mono tabular-nums text-[#71717A] shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <input
                              value={tr.name}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => updateTrack(tr.id, { name: e.target.value })}
                              className="bg-transparent text-[11px] font-semibold text-white outline-none min-w-0 truncate w-full"
                            />
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateTrack(tr.id, { armed: !tr.armed });
                              }}
                              title={tr.armed ? 'Disarm track recording' : 'Arm track for recording'}
                              aria-label="Arm track recording"
                              className={`daw-btn w-4 h-4 rounded-full flex items-center justify-center cursor-pointer ${
                                tr.armed ? 'bg-red-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.75)]' : 'bg-[#22222B] text-[#71717A] hover:text-white'
                              }`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateTrack(tr.id, { muted: !tr.muted });
                              }}
                              className={`daw-btn w-5 h-5 rounded text-[10px] font-bold cursor-pointer ${
                                tr.muted
                                  ? 'bg-red-500 text-white'
                                  : 'bg-[#1D1D25] text-[#B4B4BE] hover:text-white'
                              }`}
                            >
                              M
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateTrack(tr.id, { solo: !tr.solo });
                              }}
                              className={`daw-btn w-5 h-5 rounded text-[10px] font-bold cursor-pointer ${
                                tr.solo
                                  ? 'bg-amber-400 text-[#0A0A0C]'
                                  : 'bg-[#1D1D25] text-[#B4B4BE] hover:text-white'
                              }`}
                            >
                              S
                            </button>
                          </div>
                        </div>

                        {/* Row B: + Fx pill, Monitor toggle, Volume + Live dB Meter + Floating Readout & Pan Knob */}
                        <div className="flex items-center justify-between gap-2 relative">
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTrackId(tr.id);
                                  setFxTarget(tr.id);
                                }}
                                className="daw-btn h-[18px] px-1.5 rounded bg-[#1E1E27] hover:bg-[#2A2A37] text-[9px] font-semibold text-[#C4C4CC] hover:text-white cursor-pointer"
                              >
                                + Fx{tr.effects.length > 0 ? ` (${tr.effects.length})` : ''}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextMon = !tr.monitor;
                                  updateTrack(tr.id, { monitor: nextMon });
                                  if (nextMon) {
                                    notify(
                                      `Live mic monitor ON for "${tr.name}" — wear headphones to avoid feedback.`,
                                      'info'
                                    );
                                  }
                                }}
                                title={tr.monitor ? 'Disable live mic monitoring' : 'Enable live headphone monitoring'}
                                aria-label="Toggle live mic monitoring"
                                className={`daw-btn w-[18px] h-[18px] rounded flex items-center justify-center cursor-pointer ${
                                  tr.monitor
                                    ? 'bg-[#38BDF8]/22 text-[#38BDF8] ring-1 ring-[#38BDF8]/60 blue-glow'
                                    : 'bg-[#1D1D25] text-[#6B6B76] hover:text-white'
                                }`}
                              >
                                <Headphones className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowAudioIO(true);
                                }}
                                title="Configure Mic / Audio Interface"
                                className="daw-btn text-[8px] font-mono text-[#71717A] hover:text-[#38BDF8] px-1 cursor-pointer"
                              >
                                I/O
                              </button>
                            </div>

                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.02}
                              value={tr.volume}
                              onClick={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                updateTrack(tr.id, { volume: 1 });
                              }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setActiveReadout({ key: `vol_${tr.id}`, label: formatGainDb(tr.volume) });
                              }}
                              onPointerUp={() => setActiveReadout(null)}
                              onMouseEnter={() =>
                                setActiveReadout({ key: `vol_${tr.id}`, label: formatGainDb(tr.volume) })
                              }
                              onMouseLeave={() => setActiveReadout(null)}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                updateTrack(tr.id, { volume: v });
                                setActiveReadout({ key: `vol_${tr.id}`, label: formatGainDb(v) });
                              }}
                              aria-label={`${tr.name} volume`}
                              title="Double-click to reset to 0.0 dB"
                              style={{ accentColor: tr.color }}
                              className="w-full h-1 cursor-pointer block"
                            />

                            {/* Real-Time Color-Coded Peak dB Meter Bar */}
                            <PeakMeterBar
                              level={trackLevels[tr.id] || 0}
                              clipped={Boolean(clippedTracks[tr.id]) || (trackLevels[tr.id] || 0) >= 0.99}
                              onResetClip={() =>
                                setClippedTracks((prev) => ({ ...prev, [tr.id]: false }))
                              }
                              size="xs"
                              showClipBadge
                            />
                          </div>

                          <div
                            className="flex flex-col items-center shrink-0 relative"
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              updateTrack(tr.id, { pan: 0 });
                            }}
                            onMouseEnter={() =>
                              setActiveReadout({ key: `pan_${tr.id}`, label: formatPanLabel(tr.pan) })
                            }
                            onMouseLeave={() => setActiveReadout(null)}
                          >
                            <RotaryKnob
                              value={tr.pan}
                              min={-1}
                              max={1}
                              step={0.04}
                              defaultValue={0}
                              size={24}
                              showArc={false}
                              variant="light"
                              ariaLabel={`${tr.name} pan`}
                              onChange={(val) => {
                                updateTrack(tr.id, { pan: val });
                                setActiveReadout({ key: `pan_${tr.id}`, label: formatPanLabel(val) });
                              }}
                            />
                            <div className="flex justify-between w-6 text-[7px] text-[#6B6B76] leading-none mt-0.5 font-mono">
                              <span>L</span>
                              <span>R</span>
                            </div>
                          </div>

                          {(activeReadout?.key === `vol_${tr.id}` ||
                            activeReadout?.key === `pan_${tr.id}`) && (
                            <div className="absolute -top-4 right-0 px-1.5 py-0.5 rounded bg-[#0E0E14] border border-[#FF6A00]/65 text-[9px] font-mono font-bold text-[#FF8C3B] shadow-lg pointer-events-none z-50 whitespace-nowrap">
                              {activeReadout.label}
                            </div>
                          )}
                        </div>
                      </div>
                      );
                    })}
                    {/* Crisp Glowing Track Reorder Insertion Drop-Line */}
                    {trackDrag && trackDrag.fromIndex !== trackDrag.overIndex && (
                      <div
                        className="absolute left-1 right-1 h-[2.5px] bg-[#FF6A00] rounded-full shadow-[0_0_10px_rgba(255,106,0,0.9)] pointer-events-none z-40 transition-[top] duration-100 ease-out"
                        style={{
                          top:
                            trackDrag.overIndex > trackDrag.fromIndex
                              ? (trackDrag.overIndex + 1) * TRACK_ROW_HEIGHT - 1
                              : trackDrag.overIndex * TRACK_ROW_HEIGHT - 1,
                        }}
                      />
                    )}
                  </div>

                  {/* Empty pure-dark lower rail filler */}
                  <div className="flex-1 bg-[#050507] min-h-[180px]" />
                </div>

                {/* Right Timeline Grid, Clips & Iconic Dashed Drop Zone */}
                <div className="relative flex flex-col flex-1" style={{ width: timelineWidthPx, minWidth: timelineWidthPx }}>
                  {/* Bar Number Ruler (Click & Drag Scrubbing with Snap-to-Grid) */}
                  <div
                    ref={rulerRef}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      isScrubbingRef.current = true;
                      seekFromRuler(e.clientX);
                    }}
                    className="h-8 bg-[#0E0E12] border-b border-[#1D1D25] relative sticky top-0 z-20 cursor-ew-resize select-none touch-none"
                  >
                    {Array.from({ length: numBars }).map((_, i) => (
                      <div
                        key={i}
                        className="absolute top-0 bottom-0 border-l border-[#23232E] px-1.5 pt-1.5 text-[10px] font-mono tabular-nums text-[#8E8E99] pointer-events-none"
                        style={{ left: Math.round(i * barSec * zoomPxPerSec) }}
                      >
                        {i + 1}
                      </div>
                    ))}
                    {loopEnabled && (
                      <div
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.stopPropagation();
                          loopDragRef.current = {
                            mode: 'move',
                            startX: e.clientX,
                            origStart: loopStart,
                            origEnd: loopEnd,
                          };
                        }}
                        title="Drag to move loop region or drag edges to resize"
                        className="absolute top-0 bottom-0 bg-[#EF4444]/24 border-y border-[#EF4444]/70 cursor-grab active:cursor-grabbing pointer-events-auto z-20"
                        style={{
                          left: loopStart * zoomPxPerSec,
                          width: Math.max(12, (loopEnd - loopStart) * zoomPxPerSec),
                        }}
                      >
                        <div
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            loopDragRef.current = {
                              mode: 'start',
                              startX: e.clientX,
                              origStart: loopStart,
                              origEnd: loopEnd,
                            };
                          }}
                          className="absolute left-0 top-0 bottom-0 w-2 bg-[#EF4444]/80 hover:bg-[#EF4444] cursor-ew-resize"
                        />
                        <div
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            loopDragRef.current = {
                              mode: 'end',
                              startX: e.clientX,
                              origStart: loopStart,
                              origEnd: loopEnd,
                            };
                          }}
                          className="absolute right-0 top-0 bottom-0 w-2 bg-[#EF4444]/80 hover:bg-[#EF4444] cursor-ew-resize"
                        />
                      </div>
                    )}
                    {/* GPU-Composited White Playhead Cap (Draggable Handle) */}
                    <div
                      ref={playheadCapRef}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        isScrubbingRef.current = true;
                        seekFromRuler(e.clientX);
                      }}
                      className="w-3 h-3 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)] absolute left-0 bottom-0 -ml-1.5 translate-y-1/2 z-30 cursor-ew-resize will-change-transform"
                      style={{ transform: `translate3d(${playheadSec * zoomPxPerSec}px, 0, 0)` }}
                    />
                  </div>

                  {/* Track Lanes & Drop Zone */}
                  <div
                    ref={lanesContainerRef}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || !lanesContainerRef.current) return;
                      const tgt = e.target as HTMLElement;
                      if (tgt.closest('[data-clip-node="true"], [data-dropzone="true"], button')) return;
                      if (!e.shiftKey) {
                        setSelectedClip(null);
                        setSelectedClipIds(new Set());
                      }
                      const rect = lanesContainerRef.current.getBoundingClientRect();
                      const startX = Math.max(0, e.clientX - rect.left);
                      const startY = Math.max(0, e.clientY - rect.top);
                      marqueeRef.current = { startX, startY, curX: startX, curY: startY };
                      setMarquee({ startX, startY, curX: startX, curY: startY });
                    }}
                    className="relative flex-1"
                  >
                    {/* Subtle Vertical Bar Lines */}
                    <div className="absolute inset-0 pointer-events-none">
                      {Array.from({ length: numBars }).map((_, i) => (
                        <div
                          key={i}
                          className="absolute top-0 bottom-0 border-l border-[#121218]"
                          style={{ left: Math.round(i * barSec * zoomPxPerSec) }}
                        />
                      ))}
                    </div>

                    {project.tracks.map((tr) => {
                      const isCrossDragTarget = dragTargetTrackId === tr.id;
                      const laneGhost = fileDropGhost?.trackId === tr.id ? fileDropGhost : null;
                      return (
                        <div
                          key={tr.id}
                          onClick={() => {
                            setSelectedTrackId(tr.id);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const dropTime = snapTimeSec(
                              Math.max(0, (e.clientX - rect.left) / zoomPxPerSec)
                            );
                            const isKaizeSample = e.dataTransfer.types.includes('application/x-kaize-sample-id');
                            const fName = isKaizeSample
                              ? 'Drop KAIZE Sound'
                              : e.dataTransfer.items?.[0]?.kind === 'file'
                              ? 'Drop audio file'
                              : 'Drop clip';
                            setFileDropGhost({ trackId: tr.id, startTime: dropTime, label: fName });
                            if (snapToGrid) setSnapGuideSec(dropTime);
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                              setFileDropGhost((prev) => (prev?.trackId === tr.id ? null : prev));
                              setSnapGuideSec(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const dropTime = snapTimeSec(
                              Math.max(0, (e.clientX - rect.left) / zoomPxPerSec)
                            );
                            setFileDropGhost(null);
                            setSnapGuideSec(null);
                            const sampleId = e.dataTransfer.getData('application/x-kaize-sample-id');
                            if (sampleId) {
                              const sample = allDockSamples.find((s) => s.id === sampleId);
                              if (sample) {
                                void resolveSampleAudio(sample)
                                  .then((data) =>
                                    insertClipOntoTrack(
                                      sample.name,
                                      data.blob,
                                      data.peaks,
                                      data.durationSec,
                                      tr.id,
                                      dropTime
                                    )
                                  )
                                  .then(() => {
                                    setSelectedTrackId(tr.id);
                                    notify(`Dropped "${sample.name}" onto ${tr.name}.`, 'success');
                                  })
                                  .catch((err) => notify(friendlyFirebaseError(err), 'error'));
                              }
                              return;
                            }
                            const f = e.dataTransfer.files?.[0];
                            if (f) void importAudioFile(f, tr.id, dropTime);
                          }}
                          className={`h-[78px] border-b border-[#14141B] relative transition-colors duration-100 ${
                            isCrossDragTarget ? 'bg-[#FF6A00]/[0.07] ring-1 ring-inset ring-[#FF6A00]/45' : ''
                          }`}
                        >
                          {/* File Drag Ghost Preview */}
                          {laneGhost && (
                            <div
                              style={{ left: laneGhost.startTime * zoomPxPerSec, width: Math.max(96, barSec * zoomPxPerSec) }}
                              className="absolute top-1.5 bottom-1.5 rounded-md border border-dashed border-teal-400 bg-teal-400/15 pointer-events-none z-20 flex items-center px-2 text-[10px] font-mono text-teal-200 truncate"
                            >
                              {laneGhost.label} @ Bar {Math.floor(laneGhost.startTime / barSec) + 1}
                            </div>
                          )}

                          {/* Live Growing Real-Time Recording Region (<canvas> Peak Waveform) */}
                          {isRecording && liveRecState?.trackId === tr.id && (
                            <div
                              ref={liveRecRegionRef}
                              style={{
                                left: liveRecState.startSec * zoomPxPerSec,
                                width: Math.max(18, (playheadSec - liveRecState.startSec) * zoomPxPerSec),
                              }}
                              className="absolute top-1 bottom-1 rounded-md border border-red-500 bg-red-500/20 shadow-[0_0_20px_-4px_rgba(239,68,68,0.65)] overflow-hidden pointer-events-none z-[25]"
                            >
                              <div className="h-[18px] px-1.5 bg-red-500/45 flex items-center gap-1 text-[9px] font-semibold text-white truncate">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
                                <span className="truncate">Recording...</span>
                              </div>
                              <canvas
                                ref={liveRecCanvasRef}
                                width={600}
                                height={52}
                                className="w-full h-[calc(100%-18px)] block"
                              />
                            </div>
                          )}

                          {tr.clips.map((clip) => {
                            const isClipSel =
                              selectedClipIds.has(clip.id) ||
                              (selectedClip?.trackId === tr.id && selectedClip?.clipId === clip.id);
                            const leftPx = clip.startTime * zoomPxPerSec;
                            const widthPx = Math.max(24, clip.duration * zoomPxPerSec);
                            const cachedFull = fullPeaksRef.current.get(clip.localKey);
                            const fullPeaks =
                              cachedFull?.peaks ||
                              (clip.peaks?.length ? clip.peaks : [0.25, 0.55, 0.4, 0.7, 0.3]);
                            const fullDuration =
                              buffersRef.current.get(clip.localKey)?.duration ||
                              cachedFull?.duration ||
                              clip.sourceDuration ||
                              clip.offset + clip.duration;
                            const fadeInPct =
                              clip.fadeIn > 0 ? Math.min(48, (clip.fadeIn / clip.duration) * 100) : 0;
                            const fadeOutPct =
                              clip.fadeOut > 0 ? Math.min(48, (clip.fadeOut / clip.duration) * 100) : 0;

                            return (
                              <div
                                key={clip.id}
                                data-clip-node="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTrackId(tr.id);
                                  setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                  setSelectedClipIds((prev) => {
                                    if (e.shiftKey) {
                                      const next = new Set(prev);
                                      if (next.has(clip.id)) next.delete(clip.id);
                                      else next.add(clip.id);
                                      return next;
                                    }
                                    return new Set([clip.id]);
                                  });
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setSelectedTrackId(tr.id);
                                  setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                  setSelectedClipIds(new Set([clip.id]));
                                  setContextMenu({
                                    kind: 'clip',
                                    x: e.clientX,
                                    y: e.clientY,
                                    trackId: tr.id,
                                    clipId: clip.id,
                                  });
                                }}
                                onPointerDown={(e) => {
                                  if (e.button !== 0) return;
                                  e.stopPropagation();
                                  setSelectedTrackId(tr.id);
                                  setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                  if (!e.shiftKey && !selectedClipIds.has(clip.id)) {
                                    setSelectedClipIds(new Set([clip.id]));
                                  }
                                  dragStateRef.current = {
                                    mode: 'move',
                                    trackId: tr.id,
                                    currentTrackId: tr.id,
                                    clipId: clip.id,
                                    startX: e.clientX,
                                    startY: e.clientY,
                                    origStart: clip.startTime,
                                    origDuration: clip.duration,
                                    origOffset: clip.offset,
                                    origFadeIn: clip.fadeIn || 0,
                                    origFadeOut: clip.fadeOut || 0,
                                    sourceDuration: fullDuration,
                                    looped: Boolean(clip.looped),
                                    historyPushed: false,
                                  };
                                }}
                                style={{
                                  left: leftPx,
                                  width: widthPx,
                                  backgroundColor: `${tr.color}30`,
                                  borderColor: isClipSel ? '#FFFFFF' : `${tr.color}B8`,
                                }}
                                className={`group/clip absolute top-1 bottom-1 rounded-md border overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none transition-[box-shadow,border-color,opacity] duration-100 ${
                                  isClipSel ? 'ring-1 ring-white/80 shadow-[0_0_12px_rgba(255,255,255,0.2)]' : ''
                                } ${clip.muted ? 'daw-clip-muted' : ''}`}
                              >
                                {/* Sleek Clip Title Bar */}
                                <div
                                  className="h-[18px] px-1.5 flex items-center justify-between gap-1 text-[9px] font-semibold text-white truncate relative z-10"
                                  style={{ backgroundColor: `${tr.color}4A` }}
                                >
                                  <span className="truncate">{clip.name}</span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {activeReadout?.key === `clip_${clip.id}` && (
                                      <span className="px-1 rounded bg-black/75 text-[#FF8C3B] font-mono text-[8px]">
                                        {activeReadout.label}
                                      </span>
                                    )}
                                    {clip.looped && <Repeat className="w-2.5 h-2.5 text-white/90" />}
                                    {clip.muted && (
                                      <span className="px-1 rounded bg-black/45 text-[8px] font-mono">M</span>
                                    )}
                                  </span>
                                </div>

                                {/* Cropped / Loop-Tiled BandLab-Style Waveform + Fade Ramps */}
                                <div className="h-[calc(100%-18px)] w-full px-0.5 py-0.5 relative">
                                  {renderClipWaveform(
                                    fullPeaks,
                                    tr.color,
                                    clip.offset,
                                    clip.duration,
                                    fullDuration,
                                    Boolean(clip.looped)
                                  )}
                                  {(fadeInPct > 0 || fadeOutPct > 0) && (
                                    <svg
                                      viewBox="0 0 100 100"
                                      preserveAspectRatio="none"
                                      className="absolute inset-0 w-full h-full pointer-events-none"
                                    >
                                      {fadeInPct > 0 && (
                                        <polygon
                                          points={`0,0 ${fadeInPct},0 0,100`}
                                          fill="rgba(0,0,0,0.45)"
                                        />
                                      )}
                                      {fadeOutPct > 0 && (
                                        <polygon
                                          points={`100,0 ${100 - fadeOutPct},0 100,100`}
                                          fill="rgba(0,0,0,0.45)"
                                        />
                                      )}
                                    </svg>
                                  )}
                                </div>

                                {/* Fade In / Fade Out Interactive Corner Dots */}
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    setSelectedTrackId(tr.id);
                                    setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                    setSelectedClipIds(new Set([clip.id]));
                                    dragStateRef.current = {
                                      mode: 'fade-in',
                                      trackId: tr.id,
                                      currentTrackId: tr.id,
                                      clipId: clip.id,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origStart: clip.startTime,
                                      origDuration: clip.duration,
                                      origOffset: clip.offset,
                                      origFadeIn: clip.fadeIn || 0,
                                      origFadeOut: clip.fadeOut || 0,
                                      sourceDuration: fullDuration,
                                      looped: Boolean(clip.looped),
                                      historyPushed: false,
                                    };
                                  }}
                                  title="Drag horizontally to adjust Fade In"
                                  style={{ left: Math.max(4, (fadeInPct / 100) * widthPx - 4) }}
                                  className="absolute top-[19px] w-2.5 h-2.5 rounded-full bg-white/85 border border-black/70 shadow cursor-ew-resize z-30 opacity-0 group-hover/clip:opacity-100 transition-opacity"
                                />
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    setSelectedTrackId(tr.id);
                                    setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                    setSelectedClipIds(new Set([clip.id]));
                                    dragStateRef.current = {
                                      mode: 'fade-out',
                                      trackId: tr.id,
                                      currentTrackId: tr.id,
                                      clipId: clip.id,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origStart: clip.startTime,
                                      origDuration: clip.duration,
                                      origOffset: clip.offset,
                                      origFadeIn: clip.fadeIn || 0,
                                      origFadeOut: clip.fadeOut || 0,
                                      sourceDuration: fullDuration,
                                      looped: Boolean(clip.looped),
                                      historyPushed: false,
                                    };
                                  }}
                                  title="Drag horizontally to adjust Fade Out"
                                  style={{ right: Math.max(4, (fadeOutPct / 100) * widthPx - 4) }}
                                  className="absolute top-[19px] w-2.5 h-2.5 rounded-full bg-white/85 border border-black/70 shadow cursor-ew-resize z-30 opacity-0 group-hover/clip:opacity-100 transition-opacity"
                                />

                                {/* Crisp Left & Right Trim Grab Bars */}
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    setSelectedTrackId(tr.id);
                                    setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                    setSelectedClipIds(new Set([clip.id]));
                                    dragStateRef.current = {
                                      mode: 'trim-left',
                                      trackId: tr.id,
                                      currentTrackId: tr.id,
                                      clipId: clip.id,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origStart: clip.startTime,
                                      origDuration: clip.duration,
                                      origOffset: clip.offset,
                                      origFadeIn: clip.fadeIn || 0,
                                      origFadeOut: clip.fadeOut || 0,
                                      sourceDuration: fullDuration,
                                      looped: Boolean(clip.looped),
                                      historyPushed: false,
                                    };
                                  }}
                                  title="Drag to trim clip start"
                                  className="group/trim absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/20 flex items-center justify-center z-20 transition-colors"
                                >
                                  <span className="w-[3px] h-5 rounded-full bg-white/35 group-hover/trim:bg-white opacity-0 group-hover/clip:opacity-100 transition-opacity" />
                                </div>
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    setSelectedTrackId(tr.id);
                                    setSelectedClip({ trackId: tr.id, clipId: clip.id });
                                    setSelectedClipIds(new Set([clip.id]));
                                    dragStateRef.current = {
                                      mode: 'trim-right',
                                      trackId: tr.id,
                                      currentTrackId: tr.id,
                                      clipId: clip.id,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origStart: clip.startTime,
                                      origDuration: clip.duration,
                                      origOffset: clip.offset,
                                      origFadeIn: clip.fadeIn || 0,
                                      origFadeOut: clip.fadeOut || 0,
                                      sourceDuration: fullDuration,
                                      looped: Boolean(clip.looped),
                                      historyPushed: false,
                                    };
                                  }}
                                  title={clip.looped ? 'Drag to trim or loop extend' : 'Drag to trim clip end'}
                                  className="group/trim absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/20 flex items-center justify-center z-20 transition-colors"
                                >
                                  <span className="w-[3px] h-5 rounded-full bg-white/35 group-hover/trim:bg-white opacity-0 group-hover/clip:opacity-100 transition-opacity" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}

                    {/* Iconic Dashed BandLab Drop Zone Box Below Tracks */}
                    <div data-dropzone="true" className="px-2 py-3 sticky left-0 max-w-[calc(100vw-260px)] min-w-[320px]">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => dropFileInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            dropFileInputRef.current?.click();
                          }
                        }}
                        className="w-full min-h-[68px] rounded-xl border border-dashed border-[#2C2C38] hover:border-[#FF6A00]/70 bg-[#07070A]/80 hover:bg-[#0D0D13] flex flex-col items-center justify-center gap-1.5 px-4 py-3 cursor-pointer transition-colors text-center"
                      >
                        <Music className="w-4 h-4 text-[#C4C4CC]" />
                        <span className="text-xs text-[#C4C4CC] font-medium">
                          Drop a loop or an audio/MIDI/video file
                        </span>
                        {project.tracks.every((t) => t.clips.length === 0) && (
                          <button
                            type="button"
                            disabled={loadingStarter}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleLoadStarter();
                            }}
                            className="daw-btn mt-1 h-7 px-3 rounded-full bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            {loadingStarter ? 'Rendering...' : 'Load 140 BPM Trap Starter'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Marquee Box Selection Overlay */}
                    {marquee && (Math.abs(marquee.curX - marquee.startX) > 3 || Math.abs(marquee.curY - marquee.startY) > 3) && (
                      <div
                        className="absolute border border-[#38BDF8] bg-[#38BDF8]/15 rounded-sm pointer-events-none z-30"
                        style={{
                          left: Math.min(marquee.startX, marquee.curX),
                          top: Math.min(marquee.startY, marquee.curY),
                          width: Math.abs(marquee.curX - marquee.startX),
                          height: Math.abs(marquee.curY - marquee.startY),
                        }}
                      />
                    )}

                    {/* Live Grid Snap Guide Line */}
                    {snapGuideSec !== null && (
                      <div
                        className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#38BDF8]/80 pointer-events-none z-20"
                        style={{ left: snapGuideSec * zoomPxPerSec }}
                      />
                    )}

                    {/* GPU-Composited Vertical White Playhead Line (60fps+ rAF translate3d) */}
                    <div
                      ref={playheadLineRef}
                      className="absolute left-0 top-0 bottom-0 w-[1.5px] bg-white/95 shadow-[0_0_6px_rgba(255,255,255,0.45)] pointer-events-none z-20 will-change-transform"
                      style={{ transform: `translate3d(${playheadSec * zoomPxPerSec}px, 0, 0)` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Collapsible Workspace Drawer (opens with smooth slide-in micro-animation) */}
          {!bottomCollapsed && (
            <div className="border-t border-white/[0.08] bg-[#0B0B0F] shrink-0 daw-drawer-in">
              <div className="h-8 px-3 border-b border-white/[0.06] flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#D4D4DC] capitalize">
                  {bottomTab === 'fx'
                    ? 'FX Effects'
                    : bottomTab === 'autopitch'
                    ? 'AutoPitch'
                    : bottomTab === 'drums'
                    ? 'Drum Machine'
                    : bottomTab === 'keys'
                    ? 'Virtual Keys'
                    : bottomTab === 'lyrics'
                    ? 'Lyrics / Notes'
                    : 'Mixer'}
                </span>
                <button
                  type="button"
                  onClick={() => setBottomCollapsed(true)}
                  aria-label="Close bottom drawer"
                  className="w-6 h-6 rounded hover:bg-[#1E1E27] text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {bottomTab === 'mixer' && (
                <MixerPanel
                  tracks={project.tracks}
                  selectedTrackId={selectedTrackId}
                  masterVolume={project.masterVolume}
                  masterEffects={project.masterEffects}
                  trackLevels={trackLevels}
                  masterLevelL={masterLevelL}
                  masterLevelR={masterLevelR}
                  masterClipped={masterClipped}
                  onSelectTrack={setSelectedTrackId}
                  onUpdateTrack={updateTrack}
                  onUpdateMasterVolume={(vol) => mutateProject((p) => ({ ...p, masterVolume: vol }), false)}
                  onUpdateTrackEffects={updateTrackEffects}
                  onOpenFxDrawer={(target) => setFxTarget(target)}
                  onResetClip={() => setMasterClipped(false)}
                />
              )}
              {bottomTab === 'fx' && (
                <FxPedalStrip
                  track={project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0]}
                  userPresets={userPresets}
                  publicPresets={publicPresets}
                  compGrDb={trackGrDb[selectedTrackId || project.tracks[0]?.id || ''] || 0}
                  onUpdateTrackEffects={updateTrackEffects}
                  onOpenFullRack={() => setFxTarget(selectedTrackId || 'master')}
                />
              )}
              {bottomTab === 'autopitch' && (
                <AutoPitchPanel
                  track={project.tracks.find((t) => t.id === selectedTrackId) || project.tracks[0]}
                  musicalKey={project.musicalKey || 'C Minor'}
                  onChangeMusicalKey={(key) => mutateProject((p) => ({ ...p, musicalKey: key }), false)}
                  onUpdateTrackEffects={updateTrackEffects}
                  liveMicAnalyser={liveMicAnalyser}
                />
              )}
              {bottomTab === 'drums' && (
                <DrumMachinePanel
                  bpm={project.bpm}
                  onAddPatternToTimeline={(name, blob, peaks, durationSec) => {
                    const drumTrack =
                      project.tracks.find((t) => t.type === 'beat' || /drum|beat/i.test(t.name)) ||
                      project.tracks[0];
                    void insertClipOntoTrack(name, blob, peaks, durationSec, drumTrack?.id).then(() =>
                      notify(`Added "${name}" to ${drumTrack?.name || 'timeline'}.`, 'success')
                    );
                  }}
                />
              )}
              {bottomTab === 'keys' && (
                <VirtualKeysPanel musicalKey={project.musicalKey || 'C Minor'} />
              )}
              {bottomTab === 'lyrics' && (
                <LyricsPad
                  value={project.description || ''}
                  canEdit={canEdit}
                  onChange={(next) => mutateProject((p) => ({ ...p, description: next }), false)}
                />
              )}
            </div>
          )}

          {/* Row 4: BandLab-Style Glassmorphic Bottom Floating-Pill Bar */}
          <footer className="h-12 px-2.5 sm:px-3 daw-glass border-t border-white/[0.06] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
            {/* Bottom-Left Floating Pill Dock */}
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[#131319]/90 border border-white/[0.08] shrink-0">
              {(
                [
                  { id: 'autopitch', label: 'AutoPitch', icon: <Sparkles className="w-3.5 h-3.5" /> },
                  { id: 'fx', label: 'Fx Effects', icon: <Sliders className="w-3.5 h-3.5" /> },
                  { id: 'mixer', label: 'Mixer', icon: <AudioWaveform className="w-3.5 h-3.5" /> },
                  { id: 'drums', label: 'Drums', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                  { id: 'keys', label: 'Keys', icon: <Piano className="w-3.5 h-3.5" /> },
                ] as const
              ).map((tool) => {
                const active = !bottomCollapsed && bottomTab === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => toggleBottomTool(tool.id)}
                    className={`daw-btn h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#FF6A00]/20 text-[#FF8C3B]'
                        : 'text-[#9A9AA6] hover:text-white hover:bg-[#1C1C25]'
                    }`}
                  >
                    {tool.icon}
                    <span>{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Bottom-Center: Compact Real Live Spectrum Visualizer */}
            <div className="hidden xl:flex items-center gap-2 shrink-0">
              {isRecording && (
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/15 text-red-300 text-[10px] font-mono">
                  <Mic className="w-3 h-3" />
                  <div className="w-12 h-1.5 bg-[#1B1B22] rounded-full overflow-hidden">
                    <div className="h-full bg-red-500" style={{ width: `${Math.round(micLevel * 100)}%` }} />
                  </div>
                </div>
              )}
              <SpectrumVisualizer
                analyser={masterSpectrumNode}
                isPlaying={isPlaying}
                isRecording={isRecording}
                height={24}
              />
            </div>

            {/* Bottom-Right Floating Pill Dock */}
            <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[#131319] border border-[#22222C] shrink-0">
              <button
                type="button"
                onClick={() => toggleBottomTool('lyrics')}
                className={`daw-btn h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  !bottomCollapsed && bottomTab === 'lyrics'
                    ? 'bg-[#FF6A00]/20 text-[#FF8C3B]'
                    : 'text-[#9A9AA6] hover:text-white hover:bg-[#1C1C25]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Lyrics/Notes</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setShowMobileDock(true);
                  } else {
                    setShowRightDock((v) => !v);
                  }
                }}
                className={`daw-btn h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  showRightDock
                    ? 'bg-[#FF6A00]/20 text-[#FF8C3B]'
                    : 'text-[#9A9AA6] hover:text-white hover:bg-[#1C1C25]'
                }`}
              >
                <Music className="w-3.5 h-3.5" />
                <span>KAIZE Sounds</span>
              </button>
            </div>
          </footer>
        </div>

        {/* Desktop Collapsible Right Dock (Sounds / Beat Packs / Presets) */}
        {showRightDock && (
          <aside className="hidden lg:flex w-[268px] xl:w-[292px] shrink-0 flex-col bg-[#0C0C10] border-l border-[#202028] min-h-0">
            {renderRightDockContent()}
          </aside>
        )}

        {/* Mobile/Tablet Slide-Over Right Dock */}
        {showMobileDock && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/70">
            <div className="w-[290px] max-w-[90vw] h-full bg-[#0C0C10] border-l border-[#22222B] flex flex-col">
              {renderRightDockContent()}
            </div>
          </div>
        )}

        {/* Slide-Over Full Effects Rack & Presets Drawer */}
        {fxTarget && (
          <div className="fixed inset-0 z-50 bg-black/60 flex justify-end">
            <div className="w-full max-w-md h-full bg-[#111116] border-l border-[#262632] shadow-2xl overflow-y-auto">
              <EffectsRack
                targetLabel={fxTarget === 'master' ? 'Master Bus FX' : `${fxTrack?.name || 'Track'} FX`}
                effects={fxTarget === 'master' ? project.masterEffects : fxTrack?.effects || []}
                userPresets={userPresets}
                publicPresets={publicPresets}
                compGrDb={fxTarget === 'master' ? masterGrDb : trackGrDb[fxTrack?.id || ''] || 0}
                onRefreshPresets={onRefreshPresets}
                onClose={() => setFxTarget(null)}
                onChange={(nextEffects) => {
                  if (fxTarget === 'master') {
                    mutateProject((p) => ({ ...p, masterEffects: nextEffects }));
                  } else if (fxTrack) {
                    updateTrackEffects(fxTrack.id, nextEffects);
                  }
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showAddTrackMenu && (
        <AddTrackModal
          onClose={() => setShowAddTrackMenu(false)}
          onSelectTrackType={(type, openTool) => addTrack(type, openTool)}
          onImportFile={(file) => void importAudioFile(file)}
        />
      )}
      {showCollab && (
        <CollabModal
          project={project}
          currentTimeSec={playheadSec}
          onClose={() => setShowCollab(false)}
        />
      )}
      {showExport && (
        <ExportModal
          project={project}
          buffers={buffersRef.current}
          onClose={() => setShowExport(false)}
        />
      )}

      {/* Custom Dark Right-Click Context Menu (Clips & Track Headers) */}
      {(() => {
        const ctxTrackIdx = contextMenu
          ? project.tracks.findIndex((t) => t.id === contextMenu.trackId)
          : -1;
        const ctxTrack = ctxTrackIdx >= 0 ? project.tracks[ctxTrackIdx] : null;
        const ctxClip =
          contextMenu?.kind === 'clip' && ctxTrack
            ? ctxTrack.clips.find((c) => c.id === contextMenu.clipId) || null
            : null;
        return (
          <StudioContextMenu
            menu={contextMenu}
            clip={ctxClip}
            track={ctxTrack}
            trackIndex={ctxTrackIdx}
            trackCount={project.tracks.length}
            hasClipboard={Boolean(clipboardClip)}
            processing={processingAudio}
            onClose={() => setContextMenu(null)}
            onSplitClip={() => {
              if (contextMenu?.kind === 'clip') {
                splitSelectedClip({ trackId: contextMenu.trackId, clipId: contextMenu.clipId });
              }
            }}
            onCopyClip={() => {
              if (contextMenu?.kind === 'clip') {
                copySelectedClip({ trackId: contextMenu.trackId, clipId: contextMenu.clipId });
              }
            }}
            onCutClip={() => {
              if (contextMenu?.kind === 'clip') {
                cutSelectedClip({ trackId: contextMenu.trackId, clipId: contextMenu.clipId });
              }
            }}
            onDuplicateClip={() => {
              if (contextMenu?.kind === 'clip') {
                duplicateSelectedClip({ trackId: contextMenu.trackId, clipId: contextMenu.clipId });
              }
            }}
            onDeleteClip={() => {
              if (contextMenu?.kind === 'clip') {
                deleteSelectedClip({ trackId: contextMenu.trackId, clipId: contextMenu.clipId });
              }
            }}
            onRenameClip={(name) => {
              if (contextMenu?.kind === 'clip') {
                updateClipProps(contextMenu.trackId, contextMenu.clipId, { name });
              }
            }}
            onToggleMuteClip={() => {
              if (contextMenu?.kind === 'clip' && ctxClip) {
                updateClipProps(contextMenu.trackId, contextMenu.clipId, { muted: !ctxClip.muted });
              }
            }}
            onToggleLoopClip={() => {
              if (contextMenu?.kind === 'clip' && ctxClip) {
                updateClipProps(contextMenu.trackId, contextMenu.clipId, { looped: !ctxClip.looped });
              }
            }}
            onSetLoopToClip={() => {
              if (contextMenu?.kind === 'clip' && ctxClip) {
                const s = Math.max(0, ctxClip.startTime);
                const e = Math.max(s + 0.5, ctxClip.startTime + ctxClip.duration);
                setLoopStart(s);
                setLoopEnd(e);
                setLoopEnabled(true);
                notify(`Loop bracket set to "${ctxClip.name}".`, 'info');
              }
            }}
            onSetFade={(fadeIn, fadeOut) => {
              if (contextMenu?.kind === 'clip') {
                updateClipProps(contextMenu.trackId, contextMenu.clipId, { fadeIn, fadeOut });
              }
            }}
            onNormalizeClip={() => {
              if (contextMenu?.kind === 'clip') {
                void processClipAudio(contextMenu.trackId, contextMenu.clipId, 'Normalize', (buf, ctx) =>
                  normalizeAudioBuffer(ctx, buf, 0.98)
                );
              }
            }}
            onReverseClip={() => {
              if (contextMenu?.kind === 'clip') {
                void processClipAudio(contextMenu.trackId, contextMenu.clipId, 'Reverse', (buf, ctx) =>
                  reverseAudioBuffer(ctx, buf)
                );
              }
            }}
            onTransposeClip={(semitones) => {
              if (contextMenu?.kind === 'clip') {
                void processClipAudio(
                  contextMenu.trackId,
                  contextMenu.clipId,
                  `Transpose ${semitones > 0 ? '+' : ''}${semitones} st`,
                  (buf) => pitchShiftBuffer(buf, semitones),
                  (_nextBuf, prevClip) => ({
                    pitchShift: (prevClip.pitchShift || 0) + semitones,
                  })
                );
              }
            }}
            onTimeStretchClip={(ratio) => {
              if (contextMenu?.kind === 'clip') {
                void processClipAudio(
                  contextMenu.trackId,
                  contextMenu.clipId,
                  `Time Stretch ${ratio.toFixed(2)}×`,
                  (buf, ctx) => timeStretchBuffer(ctx, buf, ratio),
                  (nextBuf, prevClip) => ({
                    duration: Math.max(0.2, Math.min(nextBuf.duration, prevClip.duration * ratio)),
                    timeStretch: (prevClip.timeStretch || 1) * ratio,
                  })
                );
              }
            }}
            onDenoiseClip={(strength) => {
              if (contextMenu?.kind === 'clip') {
                void processClipAudio(
                  contextMenu.trackId,
                  contextMenu.clipId,
                  `Denoise (${Math.round(strength * 100)}%)`,
                  (buf) => denoiseAudioBuffer(buf, strength)
                );
              }
            }}
            onRenameTrack={(name) => {
              if (contextMenu) updateTrack(contextMenu.trackId, { name });
            }}
            onDuplicateTrack={() => {
              if (contextMenu) duplicateTrack(contextMenu.trackId);
            }}
            onMoveTrackUp={() => {
              if (ctxTrackIdx > 0) reorderTrack(ctxTrackIdx, ctxTrackIdx - 1);
            }}
            onMoveTrackDown={() => {
              if (ctxTrackIdx >= 0 && ctxTrackIdx < project.tracks.length - 1) {
                reorderTrack(ctxTrackIdx, ctxTrackIdx + 1);
              }
            }}
            onFreezeBounceTrack={() => {
              if (contextMenu) void freezeBounceTrack(contextMenu.trackId);
            }}
            onExportTrackWav={() => {
              if (contextMenu) void exportTrackAudio(contextMenu.trackId, 'wav');
            }}
            onExportTrackMp3={() => {
              if (contextMenu) void exportTrackAudio(contextMenu.trackId, 'mp3');
            }}
            onClearTrack={() => {
              if (contextMenu) clearTrack(contextMenu.trackId);
            }}
            onDeleteTrack={() => {
              if (contextMenu) deleteTrack(contextMenu.trackId);
            }}
          />
        );
      })()}

      {/* Glassmorphic Mastering Presets Dropdown (A/B Bypass, EQ Curve, Live GR Meter) */}
      {showMasteringMenu && (
        <MasteringPopover
          activePresetId={activeMasterPresetId}
          bypassed={masterBypassed}
          hasCustomChain={project.masterEffects.length > 0}
          gainReductionDb={masterGrDb}
          isPlaying={isPlaying}
          onSelectPreset={handleSelectMasteringPreset}
          onToggleBypass={handleToggleMasterBypass}
          onOpenRack={() => setFxTarget('master')}
          onClose={() => setShowMasteringMenu(false)}
        />
      )}

      {/* Glassmorphic Audio I/O Device Selector Popover */}
      {showAudioIO && (
        <AudioIOPopover
          settings={audioIO}
          liveInputLevel={micLevel}
          onChange={(patch) => setAudioIO((prev) => ({ ...prev, ...patch }))}
          onClose={() => setShowAudioIO(false)}
        />
      )}
    </div>
  );
};
