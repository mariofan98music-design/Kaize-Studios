import { extractPeaksFromBuffer, getAudioBlob } from './audioCache';
import { buildEffectChain } from './audioEffects';
import { ensureAutoTuneWorklet } from './autoTuneWorklet';
import { StudioProject } from '../types/kaize';

export const DEFAULT_PROJECT_COVER = '/src/assets/images/default_track_cover_1798674337747.jpg';
export const PROMO_SPOTLIGHT_IMG = '/src/assets/images/promo_release_spotlight_1798674338172.jpg';

export interface HeroTintPalette {
  heroBackground: string;
  accentHex: string;
  borderColor: string;
  barActive: string;
}

const DEFAULT_PALETTE: HeroTintPalette = {
  heroBackground:
    'linear-gradient(135deg, rgba(102, 34, 56, 0.92) 0%, rgba(56, 20, 34, 0.95) 52%, rgba(22, 13, 19, 0.98) 100%)',
  accentHex: '#FB7185',
  borderColor: 'rgba(244, 114, 182, 0.22)',
  barActive: 'rgba(255, 255, 255, 0.96)',
};

/**
 * Samples dominant vibrant RGB pigment from cover artwork on an offscreen canvas
 * and derives a deep BandLab-style atmospheric hero tint with guaranteed text contrast.
 */
export function extractCoverTintPalette(imageSrc: string): Promise<HeroTintPalette> {
  return new Promise((resolve) => {
    if (!imageSrc || typeof document === 'undefined') {
      resolve(DEFAULT_PALETTE);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(DEFAULT_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 120) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (luma < 14 || luma > 242) continue;

          const sat = max > 0 ? (max - min) / max : 0;
          const weight = 0.25 + sat * 2.4;
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightSum += weight;
        }

        if (weightSum < 0.01) {
          resolve(DEFAULT_PALETTE);
          return;
        }

        const avgR = Math.round(rSum / weightSum);
        const avgG = Math.round(gSum / weightSum);
        const avgB = Math.round(bSum / weightSum);

        // Darken cleanly into studio-grade obsidian tint layers while preserving hue identity
        const topR = Math.max(24, Math.min(138, Math.round(avgR * 0.56)));
        const topG = Math.max(16, Math.min(110, Math.round(avgG * 0.52)));
        const topB = Math.max(22, Math.min(138, Math.round(avgB * 0.56)));

        const midR = Math.max(16, Math.round(topR * 0.55));
        const midG = Math.max(13, Math.round(topG * 0.55));
        const midB = Math.max(18, Math.round(topB * 0.55));

        const brightR = Math.min(255, Math.max(140, Math.round(avgR * 1.18)));
        const brightG = Math.min(255, Math.max(95, Math.round(avgG * 1.05)));
        const brightB = Math.min(255, Math.max(110, Math.round(avgB * 1.15)));

        const accentHex = `#${[brightR, brightG, brightB]
          .map((v) => v.toString(16).padStart(2, '0'))
          .join('')}`;

        resolve({
          heroBackground: `linear-gradient(135deg, rgba(${topR}, ${topG}, ${topB}, 0.94) 0%, rgba(${midR}, ${midG}, ${midB}, 0.96) 54%, rgba(16, 15, 20, 0.99) 100%)`,
          accentHex,
          borderColor: `rgba(${brightR}, ${brightG}, ${brightB}, 0.24)`,
          barActive: 'rgba(255, 255, 255, 0.96)',
        });
      } catch {
        resolve(DEFAULT_PALETTE);
      }
    };

    img.onerror = () => resolve(DEFAULT_PALETTE);
    img.src = imageSrc;
  });
}

/**
 * Hydrates AudioBuffers for all clips present in IndexedDB or remote Storage URLs.
 */
export async function hydrateProjectBuffers(
  project: StudioProject,
  existingMap?: Map<string, AudioBuffer>
): Promise<Map<string, AudioBuffer>> {
  const map = existingMap ? new Map(existingMap) : new Map<string, AudioBuffer>();
  const ctx = new AudioContext();
  try {
    for (const tr of project.tracks) {
      for (const clip of tr.clips) {
        if (map.has(clip.localKey)) continue;
        try {
          let blob = await getAudioBlob(clip.localKey);
          if (!blob && clip.audioUrl) {
            const res = await fetch(clip.audioUrl);
            if (res.ok) blob = await res.blob();
          }
          if (blob) {
            const arr = await blob.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr.slice(0));
            map.set(clip.localKey, decoded);
          }
        } catch {
          // skip unreadable clip
        }
      }
    }
  } finally {
    await ctx.close().catch(() => {});
  }
  return map;
}

/**
 * Computes mix duration and aggregate 84-bar waveform directly from project clips.
 */
export function computeProjectMixSummary(
  project: StudioProject,
  buffers?: Map<string, AudioBuffer>,
  barCount = 84
): { durationSec: number; peaks: number[]; hasPlayableAudio: boolean } {
  const hasAnySolo = project.tracks.some((t) => t.solo);
  const activeTracks = project.tracks.filter((t) => !t.muted && (!hasAnySolo || t.solo));

  let maxEnd = 0;
  let playableCount = 0;
  for (const tr of activeTracks) {
    for (const clip of tr.clips) {
      if (clip.muted) continue;
      maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
      if (!buffers || buffers.has(clip.localKey) || clip.audioUrl) {
        playableCount++;
      }
    }
  }

  const durationSec = maxEnd > 0.05 ? maxEnd : Math.max(0, project.durationSec || 0);
  if (durationSec <= 0.05) {
    // Clean minimal deterministic baseline bars for empty sessions
    const fallback = Array.from({ length: barCount }, (_, i) => {
      const wave = Math.sin(i * 0.28) * 0.12 + Math.cos(i * 0.13) * 0.08 + 0.24;
      return Number(Math.max(0.1, Math.min(0.42, wave)).toFixed(3));
    });
    return { durationSec: 0, peaks: fallback, hasPlayableAudio: false };
  }

  const bins = new Float32Array(barCount);
  for (const tr of activeTracks) {
    const trWeight = Math.max(0.15, Math.min(1.4, tr.volume));
    for (const clip of tr.clips) {
      if (clip.muted || clip.duration <= 0.01) continue;
      let clipPeaks = clip.peaks;
      const buf = buffers?.get(clip.localKey);
      if ((!clipPeaks || clipPeaks.length === 0) && buf) {
        clipPeaks = extractPeaksFromBuffer(buf, 96);
      }
      if (!clipPeaks || clipPeaks.length === 0) continue;

      const startBar = Math.max(0, Math.floor((clip.startTime / durationSec) * barCount));
      const endBar = Math.min(
        barCount - 1,
        Math.ceil(((clip.startTime + clip.duration) / durationSec) * barCount)
      );

      for (let b = startBar; b <= endBar; b++) {
        const barTime = (b / barCount) * durationSec;
        const localProgress = Math.max(
          0,
          Math.min(0.999, (barTime - clip.startTime) / Math.max(0.01, clip.duration))
        );
        const idx = Math.min(clipPeaks.length - 1, Math.floor(localProgress * clipPeaks.length));
        const val = (clipPeaks[idx] || 0.12) * clip.volume * trWeight * project.masterVolume;
        bins[b] = Math.max(bins[b], val);
      }
    }
  }

  let peakMax = 0.05;
  for (let i = 0; i < barCount; i++) {
    if (bins[i] > peakMax) peakMax = bins[i];
  }
  const peaks = Array.from(bins, (v) =>
    Number(Math.max(0.08, Math.min(1, v / peakMax)).toFixed(3))
  );
  return { durationSec, peaks, hasPlayableAudio: playableCount > 0 };
}

/**
 * Offline multitrack stereo mixdown for Publishing or WAV/MP3 Export from Track Detail view.
 */
export async function renderProjectMixBuffer(
  project: StudioProject,
  buffers: Map<string, AudioBuffer>,
  sampleRate: 44100 | 48000 = 44100
): Promise<AudioBuffer> {
  const hasAnySolo = project.tracks.some((t) => t.solo);
  const activeTracks = project.tracks.filter((t) => !t.muted && (!hasAnySolo || t.solo));

  let maxEnd = 0;
  for (const tr of activeTracks) {
    for (const clip of tr.clips) {
      if (!clip.muted && buffers.has(clip.localKey)) {
        maxEnd = Math.max(maxEnd, clip.startTime + clip.duration);
      }
    }
  }
  if (maxEnd <= 0.05) {
    throw new Error('No audio clips found in this project yet. Open Studio to record or import audio.');
  }

  const totalSec = maxEnd + 1.25;
  const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);
  await ensureAutoTuneWorklet(offline);
  const cleanup: AudioScheduledSourceNode[] = [];

  const masterInput = offline.createGain();
  masterInput.gain.value = project.masterVolume;
  const masterOut = buildEffectChain(
    offline,
    masterInput,
    project.masterEffects,
    cleanup,
    undefined,
    project.bpm
  );
  masterOut.connect(offline.destination);

  for (const track of activeTracks) {
    const preFxBus = offline.createGain();
    preFxBus.channelCount = 2;
    preFxBus.channelCountMode = 'explicit';

    const trGain = offline.createGain();
    trGain.gain.value = track.volume;
    const panner = offline.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, track.pan));

    const fxOut = buildEffectChain(
      offline,
      preFxBus,
      track.effects,
      cleanup,
      undefined,
      project.bpm
    );
    fxOut.connect(trGain);
    trGain.connect(panner);
    panner.connect(masterInput);

    for (const clip of track.clips) {
      if (clip.muted) continue;
      const buf = buffers.get(clip.localKey);
      if (!buf) continue;
      const src = offline.createBufferSource();
      src.buffer = buf;
      src.loop = Boolean(clip.looped);

      const clipGain = offline.createGain();
      const start = Math.max(0, clip.startTime);
      const dur = clip.looped
        ? Math.max(0.01, clip.duration)
        : Math.max(0.01, Math.min(clip.duration, buf.duration - clip.offset));

      clipGain.gain.setValueAtTime(clip.volume, start);
      if (clip.fadeIn > 0) {
        clipGain.gain.setValueAtTime(0.0001, start);
        clipGain.gain.linearRampToValueAtTime(clip.volume, start + Math.min(clip.fadeIn, dur));
      }
      if (clip.fadeOut > 0) {
        clipGain.gain.setValueAtTime(clip.volume, Math.max(start, start + dur - clip.fadeOut));
        clipGain.gain.linearRampToValueAtTime(0.0001, start + dur);
      }

      src.connect(clipGain);
      clipGain.connect(preFxBus);
      src.start(start, clip.looped ? clip.offset % buf.duration : Math.max(0, clip.offset), dur);
      cleanup.push(src);
    }
  }

  const rendered = await offline.startRendering();
  cleanup.forEach((n) => {
    try {
      n.stop();
    } catch {
      // ignore
    }
  });
  return rendered;
}
