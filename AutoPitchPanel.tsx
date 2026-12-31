import React, { useEffect, useMemo, useState } from 'react';
import { Power, Sparkles } from 'lucide-react';
import { createEffect } from '../lib/audioEffects';
import { AudioEffect, Track } from '../types/kaize';
import { RotaryKnob } from './RotaryKnob';

interface AutoPitchPanelProps {
  track: Track | undefined;
  musicalKey: string;
  onChangeMusicalKey: (key: string) => void;
  onUpdateTrackEffects: (trackId: string, effects: AudioEffect[]) => void;
  /** Optional live mic analyser for real-time detected vs corrected note indicator */
  liveMicAnalyser?: AnalyserNode | null;
}

const KEYS = [
  'Chromatic',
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
  'C Major',
  'D Major',
  'E Major',
  'F Major',
  'G Major',
  'A Major',
  'B Major',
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
];

const CHROMATIC = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC_MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 11];
const MINOR_PENTA_INTERVALS = [0, 3, 5, 7, 10];

function getScaleNotes(keyLabel: string): string[] {
  if (/chromatic/i.test(keyLabel)) return CHROMATIC;
  const parts = keyLabel.split(' ');
  const root = parts[0] || 'C';
  const modeStr = parts.slice(1).join(' ').toLowerCase();
  const rootIdx = CHROMATIC.indexOf(root);
  if (rootIdx === -1) return ['C', 'D', 'Eb', 'F', 'G', 'Ab', 'Bb'];
  let intervals = MINOR_INTERVALS;
  if (modeStr.includes('harmonic')) intervals = HARMONIC_MINOR_INTERVALS;
  else if (modeStr.includes('pentatonic')) intervals = MINOR_PENTA_INTERVALS;
  else if (modeStr.includes('maj')) intervals = MAJOR_INTERVALS;
  return intervals.map((step) => CHROMATIC[(rootIdx + step) % 12]);
}

function detectPitchHz(buf: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.015) return null;

  const minLag = Math.floor(sampleRate / 950);
  const maxLag = Math.floor(sampleRate / 65);
  let bestOffset = -1;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag && lag < buf.length / 2; lag++) {
    let corr = 0;
    for (let i = 0; i < buf.length / 2; i++) {
      corr += buf[i] * buf[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestOffset = lag;
    }
  }
  if (bestOffset <= 0) return null;
  return sampleRate / bestOffset;
}

function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

function snapMidiToScale(midi: number, scaleNotes: string[]): string {
  const nearest = Math.round(midi);
  let bestName = CHROMATIC[((nearest % 12) + 12) % 12];
  let bestDist = 99;
  for (let d = -2; d <= 2; d++) {
    const candidate = CHROMATIC[(((nearest + d) % 12) + 12) % 12];
    if (scaleNotes.includes(candidate) && Math.abs(d) < bestDist) {
      bestDist = Math.abs(d);
      bestName = candidate;
    }
  }
  return bestName;
}

interface PitchMode {
  id: string;
  label: string;
  desc: string;
  retuneMs: number;
  humanize: number;
  formant: number;
  amount: number;
  build: (retuneSpeed: number, humanize: number, formant: number, mix: number) => AudioEffect[];
}

const MODES: PitchMode[] = [
  {
    id: 'hard_trap',
    label: 'Hard Trap Tune',
    desc: '0ms hard T-Pain/trap snap',
    retuneMs: 0,
    humanize: 5,
    formant: 0,
    amount: 0.96,
    build: (_spd, _hum, form, mix) => [
      createEffect('pitch_correction', { shiftCents: form * 8, speed: 1, retuneMs: 0, humanize: 5, mix: Math.max(0.88, mix) }),
      createEffect('saturation', { warmth: 0.18, output: 1.0 }),
    ],
  },
  {
    id: 'melodic_glide',
    label: 'Melodic Rap Glide',
    desc: 'Liquid glide + chorus & plate',
    retuneMs: 18,
    humanize: 28,
    formant: 0,
    amount: 0.82,
    build: (spd, _hum, form, mix) => [
      createEffect('pitch_correction', { shiftCents: form * 8, speed: Math.max(0.45, spd), retuneMs: 18, humanize: 28, mix }),
      createEffect('chorus', { rate: 0.75, depth: 0.0022, mix: 0.2 }),
      createEffect('reverb', { decay: 1.8, mix: 0.12, tone: 4400 }),
    ],
  },
  {
    id: 'natural_singing',
    label: 'Natural Singing Polish',
    desc: 'Smooth vibrato-friendly tuning',
    retuneMs: 58,
    humanize: 58,
    formant: 0,
    amount: 0.56,
    build: (spd, hum, form, mix) => [
      createEffect('pitch_correction', {
        shiftCents: form * 8,
        speed: Math.max(0.18, spd * (1 - hum * 0.28)),
        retuneMs: 58,
        humanize: 58,
        mix: Math.min(0.72, mix),
      }),
    ],
  },
  {
    id: 'subtle_lock',
    label: 'Subtle Pitch Lock',
    desc: 'Transparent studio pitch stability',
    retuneMs: 85,
    humanize: 78,
    formant: 0,
    amount: 0.38,
    build: (spd, hum, form, mix) => [
      createEffect('pitch_correction', {
        shiftCents: form * 8,
        speed: Math.max(0.12, spd * (1 - hum * 0.35)),
        retuneMs: 85,
        humanize: 78,
        mix: Math.min(0.5, mix),
      }),
    ],
  },
];

export const AutoPitchPanel: React.FC<AutoPitchPanelProps> = ({
  track,
  musicalKey,
  onChangeMusicalKey,
  onUpdateTrackEffects,
  liveMicAnalyser,
}) => {
  const pitchFx = track?.effects.find((e) => e.type === 'pitch_correction');
  const enabled = Boolean(pitchFx?.enabled);
  const strength = Number(pitchFx?.params?.mix ?? 0.78);
  const [retuneMs, setRetuneMs] = useState<number>(() =>
    pitchFx?.params?.retuneMs !== undefined ? Number(pitchFx.params.retuneMs) : 14
  );
  const [humanize, setHumanize] = useState<number>(() =>
    pitchFx?.params?.humanize !== undefined ? Number(pitchFx.params.humanize) : 20
  );
  const [formantShift, setFormantShift] = useState<number>(() =>
    pitchFx?.params?.shiftCents !== undefined ? Math.round(Number(pitchFx.params.shiftCents) / 8) : 0
  );
  const [activeModeId, setActiveModeId] = useState<string>('hard_trap');
  const [detected, setDetected] = useState<{
    note: string;
    target: string;
    cents: number;
  } | null>(null);

  useEffect(() => {
    if (!pitchFx) return;
    if (pitchFx.params.retuneMs !== undefined) setRetuneMs(Number(pitchFx.params.retuneMs));
    if (pitchFx.params.humanize !== undefined) setHumanize(Number(pitchFx.params.humanize));
    if (pitchFx.params.shiftCents !== undefined) {
      setFormantShift(Math.round(Number(pitchFx.params.shiftCents) / 8));
    }
  }, [pitchFx]);

  const scaleNotes = useMemo(() => getScaleNotes(musicalKey), [musicalKey]);

  // Live pitch detection loop when monitoring / recording mic
  useEffect(() => {
    if (!liveMicAnalyser) {
      setDetected(null);
      return;
    }
    const buf = new Float32Array(liveMicAnalyser.fftSize);
    let raf = 0;
    let lastTs = 0;
    const loop = (ts: number) => {
      if (ts - lastTs >= 65) {
        lastTs = ts;
        liveMicAnalyser.getFloatTimeDomainData(buf);
        const hz = detectPitchHz(buf, liveMicAnalyser.context.sampleRate);
        if (hz && hz > 65 && hz < 950) {
          const midi = hzToMidi(hz);
          const nearest = Math.round(midi);
          const note = CHROMATIC[((nearest % 12) + 12) % 12];
          const target = snapMidiToScale(midi, scaleNotes);
          const cents = Math.round((midi - nearest) * 100);
          setDetected({ note, target, cents });
        } else {
          setDetected(null);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [liveMicAnalyser, scaleNotes]);

  const computeSpeedParam = (ms: number, hum: number) => {
    const base = 1 - Math.min(100, Math.max(0, ms)) / 115;
    return Math.max(0.1, Math.min(1, base * (1 - (hum / 100) * 0.35)));
  };

  const togglePower = () => {
    if (!track) return;
    if (pitchFx) {
      onUpdateTrackEffects(
        track.id,
        track.effects.map((e) => (e.id === pitchFx.id ? { ...e, enabled: !e.enabled } : e))
      );
    } else {
      onUpdateTrackEffects(track.id, [
        ...track.effects,
        createEffect('pitch_correction', {
          shiftCents: formantShift * 8,
          speed: computeSpeedParam(retuneMs, humanize),
          retuneMs,
          humanize,
          mix: strength,
        }),
      ]);
    }
  };

  const updatePitchParams = (
    nextMix: number,
    nextMs = retuneMs,
    nextHum = humanize,
    nextFormant = formantShift
  ) => {
    if (!track) return;
    const speed = computeSpeedParam(nextMs, nextHum);
    const shiftCents = nextFormant * 8;
    if (pitchFx) {
      onUpdateTrackEffects(
        track.id,
        track.effects.map((e) =>
          e.id === pitchFx.id
            ? {
                ...e,
                enabled: true,
                params: {
                  ...e.params,
                  mix: nextMix,
                  speed,
                  retuneMs: nextMs,
                  humanize: nextHum,
                  shiftCents,
                },
              }
            : e
        )
      );
    } else {
      onUpdateTrackEffects(track.id, [
        ...track.effects,
        createEffect('pitch_correction', {
          shiftCents,
          speed,
          retuneMs: nextMs,
          humanize: nextHum,
          mix: nextMix,
        }),
      ]);
    }
  };

  const applyMode = (mode: PitchMode) => {
    if (!track) return;
    setActiveModeId(mode.id);
    setRetuneMs(mode.retuneMs);
    setHumanize(mode.humanize);
    setFormantShift(mode.formant);
    const speed = computeSpeedParam(mode.retuneMs, mode.humanize);
    const preserved = track.effects.filter(
      (e) => !['pitch_correction', 'vocal_doubler', 'chorus', 'distortion'].includes(e.type)
    );
    onUpdateTrackEffects(track.id, [
      ...preserved,
      ...mode.build(speed, mode.humanize / 100, mode.formant, mode.amount),
    ]);
  };

  return (
    <div className="bg-[#0C0C11] px-4 py-3 h-[238px] overflow-auto flex flex-col md:flex-row items-center justify-between gap-5 daw-tab-in">
      {/* Left: Power + Big Mix Dial + Live Pitch Wheel */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={togglePower}
            className={`daw-btn w-11 h-11 rounded-full border-2 flex items-center justify-center cursor-pointer ${
              enabled
                ? 'border-[#FF6A00] bg-[#FF6A00]/20 text-[#FF8C3B] orange-glow'
                : 'border-[#2D2D38] bg-[#16161C] text-[#7D7D89] hover:text-white'
            }`}
            aria-label={enabled ? 'Bypass AutoPitch' : 'Enable AutoPitch'}
          >
            <Power className="w-5 h-5" />
          </button>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            {enabled ? 'Locked' : 'Bypass'}
          </span>
        </div>

        <RotaryKnob
          value={Math.round(strength * 100)}
          min={0}
          max={100}
          step={1}
          defaultValue={78}
          size={92}
          label="Mix %"
          valueLabel={`${Math.round(strength * 100)}%`}
          accentColor="#FF6A00"
          ariaLabel="AutoPitch Mix"
          onChange={(val) => updatePitchParams(val / 100)}
        />

        {/* Visual Live Note / Pitch Correction Readout */}
        <div className="w-[104px] h-[104px] rounded-full bg-[#111118] border border-white/[0.1] flex flex-col items-center justify-center relative shrink-0 shadow-[inset_0_0_24px_rgba(0,0,0,0.6)]">
          <div className="text-[8px] font-mono uppercase tracking-wider text-[#71717A]">
            {detected ? 'LIVE IN → LOCK' : 'MIC STANDBY'}
          </div>
          <div className="font-display text-2xl font-extrabold text-white leading-none mt-1">
            {detected ? detected.target : '—'}
          </div>
          <div className="text-[10px] font-mono mt-1 text-[#FF8C3B]">
            {detected
              ? `${detected.note} ${detected.cents >= 0 ? `+${detected.cents}` : detected.cents}ct`
              : musicalKey.split(' ')[0]}
          </div>
          {detected && (
            <span
              className="absolute bottom-2.5 w-10 h-1 rounded-full bg-[#1E1E28] overflow-hidden"
            >
              <span
                className="block h-full w-2 rounded-full bg-[#FF6A00] transition-transform duration-75"
                style={{ transform: `translateX(${Math.max(0, Math.min(32, 16 + detected.cents * 0.3))}px)` }}
              />
            </span>
          )}
        </div>
      </div>

      {/* Center: Retune Speed (0–100ms), Humanize & Formant Shift */}
      <div className="w-full md:w-44 space-y-2.5 shrink-0">
        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#C4C4CC] font-semibold">Retune Speed</span>
            <span className="font-mono text-[#FF8C3B] tabular-nums">
              {retuneMs === 0 ? '0ms HARD' : `${retuneMs}ms`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={2}
            value={retuneMs}
            onChange={(e) => {
              const ms = Number(e.target.value);
              setRetuneMs(ms);
              updatePitchParams(strength, ms, humanize, formantShift);
            }}
            className="w-full studio-slider"
          />
        </label>

        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#C4C4CC] font-semibold">Humanize / Flex</span>
            <span className="font-mono text-[#38BDF8] tabular-nums">{humanize}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={2}
            value={humanize}
            onChange={(e) => {
              const hum = Number(e.target.value);
              setHumanize(hum);
              updatePitchParams(strength, retuneMs, hum, formantShift);
            }}
            className="w-full studio-slider"
          />
        </label>

        <label className="block space-y-0.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-[#C4C4CC] font-semibold">Formant Shift</span>
            <span className="font-mono text-purple-300 tabular-nums">
              {formantShift > 0 ? `+${formantShift}` : formantShift} st
            </span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={1}
            value={formantShift}
            onDoubleClick={() => {
              setFormantShift(0);
              updatePitchParams(strength, retuneMs, humanize, 0);
            }}
            onChange={(e) => {
              const fm = Number(e.target.value);
              setFormantShift(fm);
              updatePitchParams(strength, retuneMs, humanize, fm);
            }}
            className="w-full studio-slider"
          />
        </label>
      </div>

      {/* Right: Key Lock Scale Strip & Presets */}
      <div className="flex-1 w-full max-w-xl space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white min-w-0">
            <Sparkles className="w-4 h-4 text-[#FF6A00] shrink-0" />
            <span className="truncate">AutoPitch {track ? `· ${track.name}` : ''}</span>
          </div>

          <select
            value={musicalKey}
            onChange={(e) => onChangeMusicalKey(e.target.value)}
            aria-label="Session key and scale"
            className="daw-btn h-7 px-2.5 rounded-lg bg-[#16161F] border border-white/[0.1] hover:border-[#FF6A00]/50 text-xs font-semibold text-white outline-none cursor-pointer"
          >
            {KEYS.map((k) => (
              <option key={k} value={k} className="bg-[#141418]">
                {k}
              </option>
            ))}
          </select>
        </div>

        {/* Scale note lock strip */}
        <div className="flex flex-wrap items-center gap-1">
          {scaleNotes.map((note) => {
            const isActiveNote = detected?.target === note;
            return (
              <span
                key={note}
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono border transition-colors ${
                  isActiveNote
                    ? 'bg-[#FF6A00] border-[#FF6A00] text-white font-bold shadow-[0_0_10px_rgba(255,106,0,0.8)]'
                    : enabled
                    ? 'bg-[#FF6A00]/12 border-[#FF6A00]/35 text-[#FFAC70]'
                    : 'bg-[#171720] border-white/[0.06] text-[#7D7D89]'
                }`}
              >
                {note}
              </span>
            );
          })}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {MODES.map((m) => {
            const active = activeModeId === m.id && enabled;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => applyMode(m)}
                className={`daw-btn p-2 rounded-xl border text-left cursor-pointer space-y-0.5 ${
                  active
                    ? 'bg-[#FF6A00]/15 border-[#FF6A00]/65 shadow-[0_0_18px_-6px_rgba(255,106,0,0.45)]'
                    : 'bg-[#14141D] hover:bg-[#1C1C28] border-white/[0.07] hover:border-[#FF6A00]/45'
                }`}
              >
                <div className="text-[11px] font-semibold text-white truncate">{m.label}</div>
                <div className="text-[9px] text-[#8E8E99] leading-snug line-clamp-2">{m.desc}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
