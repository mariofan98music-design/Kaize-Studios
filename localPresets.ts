import { AudioEffect, AudioPreset, PresetCategory } from '../types/kaize';
import { createEffect } from './audioEffects';
import { makeSafeId } from './validation';

const STORAGE_KEY = 'kaize_custom_presets_v1';

export function loadLocalCustomPresets(): AudioPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.name === 'string' && Array.isArray(p.effects))
      .map((p) => ({
        id: String(p.id || makeSafeId('local_preset')),
        ownerId: String(p.ownerId || 'local'),
        ownerUsername: String(p.ownerUsername || 'local'),
        name: String(p.name).slice(0, 80),
        category: (['vocal', 'rap', 'singing', 'mixing', 'custom'].includes(p.category)
          ? p.category
          : 'custom') as PresetCategory,
        description: String(p.description || 'Saved custom chain (Local).').slice(0, 300),
        effects: p.effects.map((fx: AudioEffect) => ({
          ...createEffect(fx.type, fx.params),
          enabled: fx.enabled !== false,
        })),
        isPublic: false,
        isBuiltIn: false,
        createdAt: p.createdAt || Date.now(),
      }));
  } catch {
    return [];
  }
}

export function saveLocalCustomPreset(input: {
  name: string;
  category: PresetCategory;
  description?: string;
  effects: AudioEffect[];
  ownerId?: string;
  ownerUsername?: string;
}): AudioPreset {
  const existing = loadLocalCustomPresets();
  const next: AudioPreset = {
    id: makeSafeId('local_preset'),
    ownerId: input.ownerId || 'local',
    ownerUsername: input.ownerUsername || 'you',
    name: input.name.trim().slice(0, 80),
    category: input.category,
    description:
      input.description ||
      `${input.effects.length}-module custom chain saved locally.`,
    effects: input.effects.map((fx) => ({
      ...createEffect(fx.type, fx.params),
      enabled: fx.enabled !== false,
    })),
    isPublic: false,
    isBuiltIn: false,
    createdAt: Date.now(),
  };

  const updated = [next, ...existing].slice(0, 80);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors gracefully
  }
  return next;
}

export function deleteLocalCustomPreset(presetId: string): AudioPreset[] {
  const updated = loadLocalCustomPresets().filter((p) => p.id !== presetId);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function renameLocalCustomPreset(presetId: string, nextName: string): AudioPreset[] {
  const cleaned = nextName.trim().slice(0, 80);
  if (!cleaned) return loadLocalCustomPresets();
  const updated = loadLocalCustomPresets().map((p) =>
    p.id === presetId ? { ...p, name: cleaned } : p
  );
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function exportPresetKaizeFile(preset: {
  name: string;
  category: PresetCategory;
  description?: string;
  effects: AudioEffect[];
}): void {
  const payload = {
    format: 'kaize-fx-chain',
    version: 2,
    name: preset.name,
    category: preset.category,
    description: preset.description || '',
    effects: preset.effects,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = preset.name.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60) || 'custom_chain';
  a.download = `${safeName}.kaize.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
