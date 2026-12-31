import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { computeWaveformPeaks, getAudioBlob, saveAudioBlob } from '../lib/audioCache';
import { createUserSampleMeta, deleteUserSampleMeta } from '../lib/firestoreApi';
import { renderSynthSample, STUDIO_SOUND_PACK } from '../lib/soundLibrary';
import { uploadFileToStorage, validateMediaFile } from '../lib/storage';
import { friendlyFirebaseError, formatDuration, makeSafeId } from '../lib/validation';
import { SampleCategory, SoundSample } from '../types/kaize';
import { useToast } from './Toast';

interface SoundsViewProps {
  userSamples: SoundSample[];
  mode?: 'sounds' | 'beat_packs';
  initialCategory?: 'all' | 'user' | SampleCategory;
  onRefreshSamples: () => void;
  onAddSampleToStudio: (sample: SoundSample, blob: Blob, peaks: number[], durationSec: number) => void;
}

const DRUM_IMG = '/src/assets/images/kaize_sound_drums_1798627449938.jpg';

const CATEGORIES: { id: 'all' | 'user' | SampleCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'drum_kit', label: 'Drum Kits' },
  { id: '808', label: '808s' },
  { id: 'kick', label: 'Kicks' },
  { id: 'snare', label: 'Snares' },
  { id: 'hihat', label: 'Hi-Hats' },
  { id: 'percussion', label: 'Percussion' },
  { id: 'melody', label: 'Melodies' },
  { id: 'loop', label: 'Loops' },
  { id: 'fx', label: 'FX' },
  { id: 'user', label: 'My Samples' },
];

export const SoundsView: React.FC<SoundsViewProps> = ({
  userSamples,
  mode = 'sounds',
  initialCategory = 'all',
  onRefreshSamples,
  onAddSampleToStudio,
}) => {
  const { firebaseUser, emailVerified } = useAuth();
  const { notify } = useToast();
  const [category, setCategory] = useState<'all' | 'user' | SampleCategory>(initialCategory);
  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);
  const [search, setSearch] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [packName, setPackName] = useState('My Beat Pack');
  const [importCat, setImportCat] = useState<SampleCategory>('sample');
  const [imgFailed, setImgFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const allSamples = useMemo(() => [...userSamples, ...STUDIO_SOUND_PACK], [userSamples]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSamples.filter((s) => {
      if (category === 'user' && !s.isUserSample) return false;
      if (category !== 'all' && category !== 'user' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.packName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [allSamples, category, search]);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setPlayingId(null);
  };

  const resolveSampleBlob = async (sample: SoundSample): Promise<{
    blob: Blob;
    peaks: number[];
    durationSec: number;
  }> => {
    if (sample.synthType) {
      const rendered = await renderSynthSample(sample.synthType);
      return {
        blob: rendered.blob,
        peaks: rendered.peaks,
        durationSec: rendered.durationSec,
      };
    }
    if (sample.localKey) {
      const local = await getAudioBlob(sample.localKey);
      if (local) {
        const res = await computeWaveformPeaks(local, undefined, 64);
        return { blob: local, peaks: res.peaks, durationSec: res.durationSec };
      }
    }
    if (sample.audioUrl) {
      const resp = await fetch(sample.audioUrl);
      const blob = await resp.blob();
      const res = await computeWaveformPeaks(blob, undefined, 64);
      return { blob, peaks: res.peaks, durationSec: res.durationSec };
    }
    throw new Error('Sample audio data is unavailable.');
  };

  const handlePreview = async (sample: SoundSample) => {
    if (playingId === sample.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingId(sample.id);
    try {
      let src = '';
      if (sample.synthType) {
        const { blob } = await renderSynthSample(sample.synthType);
        src = URL.createObjectURL(blob);
        activeUrlRef.current = src;
      } else if (sample.audioUrl) {
        src = sample.audioUrl;
      } else if (sample.localKey) {
        const local = await getAudioBlob(sample.localKey);
        if (local) {
          src = URL.createObjectURL(local);
          activeUrlRef.current = src;
        }
      }
      if (!src) throw new Error('Audio preview unavailable.');
      const el = new Audio(src);
      audioRef.current = el;
      el.onended = () => stopPreview();
      await el.play();
    } catch (err) {
      stopPreview();
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleUseInStudio = async (sample: SoundSample) => {
    try {
      const data = await resolveSampleBlob(sample);
      onAddSampleToStudio(sample, data.blob, data.peaks, data.durationSec);
      notify(`Loaded "${sample.name}" into Studio.`, 'success');
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    }
  };

  const handleImportSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    const err = validateMediaFile(file, 'audio');
    if (err) {
      notify(err, 'error');
      return;
    }
    setUploading(true);
    try {
      const localKey = makeSafeId('smp_blob');
      await saveAudioBlob(localKey, file);

      let durationSec = 0;
      try {
        const res = await computeWaveformPeaks(file, undefined, 64);
        durationSec = res.durationSec;
      } catch {
        // non-fatal
      }

      let audioUrl = '';
      if (emailVerified) {
        try {
          audioUrl = await uploadFileToStorage(`users/${firebaseUser.uid}/samples`, file, file.name);
        } catch {
          notify('Saved locally for Studio use (cloud upload requires Storage rules).', 'info');
        }
      }

      await createUserSampleMeta(firebaseUser.uid, {
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 80),
        category: importCat,
        packName: packName.trim() || 'My Beat Pack',
        bpm: 0,
        keySignature: '—',
        durationSec,
        audioUrl,
        localKey,
      });

      notify(`Imported "${file.name}".`, 'success');
      onRefreshSamples();
    } catch (uploadErr) {
      notify(friendlyFirebaseError(uploadErr), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#24242D] bg-[#121216] grid md:grid-cols-12 items-stretch">
        <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {mode === 'beat_packs' ? 'Beat Packs' : 'Sounds & Beat Packs'}
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-lg leading-relaxed">
            {mode === 'beat_packs'
              ? 'Organize, upload, and load custom drum kits, 808 packs, and loop bundles straight into your Studio sessions.'
              : 'Preview royalty-free studio drums, 808s, loops, melodies, and FX synthesized in real time, or import your own sample packs and drop any sound straight into the DAW timeline.'}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <input
              value={packName}
              onChange={(e) => setPackName(e.target.value)}
              placeholder="Pack name"
              className="min-h-[40px] px-3 bg-[#1A1A22] border border-[#2D2D39] rounded-lg text-xs outline-none w-36"
            />
            <select
              value={importCat}
              onChange={(e) => setImportCat(e.target.value as SampleCategory)}
              className="min-h-[40px] px-2.5 bg-[#1A1A22] border border-[#2D2D39] rounded-lg text-xs outline-none"
            >
              <option value="sample">Sample</option>
              <option value="drum_kit">Drum Kit</option>
              <option value="808">808</option>
              <option value="kick">Kick</option>
              <option value="snare">Snare</option>
              <option value="hihat">Hi-Hat</option>
              <option value="percussion">Percussion</option>
              <option value="melody">Melody</option>
              <option value="loop">Loop</option>
              <option value="fx">FX</option>
            </select>
            <label className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Importing...' : 'Import audio'}
              <input
                type="file"
                accept="audio/*,.wav,.mp3,.m4a,.aiff,.aif,.flac,.ogg,.webm"
                onChange={handleImportSample}
                className="hidden"
                disabled={uploading}
              />
            </label>
          </div>
        </div>
        <div className="hidden md:block md:col-span-5 relative min-h-[200px] bg-[#0D0D10]">
          {!imgFailed && (
            <img
              src={DRUM_IMG}
              alt="Matte black tactile beatmaker drum pad controller"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#121216] via-[#121216]/25 to-transparent" />
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sounds, kits, or packs..."
            className="w-full min-h-[44px] pl-10 pr-4 bg-[#141419] border border-[#282833] focus:border-orange-500 rounded-xl text-sm outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                category === c.id
                  ? 'bg-orange-500 text-white'
                  : 'bg-[#15151B] text-[#A1A1AA] hover:text-white border border-[#262631]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sample Table */}
      <div className="bg-[#121216] border border-[#24242D] rounded-xl overflow-hidden divide-y divide-[#1E1E26]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#8E8E99]">
            {category === 'user'
              ? 'No imported samples yet. Upload WAV, MP3, M4A, or AIFF files above.'
              : 'No sounds match your search.'}
          </div>
        ) : (
          filtered.map((s) => (
            <div
              key={s.id}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#17171E] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => handlePreview(s)}
                  aria-label={playingId === s.id ? `Stop ${s.name}` : `Preview ${s.name}`}
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    playingId === s.id
                      ? 'bg-orange-500 text-white'
                      : 'bg-[#1E1E26] hover:bg-[#2A2A35] text-orange-400'
                  }`}
                >
                  {playingId === s.id ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{s.name}</div>
                  <div className="text-xs text-[#8E8E99] truncate">
                    {s.packName} · <span className="uppercase">{s.category.replace('_', ' ')}</span>
                    {s.bpm > 0 ? ` · ${s.bpm} BPM` : ''} · {formatDuration(s.durationSec)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleUseInStudio(s)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-[#1D1D26] hover:bg-orange-500 border border-[#2F2F3D] hover:border-orange-500 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Add to Studio</span>
                </button>
                {s.isUserSample && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteUserSampleMeta(s.id);
                      notify('Sample removed.', 'info');
                      onRefreshSamples();
                    }}
                    aria-label="Delete sample"
                    className="min-w-[34px] min-h-[34px] rounded-lg text-[#71717A] hover:text-red-400 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
