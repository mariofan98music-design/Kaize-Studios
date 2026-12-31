import React, { useMemo, useState } from 'react';
import { Download, Sliders, Star, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { deleteAudioPreset, saveAudioPreset } from '../lib/firestoreApi';
import { BUILT_IN_PRESETS, importPresetJson } from '../lib/presets';
import {
  deleteLocalCustomPreset,
  exportPresetKaizeFile,
  loadLocalCustomPresets,
  saveLocalCustomPreset,
} from '../lib/localPresets';
import { friendlyFirebaseError } from '../lib/validation';
import { AudioPreset, PresetCategory } from '../types/kaize';
import { useToast } from './Toast';

interface PresetsViewProps {
  userPresets: AudioPreset[];
  publicPresets: AudioPreset[];
  onRefresh: () => void;
  onApplyPresetToStudio: (preset: AudioPreset) => void;
}

export const PresetsView: React.FC<PresetsViewProps> = ({
  userPresets,
  publicPresets,
  onRefresh,
  onApplyPresetToStudio,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();
  const [cat, setCat] = useState<'all' | PresetCategory>('all');
  const [localPresets, setLocalPresets] = useState<AudioPreset[]>(() => loadLocalCustomPresets());

  const all = useMemo(
    () => [
      ...localPresets,
      ...BUILT_IN_PRESETS,
      ...userPresets,
      ...publicPresets.filter((p) => p.ownerId !== profile?.uid),
    ],
    [localPresets, publicPresets, userPresets, profile?.uid]
  );

  const filtered = all.filter((p) => (cat === 'all' ? true : p.category === cat));

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { preset, warnings } = importPresetJson(text);
      saveLocalCustomPreset(preset);
      setLocalPresets(loadLocalCustomPresets());
      if (profile && emailVerified) {
        await saveAudioPreset(profile, preset);
        onRefresh();
      }
      notify(
        warnings.length > 0
          ? `Imported "${preset.name}" (${warnings.length} skipped module(s)).`
          : `Imported preset "${preset.name}".`,
        'success'
      );
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExport = (p: AudioPreset) => {
    exportPresetKaizeFile(p);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">Presets</h1>
          <p className="text-sm text-[#8E8E99]">
            Vocal chains, rap leads, singing plates, and bus mastering chains ready for Studio.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer transition-colors">
          <Upload className="w-4 h-4" />
          Import JSON / Chain
          <input
            type="file"
            accept="application/json,.json"
            onChange={handleImport}
            className="hidden"
          />
        </label>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['all', 'vocal', 'rap', 'singing', 'mixing', 'custom'] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`min-h-[36px] px-4 rounded-full text-xs font-medium capitalize whitespace-nowrap cursor-pointer transition-colors ${
              cat === c
                ? 'bg-[#FF6A00] text-white'
                : 'bg-[#15151B] border border-[#262631] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((p) => {
          const isLocal = p.ownerId === 'local' || p.id.startsWith('local_preset_');
          const isOwn = isLocal || p.ownerId === profile?.uid;
          return (
            <div
              key={p.id}
              className="bg-[#121216] border border-[#24242D] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Star className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <h2 className="font-display text-base font-semibold truncate">{p.name}</h2>
                  </div>
                  <span className="text-[11px] text-[#8E8E99] capitalize shrink-0">{p.category}</span>
                </div>
                <p className="text-xs text-[#9E9EA8] leading-relaxed">{p.description}</p>
                <div className="text-[11px] font-mono text-[#71717A]">
                  {p.effects.length} modules · {p.isBuiltIn ? 'KAIZE Studio' : isLocal ? 'Saved Locally' : `@${p.ownerUsername}`}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#1E1E26]">
                <button
                  type="button"
                  onClick={() => onApplyPresetToStudio(p)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Load in Studio
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleExport(p)}
                    aria-label="Export JSON"
                    className="min-w-[34px] min-h-[34px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  {isOwn && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (isLocal) {
                          deleteLocalCustomPreset(p.id);
                          setLocalPresets(loadLocalCustomPresets());
                          notify('Local preset deleted.', 'info');
                        } else {
                          await deleteAudioPreset(p.id);
                          notify('Preset deleted.', 'info');
                          onRefresh();
                        }
                      }}
                      aria-label="Delete preset"
                      className="min-w-[34px] min-h-[34px] rounded-lg text-[#8E8E99] hover:text-red-400 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
