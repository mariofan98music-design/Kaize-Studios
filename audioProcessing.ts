import { buildEffectChain } from './audioEffects';
import { ensureAutoTuneWorklet } from './autoTuneWorklet';
import { Track } from '../types/kaize';

/**
 * Peak-normalize an AudioBuffer to targetPeak (default -0.17 dBFS / 0.98).
 */
export function normalizeAudioBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  targetPeak = 0.98
): AudioBuffer {
  let maxAbs = 0;
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const data = source.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const gain = maxAbs > 0.0001 ? targetPeak / maxAbs : 1;
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    for (let i = 0; i < srcData.length; i++) {
      dstData[i] = Math.max(-1, Math.min(1, srcData[i] * gain));
    }
  }
  return out;
}

/**
 * Reverse an AudioBuffer sample-for-sample across all channels.
 */
export function reverseAudioBuffer(ctx: AudioContext, source: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(source.numberOfChannels, source.length, source.sampleRate);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const srcData = source.getChannelData(ch);
    const dstData = out.getChannelData(ch);
    const len = srcData.length;
    for (let i = 0; i < len; i++) {
      dstData[i] = srcData[len - 1 - i];
    }
  }
  return out;
}

/**
 * Real background noise reduction:
 * 1) High-pass filter at 80Hz to remove mic rumble/hum.
 * 2) Adaptive noise-floor RMS gate with smooth attack/release envelope.
 * 3) Gentle low-pass shelf around 13.5kHz to tame broadband hiss.
 */
export async function denoiseAudioBuffer(
  source: AudioBuffer,
  strength = 0.72
): Promise<AudioBuffer> {
  const safeStrength = Math.max(0.1, Math.min(1, strength));
  const offline = new OfflineAudioContext(
    source.numberOfChannels,
    source.length,
    source.sampleRate
  );

  // Stage 1: Sub-rumble HPF + hiss LPF
  const srcNode = offline.createBufferSource();
  srcNode.buffer = source;
  const hpf = offline.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 70 + safeStrength * 45;
  hpf.Q.value = 0.707;

  const lpf = offline.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.value = 16000 - safeStrength * 3500;
  lpf.Q.value = 0.65;

  srcNode.connect(hpf);
  hpf.connect(lpf);
  lpf.connect(offline.destination);
  srcNode.start(0);
  const filtered = await offline.startRendering();

  // Stage 2: Estimate noise floor from quietest 15% of 20ms windows
  const sr = filtered.sampleRate;
  const winSize = Math.max(128, Math.floor(sr * 0.02));
  const numWins = Math.ceil(filtered.length / winSize);
  const refData = filtered.getChannelData(0);
  const rmsList: number[] = [];

  for (let w = 0; w < numWins; w++) {
    const start = w * winSize;
    const end = Math.min(filtered.length, start + winSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += refData[i] * refData[i];
    }
    rmsList.push(Math.sqrt(sumSq / Math.max(1, end - start)));
  }

  const sorted = [...rmsList].sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.15)] || 0.002;
  const threshold = noiseFloor * (1.8 + safeStrength * 2.4);
  const floorAtten = 1 - safeStrength * 0.9; // up to ~-20 dB attenuation

  // Stage 3: Smooth envelope downward expander
  const attack = Math.exp(-1 / (sr * 0.006));
  const release = Math.exp(-1 / (sr * 0.075));
  const gains = new Float32Array(filtered.length);
  let env = 0;
  let smoothGain = 1;

  for (let i = 0; i < filtered.length; i++) {
    const abs = Math.abs(refData[i]);
    env = abs > env ? attack * env + (1 - attack) * abs : release * env + (1 - release) * abs;
    const targetGain =
      env >= threshold
        ? 1
        : floorAtten + (1 - floorAtten) * Math.pow(Math.max(0, env / (threshold || 0.0001)), 1.7);
    const coeff = targetGain > smoothGain ? attack : release;
    smoothGain = coeff * smoothGain + (1 - coeff) * targetGain;
    gains[i] = smoothGain;
  }

  const out = offline.createBuffer(filtered.numberOfChannels, filtered.length, sr);
  for (let ch = 0; ch < filtered.numberOfChannels; ch++) {
    const s = filtered.getChannelData(ch);
    const d = out.getChannelData(ch);
    for (let i = 0; i < s.length; i++) {
      d[i] = s[i] * gains[i];
    }
  }
  return out;
}

/**
 * Transpose / pitch-shift an AudioBuffer by semitones via offline resampling.
 */
export async function pitchShiftBuffer(
  source: AudioBuffer,
  semitones: number
): Promise<AudioBuffer> {
  const rate = Math.pow(2, semitones / 12);
  const outLength = Math.max(128, Math.round(source.length / rate));
  const offline = new OfflineAudioContext(source.numberOfChannels, outLength, source.sampleRate);
  const src = offline.createBufferSource();
  src.buffer = source;
  src.playbackRate.value = rate;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

/**
 * Pitch-preserving overlap-add granular time-stretch.
 * stretchFactor > 1 makes the clip LONGER (slower); < 1 makes it SHORTER (faster).
 */
export function timeStretchBuffer(
  ctx: AudioContext,
  source: AudioBuffer,
  stretchFactor: number
): AudioBuffer {
  const ratio = Math.max(0.5, Math.min(2.0, stretchFactor));
  if (Math.abs(ratio - 1) < 0.01) return source;

  const numChannels = source.numberOfChannels;
  const sr = source.sampleRate;
  const outLength = Math.max(256, Math.round(source.length * ratio));
  const out = ctx.createBuffer(numChannels, outLength, sr);

  const grainSize = Math.floor(sr * 0.045); // 45ms grain
  const hopOut = Math.floor(grainSize / 2);
  const hopIn = hopOut / ratio;

  // Precompute Hann window
  const win = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  for (let ch = 0; ch < numChannels; ch++) {
    const src = source.getChannelData(ch);
    const dst = out.getChannelData(ch);
    const weightSum = new Float32Array(outLength);

    let outPos = 0;
    let inPos = 0;
    while (outPos < outLength && inPos < source.length) {
      const iStart = Math.floor(inPos);
      for (let i = 0; i < grainSize; i++) {
        const oi = outPos + i;
        const ii = iStart + i;
        if (oi >= outLength || ii >= source.length) break;
        const w = win[i];
        dst[oi] += src[ii] * w;
        weightSum[oi] += w;
      }
      outPos += hopOut;
      inPos += hopIn;
    }

    for (let i = 0; i < outLength; i++) {
      if (weightSum[i] > 0.001) dst[i] /= weightSum[i];
    }
  }

  return out;
}

/**
 * Render a single Track (with all non-muted clips, fades, volume, pan, and full FX chain)
 * into a stereo AudioBuffer for Freeze/Bounce or Track Export.
 */
export async function bounceTrackToBuffer(
  track: Track,
  buffers: Map<string, AudioBuffer>,
  sampleRate = 44100
): Promise<AudioBuffer> {
  const activeClips = track.clips.filter((c) => !c.muted && buffers.has(c.localKey));
  if (activeClips.length === 0) {
    throw new Error('This track has no playable audio clips to bounce.');
  }

  const maxEnd = Math.max(...activeClips.map((c) => c.startTime + c.duration));
  const tailSec = track.effects.some((e) => e.enabled && (e.type === 'reverb' || e.type === 'delay'))
    ? 1.5
    : 0.1;
  const totalSec = Math.max(0.5, maxEnd + tailSec);
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);
  await ensureAutoTuneWorklet(offline);
  const cleanup: AudioScheduledSourceNode[] = [];

  const preFxBus = offline.createGain();
  preFxBus.channelCount = 2;
  preFxBus.channelCountMode = 'explicit';
  const trGain = offline.createGain();
  trGain.gain.value = track.volume;
  const trPan = offline.createStereoPanner();
  trPan.pan.value = Math.max(-1, Math.min(1, track.pan));

  const fxOut = buildEffectChain(offline, preFxBus, track.effects, cleanup);
  fxOut.connect(trGain);
  trGain.connect(trPan);
  trPan.connect(offline.destination);

  for (const clip of activeClips) {
    const buf = buffers.get(clip.localKey)!;
    const src = offline.createBufferSource();
    src.buffer = buf;
    src.loop = Boolean(clip.looped);

    const cg = offline.createGain();
    cg.gain.value = clip.volume;

    if (clip.fadeIn > 0) {
      cg.gain.setValueAtTime(0.0001, clip.startTime);
      cg.gain.linearRampToValueAtTime(
        clip.volume,
        clip.startTime + Math.min(clip.fadeIn, clip.duration)
      );
    }
    if (clip.fadeOut > 0) {
      const fadeStart = Math.max(clip.startTime, clip.startTime + clip.duration - clip.fadeOut);
      cg.gain.setValueAtTime(clip.volume, fadeStart);
      cg.gain.linearRampToValueAtTime(0.0001, clip.startTime + clip.duration);
    }

    src.connect(cg);
    cg.connect(preFxBus);
    if (clip.looped) {
      src.start(clip.startTime, clip.offset % buf.duration, clip.duration);
    } else {
      const playDur = Math.max(0.01, Math.min(clip.duration, buf.duration - clip.offset));
      src.start(clip.startTime, Math.max(0, clip.offset), playDur);
    }
    cleanup.push(src);
  }

  return offline.startRendering();
}
