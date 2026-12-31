import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export interface PlayableTrack {
  id: string;
  title: string;
  subtitle: string;
  src: string;
  authorId?: string;
  projectId?: string;
  durationSec?: number;
  onFirstPlay?: () => void;
}

interface AudioPlayerContextValue {
  currentTrack: PlayableTrack | null;
  queue: PlayableTrack[];
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playTrack: (track: PlayableTrack, nextQueue?: PlayableTrack[]) => Promise<void>;
  togglePlay: () => Promise<void>;
  playNext: () => void;
  playPrev: () => void;
  seekTo: (sec: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  stopAndClear: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export const AudioPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playedIdsRef = useRef<Set<string>>(new Set());

  const [currentTrack, setCurrentTrack] = useState<PlayableTrack | null>(null);
  const [queue, setQueue] = useState<PlayableTrack[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [muted, setMuted] = useState(false);

  const ensureAudioEl = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const playTrack = useCallback(
    async (track: PlayableTrack, nextQueue?: PlayableTrack[]) => {
      const el = ensureAudioEl();
      if (nextQueue && nextQueue.length > 0) {
        setQueue(nextQueue);
      }

      if (currentTrack?.id === track.id && el.src === track.src) {
        if (el.paused) {
          await el.play().catch(() => {});
          setIsPlaying(true);
        } else {
          el.pause();
          setIsPlaying(false);
        }
        return;
      }

      el.pause();
      el.src = track.src;
      el.volume = muted ? 0 : volume;
      el.currentTime = 0;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec || 0);

      try {
        await el.play();
        setIsPlaying(true);
        if (!playedIdsRef.current.has(track.id)) {
          playedIdsRef.current.add(track.id);
          track.onFirstPlay?.();
        }
      } catch {
        setIsPlaying(false);
      }
    },
    [currentTrack?.id, ensureAudioEl, muted, volume]
  );

  const playNext = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const idx = queue.findIndex((q) => q.id === currentTrack.id);
    if (idx === -1) return;
    const next = queue[(idx + 1) % queue.length];
    if (next && next.id !== currentTrack.id) {
      void playTrack(next, queue);
    }
  }, [currentTrack, playTrack, queue]);

  const playPrev = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const idx = queue.findIndex((q) => q.id === currentTrack.id);
    if (idx === -1) return;
    const prev = queue[(idx - 1 + queue.length) % queue.length];
    if (prev && prev.id !== currentTrack.id) {
      void playTrack(prev, queue);
    }
  }, [currentTrack, playTrack, queue]);

  useEffect(() => {
    const el = ensureAudioEl();
    const onTime = () => setCurrentTime(el.currentTime);
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    };
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      if (queue.length > 1 && currentTrack) {
        const idx = queue.findIndex((q) => q.id === currentTrack.id);
        if (idx >= 0 && idx < queue.length - 1) {
          void playTrack(queue[idx + 1], queue);
        }
      }
    };
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnded);
    el.addEventListener('pause', onPause);
    el.addEventListener('play', onPlay);

    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('play', onPlay);
    };
  }, [currentTrack, ensureAudioEl, playTrack, queue]);

  const togglePlay = useCallback(async () => {
    const el = audioRef.current;
    if (!el || !currentTrack) return;
    if (el.paused) {
      await el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [currentTrack]);

  const seekTo = useCallback(
    (sec: number) => {
      const el = audioRef.current;
      if (!el || !duration) return;
      const clamped = Math.max(0, Math.min(duration, sec));
      el.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration]
  );

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    setMuted(clamped === 0);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (audioRef.current) {
        audioRef.current.volume = next ? 0 : volume;
      }
      return next;
    });
  }, [volume]);

  const stopAndClear = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  return (
    <AudioPlayerContext.Provider
      value={{
        currentTrack,
        queue,
        isPlaying,
        currentTime,
        duration,
        volume,
        muted,
        playTrack,
        togglePlay,
        playNext,
        playPrev,
        seekTo,
        setVolume,
        toggleMute,
        stopAndClear,
      }}
    >
      {children}
    </AudioPlayerContext.Provider>
  );
};

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useAudioPlayer must be used inside AudioPlayerProvider');
  }
  return ctx;
}
