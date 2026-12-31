import React, { useMemo, useState } from 'react';
import {
  Disc3,
  Download,
  Mic2,
  Plus,
  Power,
  Save,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createEffect, EFFECT_CATALOG } from '../lib/audioEffects';
import {
  deleteLocalCustomPreset,
  exportPresetKaizeFile,
  loadLocalCustomPresets,
  saveLocalCustomPreset,
} from '../lib/localPresets';
import {
  ADLIB_FX_PRESETS,
  BEAT_FX_PRESETS,
  importPresetJson,
  RAP_FX_PRESETS,
  SINGING_FX_PRESETS,
} from '../lib/presets';
import { makeSafeId } from '../lib/validation';
import { AudioEffect, AudioPreset, EffectType, Track } from '../types/kaize';
import { RotaryKnob } from './RotaryKnob';
import { useToast } from './Toast';

interface FxPedalStripProps {
  track: Track | undefined;
  userPresets: AudioPreset[];
  publicPresets: AudioPreset[];
  compGrDb?: number;
  onUpdateTrackEffects: (trackId: string, effects: AudioEffect[]) => void;
  onOpenFullRack: () => void;
}

const CAT_COLORS: Record<string, string> = {
  'EQ & Dynamics': '#38BDF8',
  Vocal: '#FF6A00',
  'Space & Mod': '#A855F7',
  Color: '#F59E0B',
};

type PresetTab = 'rap' | 'singing' | 'adlib' | 'beats' | 'saved';

export const FxPedalStrip: React.FC<FxPedalStripProps> = ({
  track,
  userPresets,
  publicPresets,
  compGrDb = 0,
  onUpdateTrackEffects,
  onOpenFullRack,
}) => {
  const { notify } = useToast();
  const [adding, setAdding] = useState(false);
  const [showBrowser, setShowBrowser] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [quickSaveName, setQuickSaveName] = useState('');
  const [localPresets, setLocalPresets] = useState<AudioPreset[]>(() => loadLocalCustomPresets());
  const [presetTab, setPresetTab] = useState<PresetTab>(() =>
    track?.type === 'beat' || track?.type === 'instrument' ? 'beats' : 'rap'
  );
  const [activePresetName, setActivePresetName] = useState<string | null>(null);

  const savedPresets = useMemo(
    () => [
      ...localPresets,
      ...userPresets,
      ...publicPresets.filter((p) => !p.isBuiltIn),
    ],
    [localPresets, publicPresets, userPresets]
  );

  const effects = track?.effects || [];
  const allEnabled = effects.some((e) => e.enabled);

  const updateFx = (id: string, patch: Partial<AudioEffect>) => {
    if (!track) return;
    onUpdateTrackEffects(
      track.id,
      effects.map((e) => (e.id === id ? { ...e, ...patch } : e))
    );
  };

  const updateParam = (id: string, key: string, val: number) => {
    if (!track) return;
    onUpdateTrackEffects(
      track.id,
      effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, [key]: val } } : e))
    );
  };

  const removeFx = (id: string) => {
    if (!track) return;
    onUpdateTrackEffects(
      track.id,
      effects.filter((e) => e.id !== id)
    );
  };

  const toggleAllBypass = () => {
    if (!track || effects.length === 0) return;
    const nextEnabled = !allEnabled;
    onUpdateTrackEffects(
      track.id,
      effects.map((e) => ({ ...e, enabled: nextEnabled }))
    );
  };

  const addFx = (type: EffectType) => {
    if (!track) return;
    onUpdateTrackEffects(track.id, [...effects, createEffect(type)]);
    setAdding(false);
    setShowBrowser(false);
  };

  const applyPreset = (preset: AudioPreset) => {
    if (!track) return;
    onUpdateTrackEffects(
      track.id,
      preset.effects.map((e) => ({ ...createEffect(e.type, e.params), enabled: e.enabled !== false }))
    );
    setActivePresetName(preset.name);
    setShowBrowser(false);
    notify(`Loaded "${preset.name}" on ${track.name}.`, 'success');
  };

  const handleQuickSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!track || effects.length === 0) return;
    const name = quickSaveName.trim() || `${track.name} Custom`;
    saveLocalCustomPreset({
      name,
      category: track.type === 'beat' ? 'mixing' : 'vocal',
      description: `${effects.length}-module custom chain.`,
      effects,
    });
    setLocalPresets(loadLocalCustomPresets());
    setQuickSaveName('');
    setSavingPrompt(false);
    setActivePresetName(name);
    notify(`Saved "${name}" to Custom Presets.`, 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !track) return;
    try {
      const text = await file.text();
      const { preset } = importPresetJson(text);
      saveLocalCustomPreset({
        name: preset.name,
        category: preset.category,
        description: preset.description,
        effects: preset.effects,
      });
      setLocalPresets(loadLocalCustomPresets());
      onUpdateTrackEffects(
        track.id,
        preset.effects.map((fx) => ({ ...fx, id: makeSafeId('fx') }))
      );
      setActivePresetName(preset.name);
      setShowBrowser(false);
      notify(`Imported "${preset.name}" from .kaize.json.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invalid preset file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const browseList =
    presetTab === 'rap'
      ? RAP_FX_PRESETS
      : presetTab === 'singing'
      ? SINGING_FX_PRESETS
      : presetTab === 'adlib'
      ? ADLIB_FX_PRESETS
      : presetTab === 'beats'
      ? BEAT_FX_PRESETS
      : savedPresets;

  return (
    <div className="bg-[#0C0C11] px-3 py-2.5 h-[238px] flex flex-col gap-2 overflow-hidden">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: track?.color || '#FF6A00' }}
          />
          <span className="text-xs font-bold text-white truncate max-w-[140px]">
            {track ? track.name : 'No Track'}
          </span>

          <button
            type="button"
            onClick={() => {
              setLocalPresets(loadLocalCustomPresets());
              setShowBrowser((v) => !v);
            }}
            className={`daw-btn h-7 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer ${
              showBrowser
                ? 'bg-[#FF6A00]/20 border-[#FF6A00]/60 text-[#FF8C3B]'
                : 'bg-[#15151E] hover:bg-[#1E1E2A] border-white/[0.08] text-[#E4E4EC]'
            }`}
          >
            <Star className="w-3 h-3 text-[#FBBF24] fill-[#FBBF24]" />
            <span>{activePresetName || 'Preset Browser'}</span>
          </button>

          {effects.length > 0 && (
            <button
              type="button"
              onClick={toggleAllBypass}
              title="Toggle all track FX (A/B compare)"
              className={`daw-btn h-7 px-2 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                allEnabled
                  ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#16161E] border-white/[0.08] text-[#7D7D89] hover:text-white'
              }`}
            >
              <Power className="w-3 h-3" />
              {allEnabled ? 'FX ON' : 'BYPASS'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 relative">
          {effects.length > 0 && (
            <button
              type="button"
              onClick={() => setSavingPrompt((v) => !v)}
              title="Save current chain as custom preset"
              className="daw-btn h-7 px-2.5 rounded-lg bg-[#16161F] hover:bg-[#22222E] border border-white/[0.08] text-[11px] font-medium text-[#D4D4DC] flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3 text-[#FF8C3B]" />
              Save Preset
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setAdding((v) => !v);
              setShowBrowser(false);
            }}
            className="daw-btn h-7 px-2.5 rounded-lg bg-[#FF6A00] hover:bg-orange-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer orange-glow"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Effect
          </button>
          <button
            type="button"
            onClick={onOpenFullRack}
            className="daw-btn h-7 px-2.5 rounded-lg bg-[#16161F] hover:bg-[#22222E] border border-white/[0.08] text-[11px] font-medium text-[#D4D4DC] flex items-center gap-1 cursor-pointer"
          >
            <Sliders className="w-3 h-3" />
            EQ Curve / Rack
          </button>

          {savingPrompt && (
            <form
              onSubmit={handleQuickSave}
              className="absolute right-0 top-8 w-64 daw-glass border border-[#323244] rounded-xl shadow-2xl p-2.5 z-50 space-y-2"
            >
              <div className="text-[11px] font-semibold text-white">Save Preset Locally</div>
              <input
                autoFocus
                value={quickSaveName}
                onChange={(e) => setQuickSaveName(e.target.value)}
                placeholder={`${track?.name || 'Vocal'} Custom`}
                className="w-full h-7 px-2 rounded bg-[#0E0E14] border border-[#2C2C38] text-xs text-white outline-none focus:border-[#FF6A00]"
              />
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setSavingPrompt(false)}
                  className="px-2 h-7 text-[11px] text-[#8E8E99] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 h-7 rounded bg-[#FF6A00] text-white text-[11px] font-semibold cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          )}

          {adding && (
            <div
              className="absolute right-0 top-8 w-56 max-h-56 overflow-y-auto daw-glass border border-[#323244] rounded-xl shadow-2xl p-1.5 z-50 space-y-0.5 daw-menu-in"
              onMouseLeave={() => setAdding(false)}
            >
              {EFFECT_CATALOG.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => addFx(item.type)}
                  className="daw-btn w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-[#E4E4EC] hover:bg-[#FF6A00] hover:text-white flex items-center justify-between cursor-pointer"
                >
                  <span>{item.name}</span>
                  <span className="text-[9px] opacity-65">{item.category.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Content: Rich Preset Browser OR Horizontal Pedal Strip */}
      {showBrowser || effects.length === 0 ? (
        <div className="flex-1 flex flex-col gap-2 min-h-0 rounded-xl bg-[#101017] border border-white/[0.07] p-2.5 overflow-hidden daw-tab-in">
          <div className="flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  { id: 'rap', label: `Rap & Trap (${RAP_FX_PRESETS.length})`, icon: <Mic2 className="w-3 h-3" />, activeCls: 'bg-[#FF6A00]/18 border-[#FF6A00]/55 text-[#FF8C3B]' },
                  { id: 'singing', label: `Singing & R&B (${SINGING_FX_PRESETS.length})`, icon: <Sparkles className="w-3 h-3" />, activeCls: 'bg-purple-500/18 border-purple-500/55 text-purple-300' },
                  { id: 'adlib', label: `Ad-Libs (${ADLIB_FX_PRESETS.length})`, icon: <Star className="w-3 h-3" />, activeCls: 'bg-amber-500/18 border-amber-500/55 text-amber-300' },
                  { id: 'beats', label: `Beats & Master (${BEAT_FX_PRESETS.length})`, icon: <Disc3 className="w-3 h-3" />, activeCls: 'bg-[#38BDF8]/18 border-[#38BDF8]/55 text-[#38BDF8]' },
                  { id: 'saved', label: `My Saved (${savedPresets.length})`, icon: null, activeCls: 'bg-emerald-500/18 border-emerald-500/55 text-emerald-300' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPresetTab(t.id)}
                  className={`daw-btn h-6 px-2.5 rounded-md text-[10px] font-semibold flex items-center gap-1 cursor-pointer border whitespace-nowrap ${
                    presetTab === t.id
                      ? t.activeCls
                      : 'bg-transparent border-transparent text-[#8E8E99] hover:text-white'
                  }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <label className="daw-btn h-6 px-2 rounded-md bg-[#1B1B24] hover:bg-[#252532] border border-white/[0.08] text-[10px] text-[#D4D4DC] flex items-center gap-1 cursor-pointer whitespace-nowrap">
                <Upload className="w-2.5 h-2.5 text-[#FF8C3B]" />
                Import
                <input
                  type="file"
                  accept="application/json,.json,.kaize.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
              {effects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBrowser(false)}
                  className="daw-btn h-6 px-2 rounded-md text-[10px] text-[#9A9AA6] hover:text-white cursor-pointer whitespace-nowrap"
                >
                  Back to Pedals
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 pr-0.5">
            {browseList.length === 0 ? (
              <div className="col-span-full py-6 text-center text-xs text-[#71717A]">
                No custom presets saved yet — build a chain and click Save Preset or Import a `.kaize.json` file.
              </div>
            ) : (
              browseList.map((p) => {
                const isActive = activePresetName === p.name;
                const isLocal = p.id.startsWith('local_preset_');
                return (
                  <div
                    key={p.id}
                    className={`daw-btn p-2.5 rounded-xl border text-left flex flex-col justify-between gap-1 ${
                      isActive
                        ? 'bg-[#FF6A00]/15 border-[#FF6A00]/65'
                        : 'bg-[#15151F] hover:bg-[#1C1C29] border-white/[0.06] hover:border-[#FF6A00]/45'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyPreset(p)}
                      className="text-left space-y-1 cursor-pointer flex-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-semibold text-white truncate">{p.name}</span>
                        <span className="text-[9px] font-mono text-[#9A9AA6] shrink-0">
                          {p.effects.length} FX
                        </span>
                      </div>
                      <p className="text-[10px] text-[#8E8E99] leading-snug line-clamp-2">
                        {p.description}
                      </p>
                    </button>
                    {isLocal && (
                      <div className="flex items-center justify-end gap-2 pt-0.5 border-t border-white/[0.05]">
                        <button
                          type="button"
                          onClick={() => exportPresetKaizeFile(p)}
                          aria-label="Export .kaize.json"
                          className="text-[9px] text-[#8E8E99] hover:text-white flex items-center gap-0.5 cursor-pointer"
                        >
                          <Download className="w-2.5 h-2.5" />
                          Export
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLocalPresets(deleteLocalCustomPreset(p.id));
                            notify('Deleted local preset.', 'info');
                          }}
                          aria-label="Delete local preset"
                          className="text-[9px] text-[#8E8E99] hover:text-red-400 flex items-center gap-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-stretch gap-2.5 overflow-x-auto pb-1 min-h-0 daw-tab-in">
          {effects.map((fx) => {
            const spec = EFFECT_CATALOG.find((c) => c.type === fx.type);
            const accent = (spec && CAT_COLORS[spec.category]) || '#FF6A00';
            const knobs = spec ? spec.params.slice(0, 4) : [];
            const showGr = fx.enabled && (fx.type === 'compressor' || fx.type === 'limiter');

            return (
              <div
                key={fx.id}
                className={`min-w-[218px] rounded-xl bg-gradient-to-b from-[#171721] to-[#111118] border border-white/[0.08] flex flex-col justify-between overflow-hidden shrink-0 transition-opacity duration-150 ${
                  fx.enabled ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'opacity-45'
                }`}
              >
                <div
                  className="h-[3px]"
                  style={{
                    backgroundColor: fx.enabled ? accent : '#30303E',
                    boxShadow: fx.enabled ? `0 0 12px ${accent}88` : undefined,
                  }}
                />
                <div className="px-2.5 pt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => updateFx(fx.id, { enabled: !fx.enabled })}
                      aria-label={fx.enabled ? 'Bypass effect' : 'Enable effect'}
                      className="daw-btn w-6 h-6 rounded-md flex items-center justify-center cursor-pointer"
                      style={{
                        backgroundColor: fx.enabled ? `${accent}24` : '#1F1F28',
                        color: fx.enabled ? accent : '#6B6B76',
                      }}
                    >
                      <Power className="w-3 h-3" />
                    </button>
                    <span className="text-[11px] font-semibold text-white truncate">
                      {fx.type === 'pitch_correction' ? 'AutoPitch' : fx.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {showGr && (
                      <span className="text-[9px] font-mono tabular-nums text-[#FF8C3B]">
                        GR {compGrDb.toFixed(1)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFx(fx.id)}
                      aria-label="Remove effect"
                      className="daw-btn w-5 h-5 rounded hover:bg-red-500/20 text-[#7D7D89] hover:text-red-400 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="px-2 pb-3 pt-1 flex items-center justify-around gap-1.5">
                  {knobs.map((param) => (
                    <RotaryKnob
                      key={param.key}
                      value={Number(fx.params[param.key] ?? spec?.defaults[param.key] ?? 0)}
                      min={param.min}
                      max={param.max}
                      step={param.step}
                      size={46}
                      accentColor={accent}
                      label={param.label.split(' ')[0]}
                      ariaLabel={`${fx.name} ${param.label}`}
                      onChange={(val) => updateParam(fx.id, param.key, val)}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setAdding(true)}
            className="daw-btn min-w-[82px] rounded-xl border border-dashed border-white/[0.12] hover:border-[#FF6A00]/60 bg-[#111118]/60 hover:bg-[#171722] flex flex-col items-center justify-center gap-1 text-[#7D7D89] hover:text-[#FF8C3B] cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span className="text-[10px] font-semibold">Add FX</span>
          </button>
        </div>
      )}
    </div>
  );
};
