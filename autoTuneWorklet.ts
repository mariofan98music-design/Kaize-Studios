const CHROMATIC = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const ENHARMONIC: Record<string, string> = {
  DB: 'C#',
  'D#': 'Eb',
  GB: 'F#',
  'G#': 'Ab',
  'A#': 'Bb',
};
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC_MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 11];
const MINOR_PENTA_INTERVALS = [0, 3, 5, 7, 10];
const MAJOR_PENTA_INTERVALS = [0, 2, 4, 7, 9];

let activeMusicalKey = 'C Minor';
let activeScaleMask = keyLabelToScaleMask(activeMusicalKey);
const activeAutoTuneNodes = new Set<AudioWorkletNode>();

export function keyLabelToScaleMask(keyLabel: string): number {
  if (!keyLabel || /chromatic/i.test(keyLabel)) return 0b111111111111;
  const parts = keyLabel.trim().split(/\s+/);
  const rawRoot = (parts[0] || 'C').toUpperCase();
  const normRoot = ENHARMONIC[rawRoot] || parts[0] || 'C';
  const rootIdx = CHROMATIC.findIndex((n) => n.toUpperCase() === normRoot.toUpperCase());
  if (rootIdx === -1) return 0b111111111111;

  const modeStr = parts.slice(1).join(' ').toLowerCase();
  let intervals = MINOR_INTERVALS;
  if (modeStr.includes('harmonic')) {
    intervals = HARMONIC_MINOR_INTERVALS;
  } else if (modeStr.includes('pentatonic')) {
    intervals = modeStr.includes('major') ? MAJOR_PENTA_INTERVALS : MINOR_PENTA_INTERVALS;
  } else if (modeStr.includes('maj')) {
    intervals = MAJOR_INTERVALS;
  }

  let mask = 0;
  for (const step of intervals) {
    mask |= 1 << ((rootIdx + step) % 12);
  }
  return mask;
}

export function setActiveAutoTuneKey(keyLabel: string): void {
  activeMusicalKey = keyLabel || 'Chromatic';
  activeScaleMask = keyLabelToScaleMask(activeMusicalKey);
  for (const node of activeAutoTuneNodes) {
    try {
      const param = node.parameters.get('scaleMask');
      if (param) {
        param.setValueAtTime(activeScaleMask, node.context.currentTime);
      }
    } catch {
      activeAutoTuneNodes.delete(node);
    }
  }
}

export function updateAutoTuneNodeParams(
  node: AudioWorkletNode,
  opts: { mix: number; retuneMs: number; humanize: number; enabled?: boolean }
): void {
  const ctx = node.context;
  const now = ctx.currentTime;
  const setSmooth = (name: string, val: number) => {
    const param = node.parameters.get(name);
    if (param) {
      param.setTargetAtTime(val, now, 0.015);
    }
  };
  setSmooth('mix', Math.max(0, Math.min(1, opts.mix)));
  setSmooth('retuneMs', Math.max(0, Math.min(120, opts.retuneMs)));
  setSmooth('humanize', Math.max(0, Math.min(100, opts.humanize)));
  setSmooth('enabled', opts.enabled === false ? 0 : 1);
  const maskParam = node.parameters.get('scaleMask');
  if (maskParam) maskParam.setValueAtTime(activeScaleMask, now);
}

export function getActiveAutoTuneScaleMask(): number {
  return activeScaleMask;
}

export function getActiveAutoTuneKey(): string {
  return activeMusicalKey;
}

const WORKLET_CODE = `
class KaizeAutoTuneProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'mix', defaultValue: 0.72, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'retuneMs', defaultValue: 15, minValue: 0, maxValue: 120, automationRate: 'k-rate' },
      { name: 'humanize', defaultValue: 20, minValue: 0, maxValue: 100, automationRate: 'k-rate' },
      { name: 'scaleMask', defaultValue: 4095, minValue: 1, maxValue: 4095, automationRate: 'k-rate' },
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.RING_SIZE = 4096;
    this.RING_MASK = 4095;
    this.bufL = new Float32Array(this.RING_SIZE);
    this.bufR = new Float32Array(this.RING_SIZE);
    this.wIdx = 0;

    this.ANAL_SIZE = 1536;
    this.HALF = 768;
    this.HOP = 256;
    this.analBuf = new Float32Array(this.ANAL_SIZE);
    this.analWrite = 0;
    this.hopCount = 0;
    this.cmndf = new Float32Array(this.HALF);

    this.voiced = false;
    this.detectedPeriod = sampleRate / 180;
    this.lastTargetMidi = null;
    this.goalRatio = 1.0;
    this.currentRatio = 1.0;
    this.engage = 0.0;

    this.grainLen = Math.round(sampleRate * 0.025);
    this.phaseA = 0.0;
  }

  readHermite(buf, pos) {
    const p = ((pos % this.RING_SIZE) + this.RING_SIZE) % this.RING_SIZE;
    const i1 = Math.floor(p);
    const frac = p - i1;
    const i0 = (i1 - 1) & this.RING_MASK;
    const i2 = (i1 + 1) & this.RING_MASK;
    const i3 = (i1 + 2) & this.RING_MASK;

    const y0 = buf[i0];
    const y1 = buf[i1];
    const y2 = buf[i2];
    const y3 = buf[i3];

    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * frac + c2) * frac + c1) * frac + c0;
  }

  detectPitchYIN(scaleMask, humanizePct, mix) {
    const N = this.ANAL_SIZE;
    const half = this.HALF;
    const x = new Float32Array(N);
    let idx = this.analWrite;
    let sq = 0;
    let zc = 0;
    let prev = 0;

    for (let i = 0; i < N; i++) {
      const s = this.analBuf[idx];
      x[i] = s;
      sq += s * s;
      if (i > 0 && ((s >= 0 && prev < 0) || (s < 0 && prev >= 0))) zc++;
      prev = s;
      idx++;
      if (idx >= N) idx = 0;
    }

    const rms = Math.sqrt(sq / N);
    const zcr = zc / N;
    if (rms < 0.008 || zcr > 0.28) {
      this.voiced = false;
      this.goalRatio = 1.0;
      return;
    }

    const minLag = Math.max(24, Math.floor(sampleRate / 760));
    const maxLag = Math.min(half - 4, Math.floor(sampleRate / 68));
    if (maxLag <= minLag) {
      this.voiced = false;
      return;
    }

    let runningSum = 0;
    this.cmndf[0] = 1;
    let bestTau = -1;
    let minVal = 10;

    for (let tau = 1; tau <= maxLag; tau++) {
      let diff = 0;
      for (let j = 0; j < half; j += 2) {
        const d = x[j] - x[j + tau];
        diff += d * d;
      }
      runningSum += diff;
      const val = runningSum > 1e-9 ? (diff * tau) / runningSum : 1;
      this.cmndf[tau] = val;

      if (tau >= minLag && val < minVal) {
        minVal = val;
        bestTau = tau;
      }
    }

    let chosenTau = bestTau;
    for (let tau = minLag; tau < maxLag; tau++) {
      if (this.cmndf[tau] < 0.16 && this.cmndf[tau] <= this.cmndf[tau + 1]) {
        chosenTau = tau;
        break;
      }
    }

    if (chosenTau < minLag || this.cmndf[chosenTau] > 0.27) {
      this.voiced = false;
      this.goalRatio = 1.0;
      return;
    }

    const lo = Math.max(minLag, chosenTau - 2);
    const hi = Math.min(maxLag, chosenTau + 2);
    const exactDiffs = new Float32Array(hi - lo + 1);
    let fineBestIdx = 0;
    let fineBestVal = 1e12;
    for (let t = lo; t <= hi; t++) {
      let dSum = 0;
      for (let j = 0; j < half; j++) {
        const d = x[j] - x[j + t];
        dSum += d * d;
      }
      const k = t - lo;
      exactDiffs[k] = dSum;
      if (dSum < fineBestVal) {
        fineBestVal = dSum;
        fineBestIdx = k;
      }
    }

    let exactTau = lo + fineBestIdx;
    if (fineBestIdx > 0 && fineBestIdx < exactDiffs.length - 1) {
      const s0 = exactDiffs[fineBestIdx - 1];
      const s1 = exactDiffs[fineBestIdx];
      const s2 = exactDiffs[fineBestIdx + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-8) {
        const shift = (0.5 * (s0 - s2)) / denom;
        if (Math.abs(shift) < 1.0) exactTau += shift;
      }
    }

    const hz = sampleRate / exactTau;
    if (!isFinite(hz) || hz < 65 || hz > 820) {
      this.voiced = false;
      this.goalRatio = 1.0;
      return;
    }

    this.voiced = true;
    this.detectedPeriod = exactTau;

    const midi = 69 + 12 * Math.log2(hz / 440);
    const mask = Math.max(1, Math.round(scaleMask));

    const center = Math.round(midi);
    let targetMidi = center;
    let bestDist = 999;
    for (let m = center - 6; m <= center + 6; m++) {
      const pc = ((m % 12) + 12) % 12;
      if ((mask & (1 << pc)) !== 0) {
        const d = Math.abs(midi - m);
        if (d < bestDist) {
          bestDist = d;
          targetMidi = m;
        }
      }
    }

    if (this.lastTargetMidi !== null && Math.abs(this.lastTargetMidi - targetMidi) <= 2) {
      const lastPc = ((this.lastTargetMidi % 12) + 12) % 12;
      if ((mask & (1 << lastPc)) !== 0) {
        const distLast = Math.abs(midi - this.lastTargetMidi);
        if (distLast < bestDist + 0.16) {
          targetMidi = this.lastTargetMidi;
        }
      }
    }
    this.lastTargetMidi = targetMidi;

    const rawSemiDiff = Math.max(-5, Math.min(5, targetMidi - midi));
    const humFactor = (humanizePct / 100) * 0.72 * Math.exp(-Math.abs(rawSemiDiff) * 2.8);
    const effectiveSemi = rawSemiDiff * (1.0 - humFactor) * mix;
    const ratio = Math.pow(2, effectiveSemi / 12);
    this.goalRatio = Math.max(0.74, Math.min(1.38, ratio));
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length || !output || !output.length) return true;

    const inL = input[0];
    const inR = input[1] || input[0];
    const outL = output[0];
    const outR = output[1] || output[0];
    const blockLen = inL.length;

    const enabled = parameters.enabled[0] >= 0.5;
    const mix = parameters.mix[0];
    const retuneMs = parameters.retuneMs[0];
    const humanize = parameters.humanize[0];
    const scaleMask = parameters.scaleMask[0];

    const retuneTau = Math.max(0.0025, retuneMs * 0.001);
    const retuneCoeff = 1.0 - Math.exp(-1.0 / (retuneTau * sampleRate));
    const engageCoeff = 1.0 - Math.exp(-1.0 / (0.015 * sampleRate));
    const minG = Math.round(sampleRate * 0.02);
    const maxG = Math.round(sampleRate * 0.034);

    for (let i = 0; i < blockLen; i++) {
      const sL = inL[i];
      const sR = inR[i];
      const mono = 0.5 * (sL + sR);

      this.bufL[this.wIdx] = sL;
      this.bufR[this.wIdx] = sR;

      this.analBuf[this.analWrite] = mono;
      this.analWrite++;
      if (this.analWrite >= this.ANAL_SIZE) this.analWrite = 0;

      this.hopCount++;
      if (this.hopCount >= this.HOP) {
        this.hopCount = 0;
        if (enabled && mix > 0.01) {
          this.detectPitchYIN(scaleMask, humanize, mix);
        } else {
          this.voiced = false;
          this.goalRatio = 1.0;
        }
      }

      this.currentRatio += (this.goalRatio - this.currentRatio) * retuneCoeff;

      const needShift = enabled && this.voiced && mix > 0.01 && Math.abs(this.currentRatio - 1.0) > 0.0015;
      const engageTarget = needShift ? 1.0 : 0.0;
      this.engage += (engageTarget - this.engage) * engageCoeff;

      const desiredG = Math.max(minG, Math.min(maxG, Math.round(this.detectedPeriod * 2.5)));
      this.grainLen += (desiredG - this.grainLen) * 0.002;
      const G = this.grainLen;

      const phaseInc = (1.0 - this.currentRatio) / G;
      this.phaseA += phaseInc;
      if (this.phaseA >= 1.0) this.phaseA -= Math.floor(this.phaseA);
      if (this.phaseA < 0.0) this.phaseA += Math.ceil(-this.phaseA);

      const baseDelay = 8.0;
      const refPos = this.wIdx - (baseDelay + 0.5 * G);
      const refL = this.readHermite(this.bufL, refPos);
      const refR = this.readHermite(this.bufR, refPos);

      const e = this.engage;
      if (e < 0.001) {
        outL[i] = refL;
        outR[i] = refR;
      } else {
        const phaseB = this.phaseA >= 0.5 ? this.phaseA - 0.5 : this.phaseA + 0.5;
        const wA = 0.5 * (1.0 - Math.cos(6.283185307179586 * this.phaseA));
        const wB = 1.0 - wA;

        const posA = this.wIdx - (baseDelay + this.phaseA * G);
        const posB = this.wIdx - (baseDelay + phaseB * G);

        const wetL = wA * this.readHermite(this.bufL, posA) + wB * this.readHermite(this.bufL, posB);
        const wetR = wA * this.readHermite(this.bufR, posA) + wB * this.readHermite(this.bufR, posB);

        outL[i] = refL * (1.0 - e) + wetL * e;
        outR[i] = refR * (1.0 - e) + wetR * e;
      }

      this.wIdx = (this.wIdx + 1) & this.RING_MASK;
    }

    return true;
  }
}

/**
 * Zero-latency State-Variable-Filter Dynamic De-Esser:
 * Isolates harsh 5.5kHz-8kHz sibilance with a sidechain envelope follower
 * and dynamically attenuates ONLY excessive S/Sh/T energy in series (zero comb-filtering).
 */
class KaizeDeEsserProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'frequency', defaultValue: 6600, minValue: 4500, maxValue: 10000, automationRate: 'k-rate' },
      { name: 'amount', defaultValue: 0.45, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'enabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.ic1L = 0; this.ic2L = 0;
    this.ic1R = 0; this.ic2R = 0;
    this.scIc1 = 0; this.scIc2 = 0;
    this.scEnv = 0;
    this.bbEnv = 0;
    this.gainRed = 1.0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length || !output || !output.length) return true;

    const inL = input[0];
    const inR = input[1] || input[0];
    const outL = output[0];
    const outR = output[1] || output[0];
    const len = inL.length;

    const enabled = parameters.enabled[0] >= 0.5;
    const freq = Math.max(4200, Math.min(sampleRate * 0.42, parameters.frequency[0]));
    const amount = Math.max(0, Math.min(1, parameters.amount[0]));

    if (!enabled || amount <= 0.01) {
      for (let i = 0; i < len; i++) {
        outL[i] = inL[i];
        outR[i] = inR[i];
      }
      return true;
    }

    // Trapezoidal Chamberlin/Cytomic SVF coefficients for sidechain bandpass
    const g = Math.tan((Math.PI * freq) / sampleRate);
    const k = 1.0 / 1.45; // Q = 1.45 (~1 octave sibilance band)
    const a1 = 1.0 / (1.0 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;

    const attCoeff = Math.exp(-1.0 / (sampleRate * 0.0015)); // 1.5ms fast sibilant catch
    const relCoeff = Math.exp(-1.0 / (sampleRate * 0.045));  // 45ms clean recovery
    const threshAbs = 0.025 * (1.35 - amount * 0.85);
    const maxCut = amount * 0.78; // up to ~13 dB selective high-band duck

    for (let i = 0; i < len; i++) {
      const sL = inL[i];
      const sR = inR[i];
      const mono = 0.5 * (sL + sR);

      // Extract sibilant energy around target frequency (Cytomic SVF bandpass)
      const v3L = sL - this.ic2L;
      const v1L = a1 * this.ic1L + a2 * v3L;
      const v2L = this.ic2L + a2 * this.ic1L + a3 * v3L;
      this.ic1L = 2 * v1L - this.ic1L;
      this.ic2L = 2 * v2L - this.ic2L;
      const bpL = k * v1L;

      const v3R = sR - this.ic2R;
      const v1R = a1 * this.ic1R + a2 * v3R;
      const v2R = this.ic2R + a2 * this.ic1R + a3 * v3R;
      this.ic1R = 2 * v1R - this.ic1R;
      this.ic2R = 2 * v2R - this.ic2R;
      const bpR = k * v1R;

      const bpMono = 0.5 * (Math.abs(bpL) + Math.abs(bpR));
      const bbAbs = Math.abs(mono);

      // Dual-detector: absolute sibilance + ratio over vocal body (prevents clamping warm vowels)
      this.scEnv = bpMono > this.scEnv ? attCoeff * this.scEnv + (1 - attCoeff) * bpMono : relCoeff * this.scEnv + (1 - relCoeff) * bpMono;
      this.bbEnv = bbAbs > this.bbEnv ? attCoeff * this.bbEnv + (1 - attCoeff) * bbAbs : relCoeff * this.bbEnv + (1 - relCoeff) * bbAbs;

      const sibilanceExcess = Math.max(0, this.scEnv - threshAbs) * (this.scEnv > this.bbEnv * 0.22 ? 1.0 : 0.35);
      const targetDuck = Math.max(1.0 - maxCut, 1.0 / (1.0 + sibilanceExcess * (14.0 + amount * 22.0)));
      const coeff = targetDuck < this.gainRed ? attCoeff : relCoeff;
      this.gainRed = coeff * this.gainRed + (1.0 - coeff) * targetDuck;

      // Subtract excess bandpass energy cleanly (1.0 - gainRed) -> exact zero-phase dynamic bell cut!
      const subAmt = 1.0 - this.gainRed;
      outL[i] = sL - bpL * subAmt;
      outR[i] = sR - bpR * subAmt;
    }

    return true;
  }
}

registerProcessor('kaize-autotune-processor', KaizeAutoTuneProcessor);
registerProcessor('kaize-deesser-processor', KaizeDeEsserProcessor);
`;

const readyContexts = new WeakSet<BaseAudioContext>();
const loadingContexts = new WeakMap<BaseAudioContext, Promise<boolean>>();
let cachedBlobUrl: string | null = null;

function getWorkletBlobUrl(): string {
  if (!cachedBlobUrl) {
    const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' });
    cachedBlobUrl = URL.createObjectURL(blob);
  }
  return cachedBlobUrl;
}

export function isAutoTuneWorkletReady(ctx: BaseAudioContext): boolean {
  return readyContexts.has(ctx);
}

export function ensureAutoTuneWorklet(ctx: BaseAudioContext): Promise<boolean> {
  if (readyContexts.has(ctx)) return Promise.resolve(true);
  const existing = loadingContexts.get(ctx);
  if (existing) return existing;

  if (!ctx.audioWorklet?.addModule) {
    return Promise.resolve(false);
  }

  const p = ctx.audioWorklet
    .addModule(getWorkletBlobUrl())
    .then(() => {
      readyContexts.add(ctx);
      return true;
    })
    .catch(() => false);

  loadingContexts.set(ctx, p);
  return p;
}

export function createAutoTuneNode(
  ctx: BaseAudioContext,
  opts: {
    mix: number;
    retuneMs: number;
    humanize: number;
    enabled?: boolean;
  }
): AudioWorkletNode | null {
  if (!readyContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') {
    return null;
  }
  try {
    const node = new AudioWorkletNode(ctx, 'kaize-autotune-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      parameterData: {
        mix: Math.max(0, Math.min(1, opts.mix)),
        retuneMs: Math.max(0, Math.min(120, opts.retuneMs)),
        humanize: Math.max(0, Math.min(100, opts.humanize)),
        scaleMask: activeScaleMask,
        enabled: opts.enabled === false ? 0 : 1,
      },
    });
    activeAutoTuneNodes.add(node);
    return node;
  } catch {
    return null;
  }
}

export function createDeEsserWorkletNode(
  ctx: BaseAudioContext,
  opts: { frequency: number; amount: number; enabled?: boolean }
): AudioWorkletNode | null {
  if (!readyContexts.has(ctx) || typeof AudioWorkletNode === 'undefined') {
    return null;
  }
  try {
    return new AudioWorkletNode(ctx, 'kaize-deesser-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      parameterData: {
        frequency: Math.max(4500, Math.min(10000, opts.frequency)),
        amount: Math.max(0, Math.min(1, opts.amount)),
        enabled: opts.enabled === false ? 0 : 1,
      },
    });
  } catch {
    return null;
  }
}
