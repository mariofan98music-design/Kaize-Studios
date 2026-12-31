import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { PlayableTrack, useAudioPlayer } from '../context/AudioPlayerContext';
import { formatDuration } from '../lib/validation';

interface WaveformPlayerProps {
  src: string;
  peaks: number[];
  durationSec: number;
  title: string;
  track?: PlayableTrack;
  queue?: PlayableTrack[];
  onFirstPlay?: () => void;
}

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  src,
  peaks,
  durationSec,
  title,
  track,
  queue,
  onFirstPlay,
}) => {
  const player = useAudioPlayer();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [localPlaying, setLocalPlaying] = useState(false);
  const [localTime, setLocalTime] = useState(0);
  const [localDuration, setLocalDuration] = useState(durationSec || 0);
  const [localMuted, setLocalMuted] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const useGlobal = Boolean(track);
  const isGlobalActive = useGlobal && player.currentTrack?.id === track?.id;

  const playing = useGlobal ? isGlobalActive && player.isPlaying : localPlaying;
  const currentTime = useGlobal ? (isGlobalActive ? player.currentTime : 0) : localTime;
  const duration = useGlobal
    ? isGlobalActive && player.duration > 0
      ? player.duration
      : durationSec || 0
    : localDuration;
  const muted = useGlobal ? player.muted : localMuted;

  const displayPeaks =
    peaks && peaks.length >= 16
      ? peaks
      : Array.from({ length: 64 }, (_, i) => {
          const x = Math.sin(i * 0.45) * 0.35 + Math.cos(i * 0.19) * 0.25 + 0.45;
          return Math.max(0.12, Math.min(1, x));
        });

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const togglePlay = async () => {
    if (!src) return;
    setError(null);
    if (useGlobal && track) {
      await player.playTrack(
        {
          ...track,
          onFirstPlay: () => {
            if (!hasPlayed) {
              setHasPlayed(true);
              onFirstPlay?.();
            }
          },
        },
        queue
      );
      return;
    }

    const el = audioRef.current;
    if (!el) return;
    if (localPlaying) {
      el.pause();
      setLocalPlaying(false);
    } else {
      try {
        await el.play();
        setLocalPlaying(true);
        if (!hasPlayed) {
          setHasPlayed(true);
          onFirstPlay?.();
        }
      } catch {
        setError('Unable to play this audio file in your browser.');
      }
    }
  };

  const handleSeek = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (useGlobal && track) {
      if (!isGlobalActive) {
        await player.playTrack(
          {
            ...track,
            onFirstPlay: () => {
              if (!hasPlayed) {
                setHasPlayed(true);
                onFirstPlay?.();
              }
            },
          },
          queue
        );
      }
      player.seekTo(ratio * duration);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = ratio * duration;
    setLocalTime(el.currentTime);
  };

  const progress = duration > 0 ? currentTime / duration : 0;

  return (
    <div className="bg-[#111115] border border-[#24242D] rounded-xl p-3 sm:p-4 space-y-2.5">
      {!useGlobal && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          muted={localMuted}
          onTimeUpdate={(e) => setLocalTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setLocalDuration(d);
          }}
          onEnded={() => {
            setLocalPlaying(false);
            setLocalTime(0);
          }}
          onError={() => setError('Audio source could not be loaded.')}
        />
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={playing ? `Pause ${title}` : `Play ${title}`}
          className="w-11 h-11 rounded-full bg-orange-500 hover:bg-orange-600 text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer"
        >
          {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>

        <div
          role="slider"
          aria-label={`Seek ${title}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => void handleSeek(e)}
          className="flex-1 h-12 flex items-center gap-[2px] cursor-pointer select-none overflow-hidden"
        >
          {displayPeaks.map((peak, i) => {
            const barPos = i / displayPeaks.length;
            const active = barPos <= progress;
            return (
              <div
                key={i}
                style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                className={`flex-1 min-w-[2px] rounded-full transition-colors ${
                  active ? 'bg-orange-500' : 'bg-[#343440]'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            if (useGlobal) player.toggleMute();
            else setLocalMuted((m) => !m);
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          className="min-w-[36px] min-h-[36px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8E8E99] pl-14 pr-1">
        <span>{formatDuration(currentTime)}</span>
        <span>{formatDuration(duration)}</span>
      </div>

      {error && <p className="text-xs text-red-400 pl-14">{error}</p>}
    </div>
  );
};
