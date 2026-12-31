import { AudioEffect, AudioPreset } from '../types/kaize';
import { createEffect, EFFECT_CATALOG } from './audioEffects';

export const RAP_FX_PRESETS: AudioPreset[] = [
  {
    id: 'builtin_lil_baby_gunna_drip',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Lil Baby / Gunna (Melodic Drip)',
    category: 'rap',
    description:
      'HPF 90Hz, -3dB @ 310Hz mud cut, 3.5:1 comp (+3.5dB), +3.5dB air @ 12kHz, 15ms AutoPitch, 1/4 dot delay (9%) & plate (12%).',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 0, speed: 0.84, retuneMs: 15, humanize: 18, mix: 0.88 }),
      createEffect('eq', { lowCut: 90, lowFreq: 140, lowGain: 0, mudFreq: 310, mudGain: -3.0, midFreq: 3400, midGain: 1.5, midQ: 1.0, highFreq: 12000, highGain: 3.5 }),
      createEffect('compressor', { threshold: -19, ratio: 3.5, attack: 0.011, release: 0.065, makeup: 3.5 }),
      createEffect('deesser', { frequency: 6800, amount: 0.46 }),
      createEffect('saturation', { warmth: 0.2, mix: 0.07, output: 1.0 }),
      createEffect('delay', { division: 2, time: 0.32, feedback: 0.24, mix: 0.09, tone: 3200 }),
      createEffect('reverb', { decay: 1.6, preDelayMs: 32, mix: 0.12, tone: 4400 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_travis_astroworld_space',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Travis Scott (Astroworld Space)',
    category: 'rap',
    description:
      'HPF 95Hz, warmth +1.5dB @ 180Hz, mud cut -3.5dB @ 320Hz, 5ms AutoPitch + formant warmth, 16% doubler, 1/4 delay (13%) & dark hall (14%).',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: -12, speed: 0.94, retuneMs: 5, humanize: 10, mix: 0.94 }),
      createEffect('eq', { lowCut: 95, lowFreq: 180, lowGain: 1.5, mudFreq: 320, mudGain: -3.5, midFreq: 3100, midGain: 1.4, midQ: 1.0, highFreq: 11500, highGain: 2.2 }),
      createEffect('compressor', { threshold: -20, ratio: 4.0, attack: 0.009, release: 0.06, makeup: 3.5 }),
      createEffect('deesser', { frequency: 6500, amount: 0.48 }),
      createEffect('saturation', { warmth: 0.32, mix: 0.1, output: 1.0 }),
      createEffect('vocal_doubler', { spreadMs: 24, mix: 0.16 }),
      createEffect('delay', { division: 1, time: 0.42, feedback: 0.32, mix: 0.13, tone: 2800 }),
      createEffect('reverb', { decay: 2.7, preDelayMs: 36, mix: 0.14, tone: 3400 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_carti_ken_rage_grit',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Playboi Carti / Ken Carson (Rage Grit)',
    category: 'rap',
    description:
      '0ms hard AutoPitch, HPF 110Hz, -4dB box cut @ 280Hz, +2.5dB bite @ 3.5kHz, 6:1 comp (+4.5dB), 14% tube grit & 7% tight room.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 6, speed: 1.0, retuneMs: 0, humanize: 4, mix: 0.96 }),
      createEffect('eq', { lowCut: 110, lowFreq: 150, lowGain: -1.0, mudFreq: 280, mudGain: -4.0, midFreq: 3500, midGain: 2.5, midQ: 1.2, highFreq: 11000, highGain: 2.4 }),
      createEffect('compressor', { threshold: -21, ratio: 6.0, attack: 0.008, release: 0.055, makeup: 4.5 }),
      createEffect('deesser', { frequency: 6800, amount: 0.5 }),
      createEffect('saturation', { warmth: 0.48, mix: 0.14, output: 0.98 }),
      createEffect('reverb', { decay: 0.85, preDelayMs: 25, mix: 0.07, tone: 3900 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.075 }),
    ],
  },
  {
    id: 'builtin_drake_ovo_warmth',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Drake (OVO Clean Warmth)',
    category: 'rap',
    description:
      'HPF 80Hz, warmth +1.5dB @ 150Hz, -2.5dB mud cut @ 300Hz, 3:1 comp (+3dB), +2dB air @ 10kHz, 35ms AutoPitch & 9% short plate.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 0, speed: 0.64, retuneMs: 35, humanize: 38, mix: 0.72 }),
      createEffect('eq', { lowCut: 80, lowFreq: 150, lowGain: 1.5, mudFreq: 300, mudGain: -2.5, midFreq: 2900, midGain: 1.0, midQ: 0.95, highFreq: 10000, highGain: 2.0 }),
      createEffect('compressor', { threshold: -18, ratio: 3.0, attack: 0.012, release: 0.075, makeup: 3.0 }),
      createEffect('deesser', { frequency: 6700, amount: 0.42 }),
      createEffect('saturation', { warmth: 0.22, mix: 0.08, output: 1.0 }),
      createEffect('reverb', { decay: 1.25, preDelayMs: 28, mix: 0.09, tone: 4100 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.085 }),
    ],
  },
  {
    id: 'builtin_jcole_kendrick_lyricist',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'J. Cole / Kendrick (Raw Lyricist)',
    category: 'rap',
    description:
      'Dry upfront lyric focus: HPF 95Hz, -3.5dB mud cut @ 290Hz, +2dB @ 2.8kHz clarity, 4:1 comp (+4dB), 8% tape warmth & 5% room.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 95, lowFreq: 140, lowGain: 0, mudFreq: 290, mudGain: -3.5, midFreq: 2800, midGain: 2.0, midQ: 1.05, highFreq: 11500, highGain: 1.5 }),
      createEffect('compressor', { threshold: -19, ratio: 4.0, attack: 0.01, release: 0.06, makeup: 4.0 }),
      createEffect('deesser', { frequency: 6600, amount: 0.44 }),
      createEffect('saturation', { warmth: 0.26, mix: 0.08, output: 1.0 }),
      createEffect('reverb', { decay: 0.75, preDelayMs: 25, mix: 0.05, tone: 3600 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_central_cee_drill_weight',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Central Cee / Pop Smoke (Drill Weight)',
    category: 'rap',
    description:
      'HPF 85Hz, low authority +2dB @ 140Hz, -4dB box cut @ 300Hz, 5:1 comp (+4.5dB), +2.5dB presence @ 5kHz & 8% slapback delay.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 85, lowFreq: 140, lowGain: 2.0, mudFreq: 300, mudGain: -4.0, midFreq: 5000, midGain: 2.5, midQ: 1.15, highFreq: 11000, highGain: 1.5 }),
      createEffect('compressor', { threshold: -20, ratio: 5.0, attack: 0.008, release: 0.06, makeup: 4.5 }),
      createEffect('deesser', { frequency: 6900, amount: 0.46 }),
      createEffect('saturation', { warmth: 0.3, mix: 0.09, output: 1.0 }),
      createEffect('delay', { division: 5, time: 0.115, feedback: 0.12, mix: 0.08, tone: 2600 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
];

export const SINGING_FX_PRESETS: AudioPreset[] = [
  {
    id: 'builtin_sza_bryson_trapsoul_silk',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'SZA / Bryson Tiller (Trapsoul Silk)',
    category: 'singing',
    description:
      'HPF 80Hz, warmth +1.5dB @ 160Hz, -3dB mud cut @ 330Hz, 3:1 silk comp, +3dB air @ 12kHz, 25ms AutoPitch, 12% chorus & 14% lush plate.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 0, speed: 0.74, retuneMs: 25, humanize: 34, mix: 0.76 }),
      createEffect('eq', { lowCut: 80, lowFreq: 160, lowGain: 1.5, mudFreq: 330, mudGain: -3.0, midFreq: 3000, midGain: 1.0, midQ: 0.9, highFreq: 12000, highGain: 3.0 }),
      createEffect('compressor', { threshold: -18, ratio: 3.0, attack: 0.014, release: 0.075, makeup: 3.0 }),
      createEffect('deesser', { frequency: 7200, amount: 0.42 }),
      createEffect('saturation', { warmth: 0.2, mix: 0.07, output: 1.0 }),
      createEffect('chorus', { rate: 0.65, depth: 0.002, mix: 0.12 }),
      createEffect('reverb', { decay: 2.1, preDelayMs: 36, mix: 0.14, tone: 4500 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.085 }),
    ],
  },
  {
    id: 'builtin_pop_radio_main_vocal',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Pop Radio Main Vocal',
    category: 'singing',
    description:
      'HPF 95Hz, -3.5dB mud cut @ 300Hz, +2dB @ 5kHz presence, +3.5dB air @ 12kHz, 4:1 tight comp, 1/8 ping-pong (9%) & 12% bright plate.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 0, speed: 0.8, retuneMs: 18, humanize: 24, mix: 0.82 }),
      createEffect('eq', { lowCut: 95, lowFreq: 140, lowGain: -0.5, mudFreq: 300, mudGain: -3.5, midFreq: 5000, midGain: 2.0, midQ: 1.1, highFreq: 12000, highGain: 3.5 }),
      createEffect('compressor', { threshold: -19, ratio: 4.0, attack: 0.009, release: 0.06, makeup: 3.5 }),
      createEffect('deesser', { frequency: 7100, amount: 0.48 }),
      createEffect('saturation', { warmth: 0.18, mix: 0.06, output: 1.0 }),
      createEffect('delay', { division: 3, time: 0.24, feedback: 0.24, mix: 0.09, tone: 3600 }),
      createEffect('reverb', { decay: 1.85, preDelayMs: 30, mix: 0.12, tone: 4700 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_frank_intimate_velvet',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Frank Ocean (Intimate Velvet)',
    category: 'singing',
    description:
      'Natural close-mic presence: HPF 75Hz, +1.8dB @ 155Hz body, gentle optical comp, 9% analog tape glue & 11% velvet room.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 75, lowFreq: 155, lowGain: 1.8, mudFreq: 310, mudGain: -2.0, midFreq: 2600, midGain: 1.0, midQ: 0.9, highFreq: 11000, highGain: 2.0 }),
      createEffect('compressor', { threshold: -16, ratio: 2.6, attack: 0.015, release: 0.08, makeup: 2.5 }),
      createEffect('deesser', { frequency: 7000, amount: 0.35 }),
      createEffect('saturation', { warmth: 0.24, mix: 0.09, output: 1.0 }),
      createEffect('reverb', { decay: 1.75, preDelayMs: 30, mix: 0.11, tone: 4000 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.09 }),
    ],
  },
  {
    id: 'builtin_weeknd_midnight_synth',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'The Weeknd (Midnight Synth Vocal)',
    category: 'singing',
    description:
      'HPF 90Hz, -3dB @ 300Hz, silky +3dB @ 11kHz, 3.8:1 comp, 22ms AutoPitch, 16% stereo shimmer, 1/4 delay (11%) & moody hall (14%).',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: 0, speed: 0.78, retuneMs: 22, humanize: 28, mix: 0.8 }),
      createEffect('eq', { lowCut: 90, lowFreq: 150, lowGain: 0.5, mudFreq: 300, mudGain: -3.0, midFreq: 3600, midGain: 1.4, midQ: 1.0, highFreq: 11000, highGain: 3.0 }),
      createEffect('compressor', { threshold: -19, ratio: 3.8, attack: 0.01, release: 0.065, makeup: 3.5 }),
      createEffect('deesser', { frequency: 7000, amount: 0.45 }),
      createEffect('chorus', { rate: 0.75, depth: 0.0022, mix: 0.16 }),
      createEffect('delay', { division: 1, time: 0.4, feedback: 0.28, mix: 0.11, tone: 3200 }),
      createEffect('reverb', { decay: 2.5, preDelayMs: 38, mix: 0.14, tone: 4200 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
];

export const ADLIB_FX_PRESETS: AudioPreset[] = [
  {
    id: 'builtin_wide_stereo_adlib',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Wide Stereo Ad-Lib',
    category: 'vocal',
    description:
      'Bandpass 220Hz–8kHz, heavy 5.5:1 comp, 35% chorus, 20% delay, 22% hall & -3dB trim so ad-libs sit wide behind the lead.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 220, lowFreq: 160, lowGain: -3.0, mudFreq: 320, mudGain: -2.5, midFreq: 2200, midGain: 1.8, midQ: 1.0, highFreq: 8500, highGain: -1.5, highCut: 8000 }),
      createEffect('compressor', { threshold: -22, ratio: 5.5, attack: 0.008, release: 0.055, makeup: 3.5 }),
      createEffect('deesser', { frequency: 6500, amount: 0.5 }),
      createEffect('saturation', { warmth: 0.25, mix: 0.08, output: 0.71 }), // -3dB trim
      createEffect('chorus', { rate: 0.95, depth: 0.0028, mix: 0.35 }),
      createEffect('delay', { division: 2, time: 0.36, feedback: 0.35, mix: 0.2, tone: 2900 }),
      createEffect('reverb', { decay: 2.8, preDelayMs: 38, mix: 0.22, tone: 3800 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_telephone_radio_fx',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Telephone / Radio FX',
    category: 'vocal',
    description:
      'Tight bandpass 420Hz–3.2kHz, +4dB midrange focus, 5:1 squash & warm analog overdrive tucked -2dB.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 420, lowFreq: 150, lowGain: -6.0, mudFreq: 300, mudGain: -2.0, midFreq: 1450, midGain: 4.0, midQ: 1.4, highFreq: 9000, highGain: -5.0, highCut: 3200 }),
      createEffect('compressor', { threshold: -21, ratio: 5.0, attack: 0.008, release: 0.055, makeup: 3.0 }),
      createEffect('distortion', { drive: 14, tone: 3200, mix: 0.22, output: 0.79 }),
      createEffect('reverb', { decay: 0.85, preDelayMs: 25, mix: 0.09, tone: 2800 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
  {
    id: 'builtin_astroworld_ghost_echo',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Astroworld Ghost Echo',
    category: 'rap',
    description:
      '0ms hard AutoPitch throws with 280Hz–5.8kHz pocket, 24% doubler, 1/4 dotted canyon delay (18%) & 20% dark hall.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('pitch_correction', { shiftCents: -10, speed: 1.0, retuneMs: 0, humanize: 5, mix: 0.96 }),
      createEffect('eq', { lowCut: 280, lowFreq: 160, lowGain: -3.5, mudFreq: 330, mudGain: -3.0, midFreq: 2100, midGain: 1.5, midQ: 1.0, highFreq: 8500, highGain: -2.0, highCut: 5800 }),
      createEffect('compressor', { threshold: -20, ratio: 4.8, attack: 0.008, release: 0.06, makeup: 2.5 }),
      createEffect('saturation', { warmth: 0.28, mix: 0.1, output: 0.75 }),
      createEffect('vocal_doubler', { spreadMs: 28, mix: 0.24 }),
      createEffect('delay', { division: 2, time: 0.36, feedback: 0.38, mix: 0.18, tone: 2600 }),
      createEffect('reverb', { decay: 3.1, preDelayMs: 40, mix: 0.2, tone: 3200 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.08 }),
    ],
  },
];

export const BEAT_FX_PRESETS: AudioPreset[] = [
  {
    id: 'builtin_808_sub_knock',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: '808 Sub Knock',
    category: 'mixing',
    description: 'Tight 28Hz sub-clean, +3.5dB bass knock, -2dB box cut, harmonic tape saturation & punch limiter.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 28, lowFreq: 95, lowGain: 3.5, mudFreq: 320, mudGain: -2.0, midFreq: 850, midGain: -0.8, midQ: 1.0, highFreq: 8000, highGain: -1.5, highCut: 5600 }),
      createEffect('saturation', { warmth: 0.42, mix: 0.14, output: 1.02 }),
      createEffect('compressor', { threshold: -17, ratio: 3.5, attack: 0.014, release: 0.08, makeup: 2.0 }),
      createEffect('limiter', { ceiling: -0.5, drive: 1.5, release: 0.07 }),
    ],
  },
  {
    id: 'builtin_punchy_drum_bus',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Punchy Drum Bus',
    category: 'mixing',
    description: 'Transient-friendly slow attack compression, deep kick thump, crispy hi-hat air & analog tape glue.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 28, lowFreq: 105, lowGain: 2.5, mudFreq: 360, mudGain: -1.8, midFreq: 3200, midGain: 1.2, midQ: 1.0, highFreq: 11000, highGain: 2.2 }),
      createEffect('compressor', { threshold: -18, ratio: 3.8, attack: 0.024, release: 0.075, makeup: 2.4 }),
      createEffect('saturation', { warmth: 0.28, mix: 0.1, output: 1.01 }),
      createEffect('limiter', { ceiling: -0.5, drive: 1.2, release: 0.065 }),
    ],
  },
  {
    id: 'builtin_warm_analog_sample',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Warm Analog Sample',
    category: 'mixing',
    description: 'Silky tape warmth, gentle top roll-off at 9.5kHz so vocals cut cleanly above loops, chorus & cozy room.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 65, lowFreq: 150, lowGain: 1.8, mudFreq: 320, mudGain: -1.5, midFreq: 1800, midGain: -1.0, midQ: 0.9, highFreq: 10000, highGain: -2.4, highCut: 9500 }),
      createEffect('saturation', { warmth: 0.36, mix: 0.12, output: 1.0 }),
      createEffect('chorus', { rate: 0.65, depth: 0.002, mix: 0.14 }),
      createEffect('reverb', { decay: 1.4, preDelayMs: 28, mix: 0.1, tone: 3800 }),
      createEffect('limiter', { ceiling: -0.5, drive: 0, release: 0.085 }),
    ],
  },
  {
    id: 'builtin_vocal_beat_glue_master',
    ownerId: 'system',
    ownerUsername: 'kaize',
    name: 'Vocal + Beat Glue Master',
    category: 'mixing',
    description:
      'Bus glue compressor (2.4:1), sub mono-maker below 160Hz, gentle air polish & transparent -0.3dB brickwall limiter.',
    isPublic: true,
    isBuiltIn: true,
    effects: [
      createEffect('eq', { lowCut: 26, lowFreq: 100, lowGain: 1.6, mudFreq: 290, mudGain: -0.8, midFreq: 2800, midGain: 0.8, midQ: 0.9, highFreq: 12000, highGain: 2.0 }),
      createEffect('compressor', { threshold: -16, ratio: 2.4, attack: 0.022, release: 0.11, makeup: 1.6 }),
      createEffect('saturation', { warmth: 0.22, mix: 0.08, output: 1.01 }),
      createEffect('stereo_widener', { width: 1.15 }),
      createEffect('limiter', { ceiling: -0.3, drive: 2.0, release: 0.075 }),
    ],
  },
];

export const VOCAL_FX_PRESETS: AudioPreset[] = [
  ...RAP_FX_PRESETS,
  ...SINGING_FX_PRESETS,
  ...ADLIB_FX_PRESETS,
];

export const BUILT_IN_PRESETS: AudioPreset[] = [...VOCAL_FX_PRESETS, ...BEAT_FX_PRESETS];

/**
 * Best-effort preset importer supporting KAIZE `.kaize.json` presets and compatible
 * BandLab-style exported effect chain JSON configurations.
 */
export function importPresetJson(rawJson: string): {
  preset: Omit<AudioPreset, 'id' | 'ownerId' | 'ownerUsername'>;
  warnings: string[];
} {
  const parsed = JSON.parse(rawJson);
  const warnings: string[] = [];

  const bandlabTypeMap: Record<string, string> = {
    graphicEq: 'eq',
    eq3Band: 'eq',
    parametricEq: 'eq',
    eq5Band: 'eq',
    compressor: 'compressor',
    blComp: 'compressor',
    fbkComp: 'compressor',
    limiter: 'limiter',
    noiseGate: 'gate',
    deEsser: 'deesser',
    deesser: 'deesser',
    autoPitch: 'pitch_correction',
    studioReverb: 'reverb',
    reverb: 'reverb',
    pingPongDelay: 'delay',
    tapeDelay: 'delay',
    delay: 'delay',
    chorus: 'chorus',
    distortion: 'distortion',
    tapeSaturation: 'saturation',
    stereoWidener: 'stereo_widener',
    doubler: 'vocal_doubler',
    multibandCompressor: 'multiband_comp',
  };

  const sourceList: any[] = Array.isArray(parsed.effects)
    ? parsed.effects
    : Array.isArray(parsed.chain)
    ? parsed.chain
    : Array.isArray(parsed.modules)
    ? parsed.modules
    : [];

  if (sourceList.length === 0) {
    throw new Error('No compatible effect chain found in the preset file.');
  }

  const mapped: AudioEffect[] = [];
  for (const item of sourceList.slice(0, 16)) {
    const rawType = String(item.type || item.slug || item.id || '');
    const exactMatch = EFFECT_CATALOG.find((e) => e.type === rawType);
    const mappedType = exactMatch?.type || (bandlabTypeMap[rawType] as AudioEffect['type'] | undefined);

    if (!mappedType) {
      warnings.push(`Skipped unsupported plugin module: "${rawType || 'unknown'}".`);
      continue;
    }

    const fx = createEffect(mappedType);
    fx.enabled = item.enabled !== false && item.bypass !== true;

    const srcParams = item.params || item.parameters || {};
    if (srcParams && typeof srcParams === 'object') {
      for (const [k, v] of Object.entries(srcParams)) {
        if (k in fx.params && (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string')) {
          fx.params[k] = v;
        }
      }
    }
    mapped.push(fx);
  }

  if (mapped.length === 0) {
    throw new Error(
      'None of the modules in this file matched supported KAIZE DSP processors.'
    );
  }

  return {
    preset: {
      name: String(parsed.name || parsed.title || 'Imported Chain').slice(0, 80),
      category: ['vocal', 'rap', 'singing', 'mixing', 'custom'].includes(parsed.category)
        ? parsed.category
        : 'custom',
      description: String(parsed.description || 'Imported KAIZE FX chain configuration.').slice(0, 300),
      effects: mapped,
      isPublic: false,
    },
    warnings,
  };
}
