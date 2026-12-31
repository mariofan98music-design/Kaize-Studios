import { AudioEffect } from '../types/kaize';
import { createEffect } from './audioEffects';

export type MasteringCategory = 'universal' | 'hiphop' | 'melodic';

export interface MasteringPreset {
  id: string;
  name: string;
  category: MasteringCategory;
  tagline: string;
  targetLufs: string;
  stereoWidth: number;
  accent: string;
  /** Low / Low-Mid / Mid / High-Mid / High dB points for visual EQ curve */
  eqCurve: [number, number, number, number, number];
  effects: AudioEffect[];
}

export const MASTERING_CATEGORIES: { id: MasteringCategory; label: string }[] = [
  { id: 'universal', label: 'Universal' },
  { id: 'hiphop', label: 'Hip-Hop / Trap' },
  { id: 'melodic', label: 'Melodic / R&B' },
];

export const MASTERING_PRESETS: MasteringPreset[] = [
  // Universal / Clarity
  {
    id: 'master_vocal_beat_glue',
    name: 'Vocal + Beat Glue Master',
    category: 'universal',
    tagline: 'Bus glue compressor, sub mono-maker (<160Hz) & -0.3dB brickwall limiter',
    targetLufs: '-12.5 LUFS',
    stereoWidth: 1.15,
    accent: '#FF6A00',
    eqCurve: [1.6, -0.4, 0.8, 1.4, 2.0],
    effects: [
      createEffect('eq', { lowCut: 26, lowFreq: 100, lowGain: 1.6, mudFreq: 290, mudGain: -0.8, midFreq: 2800, midGain: 0.8, midQ: 0.9, highFreq: 12000, highGain: 2.0 }),
      createEffect('compressor', { threshold: -16, ratio: 2.4, attack: 0.022, release: 0.11, makeup: 1.6 }),
      createEffect('saturation', { warmth: 0.22, mix: 0.08, output: 1.01 }),
      createEffect('stereo_widener', { width: 1.15 }),
      createEffect('limiter', { ceiling: -0.3, drive: 2.0, release: 0.075 }),
    ],
  },
  {
    id: 'master_universal_punch',
    name: 'Universal Punch',
    category: 'universal',
    tagline: 'Balanced low punch, cohesive mids & glossy open top air',
    targetLufs: '-13.5 LUFS',
    stereoWidth: 1.18,
    accent: '#FF6A00',
    eqCurve: [2.2, 0.3, 0.6, 1.5, 2.4],
    effects: [
      createEffect('multiband_comp', { lowThresh: -18, midThresh: -16, highThresh: -18, ratio: 2.6 }),
      createEffect('eq', { lowGain: 2.2, midFreq: 1800, midGain: 0.6, midQ: 1.0, highGain: 2.4, lowCut: 28 }),
      createEffect('saturation', { warmth: 0.18, output: 1.02 }),
      createEffect('stereo_widener', { width: 1.18 }),
      createEffect('limiter', { ceiling: -0.6, drive: 2.0, release: 0.085 }),
    ],
  },
  {
    id: 'master_streaming_loud',
    name: 'Streaming Loud (-14 LUFS)',
    category: 'universal',
    tagline: 'Tight dynamic control tuned for Spotify & Apple Music',
    targetLufs: '-14.0 LUFS',
    stereoWidth: 1.12,
    accent: '#38BDF8',
    eqCurve: [1.4, 0, 0.4, 1.0, 1.6],
    effects: [
      createEffect('multiband_comp', { lowThresh: -17, midThresh: -16, highThresh: -18, ratio: 2.8 }),
      createEffect('eq', { lowGain: 1.4, midFreq: 2100, midGain: 0.4, midQ: 0.95, highGain: 1.6, lowCut: 30 }),
      createEffect('compressor', { threshold: -16, ratio: 2.2, attack: 0.018, release: 0.16, makeup: 1.2 }),
      createEffect('stereo_widener', { width: 1.12 }),
      createEffect('limiter', { ceiling: -1.0, drive: 1.6, release: 0.08 }),
    ],
  },
  {
    id: 'master_clean_transparent',
    name: 'Clean & Transparent',
    category: 'universal',
    tagline: 'Featherlight polish preserving natural mix transients',
    targetLufs: '-15.5 LUFS',
    stereoWidth: 1.06,
    accent: '#2DD4BF',
    eqCurve: [0.6, -0.2, 0, 0.5, 1.0],
    effects: [
      createEffect('eq', { lowGain: 0.6, midFreq: 1400, midGain: 0, midQ: 1.0, highGain: 1.0, lowCut: 24 }),
      createEffect('compressor', { threshold: -15, ratio: 1.8, attack: 0.028, release: 0.19, makeup: 0.8 }),
      createEffect('stereo_widener', { width: 1.06 }),
      createEffect('limiter', { ceiling: -1.0, drive: 0.8, release: 0.1 }),
    ],
  },
  {
    id: 'master_warm_tape_glue',
    name: 'Warm Tape Glue',
    category: 'universal',
    tagline: 'Silky even-harmonic tape warmth & cohesive bus glue',
    targetLufs: '-13.8 LUFS',
    stereoWidth: 1.14,
    accent: '#F59E0B',
    eqCurve: [2.0, 1.0, 0.4, -0.3, 0.6],
    effects: [
      createEffect('compressor', { threshold: -18, ratio: 2.6, attack: 0.022, release: 0.22, makeup: 1.6 }),
      createEffect('saturation', { warmth: 0.34, output: 1.01 }),
      createEffect('eq', { lowGain: 2.0, midFreq: 420, midGain: 0.8, midQ: 0.85, highGain: 0.6, lowCut: 28 }),
      createEffect('stereo_widener', { width: 1.14 }),
      createEffect('limiter', { ceiling: -0.8, drive: 1.5, release: 0.11 }),
    ],
  },

  // Hip-Hop / Trap / Rap
  {
    id: 'master_trap_808_knock',
    name: 'Trap 808 Knock',
    category: 'hiphop',
    tagline: 'Tight mono sub knock, crisp hi-hat air & commercial punch',
    targetLufs: '-11.5 LUFS',
    stereoWidth: 1.2,
    accent: '#FF6A00',
    eqCurve: [3.6, 0.2, -0.5, 1.8, 3.0],
    effects: [
      createEffect('multiband_comp', { lowThresh: -19, midThresh: -17, highThresh: -19, ratio: 3.2 }),
      createEffect('eq', { lowGain: 3.6, midFreq: 680, midGain: -0.7, midQ: 1.1, highGain: 3.0, lowCut: 26 }),
      createEffect('saturation', { warmth: 0.26, output: 1.03 }),
      createEffect('stereo_widener', { width: 1.2 }),
      createEffect('limiter', { ceiling: -0.5, drive: 2.8, release: 0.06 }),
    ],
  },
  {
    id: 'master_modern_rap_crisp',
    name: 'Modern Rap Crisp',
    category: 'hiphop',
    tagline: 'Forward lead vocal shine, locked subs & radio polish',
    targetLufs: '-12.2 LUFS',
    stereoWidth: 1.18,
    accent: '#FB923C',
    eqCurve: [2.4, -0.4, 1.4, 2.4, 2.8],
    effects: [
      createEffect('multiband_comp', { lowThresh: -18, midThresh: -16, highThresh: -18, ratio: 2.9 }),
      createEffect('eq', { lowGain: 2.4, midFreq: 3000, midGain: 1.8, midQ: 1.1, highGain: 2.8, lowCut: 30 }),
      createEffect('deesser', { frequency: 7300, amount: 0.3 }),
      createEffect('saturation', { warmth: 0.2, output: 1.03 }),
      createEffect('stereo_widener', { width: 1.18 }),
      createEffect('limiter', { ceiling: -0.5, drive: 2.4, release: 0.07 }),
    ],
  },
  {
    id: 'master_dark_drill_weight',
    name: 'Dark Drill Weight',
    category: 'hiphop',
    tagline: 'Deep chesty sub weight with wide menacing stereo tops',
    targetLufs: '-11.2 LUFS',
    stereoWidth: 1.26,
    accent: '#EF4444',
    eqCurve: [4.0, 1.2, -1.0, 1.2, 1.8],
    effects: [
      createEffect('multiband_comp', { lowThresh: -20, midThresh: -18, highThresh: -19, ratio: 3.5 }),
      createEffect('eq', { lowGain: 4.0, midFreq: 900, midGain: -1.1, midQ: 0.95, highGain: 1.8, lowCut: 24 }),
      createEffect('saturation', { warmth: 0.34, output: 1.04 }),
      createEffect('stereo_widener', { width: 1.26 }),
      createEffect('limiter', { ceiling: -0.5, drive: 3.0, release: 0.055 }),
    ],
  },
  {
    id: 'master_lofi_dusty_vinyl',
    name: 'Lo-Fi Dusty Vinyl',
    category: 'hiphop',
    tagline: 'Warm cassette tape saturation & silky rolled-off highs',
    targetLufs: '-14.8 LUFS',
    stereoWidth: 1.04,
    accent: '#A78BFA',
    eqCurve: [2.4, 1.6, 0.6, -2.2, -4.4],
    effects: [
      createEffect('saturation', { warmth: 0.48, output: 1.0 }),
      createEffect('eq', { lowGain: 2.4, midFreq: 520, midGain: 1.4, midQ: 0.8, highGain: -4.4, lowCut: 48, highCut: 8600 }),
      createEffect('compressor', { threshold: -19, ratio: 3.2, attack: 0.02, release: 0.26, makeup: 2.0 }),
      createEffect('stereo_widener', { width: 1.04 }),
      createEffect('limiter', { ceiling: -1.0, drive: 1.2, release: 0.14 }),
    ],
  },

  // Melodic / R&B / Pop
  {
    id: 'master_silky_rnb_air',
    name: 'Silky R&B Air',
    category: 'melodic',
    tagline: 'Velvet low-mids, airy 10.5k shimmer & lush vocal bloom',
    targetLufs: '-13.2 LUFS',
    stereoWidth: 1.24,
    accent: '#C084FC',
    eqCurve: [2.0, 0.6, -0.3, 1.4, 3.4],
    effects: [
      createEffect('multiband_comp', { lowThresh: -17, midThresh: -17, highThresh: -20, ratio: 2.4 }),
      createEffect('eq', { lowGain: 2.0, midFreq: 480, midGain: 0.5, midQ: 0.95, highGain: 3.4, lowCut: 28 }),
      createEffect('deesser', { frequency: 7500, amount: 0.28 }),
      createEffect('saturation', { warmth: 0.18, output: 1.02 }),
      createEffect('stereo_widener', { width: 1.24 }),
      createEffect('limiter', { ceiling: -0.7, drive: 1.8, release: 0.095 }),
    ],
  },
  {
    id: 'master_radio_pop_shine',
    name: 'Radio Pop Shine',
    category: 'melodic',
    tagline: 'Glossy chart-ready lift, punchy mids & wide chorus feel',
    targetLufs: '-12.0 LUFS',
    stereoWidth: 1.28,
    accent: '#38BDF8',
    eqCurve: [2.2, -0.6, 1.0, 2.2, 3.6],
    effects: [
      createEffect('multiband_comp', { lowThresh: -18, midThresh: -16, highThresh: -19, ratio: 3.0 }),
      createEffect('eq', { lowGain: 2.2, midFreq: 2800, midGain: 1.5, midQ: 1.0, highGain: 3.6, lowCut: 32 }),
      createEffect('saturation', { warmth: 0.18, output: 1.03 }),
      createEffect('stereo_widener', { width: 1.28 }),
      createEffect('limiter', { ceiling: -0.5, drive: 2.5, release: 0.07 }),
    ],
  },
  {
    id: 'master_wide_stereo_lush',
    name: 'Wide Stereo Lush',
    category: 'melodic',
    tagline: 'Bass-safe panoramic width with silky transparent glue',
    targetLufs: '-13.6 LUFS',
    stereoWidth: 1.44,
    accent: '#60A5FA',
    eqCurve: [1.6, 0.2, 0.0, 1.2, 2.8],
    effects: [
      createEffect('compressor', { threshold: -17, ratio: 2.2, attack: 0.024, release: 0.2, makeup: 1.5 }),
      createEffect('eq', { lowGain: 1.6, midFreq: 1600, midGain: 0, midQ: 0.9, highGain: 2.8, lowCut: 26 }),
      createEffect('saturation', { warmth: 0.15, output: 1.01 }),
      createEffect('stereo_widener', { width: 1.44 }),
      createEffect('limiter', { ceiling: -0.8, drive: 1.6, release: 0.1 }),
    ],
  },
];
