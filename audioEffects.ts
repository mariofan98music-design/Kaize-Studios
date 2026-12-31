import { AudioEffect, EffectType } from '../types/kaize';
import {
  createAutoTuneNode,
  createDeEsserWorkletNode,
  ensureAutoTuneWorklet,
  updateAutoTuneNodeParams,
} from './autoTuneWorklet';
import { makeSafeId } from './validation';

export interface EffectParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}

export interface EffectCatalogItem {
  type: EffectType;
  name: string;
  category: 'EQ & Dynamics' | 'Vocal' | 'Space & Mod' | 'Color';
  description: string;
  defaults: Record<string, number | string | boolean>;
  params: EffectParamSpec[];
}

export const EFFECT_CATALOG: EffectCatalogItem[] = [
  {
    type: 'pitch_correction',
    name: 'AutoPitch',
    category: 'Vocal',
    description:
      'First-in-chain scale-locked YIN pitch correction with 0–120ms retune glide, humanize & formant shift.',
    defaults: { shiftCents: 0, speed: 0.78, retuneMs: 15, humanize: 20, mix: 0.85 },
    params: [
      { key: 'retuneMs', label: 'Retune', min: 0, max: 120, step: 1, unit: 'ms' },
      { key: 'humanize', label: 'Humanize', min: 0, max: 100, step: 2, unit: '%' },
      { key: 'shiftCents', label: 'Formant', min: -100, max: 100, step: 2, unit: 'ct' },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02 },
    ],
  },
  {
    type: 'eq',
    name: '5-Band Parametric EQ',
    category: 'EQ & Dynamics',
    description:
      'Surgical 5-band vocal & mix EQ: High-Pass Filter (80–110Hz), Warmth Shelf, Mud Cut (250–350Hz), Presence (3–5kHz) & Air Shelf (10–12kHz).',
    defaults: {
      lowCut: 90,
      lowFreq: 150,
      lowGain: 0,
      mudFreq: 310,
      mudGain: 0,
      midFreq: 3500,
      midGain: 0,
      midQ: 1.1,
      highFreq: 12000,
      highGain: 0,
      highCut: 20000,
    },
    params: [
      { key: 'lowCut', label: 'HPF Cut', min: 20, max: 600, step: 5, unit: 'Hz' },
      { key: 'lowGain', label: 'Warmth', min: -12, max: 12, step: 0.5, unit: 'dB' },
      { key: 'mudFreq', label: 'Mud Freq', min: 180, max: 650, step: 10, unit: 'Hz' },
      { key: 'mudGain', label: 'Mud Cut', min: -12, max: 12, step: 0.5, unit: 'dB' },
      { key: 'midFreq', label: 'Pres Freq', min: 1200, max: 6500, step: 50, unit: 'Hz' },
      { key: 'midGain', label: 'Presence', min: -12, max: 12, step: 0.5, unit: 'dB' },
      { key: 'midQ', label: 'Pres Q', min: 0.5, max: 4.5, step: 0.1 },
      { key: 'highFreq', label: 'Air Freq', min: 8000, max: 14000, step: 250, unit: 'Hz' },
      { key: 'highGain', label: 'Air Shelf', min: -12, max: 12, step: 0.5, unit: 'dB' },
      { key: 'highCut', label: 'LPF Cut', min: 1200, max: 20000, step: 100, unit: 'Hz' },
    ],
  },
  {
    type: 'compressor',
    name: 'Studio Compressor',
    category: 'EQ & Dynamics',
    description:
      'FET/Optical vocal compressor (3:1–6:1 ratio, 8–15ms attack, 50–80ms release) with makeup gain & live GR metering.',
    defaults: { threshold: -18, ratio: 3.5, attack: 0.011, release: 0.065, makeup: 3.0 },
    params: [
      { key: 'threshold', label: 'Threshold', min: -48, max: 0, step: 1, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1, max: 20, step: 0.5, unit: ':1' },
      { key: 'attack', label: 'Attack', min: 0.002, max: 0.12, step: 0.001, unit: 's' },
      { key: 'release', label: 'Release', min: 0.02, max: 0.4, step: 0.005, unit: 's' },
      { key: 'makeup', label: 'Makeup', min: 0, max: 12, step: 0.5, unit: 'dB' },
    ],
  },
  {
    type: 'deesser',
    name: 'Dynamic De-Esser',
    category: 'Vocal',
    description:
      'Zero-latency SVF dynamic attenuator suppressing harsh 5.5–8kHz sibilance post-compression without dulling air.',
    defaults: { frequency: 6600, amount: 0.46 },
    params: [
      { key: 'frequency', label: 'Center Freq', min: 4500, max: 9500, step: 100, unit: 'Hz' },
      { key: 'amount', label: 'Sensitivity', min: 0, max: 1, step: 0.04 },
    ],
  },
  {
    type: 'saturation',
    name: 'Tube / Tape Saturator',
    category: 'Color',
    description:
      '4x-oversampled analog tube/tape soft clipper blended at 5%–14% wet for rich vocal warmth without harsh buzz.',
    defaults: { warmth: 0.28, mix: 0.1, output: 1.0 },
    params: [
      { key: 'warmth', label: 'Drive', min: 0, max: 1, step: 0.02 },
      { key: 'mix', label: 'Wet Mix', min: 0.02, max: 0.45, step: 0.01 },
      { key: 'output', label: 'Output', min: 0.4, max: 1.5, step: 0.02 },
    ],
  },
  {
    type: 'vocal_doubler',
    name: 'Stereo Doubler',
    category: 'Vocal',
    description:
      'Parallel aux filtered side-double widening vocals cleanly while keeping the center dry vocal locked.',
    defaults: { spreadMs: 22, mix: 0.16 },
    params: [
      { key: 'spreadMs', label: 'Spread', min: 12, max: 45, step: 1, unit: 'ms' },
      { key: 'mix', label: 'Aux Send', min: 0, max: 0.5, step: 0.02 },
    ],
  },
  {
    type: 'chorus',
    name: 'Stereo Chorus',
    category: 'Space & Mod',
    description:
      'Parallel aux quadrature chorus (280Hz HPF) adding lush width without hollowing the lead.',
    defaults: { rate: 0.75, depth: 0.0022, mix: 0.14 },
    params: [
      { key: 'rate', label: 'Rate', min: 0.2, max: 4.5, step: 0.1, unit: 'Hz' },
      { key: 'depth', label: 'Depth', min: 0.0008, max: 0.006, step: 0.0002, unit: 's' },
      { key: 'mix', label: 'Aux Send', min: 0, max: 0.6, step: 0.02 },
    ],
  },
  {
    type: 'delay',
    name: 'BPM Ping-Pong Delay',
    category: 'Space & Mod',
    description:
      'Parallel aux BPM-synced stereo ping-pong echo (0=Free, 1=1/4, 2=1/4 Dotted, 3=1/8, 4=1/8 Dotted, 5=Slap).',
    defaults: { division: 2, time: 0.32, feedback: 0.26, mix: 0.1, tone: 3200 },
    params: [
      { key: 'division', label: 'BPM Grid', min: 0, max: 5, step: 1 },
      { key: 'time', label: 'Manual ms', min: 0.05, max: 1.0, step: 0.01, unit: 's' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.78, step: 0.02 },
      { key: 'mix', label: 'Aux Send', min: 0, max: 0.5, step: 0.01 },
      { key: 'tone', label: 'Damping', min: 900, max: 7500, step: 100, unit: 'Hz' },
    ],
  },
  {
    type: 'reverb',
    name: 'Studio Plate Reverb',
    category: 'Space & Mod',
    description:
      'Parallel aux stereo-decorrelated reverb (220Hz HPF, 4.8kHz LPF, 25–40ms pre-delay, 6–14% vocal sweet-spot).',
    defaults: { decay: 1.7, mix: 0.11, preDelayMs: 32, tone: 4400 },
    params: [
      { key: 'decay', label: 'Decay', min: 0.4, max: 4.5, step: 0.1, unit: 's' },
      { key: 'preDelayMs', label: 'Pre-Delay', min: 15, max: 60, step: 1, unit: 'ms' },
      { key: 'mix', label: 'Aux Send', min: 0, max: 0.5, step: 0.01 },
      { key: 'tone', label: 'LPF Damp', min: 1800, max: 4800, step: 100, unit: 'Hz' },
    ],
  },
  {
    type: 'limiter',
    name: 'Brickwall Limiter',
    category: 'EQ & Dynamics',
    description:
      'End-of-chain -0.5dB (or -0.3dB master) brickwall ceiling guaranteeing zero digital clipping or static.',
    defaults: { ceiling: -0.5, drive: 0, release: 0.08 },
    params: [
      { key: 'ceiling', label: 'Ceiling', min: -12, max: -0.1, step: 0.1, unit: 'dB' },
      { key: 'drive', label: 'Push', min: 0, max: 12, step: 0.5, unit: 'dB' },
      { key: 'release', label: 'Release', min: 0.02, max: 0.35, step: 0.01, unit: 's' },
    ],
  },
  {
    type: 'gate',
    name: 'Noise Gate',
    category: 'EQ & Dynamics',
    description: 'Smooth soft-knee downward expander cleaning room noise between vocal phrases.',
    defaults: { threshold: -46, reduction: 0.18 },
    params: [
      { key: 'threshold', label: 'Threshold', min: -70, max: -15, step: 1, unit: 'dB' },
      { key: 'reduction', label: 'Floor', min: 0, max: 1, step: 0.05 },
    ],
  },
  {
    type: 'distortion',
    name: 'Tube Drive',
    category: 'Color',
    description: '4x-oversampled warm overdrive for aggressive vocals, ad-libs, and 808 harmonics.',
    defaults: { drive: 14, tone: 3600, mix: 0.18 },
    params: [
      { key: 'drive', label: 'Drive', min: 1, max: 100, step: 1 },
      { key: 'tone', label: 'Tone', min: 1000, max: 10000, step: 100, unit: 'Hz' },
      { key: 'mix', label: 'Mix', min: 0, max: 0.8, step: 0.02 },
    ],
  },
  {
    type: 'stereo_widener',
    name: 'Stereo Widener',
    category: 'Space & Mod',
    description: 'Bass-safe Linkwitz-Riley M/S expander keeping sub/808 mono below 160Hz.',
    defaults: { width: 1.2 },
    params: [{ key: 'width', label: 'Width', min: 0, max: 1.9, step: 0.05 }],
  },
  {
    type: 'multiband_comp',
    name: 'Multiband Comp',
    category: 'EQ & Dynamics',
    description: 'Flat LR2 3-band mastering dynamics (200Hz / 2.8kHz) with zero crossover scoop.',
    defaults: { lowThresh: -18, midThresh: -16, highThresh: -19, ratio: 3.0 },
    params: [
      { key: 'lowThresh', label: 'Low Thresh', min: -40, max: 0, step: 1, unit: 'dB' },
      { key: 'midThresh', label: 'Mid Thresh', min: -40, max: 0, step: 1, unit: 'dB' },
      { key: 'highThresh', label: 'High Thresh', min: -40, max: 0, step: 1, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1, max: 12, step: 0.5, unit: ':1' },
    ],
  },
];

export function getDelayDivisionLabel(div: number): string {
  switch (Math.round(div)) {
    case 1:
      return '1/4';
    case 2:
      return '1/4 Dot';
    case 3:
      return '1/8';
    case 4:
      return '1/8 Dot';
    case 5:
      return 'Slap';
    default:
      return 'Free';
  }
}

export function resolveDelayTimeSec(p: Record<string, number | string | boolean>, bpm = 120): number {
  const safeBpm = Math.max(40, Math.min(260, bpm || 120));
  const quarter = 60 / safeBpm;
  const div = Math.round(Number(p.division ?? 0));
  switch (div) {
    case 1:
      return Math.min(1.5, quarter);
    case 2:
      return Math.min(1.5, quarter * 0.75);
    case 3:
      return Math.min(1.5, quarter * 0.5);
    case 4:
      return Math.min(1.5, quarter * 0.375);
    case 5:
      return 0.115; // Tight slapback
    default:
      return Math.min(1.5, Math.max(0.05, Number(p.time ?? 0.28)));
  }
}

export function createEffect(
  type: EffectType,
  overrideParams?: Record<string, number | string | boolean>
): AudioEffect {
  const spec = EFFECT_CATALOG.find((e) => e.type === type) || EFFECT_CATALOG[0];
  return {
    id: makeSafeId(`fx_${type}`),
    type: spec.type,
    name: spec.name,
    enabled: true,
    params: { ...spec.defaults, ...(overrideParams || {}) },
  };
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

/** Smooth musical soft-knee overdrive curve (zero harsh buzz) */
function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const drive = 1 + Math.max(0.5, amount) * 0.08;
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const shaped = Math.tanh(drive * (x + 0.06 * x * x - 0.04 * x * x * x));
    curve[i] = shaped / norm;
  }
  return curve;
}

/** Subtle, zero-static tube/tape harmonic curve */
function makeTapeCurve(warmth: number): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const w = Math.max(0, Math.min(1, warmth));
  const drive = 1 + w * 1.25;
  const norm = Math.tanh(drive);
  const bias = 0.045 * w;
  const dcOffset = Math.tanh(drive * bias) / norm;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const raw = Math.tanh(drive * (x + bias * x * x)) / norm;
    curve[i] = raw - dcOffset * (1 - Math.abs(x));
  }
  return curve;
}

/** Transparent brickwall soft-knee safety clipper curve */
function makeSoftClipCurve(ceilingDb = -0.5): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const ceiling = Math.min(0.99, Math.max(0.2, dbToLinear(ceilingDb)));
  const kneeStart = ceiling * 0.84;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const ax = Math.abs(x);
    if (ax <= kneeStart) {
      curve[i] = x;
    } else {
      const over = (ax - kneeStart) / Math.max(0.05, 1 - kneeStart);
      const comp = kneeStart + (ceiling - kneeStart) * Math.tanh(over * 1.4);
      curve[i] = Math.sign(x) * comp;
    }
  }
  return curve;
}

/** Smooth C1 cubic-hermite soft-knee downward expander (zero crackle) */
function makeSmoothGateCurve(thresholdDb: number, floor: number): Float32Array<ArrayBuffer> {
  const samples = 4096;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const thresh = Math.max(0.001, Math.min(0.3, dbToLinear(thresholdDb)));
  const kneeLow = thresh * 0.4;
  const kneeHigh = thresh * 2.3;
  const minGain = Math.max(0.1, Math.min(1, floor));

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const ax = Math.abs(x);
    let gain = 1;
    if (ax <= kneeLow) {
      gain = minGain;
    } else if (ax < kneeHigh) {
      const t = (ax - kneeLow) / (kneeHigh - kneeLow);
      const smooth = t * t * (3 - 2 * t);
      gain = minGain + (1 - minGain) * smooth;
    }
    curve[i] = x * gain;
  }
  return curve;
}

const impulseCache = new Map<string, AudioBuffer>();

/**
 * Generates a smooth, stereo-decorrelated exponentially decaying plate/hall impulse response:
 * - Uncorrelated L & R xorshift32 noise generators (clean stereo without metallic comb phasing)
 * - Progressive warm damping rolloff
 * - No hardcoded pre-delay inside IR so external DelayNode controls exact 25ms-40ms pre-delay!
 */
function createSmoothPlateImpulse(ctx: BaseAudioContext, decaySec: number): AudioBuffer {
  const clampedDecay = Math.min(5, Math.max(0.35, Math.round(decaySec * 10) / 10));
  const rate = ctx.sampleRate || 48000;
  const key = `v3_${rate}_${clampedDecay}`;
  const cached = impulseCache.get(key);
  if (cached) return cached;

  const tailSamples = Math.floor(rate * clampedDecay);
  const totalLength = Math.max(64, tailSamples);
  const impulse = ctx.createBuffer(2, totalLength, rate);
  const seeds = [2463534242, 362436069];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let s = seeds[ch];
    const nextRand = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) / 4294967295) * 2 - 1;
    };

    const fadeInSamples = Math.floor(rate * 0.022);
    let lp1 = 0;
    let lp2 = 0;
    const tau = -Math.log(0.001);

    for (let i = 0; i < totalLength; i++) {
      const progress = i / tailSamples;
      const env = Math.exp(-tau * progress);
      const bloom = i < fadeInSamples ? Math.sin((i / fadeInSamples) * (Math.PI * 0.5)) : 1;
      const damp = 0.44 + 0.46 * Math.min(1, progress * 1.5);
      const white = nextRand();
      lp1 = lp1 * damp + white * (1 - damp);
      lp2 = lp2 * (damp * 0.9) + lp1 * (1 - damp * 0.9);
      data[i] = lp2 * env * bloom * 0.45;
    }

    let sqSum = 0;
    for (let i = 0; i < totalLength; i++) sqSum += data[i] * data[i];
    const rms = Math.sqrt(sqSum / Math.max(1, totalLength));
    if (rms > 0.0001) {
      const gain = 0.075 / rms;
      for (let i = 0; i < totalLength; i++) {
        data[i] = Math.max(-0.85, Math.min(0.85, data[i] * gain));
      }
    }
  }

  impulseCache.set(key, impulse);
  return impulse;
}

export interface LiveChainHandle {
  outputNode: AudioNode;
  dynamicsNodes: DynamicsCompressorNode[];
  compressorNodes: DynamicsCompressorNode[];
  /** Topology fingerprint: if unchanged, updateEffects updates all AudioParams live via setTargetAtTime with ZERO audio drop! */
  signature: string;
  updateEffects: (nextEffects: AudioEffect[], bpm?: number) => boolean;
  cleanup: () => void;
}

export function getChainSignature(effects: AudioEffect[]): string {
  return effects.map((e) => `${e.id}:${e.type}:${e.enabled ? 1 : 0}`).join('|');
}

const AUX_SEND_TYPES = new Set<EffectType>(['reverb', 'delay', 'chorus', 'vocal_doubler']);

/**
 * Connects an ordered array of AudioEffects into a persistent, zero-comb-filter DSP graph
 * matching studio signal flow:
 * Source -> [Serial Inserts: AutoPitch -> Subtractive/Additive 5-Band EQ -> Compressor -> Dynamic De-Esser -> Saturator]
 *        -> [Parallel Aux Sends: Stereo Doubler / Chorus / BPM Delay / Studio Reverb]
 *        -> [End-of-Chain Brickwall Safety Limiter (-0.5dB)]
 *
 * Returns a LiveChainHandle whose `updateEffects(...)` method updates every parameter
 * smoothly during live playback/monitoring via `setTargetAtTime(..., ctx.currentTime, 0.015)`.
 */
export function buildLiveEffectChain(
  ctx: BaseAudioContext,
  input: AudioNode,
  effects: AudioEffect[],
  options?: {
    bpm?: number;
    ensureSafetyLimiter?: boolean;
    cleanupNodes?: AudioScheduledSourceNode[];
    onDynamicsNode?: (node: DynamicsCompressorNode) => void;
  }
): LiveChainHandle {
  const bpm = options?.bpm ?? 120;
  const cleanupList: AudioScheduledSourceNode[] = options?.cleanupNodes || [];
  const dynamicsNodes: DynamicsCompressorNode[] = [];
  const compressorNodes: DynamicsCompressorNode[] = [];
  const signature = getChainSignature(effects);
  const updaters = new Map<string, (fx: AudioEffect, curBpm: number) => void>();

  // Separate explicit end limiter if present, or preserve serial order while keeping space FX in parallel aux sends!
  let serialOut: AudioNode = input;
  const auxMixBus = ctx.createGain();
  auxMixBus.gain.value = 1;
  let hasAuxSends = false;

  const auxInputs: Array<{ fx: AudioEffect; tapFrom: AudioNode }> = [];
  let hasExplicitEndLimiter = false;

  for (let i = 0; i < effects.length; i++) {
    const fx = effects[i];
    if (!fx.enabled) continue;
    const p = fx.params;

    if (AUX_SEND_TYPES.has(fx.type)) {
      auxInputs.push({ fx, tapFrom: serialOut });
      continue;
    }

    switch (fx.type) {
      case 'pitch_correction': {
        const shiftCents = Number(p.shiftCents ?? 0);
        const speed = Math.max(0.1, Math.min(1, Number(p.speed ?? 0.78)));
        const retuneMs =
          p.retuneMs !== undefined ? Number(p.retuneMs) : Math.round((1 - speed) * 95);
        const humanize =
          p.humanize !== undefined ? Number(p.humanize) : Math.round((1 - speed) * 60);
        const mix = Math.max(0, Math.min(1, Number(p.mix ?? 0.85)));

        void ensureAutoTuneWorklet(ctx);
        const autoTuneNode = createAutoTuneNode(ctx, {
          mix,
          retuneMs,
          humanize,
          enabled: true,
        });

        let stage: AudioNode = serialOut;
        if (autoTuneNode) {
          stage.connect(autoTuneNode);
          stage = autoTuneNode;
        }

        const formantTilt = ctx.createBiquadFilter();
        formantTilt.type = 'peaking';
        formantTilt.frequency.value = Math.max(950, Math.min(4200, 2150 + shiftCents * 12));
        formantTilt.Q.value = 0.85;
        formantTilt.gain.value = Math.max(-3.5, Math.min(3.5, shiftCents * 0.032));
        stage.connect(formantTilt);

        const presenceAir = ctx.createBiquadFilter();
        presenceAir.type = 'highshelf';
        presenceAir.frequency.value = 11000;
        presenceAir.gain.value = 0.8 * mix;
        formantTilt.connect(presenceAir);

        serialOut = presenceAir;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nShift = Number(np.shiftCents ?? 0);
          const nSpeed = Math.max(0.1, Math.min(1, Number(np.speed ?? 0.78)));
          const nRetune = np.retuneMs !== undefined ? Number(np.retuneMs) : Math.round((1 - nSpeed) * 95);
          const nHum = np.humanize !== undefined ? Number(np.humanize) : Math.round((1 - nSpeed) * 60);
          const nMix = Math.max(0, Math.min(1, Number(np.mix ?? 0.85)));
          if (autoTuneNode) {
            updateAutoTuneNodeParams(autoTuneNode, {
              mix: nMix,
              retuneMs: nRetune,
              humanize: nHum,
              enabled: nextFx.enabled,
            });
          }
          formantTilt.frequency.setTargetAtTime(Math.max(950, Math.min(4200, 2150 + nShift * 12)), now, 0.015);
          formantTilt.gain.setTargetAtTime(Math.max(-3.5, Math.min(3.5, nShift * 0.032)), now, 0.015);
          presenceAir.gain.setTargetAtTime(0.8 * nMix, now, 0.015);
        });
        break;
      }

      case 'eq': {
        // 5-Band Parametric EQ: HPF + Warmth Shelf + Mud Cut Bell + Presence Bell + Air Shelf (+ optional LPF)
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'highpass';
        const initLowCut = Number(p.lowCut ?? 20);
        hpf.frequency.value = initLowCut > 22 ? Math.min(2400, Math.max(20, initLowCut)) : 20;
        hpf.Q.value = 0.707;

        const lowShelf = ctx.createBiquadFilter();
        lowShelf.type = 'lowshelf';
        lowShelf.frequency.value = Math.max(60, Math.min(320, Number(p.lowFreq ?? 150)));
        lowShelf.gain.value = Number(p.lowGain ?? 0);

        const mudBell = ctx.createBiquadFilter();
        mudBell.type = 'peaking';
        mudBell.frequency.value = Math.max(150, Math.min(800, Number(p.mudFreq ?? 310)));
        mudBell.Q.value = Number(p.mudQ ?? 1.4);
        mudBell.gain.value = Number(p.mudGain ?? 0);

        const presBell = ctx.createBiquadFilter();
        presBell.type = 'peaking';
        presBell.frequency.value = Math.max(200, Math.min(8500, Number(p.midFreq ?? 3500)));
        presBell.Q.value = Number(p.midQ ?? 1.1);
        presBell.gain.value = Number(p.midGain ?? 0);

        const airShelf = ctx.createBiquadFilter();
        airShelf.type = 'highshelf';
        airShelf.frequency.value = Math.max(6500, Math.min(16000, Number(p.highFreq ?? 11500)));
        airShelf.gain.value = Number(p.highGain ?? 0);

        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        const initHiCut = Number(p.highCut ?? 20000);
        lpf.frequency.value = initHiCut < 19000 ? Math.max(300, Math.min(19000, initHiCut)) : 19500;
        lpf.Q.value = 0.707;

        serialOut.connect(hpf);
        hpf.connect(lowShelf);
        lowShelf.connect(mudBell);
        mudBell.connect(presBell);
        presBell.connect(airShelf);
        airShelf.connect(lpf);
        serialOut = lpf;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const lc = Number(np.lowCut ?? 20);
          hpf.frequency.setTargetAtTime(lc > 22 ? Math.min(2400, Math.max(20, lc)) : 20, now, 0.015);
          lowShelf.frequency.setTargetAtTime(Math.max(60, Math.min(320, Number(np.lowFreq ?? 150))), now, 0.015);
          lowShelf.gain.setTargetAtTime(Number(np.lowGain ?? 0), now, 0.015);
          mudBell.frequency.setTargetAtTime(Math.max(150, Math.min(800, Number(np.mudFreq ?? 310))), now, 0.015);
          mudBell.Q.setTargetAtTime(Number(np.mudQ ?? 1.4), now, 0.015);
          mudBell.gain.setTargetAtTime(Number(np.mudGain ?? 0), now, 0.015);
          presBell.frequency.setTargetAtTime(Math.max(200, Math.min(8500, Number(np.midFreq ?? 3500))), now, 0.015);
          presBell.Q.setTargetAtTime(Number(np.midQ ?? 1.1), now, 0.015);
          presBell.gain.setTargetAtTime(Number(np.midGain ?? 0), now, 0.015);
          airShelf.frequency.setTargetAtTime(Math.max(6500, Math.min(16000, Number(np.highFreq ?? 11500))), now, 0.015);
          airShelf.gain.setTargetAtTime(Number(np.highGain ?? 0), now, 0.015);
          const hc = Number(np.highCut ?? 20000);
          lpf.frequency.setTargetAtTime(hc < 19000 ? Math.max(300, Math.min(19000, hc)) : 19500, now, 0.015);
        });
        break;
      }

      case 'compressor': {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = Number(p.threshold ?? -18);
        comp.ratio.value = Math.max(1, Math.min(20, Number(p.ratio ?? 3.5)));
        comp.attack.value = Math.max(0.001, Number(p.attack ?? 0.011));
        comp.release.value = Math.max(0.02, Number(p.release ?? 0.065));
        comp.knee.value = 8;
        dynamicsNodes.push(comp);
        compressorNodes.push(comp);
        options?.onDynamicsNode?.(comp);

        const makeup = ctx.createGain();
        makeup.gain.value = dbToLinear(Math.min(10, Number(p.makeup ?? 0)));

        serialOut.connect(comp);
        comp.connect(makeup);
        serialOut = makeup;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          comp.threshold.setTargetAtTime(Number(np.threshold ?? -18), now, 0.015);
          comp.ratio.setTargetAtTime(Math.max(1, Math.min(20, Number(np.ratio ?? 3.5))), now, 0.015);
          comp.attack.setTargetAtTime(Math.max(0.001, Number(np.attack ?? 0.011)), now, 0.015);
          comp.release.setTargetAtTime(Math.max(0.02, Number(np.release ?? 0.065)), now, 0.015);
          makeup.gain.setTargetAtTime(dbToLinear(Math.min(10, Number(np.makeup ?? 0))), now, 0.015);
        });
        break;
      }

      case 'deesser': {
        const freq = Math.min(10000, Math.max(4500, Number(p.frequency ?? 6600)));
        const amount = Math.min(1, Math.max(0, Number(p.amount ?? 0.46)));

        void ensureAutoTuneWorklet(ctx);
        const deEssWorklet = createDeEsserWorkletNode(ctx, { frequency: freq, amount, enabled: true });

        if (deEssWorklet) {
          serialOut.connect(deEssWorklet);
          serialOut = deEssWorklet;
          updaters.set(fx.id, (nextFx) => {
            const np = nextFx.params;
            const now = ctx.currentTime;
            deEssWorklet.parameters.get('frequency')?.setTargetAtTime(Math.min(10000, Math.max(4500, Number(np.frequency ?? 6600))), now, 0.015);
            deEssWorklet.parameters.get('amount')?.setTargetAtTime(Math.min(1, Math.max(0, Number(np.amount ?? 0.46))), now, 0.015);
            deEssWorklet.parameters.get('enabled')?.setValueAtTime(nextFx.enabled ? 1 : 0, now);
          });
        } else {
          // Graceful fallback zero-phase series notch when AudioWorklet isn't initialized yet
          const sibDip = ctx.createBiquadFilter();
          sibDip.type = 'peaking';
          sibDip.frequency.value = freq;
          sibDip.Q.value = 1.7;
          sibDip.gain.value = -amount * 4.5;
          serialOut.connect(sibDip);
          serialOut = sibDip;
          updaters.set(fx.id, (nextFx) => {
            const np = nextFx.params;
            const now = ctx.currentTime;
            sibDip.frequency.setTargetAtTime(Math.min(10000, Math.max(4500, Number(np.frequency ?? 6600))), now, 0.015);
            sibDip.gain.setTargetAtTime(-Math.min(1, Math.max(0, Number(np.amount ?? 0.46))) * 4.5, now, 0.015);
          });
        }
        break;
      }

      case 'gate': {
        const rumble = ctx.createBiquadFilter();
        rumble.type = 'highpass';
        rumble.frequency.value = 72;
        rumble.Q.value = 0.707;

        const shaper = ctx.createWaveShaper();
        shaper.curve = makeSmoothGateCurve(Number(p.threshold ?? -46), Number(p.reduction ?? 0.18));
        shaper.oversample = '4x';

        serialOut.connect(rumble);
        rumble.connect(shaper);
        serialOut = shaper;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          shaper.curve = makeSmoothGateCurve(Number(np.threshold ?? -46), Number(np.reduction ?? 0.18));
        });
        break;
      }

      case 'saturation': {
        const warmth = Math.max(0, Math.min(1, Number(p.warmth ?? 0.28)));
        const explicitMix = p.mix !== undefined ? Math.max(0.02, Math.min(0.45, Number(p.mix))) : 0.05 + warmth * 0.12;

        const dry = ctx.createGain();
        const wet = ctx.createGain();
        const out = ctx.createGain();
        dry.gain.value = 1 - explicitMix * 0.75;
        wet.gain.value = explicitMix;
        out.gain.value = Number(p.output ?? 1.0);

        const shaper = ctx.createWaveShaper();
        shaper.curve = makeTapeCurve(warmth);
        shaper.oversample = '4x';

        const silk = ctx.createBiquadFilter();
        silk.type = 'lowpass';
        silk.frequency.value = 14000;
        silk.Q.value = 0.6;

        serialOut.connect(dry);
        dry.connect(out);
        serialOut.connect(shaper);
        shaper.connect(silk);
        silk.connect(wet);
        wet.connect(out);
        serialOut = out;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nw = Math.max(0, Math.min(1, Number(np.warmth ?? 0.28)));
          const nm = np.mix !== undefined ? Math.max(0.02, Math.min(0.45, Number(np.mix))) : 0.05 + nw * 0.12;
          shaper.curve = makeTapeCurve(nw);
          dry.gain.setTargetAtTime(1 - nm * 0.75, now, 0.015);
          wet.gain.setTargetAtTime(nm, now, 0.015);
          out.gain.setTargetAtTime(Number(np.output ?? 1.0), now, 0.015);
        });
        break;
      }

      case 'distortion': {
        const mix = Math.min(0.65, Math.max(0, Number(p.mix ?? 0.18)));
        const dry = ctx.createGain();
        const wet = ctx.createGain();
        const out = ctx.createGain();
        const shaper = ctx.createWaveShaper();
        shaper.curve = makeDistortionCurve(Number(p.drive ?? 14));
        shaper.oversample = '4x';
        const tone = ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.value = Math.min(9500, Math.max(800, Number(p.tone ?? 3600)));

        dry.gain.value = 1 - mix * 0.65;
        wet.gain.value = mix * 0.65;
        out.gain.value = Number(p.output ?? 1.0);

        serialOut.connect(dry);
        dry.connect(out);
        serialOut.connect(shaper);
        shaper.connect(tone);
        tone.connect(wet);
        wet.connect(out);
        serialOut = out;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nm = Math.min(0.65, Math.max(0, Number(np.mix ?? 0.18)));
          shaper.curve = makeDistortionCurve(Number(np.drive ?? 14));
          tone.frequency.setTargetAtTime(Math.min(9500, Math.max(800, Number(np.tone ?? 3600))), now, 0.015);
          dry.gain.setTargetAtTime(1 - nm * 0.65, now, 0.015);
          wet.gain.setTargetAtTime(nm * 0.65, now, 0.015);
          out.gain.setTargetAtTime(Number(np.output ?? 1.0), now, 0.015);
        });
        break;
      }

      case 'stereo_widener': {
        const width = Math.max(0, Math.min(1.9, Number(p.width ?? 1.2)));

        const bass = ctx.createBiquadFilter();
        bass.type = 'lowpass';
        bass.frequency.value = 160;
        bass.Q.value = 0.5;

        const monoSum = ctx.createGain();
        monoSum.gain.value = 0.5;
        const bSplit = ctx.createChannelSplitter(2);
        const bMerge = ctx.createChannelMerger(2);

        const highs = ctx.createBiquadFilter();
        highs.type = 'highpass';
        highs.frequency.value = 160;
        highs.Q.value = 0.5;

        const splitter = ctx.createChannelSplitter(2);
        const merger = ctx.createChannelMerger(2);
        const lGain = ctx.createGain();
        const rGain = ctx.createGain();
        const lCross = ctx.createGain();
        const rCross = ctx.createGain();

        const sideAmt = (width - 1) * 0.42;
        lGain.gain.value = 1 + Math.max(0, sideAmt);
        rGain.gain.value = 1 + Math.max(0, sideAmt);
        lCross.gain.value = -sideAmt;
        rCross.gain.value = -sideAmt;

        const hiPolarity = ctx.createGain();
        hiPolarity.gain.value = -1;

        const sum = ctx.createGain();
        sum.gain.value = 1;

        serialOut.connect(bass);
        bass.connect(bSplit);
        bSplit.connect(monoSum, 0);
        bSplit.connect(monoSum, 1);
        monoSum.connect(bMerge, 0, 0);
        monoSum.connect(bMerge, 0, 1);
        bMerge.connect(sum);

        serialOut.connect(highs);
        highs.connect(splitter);
        splitter.connect(lGain, 0);
        splitter.connect(lCross, 1);
        splitter.connect(rGain, 1);
        splitter.connect(rCross, 0);
        lGain.connect(merger, 0, 0);
        lCross.connect(merger, 0, 0);
        rGain.connect(merger, 0, 1);
        rCross.connect(merger, 0, 1);
        merger.connect(hiPolarity);
        hiPolarity.connect(sum);

        serialOut = sum;

        updaters.set(fx.id, (nextFx) => {
          const nw = Math.max(0, Math.min(1.9, Number(nextFx.params.width ?? 1.2)));
          const now = ctx.currentTime;
          const ns = (nw - 1) * 0.42;
          lGain.gain.setTargetAtTime(1 + Math.max(0, ns), now, 0.015);
          rGain.gain.setTargetAtTime(1 + Math.max(0, ns), now, 0.015);
          lCross.gain.setTargetAtTime(-ns, now, 0.015);
          rCross.gain.setTargetAtTime(-ns, now, 0.015);
        });
        break;
      }

      case 'multiband_comp': {
        const ratio = Math.max(1.2, Math.min(10, Number(p.ratio ?? 3.0)));

        const lowF = ctx.createBiquadFilter();
        lowF.type = 'lowpass';
        lowF.frequency.value = 200;
        lowF.Q.value = 0.5;
        const lowC = ctx.createDynamicsCompressor();
        lowC.threshold.value = Number(p.lowThresh ?? -18);
        lowC.ratio.value = ratio;
        lowC.attack.value = 0.024;
        lowC.release.value = 0.16;
        lowC.knee.value = 12;

        const midHP = ctx.createBiquadFilter();
        midHP.type = 'highpass';
        midHP.frequency.value = 200;
        midHP.Q.value = 0.5;
        const midLP = ctx.createBiquadFilter();
        midLP.type = 'lowpass';
        midLP.frequency.value = 2800;
        midLP.Q.value = 0.5;
        const midC = ctx.createDynamicsCompressor();
        midC.threshold.value = Number(p.midThresh ?? -16);
        midC.ratio.value = ratio;
        midC.attack.value = 0.012;
        midC.release.value = 0.12;
        midC.knee.value = 12;

        const hiF = ctx.createBiquadFilter();
        hiF.type = 'highpass';
        hiF.frequency.value = 2800;
        hiF.Q.value = 0.5;
        const hiC = ctx.createDynamicsCompressor();
        hiC.threshold.value = Number(p.highThresh ?? -19);
        hiC.ratio.value = ratio;
        hiC.attack.value = 0.005;
        hiC.release.value = 0.085;
        hiC.knee.value = 10;

        const sum = ctx.createGain();
        sum.gain.value = 1.0;
        const midPolarity = ctx.createGain();
        midPolarity.gain.value = -1;

        serialOut.connect(lowF);
        lowF.connect(lowC);
        lowC.connect(sum);

        serialOut.connect(midHP);
        midHP.connect(midLP);
        midLP.connect(midC);
        midC.connect(midPolarity);
        midPolarity.connect(sum);

        serialOut.connect(hiF);
        hiF.connect(hiC);
        hiC.connect(sum);

        dynamicsNodes.push(lowC, midC, hiC);
        compressorNodes.push(lowC);
        options?.onDynamicsNode?.(lowC);
        serialOut = sum;

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nr = Math.max(1.2, Math.min(10, Number(np.ratio ?? 3.0)));
          lowC.threshold.setTargetAtTime(Number(np.lowThresh ?? -18), now, 0.015);
          midC.threshold.setTargetAtTime(Number(np.midThresh ?? -16), now, 0.015);
          hiC.threshold.setTargetAtTime(Number(np.highThresh ?? -19), now, 0.015);
          lowC.ratio.setTargetAtTime(nr, now, 0.015);
          midC.ratio.setTargetAtTime(nr, now, 0.015);
          hiC.ratio.setTargetAtTime(nr, now, 0.015);
        });
        break;
      }

      case 'limiter': {
        // Note: handled post-aux if at the end of the chain so space FX tails are brickwall-limited too
        if (i === effects.length - 1) {
          hasExplicitEndLimiter = true;
        } else {
          const ceilingDb = Math.min(-0.1, Number(p.ceiling ?? -0.5));
          const drive = ctx.createGain();
          drive.gain.value = dbToLinear(Math.min(6, Math.max(0, Number(p.drive ?? 0))));

          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = ceilingDb;
          comp.ratio.value = 16;
          comp.attack.value = 0.0015;
          comp.release.value = Math.max(0.025, Number(p.release ?? 0.08));
          comp.knee.value = 4;
          dynamicsNodes.push(comp);
          options?.onDynamicsNode?.(comp);

          const softClip = ctx.createWaveShaper();
          softClip.curve = makeSoftClipCurve(ceilingDb);
          softClip.oversample = '4x';

          serialOut.connect(drive);
          drive.connect(comp);
          comp.connect(softClip);
          serialOut = softClip;

          updaters.set(fx.id, (nextFx) => {
            const np = nextFx.params;
            const now = ctx.currentTime;
            const cDb = Math.min(-0.1, Number(np.ceiling ?? -0.5));
            drive.gain.setTargetAtTime(dbToLinear(Math.min(6, Math.max(0, Number(np.drive ?? 0)))), now, 0.015);
            comp.threshold.setTargetAtTime(cDb, now, 0.015);
            comp.release.setTargetAtTime(Math.max(0.025, Number(np.release ?? 0.08)), now, 0.015);
            softClip.curve = makeSoftClipCurve(cDb);
          });
        }
        break;
      }
    }
  }

  // Build Parallel Aux Sends AFTER all dynamic/tonal serial inserts so dry vocal remains 100% upfront & phase-locked
  for (const { fx } of auxInputs) {
    const p = fx.params;
    hasAuxSends = true;

    switch (fx.type) {
      case 'vocal_doubler': {
        const mix = Math.min(0.5, Math.max(0, Number(p.mix ?? 0.16)));
        const spreadSec = Math.min(0.045, Math.max(0.012, Number(p.spreadMs ?? 22) / 1000));
        const wet = ctx.createGain();
        wet.gain.value = mix * 0.42;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 5400;

        const leftDelay = ctx.createDelay(0.1);
        const rightDelay = ctx.createDelay(0.1);
        leftDelay.delayTime.value = spreadSec;
        rightDelay.delayTime.value = spreadSec * 1.42;

        const lfoL = ctx.createOscillator();
        const lfoR = ctx.createOscillator();
        lfoL.frequency.value = 0.45;
        lfoR.frequency.value = 0.62;
        const dL = ctx.createGain();
        const dR = ctx.createGain();
        dL.gain.value = 0.0009;
        dR.gain.value = 0.0012;
        lfoL.connect(dL);
        dL.connect(leftDelay.delayTime);
        lfoR.connect(dR);
        dR.connect(rightDelay.delayTime);
        lfoL.start();
        lfoR.start();
        cleanupList.push(lfoL, lfoR);

        const merger = ctx.createChannelMerger(2);
        serialOut.connect(hp);
        hp.connect(lp);
        lp.connect(leftDelay);
        lp.connect(rightDelay);
        leftDelay.connect(merger, 0, 0);
        rightDelay.connect(merger, 0, 1);
        merger.connect(wet);
        wet.connect(auxMixBus);

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nm = Math.min(0.5, Math.max(0, Number(np.mix ?? 0.16)));
          const ns = Math.min(0.045, Math.max(0.012, Number(np.spreadMs ?? 22) / 1000));
          wet.gain.setTargetAtTime(nm * 0.42, now, 0.015);
          leftDelay.delayTime.setTargetAtTime(ns, now, 0.015);
          rightDelay.delayTime.setTargetAtTime(ns * 1.42, now, 0.015);
        });
        break;
      }

      case 'chorus': {
        const mix = Math.min(0.6, Math.max(0, Number(p.mix ?? 0.14)));
        const rate = Math.max(0.15, Math.min(4.5, Number(p.rate ?? 0.75)));
        const depthSec = Math.max(0.0005, Math.min(0.006, Number(p.depth ?? 0.0022)));
        const wet = ctx.createGain();
        wet.gain.value = mix * 0.48;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 5600;

        const delayL = ctx.createDelay(0.1);
        const delayR = ctx.createDelay(0.1);
        delayL.delayTime.value = 0.018;
        delayR.delayTime.value = 0.025;

        const lfoL = ctx.createOscillator();
        const lfoR = ctx.createOscillator();
        lfoL.frequency.value = rate;
        lfoR.frequency.value = rate * 1.15;
        const depthL = ctx.createGain();
        const depthR = ctx.createGain();
        depthL.gain.value = depthSec;
        depthR.gain.value = -depthSec;

        lfoL.connect(depthL);
        depthL.connect(delayL.delayTime);
        lfoR.connect(depthR);
        depthR.connect(delayR.delayTime);
        lfoL.start();
        lfoR.start();
        cleanupList.push(lfoL, lfoR);

        const merger = ctx.createChannelMerger(2);
        serialOut.connect(hp);
        hp.connect(lp);
        lp.connect(delayL);
        lp.connect(delayR);
        delayL.connect(merger, 0, 0);
        delayR.connect(merger, 0, 1);
        merger.connect(wet);
        wet.connect(auxMixBus);

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nm = Math.min(0.6, Math.max(0, Number(np.mix ?? 0.14)));
          const nr = Math.max(0.15, Math.min(4.5, Number(np.rate ?? 0.75)));
          const nd = Math.max(0.0005, Math.min(0.006, Number(np.depth ?? 0.0022)));
          wet.gain.setTargetAtTime(nm * 0.48, now, 0.015);
          lfoL.frequency.setTargetAtTime(nr, now, 0.015);
          lfoR.frequency.setTargetAtTime(nr * 1.15, now, 0.015);
          depthL.gain.setTargetAtTime(nd, now, 0.015);
          depthR.gain.setTargetAtTime(-nd, now, 0.015);
        });
        break;
      }

      case 'delay': {
        const mix = Math.min(0.6, Math.max(0, Number(p.mix ?? 0.1)));
        const timeSec = resolveDelayTimeSec(p, bpm);
        const fbAmt = Math.min(0.78, Math.max(0, Number(p.feedback ?? 0.26)));

        const wet = ctx.createGain();
        wet.gain.value = mix;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 320;
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = Math.min(4800, Math.max(900, Number(p.tone ?? 3200)));

        const dL = ctx.createDelay(2.0);
        const dR = ctx.createDelay(2.0);
        dL.delayTime.value = timeSec;
        dR.delayTime.value = Math.min(1.8, timeSec);

        const fbL = ctx.createGain();
        const fbR = ctx.createGain();
        fbL.gain.value = fbAmt;
        fbR.gain.value = fbAmt * 0.88;

        const merger = ctx.createChannelMerger(2);
        serialOut.connect(hp);
        hp.connect(lpf);
        lpf.connect(dL);
        dL.connect(fbL);
        fbL.connect(dR);
        dR.connect(fbR);
        fbR.connect(dL);

        dL.connect(merger, 0, 0);
        dR.connect(merger, 0, 1);
        merger.connect(wet);
        wet.connect(auxMixBus);

        updaters.set(fx.id, (nextFx, curBpm) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nm = Math.min(0.6, Math.max(0, Number(np.mix ?? 0.1)));
          const nt = resolveDelayTimeSec(np, curBpm);
          const nfb = Math.min(0.78, Math.max(0, Number(np.feedback ?? 0.26)));
          wet.gain.setTargetAtTime(nm, now, 0.015);
          dL.delayTime.setTargetAtTime(nt, now, 0.015);
          dR.delayTime.setTargetAtTime(Math.min(1.8, nt), now, 0.015);
          fbL.gain.setTargetAtTime(nfb, now, 0.015);
          fbR.gain.setTargetAtTime(nfb * 0.88, now, 0.015);
          lpf.frequency.setTargetAtTime(Math.min(4800, Math.max(900, Number(np.tone ?? 3200))), now, 0.015);
        });
        break;
      }

      case 'reverb': {
        // Strict studio return: 220Hz HPF -> 25ms-40ms PreDelay -> Stereo-Decorrelated Plate -> 4.8kHz Warm LPF -> Parallel Return
        const mix = Math.min(0.55, Math.max(0, Number(p.mix ?? 0.11)));
        const preDelaySec = Math.min(0.08, Math.max(0.01, Number(p.preDelayMs ?? 32) / 1000));
        const wet = ctx.createGain();
        wet.gain.value = mix;

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 220;
        hp.Q.value = 0.707;

        const preDelay = ctx.createDelay(0.15);
        preDelay.delayTime.value = preDelaySec;

        const convolver = ctx.createConvolver();
        convolver.buffer = createSmoothPlateImpulse(ctx, Number(p.decay ?? 1.7));

        const damp = ctx.createBiquadFilter();
        damp.type = 'lowpass';
        damp.frequency.value = Math.min(4800, Math.max(1400, Number(p.tone ?? 4400)));
        damp.Q.value = 0.65;

        serialOut.connect(hp);
        hp.connect(preDelay);
        preDelay.connect(convolver);
        convolver.connect(damp);
        damp.connect(wet);
        wet.connect(auxMixBus);

        updaters.set(fx.id, (nextFx) => {
          const np = nextFx.params;
          const now = ctx.currentTime;
          const nm = Math.min(0.55, Math.max(0, Number(np.mix ?? 0.11)));
          const npd = Math.min(0.08, Math.max(0.01, Number(np.preDelayMs ?? 32) / 1000));
          wet.gain.setTargetAtTime(nm, now, 0.015);
          preDelay.delayTime.setTargetAtTime(npd, now, 0.015);
          damp.frequency.setTargetAtTime(Math.min(4800, Math.max(1400, Number(np.tone ?? 4400))), now, 0.015);
          const nextIr = createSmoothPlateImpulse(ctx, Number(np.decay ?? 1.7));
          if (convolver.buffer !== nextIr) convolver.buffer = nextIr;
        });
        break;
      }
    }
  }

  let postAuxBus: AudioNode = serialOut;
  if (hasAuxSends) {
    const sumBus = ctx.createGain();
    sumBus.gain.value = 1;
    serialOut.connect(sumBus);
    auxMixBus.connect(sumBus);
    postAuxBus = sumBus;
  }

  // Final End-of-Chain Safety Brickwall Limiter (always protects presets & monitors against clipping/static)
  const endLimiterFx = hasExplicitEndLimiter ? effects[effects.length - 1] : null;
  if (endLimiterFx || options?.ensureSafetyLimiter) {
    const lp = endLimiterFx?.params || {};
    const ceilingDb = Math.min(-0.1, Number(lp.ceiling ?? -0.5));
    const drive = ctx.createGain();
    drive.gain.value = dbToLinear(Math.min(6, Math.max(0, Number(lp.drive ?? 0))));

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = ceilingDb;
    comp.ratio.value = 18;
    comp.attack.value = 0.0015;
    comp.release.value = Math.max(0.025, Number(lp.release ?? 0.08));
    comp.knee.value = 3;
    dynamicsNodes.push(comp);
    options?.onDynamicsNode?.(comp);

    const softClip = ctx.createWaveShaper();
    softClip.curve = makeSoftClipCurve(ceilingDb);
    softClip.oversample = '4x';

    postAuxBus.connect(drive);
    drive.connect(comp);
    comp.connect(softClip);
    postAuxBus = softClip;

    if (endLimiterFx) {
      updaters.set(endLimiterFx.id, (nextFx) => {
        const np = nextFx.params;
        const now = ctx.currentTime;
        const cDb = Math.min(-0.1, Number(np.ceiling ?? -0.5));
        drive.gain.setTargetAtTime(dbToLinear(Math.min(6, Math.max(0, Number(np.drive ?? 0)))), now, 0.015);
        comp.threshold.setTargetAtTime(cDb, now, 0.015);
        comp.release.setTargetAtTime(Math.max(0.025, Number(np.release ?? 0.08)), now, 0.015);
        softClip.curve = makeSoftClipCurve(cDb);
      });
    }
  }

  return {
    outputNode: postAuxBus,
    dynamicsNodes,
    compressorNodes,
    signature,
    updateEffects: (nextEffects: AudioEffect[], nextBpm = bpm) => {
      if (getChainSignature(nextEffects) !== signature) return false;
      for (const fx of nextEffects) {
        const updater = updaters.get(fx.id);
        if (updater) updater(fx, nextBpm);
      }
      return true;
    },
    cleanup: () => {
      for (const src of cleanupList) {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
    },
  };
}

/**
 * Convenience wrapper used by offline bounce/export renderers and single-pass graphs.
 */
export function buildEffectChain(
  ctx: BaseAudioContext,
  input: AudioNode,
  effects: AudioEffect[],
  cleanupNodes?: AudioScheduledSourceNode[],
  onDynamicsNode?: (node: DynamicsCompressorNode) => void,
  bpm = 120
): AudioNode {
  return buildLiveEffectChain(ctx, input, effects, {
    bpm,
    cleanupNodes,
    onDynamicsNode,
  }).outputNode;
}
