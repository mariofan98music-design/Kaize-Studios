import React from 'react';
import {
  Layers,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../context/AudioPlayerContext';
import { formatDuration } from '../lib/validation';

interface MiniPlayerBarProps {
  onOpenProfile?: (uid: string) => void;
  onOpenProject?: (projectId: string) => void;
}

export const MiniPlayerBar: React.FC<MiniPlayerBarProps> = ({
  onOpenProfile,
  onOpenProject,
}) => {
  const {
    currentTrack,
    queue,
    isPlaying,
    currentTime,
    duration,
    volume,
    muted,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    stopAndClear,
  } = useAudioPlayer();

  if (!currentTrack) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="fixed bottom-16 md:bottom-0 left-0 right-0 z-30 bg-[#0F0F14]/95 backdrop-blur-lg border-t border-white/[0.1] shadow-2xl">
      {/* Top interactive seek strip */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Global track progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        onClick={(e) => {
          if (!duration) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          seekTo(ratio * duration);
        }}
        className="h-1.5 w-full bg-[#22222C] cursor-pointer group relative"
      >
        <div
          className="h-full bg-gradient-to-r from-[#FF5722] to-[#FF8C3B] transition-all duration-75"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
        {/* Track Identity */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-lg bg-[#1A1A23] border border-[#2C2C38] flex items-center justify-center shrink-0">
            <div className="flex items-end gap-[2px] h-4">
              {[0.55, 0.9, 0.45, 0.8].map((h, i) => (
                <span
                  key={i}
                  className={`w-[2.5px] rounded-full bg-[#FF6A00] ${isPlaying ? 'animate-pulse' : ''}`}
                  style={{ height: `${Math.round(h * 100)}%` }}
                />
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">
              {currentTrack.title}
            </div>
            <button
              type="button"
              onClick={() => {
                if (currentTrack.authorId && onOpenProfile) {
                  onOpenProfile(currentTrack.authorId);
                }
              }}
              className="text-[11px] text-[#8E8E99] hover:text-[#FF8C3B] truncate block text-left cursor-pointer"
            >
              {currentTrack.subtitle}
            </button>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            disabled={queue.length <= 1}
            onClick={playPrev}
            aria-label="Previous track"
            className="w-8 h-8 rounded-full text-[#A1A1AA] hover:text-white disabled:opacity-35 flex items-center justify-center cursor-pointer"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-full bg-[#FF5722] hover:bg-orange-500 text-white flex items-center justify-center cursor-pointer transition-transform active:scale-95"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            disabled={queue.length <= 1}
            onClick={playNext}
            aria-label="Next track"
            className="w-8 h-8 rounded-full text-[#A1A1AA] hover:text-white disabled:opacity-35 flex items-center justify-center cursor-pointer"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#8E8E99] ml-2">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
        </div>

        {/* Right Controls: Project jump + Volume + Close */}
        <div className="flex items-center gap-2 shrink-0">
          {currentTrack.projectId && onOpenProject && (
            <button
              type="button"
              onClick={() => onOpenProject(currentTrack.projectId!)}
              className="hidden md:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#1A1A23] hover:bg-[#23232F] border border-[#2E2E3B] text-xs font-medium text-white cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-[#FF6A00]" />
              Open Session
            </button>
          )}

          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="w-7 h-7 rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Global volume"
              className="w-16 accent-[#FF5722] cursor-pointer"
            />
          </div>

          <button
            type="button"
            onClick={stopAndClear}
            aria-label="Close player"
            className="w-8 h-8 rounded-lg text-[#71717A] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
