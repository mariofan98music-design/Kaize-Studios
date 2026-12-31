import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Plus, Square, Trash2 } from 'lucide-react';
import { audioBufferToWavBlob, extractPeaksFromBuffer } from '../lib/audioCache';

interface DrumMachinePanelProps {
  bpm: number;
  onAddPatternToTimeline: (name: string, blob: Blob, peaks: number[], durationSec: number) => void;
}

type LaneId = 'kick' | 'snare' | 'hihat' | 'openhat' | 'sub808';

const LANES: { id: LaneId; label: string; color: string }[] = [
  { id: 'kick', label: 'Kick', color: '#38BDF8' },
  { id: 'snare', label: 'Snare', color: '#F59E0B' },
  { id: 'hihat', label: 'Hi-Hat', color: '#FF6A00' },
  { id: 'openhat', label: 'Open Hat', color: '#34D399' },
  { id: 'sub808', label: '808', color: '#A855F7' },
];

type PatternMap = Record<LaneId, boolean[]>;

const EMPTY_STEPS = () => Array<boolean>(16).fill(false);

const PRESETS: Record<string, { label: string; pattern: PatternMap }> = {
  trap: {
    label: 'Trap',
    pattern: {
      kick: [true, false, false, false, false, false, true, false, false, false, true, false, false, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hihat: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
      openhat: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, false],
      sub808: [true, false, false, false, false, false, true, false, false, false, false, true, false, false, false, false],
    },
  },
  boombap: {
    label: 'Boom Bap',
    pattern: {
      kick: [true, false, false, false, false, false, false, true, true, false, false, false, false, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hihat: [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
      openhat: [false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, false],
      sub808: [true, false, false, false, false, false, false, false, true, false, false, false, false, false, true, false],
    },
  },
  house: {
    label: 'House',
    pattern: {
      kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
      snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
      hihat: [false, false, true, false, false, false, true, false, false, false, true, false, false, false, true, false],
      openhat: [false, false, true, false, false, false, false, false, false, false, true, false, false, false, false, false],
      sub808: [false, false, false, false, false, false, true, false, false, false, false, false, false, false, true, false],
    },
  },
  drill: {
    label: 'Drill',
    pattern: {
      kick: [true, false, false, false, false, false, false, false, false, true, false, false, false, false, true, false],
      snare: [false, false, false, false, false, false, true, false, false, false, false, false, true, false, false, false],
      hihat: [true, false, true, false, true, false, false, true, true, false, true, false, false, true, true, false],
      openhat: [false, false, false, true, false, false, false, false, false, false, false, true, false, false, false, false],
      sub808: [true, false, false, false, false, false, false, false, false, true, false, false, false, false, true, false],
    },
  },
};

function scheduleDrumHit(
  ctx: BaseAudioContext,
  lane: LaneId,
  at: number,
  dest: AudioNode = ctx.destination
) {
  const sr = ctx.sampleRate;
  const makeNoise = (dur: number, filterType: BiquadFilterType, freq: number, q: number, gainAmt: number) => {
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(sr * dur)), sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainAmt, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(at);
  };

  if (lane === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(160, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.08);
    g.gain.setValueAtTime(0.95, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + 0.33);
  } else if (lane === 'snare') {
    makeNoise(0.22, 'bandpass', 2200, 0.9, 0.68);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(210, at);
    osc.frequency.exponentialRampToValueAtTime(125, at + 0.09);
    g.gain.setValueAtTime(0.45, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + 0.15);
  } else if (lane === 'hihat') {
    makeNoise(0.075, 'highpass', 7600, 1.3, 0.38);
  } else if (lane === 'openhat') {
    makeNoise(0.32, 'highpass', 6600, 1.1, 0.34);
  } else if (lane === 'sub808') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(112, at);
    osc.frequency.exponentialRampToValueAtTime(49, at + 0.06);
    g.gain.setValueAtTime(0.85, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.65);
    osc.connect(g);
    g.connect(dest);
    osc.start(at);
    osc.stop(at + 0.66);
  }
}

export const DrumMachinePanel: React.FC<DrumMachinePanelProps> = ({
  bpm,
  onAddPatternToTimeline,
}) => {
  const [pattern, setPattern] = useState<PatternMap>(PRESETS.trap.pattern);
  const [activePreset, setActivePreset] = useState('trap');
  const [playing, setPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [bouncing, setBouncing] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const patternRef = useRef(pattern);
  patternRef.current = pattern;

  const getCtx = useCallback(() => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    if (audioCtxRef.current.state === 'suspended') void audioCtxRef.current.resume();
    return audioCtxRef.current;
  }, []);

  const stop = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setPlaying(false);
    setCurrentStep(-1);
  }, []);

  const togglePlay = useCallback(() => {
    if (playing) {
      stop();
      return;
    }
    const ctx = getCtx();
    stepRef.current = 0;
    const stepMs = Math.max(70, (60 / (bpm || 120) / 4) * 1000);
    setPlaying(true);

    const triggerStep = () => {
      const idx = stepRef.current;
      setCurrentStep(idx);
      const now = ctx.currentTime;
      for (const lane of LANES) {
        if (patternRef.current[lane.id][idx]) {
          scheduleDrumHit(ctx, lane.id, now);
        }
      }
      stepRef.current = (idx + 1) % 16;
    };

    triggerStep();
    timerRef.current = window.setInterval(triggerStep, stepMs);
  }, [bpm, getCtx, playing, stop]);

  useEffect(() => {
    return () => {
      stop();
      void audioCtxRef.current?.close();
    };
  }, [stop]);

  const toggleCell = (lane: LaneId, stepIdx: number) => {
    const turningOn = !pattern[lane][stepIdx];
    setPattern((prev) => ({
      ...prev,
      [lane]: prev[lane].map((v, i) => (i === stepIdx ? !v : v)),
    }));
    if (turningOn) {
      scheduleDrumHit(getCtx(), lane, getCtx().currentTime);
    }
  };

  const applyPreset = (key: string) => {
    if (key === 'clear') {
      setActivePreset('');
      setPattern({
        kick: EMPTY_STEPS(),
        snare: EMPTY_STEPS(),
        hihat: EMPTY_STEPS(),
        openhat: EMPTY_STEPS(),
        sub808: EMPTY_STEPS(),
      });
      return;
    }
    setActivePreset(key);
    setPattern(
      Object.fromEntries(
        LANES.map((l) => [l.id, [...PRESETS[key].pattern[l.id]]])
      ) as PatternMap
    );
  };

  const handleBounceToTimeline = async () => {
    setBouncing(true);
    try {
      const sr = 44100;
      const stepSec = 60 / (bpm || 120) / 4;
      const durationSec = stepSec * 16 + 0.35; // tail headroom
      const offline = new OfflineAudioContext(2, Math.ceil(sr * durationSec), sr);

      for (let i = 0; i < 16; i++) {
        const at = i * stepSec;
        for (const lane of LANES) {
          if (pattern[lane.id][i]) {
            scheduleDrumHit(offline, lane.id, at, offline.destination);
          }
        }
      }

      const rendered = await offline.startRendering();
      const blob = audioBufferToWavBlob(rendered, 16);
      const peaks = extractPeaksFromBuffer(rendered, 72);
      const presetName = activePreset ? PRESETS[activePreset]?.label : 'Custom';
      onAddPatternToTimeline(`${presetName} Beat (${bpm} BPM)`, blob, peaks, stepSec * 16);
    } finally {
      setBouncing(false);
    }
  };

  return (
    <div className="bg-[#0E0E13] px-3 py-2.5 flex flex-col gap-2.5 h-[228px] overflow-auto">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={togglePlay}
            className={`h-7 px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              playing ? 'bg-[#FF6A00] text-white' : 'bg-[#1C1C25] hover:bg-[#262632] text-white'
            }`}
          >
            {playing ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            {playing ? 'Stop' : 'Preview'}
          </button>

          <div className="w-px h-4 bg-[#262632] mx-1" />

          {Object.entries(PRESETS).map(([key, item]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                activePreset === key
                  ? 'bg-[#FF6A00]/20 border border-[#FF6A00]/50 text-[#FF8C3B]'
                  : 'bg-[#16161D] border border-[#24242F] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => applyPreset('clear')}
            title="Clear pattern"
            className="h-7 px-2 rounded-md bg-[#16161D] border border-[#24242F] text-[#8E8E99] hover:text-red-400 flex items-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={bouncing}
          onClick={() => void handleBounceToTimeline()}
          className="h-7 px-3 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {bouncing ? 'Rendering...' : 'Add Pattern to Timeline'}
        </button>
      </div>

      {/* 16-Step Sequencer Grid */}
      <div className="min-w-[640px] flex flex-col gap-1.5">
        {LANES.map((lane) => (
          <div key={lane.id} className="grid grid-cols-[84px_repeat(16,minmax(0,1fr))] gap-1 items-center">
            <button
              type="button"
              onClick={() => scheduleDrumHit(getCtx(), lane.id, getCtx().currentTime)}
              className="h-7 px-2 rounded-md bg-[#16161D] border border-[#24242E] flex items-center gap-1.5 text-[11px] font-medium text-[#E4E4EC] hover:border-[#3A3A48] cursor-pointer text-left truncate"
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: lane.color }} />
              <span className="truncate">{lane.label}</span>
            </button>

            {pattern[lane.id].map((active, stepIdx) => {
              const isCurrent = currentStep === stepIdx;
              const isAltBeat = Math.floor(stepIdx / 4) % 2 === 1;
              return (
                <button
                  key={stepIdx}
                  type="button"
                  onClick={() => toggleCell(lane.id, stepIdx)}
                  aria-label={`${lane.label} step ${stepIdx + 1}`}
                  className={`h-7 rounded-[4px] border transition-all cursor-pointer ${
                    isCurrent ? 'ring-1 ring-white' : ''
                  }`}
                  style={{
                    backgroundColor: active
                      ? lane.color
                      : isAltBeat
                      ? '#191922'
                      : '#13131A',
                    borderColor: active ? '#FFFFFF55' : '#262632',
                    opacity: active ? (isCurrent ? 1 : 0.9) : isCurrent ? 0.9 : 0.75,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
