import { SoundSample } from '../types/kaize';
import { audioBufferToWavBlob, extractPeaksFromBuffer } from './audioCache';

// Authentic, procedurally synthesized Web Audio studio sounds (royalty-free, zero broken URLs)
export const STUDIO_SOUND_PACK: SoundSample[] = [
  { id: 'snd_808_mafia', name: '808 Mafia 808', category: '808', packName: 'KAIZE Core Kit', bpm: 140, keySignature: 'C min', durationSec: 1.5, synthType: '808_sub' },
  { id: 'snd_trap_kick', name: 'Trap Kick', category: 'kick', packName: 'KAIZE Core Kit', bpm: 140, keySignature: 'C', durationSec: 0.45, synthType: 'kick_punch' },
  { id: 'snd_snare_classic', name: 'Snare Classic', category: 'snare', packName: 'KAIZE Core Kit', bpm: 140, keySignature: '—', durationSec: 0.34, synthType: 'snare_crisp' },
  { id: 'snd_hihat_loop', name: 'HiHat Loop', category: 'hihat', packName: 'KAIZE Core Loops', bpm: 140, keySignature: '—', durationSec: 3.43, synthType: 'hihat_loop' },
  { id: 'snd_perc_loop', name: 'Perc Loop', category: 'percussion', packName: 'Session Percussion', bpm: 140, keySignature: '—', durationSec: 3.43, synthType: 'perc_loop' },
  { id: 'snd_melody_loop', name: 'Melody Loop', category: 'melody', packName: 'Obsidian Keys', bpm: 140, keySignature: 'C min', durationSec: 3.43, synthType: 'mel_pad' },
  { id: 'snd_vocal_chop', name: 'Vocal Chop', category: 'sample', packName: 'Vocal Texture Pack', bpm: 140, keySignature: 'C min', durationSec: 1.9, synthType: 'vocal_chop' },
  { id: 'snd_fx_impact', name: 'FX Impact', category: 'fx', packName: 'Transitions FX', bpm: 140, keySignature: 'C', durationSec: 1.8, synthType: 'fx_impact' },
  { id: 'snd_808_dist', name: 'Gritty Spinz 808', category: '808', packName: 'KAIZE Core Kit', bpm: 140, keySignature: 'F min', durationSec: 1.1, synthType: '808_dist' },
  { id: 'snd_kick_tight', name: 'Studio Tight Kick', category: 'kick', packName: 'KAIZE Core Kit', bpm: 128, keySignature: 'C', durationSec: 0.35, synthType: 'kick_tight' },
  { id: 'snd_snare_rim', name: 'Wood Rim Clap', category: 'snare', packName: 'KAIZE Core Kit', bpm: 95, keySignature: '—', durationSec: 0.28, synthType: 'snare_rim' },
  { id: 'snd_hat_closed', name: 'Tight Closed Hat', category: 'hihat', packName: 'KAIZE Core Kit', bpm: 140, keySignature: '—', durationSec: 0.14, synthType: 'hat_closed' },
  { id: 'snd_hat_open', name: 'Sizzle Open Hat', category: 'hihat', packName: 'KAIZE Core Kit', bpm: 140, keySignature: '—', durationSec: 0.48, synthType: 'hat_open' },
  { id: 'snd_perc_tom', name: 'Warm Floor Tom', category: 'percussion', packName: 'Session Percussion', bpm: 100, keySignature: 'G', durationSec: 0.55, synthType: 'perc_tom' },
  { id: 'snd_mel_pluck', name: 'Glass Synth Pluck', category: 'melody', packName: 'Obsidian Keys', bpm: 124, keySignature: 'D min', durationSec: 1.6, synthType: 'mel_pluck' },
  { id: 'snd_loop_trap', name: '140 BPM Drum Loop', category: 'drum_kit', packName: 'KAIZE Core Loops', bpm: 140, keySignature: '—', durationSec: 3.43, synthType: 'loop_trap' },
  { id: 'snd_loop_boombap', name: '92 BPM Pocket Loop', category: 'loop', packName: 'KAIZE Core Loops', bpm: 92, keySignature: '—', durationSec: 2.61, synthType: 'loop_boombap' },
  { id: 'snd_fx_riser', name: 'Filtered Noise Riser', category: 'fx', packName: 'Transitions FX', bpm: 120, keySignature: '—', durationSec: 2.0, synthType: 'fx_riser' },
];

export async function renderSynthSample(synthType: string): Promise<{
  buffer: AudioBuffer;
  blob: Blob;
  peaks: number[];
  durationSec: number;
}> {
  const sampleRate = 44100;
  let duration = 1.0;

  switch (synthType) {
    case '808_sub':
      duration = 1.5;
      break;
    case '808_dist':
      duration = 1.1;
      break;
    case 'kick_punch':
    case 'kick_tight':
      duration = 0.45;
      break;
    case 'snare_crisp':
    case 'snare_rim':
      duration = 0.35;
      break;
    case 'hat_closed':
      duration = 0.16;
      break;
    case 'hat_open':
      duration = 0.5;
      break;
    case 'perc_shaker':
      duration = 0.25;
      break;
    case 'perc_tom':
      duration = 0.6;
      break;
    case 'mel_pad':
      duration = (60 / 140) * 8;
      break;
    case 'mel_pluck':
      duration = 1.6;
      break;
    case 'vocal_chop':
      duration = 1.9;
      break;
    case 'hihat_loop':
    case 'perc_loop':
    case 'loop_trap':
      duration = (60 / 140) * 8;
      break;
    case 'loop_boombap':
      duration = (60 / 92) * 4;
      break;
    case 'kit_starter':
      duration = (60 / 132) * 4;
      break;
    case 'fx_riser':
      duration = 2.0;
      break;
    case 'fx_impact':
      duration = 1.8;
      break;
  }

  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);

  const scheduleKick = (at: number, f0 = 155, f1 = 42, len = 0.32, gainAmt = 0.95) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(f0, at);
    osc.frequency.exponentialRampToValueAtTime(f1, at + 0.08);
    g.gain.setValueAtTime(gainAmt, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + len);
  };

  const scheduleNoise = (at: number, len: number, filterType: BiquadFilterType, freq: number, q: number, gainAmt: number) => {
    const buf = ctx.createBuffer(1, Math.floor(sampleRate * len), sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainAmt, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(at);
  };

  switch (synthType) {
    case '808_sub': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, 0);
      osc.frequency.exponentialRampToValueAtTime(49, 0.06);
      osc.frequency.exponentialRampToValueAtTime(45, duration);
      g.gain.setValueAtTime(0.95, 0);
      g.gain.exponentialRampToValueAtTime(0.001, duration);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(0);
      osc.stop(duration);
      break;
    }
    case '808_dist': {
      const osc = ctx.createOscillator();
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i * 2) / 1024 - 1;
        curve[i] = Math.tanh(x * 3.5);
      }
      shaper.curve = curve;
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135, 0);
      osc.frequency.exponentialRampToValueAtTime(44, 0.055);
      g.gain.setValueAtTime(0.9, 0);
      g.gain.exponentialRampToValueAtTime(0.001, duration);
      osc.connect(shaper);
      shaper.connect(g);
      g.connect(ctx.destination);
      osc.start(0);
      osc.stop(duration);
      break;
    }
    case 'kick_punch':
      scheduleKick(0, 165, 44, 0.36, 0.98);
      scheduleNoise(0, 0.03, 'highpass', 1800, 1, 0.25);
      break;
    case 'kick_tight':
      scheduleKick(0, 190, 52, 0.24, 0.95);
      break;
    case 'snare_crisp':
      scheduleNoise(0, 0.24, 'bandpass', 2200, 0.8, 0.72);
      scheduleKick(0, 220, 140, 0.14, 0.55);
      break;
    case 'snare_rim':
      scheduleNoise(0, 0.16, 'bandpass', 1700, 1.8, 0.6);
      scheduleNoise(0.012, 0.15, 'highpass', 2500, 1, 0.45);
      break;
    case 'hat_closed':
      scheduleNoise(0, 0.09, 'highpass', 7200, 1.4, 0.55);
      break;
    case 'hat_open':
      scheduleNoise(0, 0.44, 'highpass', 6500, 1.1, 0.45);
      break;
    case 'hihat_loop': {
      const beat = 60 / 140;
      for (let i = 0; i < 16; i++) {
        scheduleNoise(i * beat * 0.5, 0.06, 'highpass', 7600, 1.4, i % 2 === 0 ? 0.35 : 0.2);
      }
      // Subtle trap triplet roll at end
      for (let j = 0; j < 6; j++) {
        scheduleNoise(6.5 * beat + j * (beat / 4), 0.04, 'highpass', 8200, 1.6, 0.26);
      }
      break;
    }
    case 'perc_loop': {
      const beat = 60 / 140;
      [0.5, 1.75, 3, 4.5, 5.75, 7].forEach((b) => scheduleNoise(b * beat, 0.12, 'bandpass', 2800, 2.2, 0.45));
      [2.5, 6.25].forEach((b) => scheduleKick(b * beat, 180, 95, 0.15, 0.5));
      break;
    }
    case 'perc_shaker':
      scheduleNoise(0, 0.18, 'bandpass', 5800, 2.2, 0.42);
      break;
    case 'perc_tom':
      scheduleKick(0, 130, 72, 0.5, 0.8);
      break;
    case 'vocal_chop': {
      const formantNotes = [261.63, 311.13, 392, 349.23];
      formantNotes.forEach((freq, idx) => {
        const at = idx * 0.42;
        const osc = ctx.createOscillator();
        const bp1 = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, at);
        bp1.type = 'bandpass';
        bp1.frequency.setValueAtTime(750 + idx * 140, at);
        bp1.Q.value = 3.2;
        g.gain.setValueAtTime(0.001, at);
        g.gain.linearRampToValueAtTime(0.32, at + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.36);
        osc.connect(bp1);
        bp1.connect(g);
        g.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.38);
      });
      break;
    }
    case 'mel_pad': {
      const notes = [261.63, 311.13, 392.0, 466.16];
      notes.forEach((freq) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1100, 0);
        lp.frequency.exponentialRampToValueAtTime(420, duration);
        g.gain.setValueAtTime(0.001, 0);
        g.gain.linearRampToValueAtTime(0.14, 0.22);
        g.gain.exponentialRampToValueAtTime(0.001, duration);
        osc.connect(lp);
        lp.connect(g);
        g.connect(ctx.destination);
        osc.start(0);
        osc.stop(duration);
      });
      break;
    }
    case 'mel_pluck': {
      const freqs = [293.66, 349.23, 440, 523.25];
      freqs.forEach((freq, idx) => {
        const at = idx * 0.28;
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2400, at);
        lp.frequency.exponentialRampToValueAtTime(420, at + 0.4);
        g.gain.setValueAtTime(0.32, at);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.45);
        osc.connect(lp);
        lp.connect(g);
        g.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + 0.5);
      });
      break;
    }
    case 'loop_trap': {
      const beat = 60 / 140;
      [0, 1.5, 3, 4, 6.5].forEach((b) => scheduleKick(b * beat, 165, 44, 0.3, 0.9));
      [2, 6].forEach((b) => {
        scheduleNoise(b * beat, 0.22, 'bandpass', 2100, 0.9, 0.68);
        scheduleKick(b * beat, 210, 130, 0.12, 0.4);
      });
      for (let i = 0; i < 16; i++) {
        scheduleNoise(i * beat * 0.5, 0.06, 'highpass', 7400, 1.2, i % 2 === 0 ? 0.28 : 0.18);
      }
      break;
    }
    case 'loop_boombap': {
      const beat = 60 / 92;
      [0, 1.75, 2.5].forEach((b) => scheduleKick(b * beat, 145, 46, 0.28, 0.9));
      [1, 3].forEach((b) => scheduleNoise(b * beat, 0.22, 'bandpass', 1800, 0.9, 0.65));
      for (let i = 0; i < 8; i++) {
        scheduleNoise(i * beat * 0.5, 0.09, 'highpass', 6200, 1.0, 0.24);
      }
      break;
    }
    case 'kit_starter': {
      const beat = 60 / 132;
      scheduleKick(0, 160, 44, 0.32, 0.92);
      scheduleNoise(beat, 0.2, 'bandpass', 2100, 0.9, 0.65);
      scheduleKick(beat * 2, 160, 44, 0.32, 0.92);
      scheduleNoise(beat * 3, 0.2, 'bandpass', 2100, 0.9, 0.65);
      for (let i = 0; i < 8; i++) {
        scheduleNoise(i * beat * 0.5, 0.07, 'highpass', 7000, 1.2, 0.24);
      }
      break;
    }
    case 'fx_riser': {
      const buf = ctx.createBuffer(2, Math.floor(sampleRate * duration), sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.5;
      bp.frequency.setValueAtTime(220, 0);
      bp.frequency.exponentialRampToValueAtTime(6500, duration);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, 0);
      g.gain.linearRampToValueAtTime(0.45, duration * 0.92);
      g.gain.exponentialRampToValueAtTime(0.001, duration);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(0);
      break;
    }
    case 'fx_impact': {
      scheduleKick(0, 120, 28, duration, 0.98);
      scheduleNoise(0, 0.85, 'lowpass', 900, 0.8, 0.35);
      break;
    }
  }

  const buffer = await ctx.startRendering();
  const blob = audioBufferToWavBlob(buffer, 16);
  const peaks = extractPeaksFromBuffer(buffer, 64);
  return { buffer, blob, peaks, durationSec: buffer.duration };
}
