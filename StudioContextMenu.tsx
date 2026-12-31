import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ClipboardCopy,
  Copy,
  Download,
  Eraser,
  Layers,
  Pencil,
  Repeat,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { AudioClip, Track } from '../types/kaize';

export type ContextMenuState =
  | {
      kind: 'clip';
      x: number;
      y: number;
      trackId: string;
      clipId: string;
    }
  | {
      kind: 'track';
      x: number;
      y: number;
      trackId: string;
    }
  | null;

interface StudioContextMenuProps {
  menu: ContextMenuState;
  clip: AudioClip | null;
  track: Track | null;
  trackIndex: number;
  trackCount: number;
  hasClipboard: boolean;
  canPasteAtPlayhead?: boolean;
  processing?: boolean;
  onClose: () => void;
  // Clip Actions
  onSplitClip: () => void;
  onCopyClip: () => void;
  onCutClip: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: () => void;
  onRenameClip: (name: string) => void;
  onToggleMuteClip: () => void;
  onToggleLoopClip: () => void;
  onSetLoopToClip?: () => void;
  onSetFade: (fadeIn: number, fadeOut: number) => void;
  onNormalizeClip: () => void;
  onReverseClip: () => void;
  onTransposeClip: (semitones: number) => void;
  onTimeStretchClip: (ratio: number) => void;
  onDenoiseClip: (strength: number) => void;
  // Track Actions
  onRenameTrack: (name: string) => void;
  onDuplicateTrack: () => void;
  onMoveTrackUp: () => void;
  onMoveTrackDown: () => void;
  onFreezeBounceTrack: () => void;
  onExportTrackWav: () => void;
  onExportTrackMp3: () => void;
  onClearTrack: () => void;
  onDeleteTrack: () => void;
}

type SubPanel = null | 'fade' | 'pitch' | 'stretch' | 'denoise' | 'rename';

export const StudioContextMenu: React.FC<StudioContextMenuProps> = ({
  menu,
  clip,
  track,
  trackIndex,
  trackCount,
  processing,
  onClose,
  onSplitClip,
  onCopyClip,
  onCutClip,
  onDuplicateClip,
  onDeleteClip,
  onRenameClip,
  onToggleMuteClip,
  onToggleLoopClip,
  onSetLoopToClip,
  onSetFade,
  onNormalizeClip,
  onReverseClip,
  onTransposeClip,
  onTimeStretchClip,
  onDenoiseClip,
  onRenameTrack,
  onDuplicateTrack,
  onMoveTrackUp,
  onMoveTrackDown,
  onFreezeBounceTrack,
  onExportTrackWav,
  onExportTrackMp3,
  onClearTrack,
  onDeleteTrack,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: menu?.x || 0, top: menu?.y || 0 });
  const [sub, setSub] = useState<SubPanel>(null);
  const [renameVal, setRenameVal] = useState('');
  const [fadeInVal, setFadeInVal] = useState(0);
  const [fadeOutVal, setFadeOutVal] = useState(0);
  const [pitchVal, setPitchVal] = useState(0);
  const [stretchVal, setStretchVal] = useState(1);
  const [denoiseVal, setDenoiseVal] = useState(0.72);

  useEffect(() => {
    setSub(null);
    if (menu?.kind === 'clip' && clip) {
      setRenameVal(clip.name);
      setFadeInVal(Number((clip.fadeIn || 0).toFixed(2)));
      setFadeOutVal(Number((clip.fadeOut || 0).toFixed(2)));
      setPitchVal(0);
      setStretchVal(1);
    } else if (menu?.kind === 'track' && track) {
      setRenameVal(track.name);
    }
  }, [menu, clip, track]);

  // Clamp inside viewport cleanly so menus never overflow right or bottom edges
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const pad = 10;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(Math.max(pad, menu.x), maxLeft),
      top: Math.min(Math.max(pad, menu.y), maxTop),
    });
  }, [menu, sub]);

  // Dismiss on Escape or click outside
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const MenuRow: React.FC<{
    icon: React.ReactNode;
    label: string;
    shortcut?: string;
    accent?: 'default' | 'orange' | 'teal' | 'danger';
    hasSub?: boolean;
    disabled?: boolean;
    onClick: () => void;
  }> = ({ icon, label, shortcut, accent = 'default', hasSub, disabled, onClick }) => (
    <button
      type="button"
      disabled={disabled || processing}
      onClick={onClick}
      className={`daw-btn w-full h-8 px-2.5 rounded-lg flex items-center justify-between gap-3 text-[12px] font-medium text-left cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
        accent === 'danger'
          ? 'text-red-400 hover:bg-red-500/15 hover:text-red-300'
          : accent === 'orange'
          ? 'text-[#FF8C3B] hover:bg-[#FF6A00]/18 hover:text-[#FFA463]'
          : accent === 'teal'
          ? 'text-teal-300 hover:bg-teal-500/15 hover:text-teal-200'
          : 'text-[#E4E4EC] hover:bg-[#23232F] hover:text-white'
      }`}
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <span className="shrink-0 opacity-85">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-center gap-1 shrink-0 text-[10px] font-mono text-[#7D7D89]">
        {shortcut}
        {hasSub && <ChevronRight className="w-3 h-3" />}
      </span>
    </button>
  );

  const Divider = () => <div className="my-1 border-t border-[#22222D]" />;

  return (
    <div
      ref={ref}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-[90] w-[248px] rounded-xl bg-[#121218]/97 backdrop-blur-xl border border-[#2C2C3A] shadow-[0_20px_60px_-10px_rgba(0,0,0,0.85)] p-1.5 daw-menu-in select-none"
    >
      {/* Header Badge */}
      <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-[#1E1E28] mb-1">
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider font-mono text-[#7D7D89]">
            {menu.kind === 'clip' ? 'Audio Region' : `Track ${String(trackIndex + 1).padStart(2, '0')}`}
          </div>
          <div className="text-xs font-semibold text-white truncate">
            {menu.kind === 'clip' ? clip?.name || 'Clip' : track?.name || 'Track'}
          </div>
        </div>
        {sub && (
          <button
            type="button"
            onClick={() => setSub(null)}
            aria-label="Back to menu"
            className="w-6 h-6 rounded-md hover:bg-[#242430] text-[#9A9AA6] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Inline Sub-Panels */}
      {sub === 'rename' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = renameVal.trim();
            if (!trimmed) return;
            if (menu.kind === 'clip') onRenameClip(trimmed);
            else onRenameTrack(trimmed);
            onClose();
          }}
          className="p-2 space-y-2"
        >
          <input
            autoFocus
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            maxLength={60}
            className="w-full h-8 px-2.5 rounded-lg bg-[#0A0A0E] border border-[#323242] focus:border-[#FF6A00] text-xs text-white outline-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSub(null)}
              className="daw-btn flex-1 h-7 rounded-lg bg-[#1F1F29] hover:bg-[#2A2A37] text-xs text-[#C4C4CC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="daw-btn flex-1 h-7 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-xs font-semibold text-white cursor-pointer"
            >
              Save Name
            </button>
          </div>
        </form>
      )}

      {sub === 'fade' && clip && (
        <div className="p-2 space-y-2.5">
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[#C4C4CC]">
              <span>Fade In</span>
              <span className="font-mono text-[#FF8C3B]">{fadeInVal.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0.5, Number((clip.duration * 0.5).toFixed(2)))}
              step={0.05}
              value={fadeInVal}
              onChange={(e) => setFadeInVal(Number(e.target.value))}
              className="w-full studio-slider"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px] text-[#C4C4CC]">
              <span>Fade Out</span>
              <span className="font-mono text-[#FF8C3B]">{fadeOutVal.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0.5, Number((clip.duration * 0.5).toFixed(2)))}
              step={0.05}
              value={fadeOutVal}
              onChange={(e) => setFadeOutVal(Number(e.target.value))}
              className="w-full studio-slider"
            />
          </label>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                onSetFade(0, 0);
                onClose();
              }}
              className="daw-btn flex-1 h-7 rounded-lg bg-[#1F1F29] hover:bg-[#2A2A37] text-[11px] text-[#C4C4CC] cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                onSetFade(fadeInVal, fadeOutVal);
                onClose();
              }}
              className="daw-btn flex-1 h-7 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-[11px] font-semibold text-white cursor-pointer"
            >
              Apply Fade
            </button>
          </div>
        </div>
      )}

      {sub === 'pitch' && (
        <div className="p-2 space-y-2.5">
          <div className="flex justify-between text-[11px] text-[#C4C4CC]">
            <span>Transpose</span>
            <span className="font-mono text-teal-300 font-semibold">
              {pitchVal > 0 ? `+${pitchVal}` : pitchVal} st
            </span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={1}
            value={pitchVal}
            onChange={(e) => setPitchVal(Number(e.target.value))}
            className="w-full studio-slider"
          />
          <div className="grid grid-cols-5 gap-1">
            {[-12, -5, 0, 5, 12].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPitchVal(st)}
                className={`daw-btn h-6 rounded text-[10px] font-mono cursor-pointer ${
                  pitchVal === st ? 'bg-[#FF6A00] text-white' : 'bg-[#1D1D27] text-[#B4B4BE] hover:text-white'
                }`}
              >
                {st > 0 ? `+${st}` : st}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={pitchVal === 0 || processing}
            onClick={() => {
              onTransposeClip(pitchVal);
              onClose();
            }}
            className="daw-btn w-full h-7 rounded-lg bg-[#FF6A00] hover:bg-orange-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer"
          >
            {processing ? 'Processing...' : 'Render Pitch Shift'}
          </button>
        </div>
      )}

      {sub === 'stretch' && (
        <div className="p-2 space-y-2.5">
          <div className="flex justify-between text-[11px] text-[#C4C4CC]">
            <span>Time Stretch</span>
            <span className="font-mono text-[#38BDF8] font-semibold">{stretchVal.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={stretchVal}
            onChange={(e) => setStretchVal(Number(e.target.value))}
            className="w-full studio-slider"
          />
          <div className="grid grid-cols-4 gap-1">
            {[0.5, 0.75, 1.25, 1.5].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setStretchVal(r)}
                className={`daw-btn h-6 rounded text-[10px] font-mono cursor-pointer ${
                  Math.abs(stretchVal - r) < 0.01
                    ? 'bg-[#38BDF8] text-[#0A0A0C] font-bold'
                    : 'bg-[#1D1D27] text-[#B4B4BE] hover:text-white'
                }`}
              >
                {r}×
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={Math.abs(stretchVal - 1) < 0.01 || processing}
            onClick={() => {
              onTimeStretchClip(stretchVal);
              onClose();
            }}
            className="daw-btn w-full h-7 rounded-lg bg-[#FF6A00] hover:bg-orange-500 disabled:opacity-40 text-[11px] font-semibold text-white cursor-pointer"
          >
            {processing ? 'Processing...' : 'Apply Time Stretch'}
          </button>
        </div>
      )}

      {sub === 'denoise' && (
        <div className="p-2 space-y-2.5">
          <p className="text-[10px] leading-relaxed text-[#9A9AA6]">
            Removes room hum, mic hiss, and background noise using adaptive noise-floor gating & filtering.
          </p>
          <div className="flex justify-between text-[11px] text-[#C4C4CC]">
            <span>Reduction Strength</span>
            <span className="font-mono text-teal-300 font-semibold">{Math.round(denoiseVal * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={denoiseVal}
            onChange={(e) => setDenoiseVal(Number(e.target.value))}
            className="w-full studio-slider"
          />
          <button
            type="button"
            disabled={processing}
            onClick={() => {
              onDenoiseClip(denoiseVal);
              onClose();
            }}
            className="daw-btn w-full h-7 rounded-lg bg-teal-500 hover:bg-teal-400 text-[#041412] text-[11px] font-bold cursor-pointer"
          >
            {processing ? 'Denoising...' : 'Denoise Region'}
          </button>
        </div>
      )}

      {/* Primary Clip Right-Click Menu */}
      {!sub && menu.kind === 'clip' && clip && (
        <div className="space-y-0.5">
          <MenuRow
            icon={<Scissors className="w-3.5 h-3.5" />}
            label="Split at Playhead"
            shortcut="S"
            onClick={() => {
              onSplitClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<ClipboardCopy className="w-3.5 h-3.5" />}
            label="Copy"
            shortcut="⌘C"
            onClick={() => {
              onCopyClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Scissors className="w-3.5 h-3.5 rotate-90" />}
            label="Cut"
            shortcut="⌘X"
            onClick={() => {
              onCutClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Copy className="w-3.5 h-3.5" />}
            label="Duplicate"
            shortcut="⌘D"
            onClick={() => {
              onDuplicateClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Pencil className="w-3.5 h-3.5" />}
            label="Rename Clip"
            hasSub
            onClick={() => setSub('rename')}
          />
          <Divider />
          <MenuRow
            icon={clip.muted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            label={clip.muted ? 'Unmute Region' : 'Mute Region'}
            onClick={() => {
              onToggleMuteClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Repeat className="w-3.5 h-3.5" />}
            label={clip.looped ? 'Disable Loop Region' : 'Loop Region'}
            accent={clip.looped ? 'orange' : 'default'}
            onClick={() => {
              onToggleLoopClip();
              onClose();
            }}
          />
          {onSetLoopToClip && (
            <MenuRow
              icon={<Repeat className="w-3.5 h-3.5 text-red-400" />}
              label="Set Loop Bracket to Clip"
              onClick={() => {
                onSetLoopToClip();
                onClose();
              }}
            />
          )}
          <MenuRow
            icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            label="Fade In / Out..."
            hasSub
            onClick={() => setSub('fade')}
          />
          <Divider />
          <MenuRow
            icon={<TrendingUp className="w-3.5 h-3.5" />}
            label="Normalize"
            onClick={() => {
              onNormalizeClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Undo2 className="w-3.5 h-3.5" />}
            label="Reverse"
            onClick={() => {
              onReverseClip();
              onClose();
            }}
          />
          <MenuRow
            icon={<Sparkles className="w-3.5 h-3.5" />}
            label="Transpose / Pitch Shift..."
            hasSub
            onClick={() => setSub('pitch')}
          />
          <MenuRow
            icon={<Wind className="w-3.5 h-3.5" />}
            label="Time Stretch..."
            hasSub
            onClick={() => setSub('stretch')}
          />
          <MenuRow
            icon={<Sparkles className="w-3.5 h-3.5" />}
            label="Denoise (Remove Noise)..."
            accent="teal"
            hasSub
            onClick={() => setSub('denoise')}
          />
          <Divider />
          <MenuRow
            icon={<Trash2 className="w-3.5 h-3.5" />}
            label="Delete"
            shortcut="Del"
            accent="danger"
            onClick={() => {
              onDeleteClip();
              onClose();
            }}
          />
        </div>
      )}

      {/* Primary Track Header Right-Click Menu */}
      {!sub && menu.kind === 'track' && track && (
        <div className="space-y-0.5">
          <MenuRow
            icon={<Pencil className="w-3.5 h-3.5" />}
            label="Rename Track"
            hasSub
            onClick={() => setSub('rename')}
          />
          <MenuRow
            icon={<Copy className="w-3.5 h-3.5" />}
            label="Duplicate Track"
            onClick={() => {
              onDuplicateTrack();
              onClose();
            }}
          />
          <MenuRow
            icon={<ArrowUp className="w-3.5 h-3.5" />}
            label="Move Track Up"
            disabled={trackIndex <= 0}
            onClick={() => {
              onMoveTrackUp();
              onClose();
            }}
          />
          <MenuRow
            icon={<ArrowDown className="w-3.5 h-3.5" />}
            label="Move Track Down"
            disabled={trackIndex >= trackCount - 1}
            onClick={() => {
              onMoveTrackDown();
              onClose();
            }}
          />
          <Divider />
          <MenuRow
            icon={<Layers className="w-3.5 h-3.5" />}
            label="Freeze / Bounce Track"
            accent="orange"
            disabled={track.clips.length === 0}
            onClick={() => {
              onFreezeBounceTrack();
              onClose();
            }}
          />
          <MenuRow
            icon={<Download className="w-3.5 h-3.5" />}
            label="Export Track as WAV"
            disabled={track.clips.length === 0}
            onClick={() => {
              onExportTrackWav();
              onClose();
            }}
          />
          <MenuRow
            icon={<Download className="w-3.5 h-3.5" />}
            label="Export Track as MP3"
            disabled={track.clips.length === 0}
            onClick={() => {
              onExportTrackMp3();
              onClose();
            }}
          />
          <Divider />
          <MenuRow
            icon={<Eraser className="w-3.5 h-3.5" />}
            label="Clear Track"
            disabled={track.clips.length === 0}
            onClick={() => {
              onClearTrack();
              onClose();
            }}
          />
          <MenuRow
            icon={<Trash2 className="w-3.5 h-3.5" />}
            label="Delete Track"
            accent="danger"
            disabled={trackCount <= 1}
            onClick={() => {
              onDeleteTrack();
              onClose();
            }}
          />
        </div>
      )}
    </div>
  );
};
