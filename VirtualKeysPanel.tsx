import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Piano } from 'lucide-react';

interface VirtualKeysPanelProps {
  musicalKey?: string;
}

type SynthPatch = 'keys' | 'sub808' | 'pluck' | 'lead' | 'pad';
type ChordMode = 'off' | 'minor' | 'major';

const PATCHES: { id: SynthPatch; label: string }[] = [
  { id: 'keys', label: 'Warm Keys' },
  { id: 'sub808', label: 'Sub 808' },
  { id: 'pluck', label: 'Glass Pluck' },
  { id: 'lead', label: 'Saw Lead' },
  { id: 'pad', label: 'Ambient Pad' },
];

const WHITE_NOTES = [
  { note: 'C', semi: 0, key: 'a' },
  { note: 'D', semi: 2, key: 's' },
  { note: 'E', semi: 4, key: 'd' },
  { note: 'F', semi: 5, key: 'f' },
  { note: 'G', semi: 7, key: 'g' },
  { note: 'A', semi: 9, key: 'h' },
  { note: 'B', semi: 11, key: 'j' },
  { note: 'C', semi: 12, key: 'k' },
  { note: 'D', semi: 14, key: 'l' },
  { note: 'E', semi: 16, key: ';' },
  { note: 'F', semi: 17, key: "'" },
  { note: 'G', semi: 19, key: '' },
  { note: 'A', semi: 21, key: '' },
  { note: 'B', semi: 23, key: '' },
];

const BLACK_NOTES = [
  { note: 'C#', semi: 1, key: 'w', afterIdx: 0 },
  { note: 'D#', semi: 3, key: 'e', afterIdx: 1 },
  { note: 'F#', semi: 6, key: 't', afterIdx: 3 },
  { note: 'G#', semi: 8, key: 'y', afterIdx: 4 },
  { note: 'A#', semi: 10, key: 'u', afterIdx: 5 },
  { note: 'C#', semi: 13, key: 'o', afterIdx: 7 },
  { note: 'D#', semi: 15, key: 'p', afterIdx: 8 },
  { note: 'F#', semi: 18, key: '', afterIdx: 10 },
  { note: 'G#', semi: 20, key: '', afterIdx: 11 },
  { note: 'A#', semi: 22, key: '', afterIdx: 12 },
];

function midiToFreq(midi: number) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const VirtualKeysPanel: React.FC<VirtualKeysPanelProps> = ({ musicalKey }) => {
  const [patch, setPatch] = useState<SynthPatch>('keys');
  const [octave, setOctave] = useState(3);
  const [chordMode, setChordMode] = useState<ChordMode>('off');
  const [activeSemis, setActiveSemis] = useState<Set<number>>(new Set());
  const ctxRef = useRef<AudioContext | null>(null);

  const getCtx = useCallback(() => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    if (ctxRef.current.state === 'suspended') void ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const playNote = useCallback(
    (semi: number) => {
      const ctx = getCtx();
      const baseMidi = (octave + 1) * 12 + semi;
      const intervals =
        chordMode === 'minor' ? [0, 3, 7] : chordMode === 'major' ? [0, 4, 7] : [0];

      setActiveSemis((prev) => new Set(prev).add(semi));
      window.setTimeout(() => {
        setActiveSemis((prev) => {
          const next = new Set(prev);
          next.delete(semi);
          return next;
        });
      }, 240);

      intervals.forEach((iv) => {
        const freq = midiToFreq(baseMidi + iv);
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        const now = ctx.currentTime;

        filter.type = 'lowpass';
        let dur = 0.65;

        if (patch === 'sub808') {
          osc.type = 'sine';
          filter.frequency.value = 260;
          gain.gain.setValueAtTime(0.45 / intervals.length, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
          dur = 0.92;
        } else if (patch === 'pluck') {
          osc.type = 'triangle';
          filter.frequency.setValueAtTime(2800, now);
          filter.frequency.exponentialRampToValueAtTime(420, now + 0.35);
          gain.gain.setValueAtTime(0.32 / intervals.length, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          dur = 0.48;
        } else if (patch === 'lead') {
          osc.type = 'sawtooth';
          filter.frequency.value = 1800;
          gain.gain.setValueAtTime(0.18 / intervals.length, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
          dur = 0.58;
        } else if (patch === 'pad') {
          osc.type = 'sawtooth';
          filter.frequency.setValueAtTime(950, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.16 / intervals.length, now + 0.16);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
          dur = 1.28;
        } else {
          // Warm keys
          osc.type = 'triangle';
          filter.frequency.setValueAtTime(1600, now);
          filter.frequency.exponentialRampToValueAtTime(540, now + 0.55);
          gain.gain.setValueAtTime(0.28 / intervals.length, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
          dur = 0.75;
        }

        osc.frequency.setValueAtTime(freq, now);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur);
      });
    },
    [chordMode, getCtx, octave, patch]
  );

  // Computer keyboard live playing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || e.repeat) return;
      const k = e.key.toLowerCase();
      const hitW = WHITE_NOTES.find((n) => n.key && n.key === k);
      const hitB = BLACK_NOTES.find((n) => n.key && n.key === k);
      if (hitW) playNote(hitW.semi);
      else if (hitB) playNote(hitB.semi);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playNote]);

  useEffect(() => {
    return () => {
      void ctxRef.current?.close();
    };
  }, []);

  return (
    <div className="bg-[#0E0E13] px-3 py-2.5 flex flex-col gap-2.5 h-[228px]">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Piano className="w-3.5 h-3.5 text-[#FF6A00]" />
            <select
              value={patch}
              onChange={(e) => setPatch(e.target.value as SynthPatch)}
              className="h-7 px-2 rounded-md bg-[#17171F] border border-[#282834] text-xs font-medium text-white outline-none cursor-pointer"
            >
              {PATCHES.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#141418]">
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-[#17171F] border border-[#282834] rounded-md px-1.5 h-7 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setOctave((o) => Math.max(1, o - 1))}
              aria-label="Octave down"
              className="hover:text-[#FF6A00] cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <span className="px-1 text-[#D4D4DC]">C{octave}</span>
            <button
              type="button"
              onClick={() => setOctave((o) => Math.min(5, o + 1))}
              aria-label="Octave up"
              className="hover:text-[#FF6A00] cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['off', 'minor', 'major'] as ChordMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setChordMode(mode)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium capitalize cursor-pointer ${
                  chordMode === mode
                    ? 'bg-[#FF6A00] text-white'
                    : 'bg-[#17171F] border border-[#282834] text-[#A1A1AA] hover:text-white'
                }`}
              >
                {mode === 'off' ? 'Single' : `${mode} Chord`}
              </button>
            ))}
          </div>
        </div>

        <span className="hidden md:inline text-[11px] text-[#7D7D89]">
          Keys: A–L / W–P {musicalKey ? `· Session Key: ${musicalKey}` : ''}
        </span>
      </div>

      {/* Playable 2-Octave Keyboard */}
      <div className="flex-1 min-h-[126px] relative select-none overflow-x-auto">
        <div className="flex h-full min-w-[600px] relative">
          {WHITE_NOTES.map((w, idx) => {
            const isPressed = activeSemis.has(w.semi);
            return (
              <button
                key={`${w.note}-${idx}`}
                type="button"
                onPointerDown={() => playNote(w.semi)}
                className={`flex-1 h-full border border-[#23232C] rounded-b-lg flex flex-col justify-end items-center pb-2 transition-colors cursor-pointer ${
                  isPressed ? 'bg-[#FF6A00] text-white' : 'bg-[#EAEAF0] hover:bg-white text-[#3F3F46]'
                }`}
              >
                <span className="text-[10px] font-mono font-bold uppercase">
                  {w.key || w.note}
                </span>
              </button>
            );
          })}

          {BLACK_NOTES.map((b, idx) => {
            const isPressed = activeSemis.has(b.semi);
            const leftPct = ((b.afterIdx + 1) / WHITE_NOTES.length) * 100;
            return (
              <button
                key={`${b.note}-${idx}`}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  playNote(b.semi);
                }}
                style={{ left: `calc(${leftPct}% - 2.3%)`, width: '4.6%' }}
                className={`absolute top-0 h-[58%] rounded-b-md border border-[#0A0A0C] flex flex-col justify-end items-center pb-1.5 z-10 cursor-pointer shadow-lg transition-colors ${
                  isPressed ? 'bg-[#FF6A00] text-white' : 'bg-[#17171E] hover:bg-[#24242F] text-[#9E9EA8]'
                }`}
              >
                {b.key && <span className="text-[9px] font-mono uppercase">{b.key}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
