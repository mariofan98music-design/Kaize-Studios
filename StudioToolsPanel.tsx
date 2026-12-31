import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Disc3, Mic, MicOff, Music2, Play, Square, Volume2 } from 'lucide-react';

type ToolTab = 'tuner' | 'tempo' | 'chords';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

type ScaleId = 'minor' | 'major' | 'harmonic_minor' | 'dorian' | 'pentatonic_minor';

const SCALES: Record<
  ScaleId,
  { label: string; intervals: number[]; qualities: string[]; romans: string[] }
> = {
  minor: {
    label: 'Natural Minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    qualities: ['min', 'dim', 'maj', 'min', 'min', 'maj', 'maj'],
    romans: ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'],
  },
  major: {
    label: 'Major',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    qualities: ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'],
    romans: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'],
  },
  harmonic_minor: {
    label: 'Harmonic Minor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
    qualities: ['min', 'dim', 'aug', 'min', 'maj', 'maj', 'dim'],
    romans: ['i', 'ii°', 'III+', 'iv', 'V', 'VI', 'vii°'],
  },
  dorian: {
    label: 'Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    qualities: ['min', 'min', 'maj', 'maj', 'min', 'dim', 'maj'],
    romans: ['i', 'ii', 'III', 'IV', 'v', 'vi°', 'VII'],
  },
  pentatonic_minor: {
    label: 'Minor Pentatonic',
    intervals: [0, 3, 5, 7, 10],
    qualities: ['min', 'maj', 'sus4', 'min', 'maj'],
    romans: ['i', 'III', 'iv', 'v', 'VII'],
  },
};

function autoCorrelatePitch(buf: Float32Array, sampleRate: number): number | null {
  let rms = 0;
  for (let i = 0; i < buf.length; i++) {
    rms += buf[i] * buf[i];
  }
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.012) return null;

  let r1 = 0;
  let r2 = buf.length - 1;
  const thres = 0.2;
  for (let i = 0; i < buf.length / 2; i++) {
    if (Math.abs(buf[i]) < thres) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < buf.length / 2; i++) {
    if (Math.abs(buf[buf.length - i]) < thres) {
      r2 = buf.length - i;
      break;
    }
  }
  const sliced = buf.slice(r1, r2);
  const size = sliced.length;
  if (size < 64) return null;

  const c = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size - i; j++) {
      c[i] += sliced[j] * sliced[j + i];
    }
  }

  let d = 0;
  while (d < size - 1 && c[d] > c[d + 1]) d++;

  let maxVal = -1;
  let maxPos = -1;
  for (let i = d; i < size; i++) {
    if (c[i] > maxVal) {
      maxVal = c[i];
      maxPos = i;
    }
  }
  if (maxPos <= 0) return null;

  let T0 = maxPos;
  if (maxPos > 0 && maxPos < size - 1) {
    const x1 = c[maxPos - 1];
    const x2 = c[maxPos];
    const x3 = c[maxPos + 1];
    const a = (x1 + x3 - 2 * x2) / 2;
    const b = (x3 - x1) / 2;
    if (a) T0 -= b / (2 * a);
  }
  const freq = sampleRate / T0;
  if (freq < 60 || freq > 1400) return null;
  return freq;
}

function freqToNoteInfo(freq: number) {
  const midiFloat = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(midiFloat);
  const cents = Math.round((midiFloat - midi) * 100);
  const noteName = NOTE_NAMES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return { note: `${noteName}${octave}`, cents, freq };
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const StudioToolsPanel: React.FC = () => {
  const [tab, setTab] = useState<ToolTab>('tuner');

  // Tuner state
  const [tunerActive, setTunerActive] = useState(false);
  const [tunerError, setTunerError] = useState<string | null>(null);
  const [detected, setDetected] = useState<{ note: string; cents: number; freq: number } | null>(null);
  const tunerStreamRef = useRef<MediaStream | null>(null);
  const tunerCtxRef = useRef<AudioContext | null>(null);
  const tunerRafRef = useRef<number | null>(null);

  // Tap Tempo & Metronome state
  const [bpm, setBpm] = useState(140);
  const [metroOn, setMetroOn] = useState(false);
  const [beatPulse, setBeatPulse] = useState(0);
  const tapTimesRef = useRef<number[]>([]);
  const metroCtxRef = useRef<AudioContext | null>(null);
  const metroTimerRef = useRef<number | null>(null);

  // Chords state
  const [rootIdx, setRootIdx] = useState(0); // C
  const [scaleId, setScaleId] = useState<ScaleId>('minor');
  const [playingChordIdx, setPlayingChordIdx] = useState<number | null>(null);
  const synthCtxRef = useRef<AudioContext | null>(null);

  const stopTuner = () => {
    if (tunerRafRef.current !== null) {
      cancelAnimationFrame(tunerRafRef.current);
      tunerRafRef.current = null;
    }
    tunerStreamRef.current?.getTracks().forEach((t) => t.stop());
    tunerStreamRef.current = null;
    if (tunerCtxRef.current && tunerCtxRef.current.state !== 'closed') {
      void tunerCtxRef.current.close().catch(() => {});
    }
    tunerCtxRef.current = null;
    setTunerActive(false);
  };

  const startTuner = async () => {
    setTunerError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);

      tunerStreamRef.current = stream;
      tunerCtxRef.current = ctx;
      setTunerActive(true);

      const buf = new Float32Array(analyser.fftSize);
      const loop = () => {
        analyser.getFloatTimeDomainData(buf);
        const f = autoCorrelatePitch(buf, ctx.sampleRate);
        if (f) {
          setDetected(freqToNoteInfo(f));
        }
        tunerRafRef.current = requestAnimationFrame(loop);
      };
      loop();
    } catch {
      setTunerError('Microphone permission is required for the live tuner.');
      stopTuner();
    }
  };

  // Cleanup everything on unmount
  useEffect(() => {
    return () => {
      stopTuner();
      if (metroTimerRef.current !== null) {
        window.clearInterval(metroTimerRef.current);
      }
      if (metroCtxRef.current && metroCtxRef.current.state !== 'closed') {
        void metroCtxRef.current.close().catch(() => {});
      }
      if (synthCtxRef.current && synthCtxRef.current.state !== 'closed') {
        void synthCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Metronome scheduler
  useEffect(() => {
    if (!metroOn) {
      if (metroTimerRef.current !== null) {
        window.clearInterval(metroTimerRef.current);
        metroTimerRef.current = null;
      }
      return;
    }
    const ctx = metroCtxRef.current || new AudioContext();
    metroCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    let step = 0;
    const triggerClick = () => {
      const beat = step % 4;
      setBeatPulse(beat + 1);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = beat === 0 ? 1100 : 780;
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(beat === 0 ? 0.25 : 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
      step++;
    };

    triggerClick();
    const intervalMs = Math.max(200, Math.round(60000 / bpm));
    metroTimerRef.current = window.setInterval(triggerClick, intervalMs);

    return () => {
      if (metroTimerRef.current !== null) {
        window.clearInterval(metroTimerRef.current);
        metroTimerRef.current = null;
      }
    };
  }, [metroOn, bpm]);

  const handleTap = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let total = 0;
      for (let i = 1; i < recent.length; i++) {
        total += recent[i] - recent[i - 1];
      }
      const avgMs = total / (recent.length - 1);
      const nextBpm = Math.max(40, Math.min(240, Math.round(60000 / avgMs)));
      setBpm(nextBpm);
    }
  };

  const delayReadouts = useMemo(() => {
    const q = 60000 / bpm;
    return [
      { label: '1/4 Note', ms: Math.round(q) },
      { label: '1/8 Note', ms: Math.round(q / 2) },
      { label: '1/8 Dotted', ms: Math.round((q / 2) * 1.5) },
      { label: '1/16 Note', ms: Math.round(q / 4) },
      { label: '1/4 Triplet', ms: Math.round((q * 2) / 3) },
      { label: 'Reverb Pre-Delay', ms: Math.round(q / 16) },
    ];
  }, [bpm]);

  const scaleChords = useMemo(() => {
    const spec = SCALES[scaleId];
    return spec.intervals.map((semitone, idx) => {
      const rootMidi = 60 + rootIdx + semitone;
      const quality = spec.qualities[idx];
      let offsets = [0, 4, 7];
      if (quality === 'min') offsets = [0, 3, 7];
      else if (quality === 'dim') offsets = [0, 3, 6];
      else if (quality === 'aug') offsets = [0, 4, 8];
      else if (quality === 'sus4') offsets = [0, 5, 7];
      const name = `${NOTE_NAMES[(rootIdx + semitone) % 12]}${quality === 'maj' ? '' : quality === 'min' ? 'm' : quality}`;
      return {
        idx,
        roman: spec.romans[idx],
        name,
        notes: offsets.map((o) => rootMidi + o),
      };
    });
  }, [rootIdx, scaleId]);

  const playChord = (notes: number[], idx: number) => {
    const ctx = synthCtxRef.current || new AudioContext();
    synthCtxRef.current = ctx;
    if (ctx.state === 'suspended') void ctx.resume();

    setPlayingChordIdx(idx);
    window.setTimeout(() => setPlayingChordIdx((cur) => (cur === idx ? null : cur)), 650);

    const now = ctx.currentTime;
    const master = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.22 / notes.length, now + 0.03);
    master.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    filter.connect(master);
    master.connect(ctx.destination);

    notes.forEach((midi) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midiToFreq(midi);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + 0.9);
    });
  };

  return (
    <section className="bg-[#121216] border border-[#24242D] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22222A] pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-white">Creator Studio Utilities</h2>
          <p className="text-xs text-[#8E8E99]">
            Live browser audio tools for tuning vocals/instruments, timing delays to BPM, and auditioning key chords.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#17171E] border border-[#272733] rounded-lg">
          {(
            [
              { id: 'tuner', label: 'Chromatic Tuner', icon: <Mic className="w-3.5 h-3.5" /> },
              { id: 'tempo', label: 'Tap BPM & Delays', icon: <Clock className="w-3.5 h-3.5" /> },
              { id: 'chords', label: 'Key & Chords', icon: <Music2 className="w-3.5 h-3.5" /> },
            ] as { id: ToolTab; label: string; icon: React.ReactNode }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.id ? 'bg-[#FF6A00] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div key={tab} className="daw-tab-in">
      {tab === 'tuner' && (
        <div className="grid md:grid-cols-12 gap-5 items-center">
          <div className="md:col-span-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Live Mic &amp; Guitar Tuner</h3>
            <p className="text-xs text-[#9E9EA8] leading-relaxed">
              Uses raw microphone capture without voice-call filtering for accurate pitch reading in Hz and cents.
            </p>
            <button
              type="button"
              onClick={() => (tunerActive ? stopTuner() : void startTuner())}
              className={`inline-flex items-center gap-2 min-h-[42px] px-5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tunerActive
                  ? 'bg-red-500/20 hover:bg-red-500/30 border border-red-500/50 text-red-200'
                  : 'bg-[#FF6A00] hover:bg-orange-500 text-white'
              }`}
            >
              {tunerActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {tunerActive ? 'Stop Tuner' : 'Start Live Tuner'}
            </button>
            {tunerError && <p className="text-xs text-red-400">{tunerError}</p>}
          </div>

          <div className="md:col-span-7 bg-[#0E0E13] border border-[#24242E] rounded-xl p-5 space-y-4">
            <div className="flex items-baseline justify-between">
              <div className="font-display text-4xl font-bold tracking-tight tabular-nums text-white">
                {detected ? detected.note : tunerActive ? '—' : 'A4'}
              </div>
              <div className="text-right font-mono tabular-nums text-xs text-[#8E8E99]">
                <div>{detected ? `${detected.freq.toFixed(1)} Hz` : '440.0 Hz ref'}</div>
                <div
                  className={
                    detected
                      ? Math.abs(detected.cents) <= 6
                        ? 'text-emerald-400 font-semibold'
                        : Math.abs(detected.cents) <= 18
                        ? 'text-amber-400'
                        : 'text-rose-400'
                      : 'text-[#71717A]'
                  }
                >
                  {detected
                    ? `${detected.cents >= 0 ? '+' : ''}${detected.cents} cents`
                    : tunerActive
                    ? 'Sing or pluck a note...'
                    : 'Ready'}
                </div>
              </div>
            </div>

            {/* Cents Indicator Bar */}
            <div className="relative h-3 rounded-full bg-[#1C1C24] border border-[#2A2A35] overflow-hidden">
              <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white/40 -translate-x-1/2" />
              {detected && (
                <div
                  className={`absolute top-0.5 bottom-0.5 w-3 rounded-full transition-all duration-75 -translate-x-1/2 ${
                    Math.abs(detected.cents) <= 6
                      ? 'bg-emerald-400'
                      : Math.abs(detected.cents) <= 18
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                  style={{ left: `${50 + Math.max(-46, Math.min(46, detected.cents * 0.92))}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[#71717A] tabular-nums">
              <span>-50 ct (Flat)</span>
              <span>In Tune</span>
              <span>+50 ct (Sharp)</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'tempo' && (
        <div className="grid md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-5 bg-[#0E0E13] border border-[#24242E] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#8E8E99]">Tempo</div>
                <div className="font-display text-3xl font-bold font-mono tabular-nums text-white">
                  {bpm} <span className="text-sm font-normal text-[#8E8E99]">BPM</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((b) => (
                  <span
                    key={b}
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      metroOn && beatPulse === b
                        ? b === 1
                          ? 'bg-[#FF6A00]'
                          : 'bg-white'
                        : 'bg-[#262632]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <input
              type="range"
              min={40}
              max={240}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              aria-label="BPM slider"
              className="w-full accent-[#FF6A00] cursor-pointer"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTap}
                className="flex-1 min-h-[42px] px-4 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
              >
                Tap Tempo
              </button>
              <button
                type="button"
                onClick={() => setMetroOn((v) => !v)}
                className={`inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                  metroOn
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#1A1A23] hover:bg-[#23232F] border-[#2E2E3B] text-white'
                }`}
              >
                {metroOn ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                {metroOn ? 'Stop Click' : 'Metronome'}
              </button>
            </div>
          </div>

          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {delayReadouts.map((item) => (
              <div
                key={item.label}
                className="bg-[#0E0E13] border border-[#24242E] rounded-xl p-3.5 space-y-1"
              >
                <div className="text-[11px] text-[#8E8E99]">{item.label}</div>
                <div className="text-lg font-bold font-mono tabular-nums text-white">
                  {item.ms} <span className="text-xs font-normal text-[#FF8C3B]">ms</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'chords' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1">
              {NOTE_NAMES.map((note, idx) => (
                <button
                  key={note}
                  type="button"
                  onClick={() => setRootIdx(idx)}
                  className={`min-w-[34px] min-h-[34px] px-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    rootIdx === idx
                      ? 'bg-[#FF6A00] text-white'
                      : 'bg-[#17171F] hover:bg-[#21212B] text-[#C4C4CC] border border-[#262632]'
                  }`}
                >
                  {note}
                </button>
              ))}
            </div>

            <select
              value={scaleId}
              onChange={(e) => setScaleId(e.target.value as ScaleId)}
              aria-label="Scale selector"
              className="min-h-[36px] px-3 bg-[#17171F] border border-[#2A2A37] rounded-lg text-xs text-white outline-none cursor-pointer"
            >
              {(Object.keys(SCALES) as ScaleId[]).map((id) => (
                <option key={id} value={id}>
                  {SCALES[id].label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
            {scaleChords.map((chord) => (
              <button
                key={chord.idx}
                type="button"
                onClick={() => playChord(chord.notes, chord.idx)}
                className={`rounded-xl border p-3.5 text-left space-y-1.5 cursor-pointer transition-all active:scale-95 ${
                  playingChordIdx === chord.idx
                    ? 'bg-[#FF6A00]/20 border-[#FF6A00]'
                    : 'bg-[#0E0E13] hover:bg-[#171720] border-[#252530]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-[#8E8E99]">
                  <span>{chord.roman}</span>
                  <Volume2 className="w-3.5 h-3.5 text-[#FF8C3B]" />
                </div>
                <div className="font-display text-lg font-bold text-white">{chord.name}</div>
                <div className="text-[11px] text-[#71717A] flex items-center gap-1">
                  <Disc3 className="w-3 h-3" />
                  Tap to audition
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
      </div>
    </section>
  );
};
