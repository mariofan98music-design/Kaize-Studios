import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Cpu,
  Download,
  Plug,
  Plus,
  Power,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  createEffect,
  EFFECT_CATALOG,
  getDelayDivisionLabel,
} from '../lib/audioEffects';
import { saveAudioPreset, deleteAudioPreset, renameAudioPreset } from '../lib/firestoreApi';
import {
  deleteLocalCustomPreset,
  exportPresetKaizeFile,
  loadLocalCustomPresets,
  renameLocalCustomPreset,
  saveLocalCustomPreset,
} from '../lib/localPresets';
import { BUILT_IN_PRESETS, importPresetJson } from '../lib/presets';
import { friendlyFirebaseError } from '../lib/validation';
import { AudioEffect, AudioPreset, EffectType, PresetCategory } from '../types/kaize';
import { EQCurveEditor } from './EQCurveEditor';
import { useToast } from './Toast';

interface EffectsRackProps {
  targetLabel: string;
  effects: AudioEffect[];
  userPresets: AudioPreset[];
  publicPresets: AudioPreset[];
  /** Live compressor Gain Reduction in negative dB (e.g. -3.8) */
  compGrDb?: number;
  onChange: (effects: AudioEffect[]) => void;
  onRefreshPresets: () => void;
  onClose?: () => void;
}

type RackTab = 'chain' | 'presets' | 'vst';

export const EffectsRack: React.FC<EffectsRackProps> = ({
  targetLabel,
  effects,
  userPresets,
  publicPresets,
  compGrDb = 0,
  onChange,
  onRefreshPresets,
  onClose,
}) => {
  const { profile, emailVerified } = useAuth();
  const { notify } = useToast();
  const [tab, setTab] = useState<RackTab>('chain');
  const [presetName, setPresetName] = useState('');
  const [presetCategory, setPresetCategory] = useState<PresetCategory>('vocal');
  const [saveToCloudAlso, setSaveToCloudAlso] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const [localPresets, setLocalPresets] = useState<AudioPreset[]>(() => loadLocalCustomPresets());
  const [vstUrl, setVstUrl] = useState('ws://127.0.0.1:41920');
  const [vstStatus, setVstStatus] = useState<'idle' | 'checking' | 'connected' | 'unavailable'>('idle');
  const [vstMessage, setVstMessage] = useState('');
  const [scannedPlugins, setScannedPlugins] = useState<string[]>([]);
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamingPresetName, setRenamingPresetName] = useState('');

  const addFx = (type: EffectType) => {
    if (effects.length >= 16) {
      notify('Maximum 16 effects per chain.', 'info');
      return;
    }
    onChange([...effects, createEffect(type)]);
  };

  const removeFx = (id: string) => {
    onChange(effects.filter((f) => f.id !== id));
  };

  const toggleFx = (id: string) => {
    onChange(effects.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)));
  };

  const moveFx = (idx: number, dir: -1 | 1) => {
    const next = [...effects];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    onChange(next);
  };

  const updateParams = (id: string, patch: Record<string, number>) => {
    onChange(
      effects.map((f) => (f.id === id ? { ...f, params: { ...f.params, ...patch } } : f))
    );
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) {
      notify('Enter a preset name.', 'error');
      return;
    }
    if (effects.length === 0) {
      notify('Add at least one effect before saving a preset.', 'info');
      return;
    }
    setSavingPreset(true);
    try {
      // Always save instantly to browser localStorage so offline/unverified users can save anytime
      const created = saveLocalCustomPreset({
        name: presetName.trim(),
        category: presetCategory,
        description: `${effects.length}-module chain saved from ${targetLabel}.`,
        effects,
        ownerId: profile?.uid || 'local',
        ownerUsername: profile?.username || 'you',
      });
      setLocalPresets(loadLocalCustomPresets());

      let cloudSaved = false;
      if (saveToCloudAlso && profile && emailVerified) {
        await saveAudioPreset(profile, {
          name: created.name,
          category: created.category,
          description: created.description,
          effects: created.effects,
          isPublic: false,
        });
        onRefreshPresets();
        cloudSaved = true;
      }

      setPresetName('');
      notify(
        cloudSaved
          ? `Saved "${created.name}" locally & to cloud.`
          : `Saved preset "${created.name}" to My Custom Presets.`,
        'success'
      );
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleExportCurrentChain = () => {
    if (effects.length === 0) {
      notify('Add at least one effect to export.', 'info');
      return;
    }
    exportPresetKaizeFile({
      name: presetName.trim() || `${targetLabel.replace(/\s+FX$/i, '')} Chain`,
      category: presetCategory,
      description: `Exported from ${targetLabel}`,
      effects,
    });
    notify('Exported .kaize.json preset file.', 'success');
  };

  const handleImportPresetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { preset, warnings } = importPresetJson(text);
      saveLocalCustomPreset({
        name: preset.name,
        category: preset.category,
        description: preset.description,
        effects: preset.effects,
        ownerId: profile?.uid || 'local',
        ownerUsername: profile?.username || 'you',
      });
      setLocalPresets(loadLocalCustomPresets());
      onChange(preset.effects);
      setTab('chain');
      notify(
        warnings.length > 0
          ? `Imported "${preset.name}" with ${warnings.length} skipped module(s).`
          : `Imported "${preset.name}" & applied to track.`,
        warnings.length > 0 ? 'info' : 'success'
      );
    } catch (err) {
      notify(friendlyFirebaseError(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConnectVstBridge = () => {
    setVstStatus('checking');
    setVstMessage('');
    try {
      const parsed = new URL(vstUrl);
      if (!['ws:', 'wss:'].includes(parsed.protocol)) {
        setVstStatus('unavailable');
        setVstMessage('Use a ws:// or wss:// endpoint pointing to your KAIZE Desktop Native Host.');
        return;
      }
      if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
        setVstStatus('unavailable');
        setVstMessage('For security, native plugin bridge connections only accept localhost (127.0.0.1).');
        return;
      }

      const ws = new WebSocket(vstUrl);
      const timer = window.setTimeout(() => {
        ws.close();
        setVstStatus('unavailable');
        setVstMessage('No native VST3/AU host daemon detected on this device. Install the desktop companion bridge to load third-party plugins.');
      }, 2200);

      ws.onopen = () => {
        window.clearTimeout(timer);
        setVstStatus('connected');
        setVstMessage('Connected to local KAIZE Native Plugin Host. Requesting plugin scan...');
        ws.send(JSON.stringify({ type: 'scan_plugins', formats: ['VST3', 'AU', 'AUv3'] }));
      };

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (Array.isArray(data.plugins)) {
            setScannedPlugins(data.plugins.map((p: any) => String(p.name || p)));
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        window.clearTimeout(timer);
        setVstStatus('unavailable');
        setVstMessage('Could not reach local native host daemon. Standard browsers cannot load VST3/AU binaries directly.');
      };
    } catch {
      setVstStatus('unavailable');
      setVstMessage('Invalid WebSocket URL.');
    }
  };

  const downloadHostArchitectureSpec = () => {
    const spec = {
      name: 'KAIZE Native Plugin Host Companion Specification',
      version: '1.0.0',
      supportedFormats: {
        windowsDesktop: ['VST3'],
        macOSDesktop: ['VST3', 'AU (AudioUnit)'],
        appleMobileiOS: ['AUv3 via native Swift/WKWebView AudioEngine bridge'],
      },
      bridgeProtocol: {
        transport: 'Localhost WebSocket (ws://127.0.0.1:41920) + Shared Audio Buffer / CoreAudio / WASAPI',
        messages: [
          { type: 'scan_plugins', formats: ['VST3', 'AU', 'AUv3'] },
          { type: 'load_plugin', pluginId: 'string', trackId: 'string' },
          { type: 'set_param', instanceId: 'string', paramId: 'number', value: 'number' },
          { type: 'save_state', instanceId: 'string' },
        ],
      },
    };
    const blob = new Blob([JSON.stringify(spec, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kaize-native-plugin-host-spec.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const allPresets = useMemo(
    () => [
      ...localPresets,
      ...userPresets,
      ...BUILT_IN_PRESETS,
      ...publicPresets.filter((p) => p.ownerId !== profile?.uid),
    ],
    [localPresets, profile?.uid, publicPresets, userPresets]
  );

  const grBarPct = Math.min(100, Math.round((Math.abs(compGrDb) / 14) * 100));

  return (
    <div className="h-full flex flex-col bg-[#111116] border-l border-[#262630] text-[#F5F5F7]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#24242D] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold truncate">FX Rack — {targetLabel}</h3>
          <p className="text-[11px] text-[#8E8E99]">
            {effects.length} module{effects.length === 1 ? '' : 's'} · Parallel Aux + Brickwall Limiter
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('presets')}
            title="Save or load preset"
            className="h-8 px-2.5 rounded-lg bg-[#1D1D27] hover:bg-[#FF6A00] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Save Preset
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close effects panel"
              className="min-w-[34px] min-h-[34px] rounded-lg text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="px-4 py-2 border-b border-[#22222A] flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'chain', label: 'Effects Chain' },
              { id: 'presets', label: 'Presets' },
              { id: 'vst', label: 'VST3 / AU' },
            ] as { id: RackTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[32px] px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                tab === t.id ? 'bg-orange-500 text-white' : 'text-[#A1A1AA] hover:text-white hover:bg-[#1B1B23]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportCurrentChain}
          title="Export current chain as .kaize.json"
          className="h-7 px-2 rounded-md bg-[#191922] hover:bg-[#252532] border border-[#2C2C38] text-[10px] font-medium text-[#D4D4DC] flex items-center gap-1 cursor-pointer"
        >
          <Download className="w-3 h-3 text-[#FF8C3B]" />
          .kaize.json
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'chain' && (
          <>
            {/* Add effect selector */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[#8E8E99] block">Add Studio DSP Plugin</label>
              <div className="grid grid-cols-2 gap-1.5">
                {EFFECT_CATALOG.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addFx(item.type)}
                    className="min-h-[32px] px-2.5 py-1 rounded-md bg-[#181820] hover:bg-[#23232E] border border-[#282834] text-left text-[11px] font-medium flex items-center gap-1.5 truncate cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-orange-400 shrink-0" />
                    <span className="truncate">{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Active Modules */}
            <div className="space-y-3">
              {effects.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-[#2C2C38] text-center text-xs text-[#71717A]">
                  No effects on this channel yet. Add a plugin above or pick one of the 17+ calibrated presets.
                </div>
              ) : (
                effects.map((fx, idx) => {
                  const spec = EFFECT_CATALOG.find((c) => c.type === fx.type);
                  const isComp = fx.type === 'compressor' || fx.type === 'limiter' || fx.type === 'multiband_comp';
                  return (
                    <div
                      key={fx.id}
                      className={`rounded-xl border p-3 space-y-3 transition-colors ${
                        fx.enabled
                          ? 'bg-[#17171F] border-[#2E2E3B]'
                          : 'bg-[#131318] border-[#22222A] opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleFx(fx.id)}
                            aria-label={fx.enabled ? `Bypass ${fx.name}` : `Enable ${fx.name}`}
                            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
                              fx.enabled ? 'bg-orange-500 text-white' : 'bg-[#24242E] text-[#71717A]'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold truncate block">{fx.name}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveFx(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move up"
                            className="p-1 text-[#8E8E99] hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveFx(idx, 1)}
                            disabled={idx === effects.length - 1}
                            aria-label="Move down"
                            className="p-1 text-[#8E8E99] hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFx(fx.id)}
                            aria-label="Remove effect"
                            className="p-1 text-[#8E8E99] hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Interactive 5-Band EQ Curve Editor */}
                      {fx.type === 'eq' && (
                        <EQCurveEditor
                          params={fx.params}
                          onUpdateParams={(patch) => updateParams(fx.id, patch)}
                        />
                      )}

                      {/* Live Gain Reduction Meter on Compressor / Limiter */}
                      {isComp && (
                        <div className="px-2 py-1.5 rounded-lg bg-[#0C0C11] border border-[#22222D] flex items-center gap-2">
                          <span className="text-[10px] text-[#8E8E99] w-6 shrink-0">GR</span>
                          <div className="flex-1 h-1.5 rounded-full bg-[#1C1C26] overflow-hidden flex justify-end">
                            <div
                              className="h-full bg-gradient-to-l from-[#FF6A00] to-amber-400 transition-[width] duration-75"
                              style={{ width: `${grBarPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono tabular-nums text-[#FF8C3B] w-14 text-right">
                            {compGrDb.toFixed(1)} dB
                          </span>
                        </div>
                      )}

                      {spec && (
                        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                          {spec.params.map((p) => {
                            const val = Number(fx.params[p.key] ?? spec.defaults[p.key] ?? 0);
                            const displayValue =
                              fx.type === 'delay' && p.key === 'division'
                                ? getDelayDivisionLabel(val)
                                : `${val.toFixed(p.step < 0.01 ? 3 : p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0)}${p.unit || ''}`;
                            return (
                              <div key={p.key} className="space-y-1">
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-[#A1A1AA] truncate">{p.label}</span>
                                  <span className="font-mono tabular-nums text-[#E4E4E7]">
                                    {displayValue}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={p.min}
                                  max={p.max}
                                  step={p.step}
                                  value={val}
                                  onChange={(e) => updateParams(fx.id, { [p.key]: Number(e.target.value) })}
                                  className="w-full studio-slider"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {tab === 'presets' && (
          <div className="space-y-4">
            {/* Save current chain to localStorage + optional Cloud + .kaize.json import/export */}
            <form onSubmit={handleSavePreset} className="bg-[#16161D] border border-[#282834] rounded-xl p-3 space-y-2.5">
              <div className="text-xs font-semibold">Save Custom FX Preset</div>
              <input
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                maxLength={80}
                placeholder="Preset name (e.g., My Crisp Lead)"
                className="w-full min-h-[36px] px-3 bg-[#111116] border border-[#2A2A35] focus:border-orange-500 rounded-lg text-xs outline-none"
              />
              <div className="flex items-center gap-2">
                <select
                  value={presetCategory}
                  onChange={(e) => setPresetCategory(e.target.value as PresetCategory)}
                  className="flex-1 min-h-[34px] px-2 bg-[#111116] border border-[#2A2A35] rounded-lg text-xs outline-none"
                >
                  <option value="vocal">Vocal</option>
                  <option value="rap">Rap</option>
                  <option value="singing">Singing</option>
                  <option value="mixing">Mixing / Beat</option>
                  <option value="custom">Custom</option>
                </select>
                {profile && emailVerified && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#A1A1AA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToCloudAlso}
                      onChange={(e) => setSaveToCloudAlso(e.target.checked)}
                      className="accent-orange-500"
                    />
                    Cloud Sync
                  </label>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="submit"
                  disabled={savingPreset}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Preset
                </button>
                <label className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#202029] hover:bg-[#2A2A36] border border-[#323240] text-xs cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-orange-400" />
                  Import .kaize.json
                  <input
                    type="file"
                    accept="application/json,.json,.kaize.json"
                    onChange={handleImportPresetFile}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-[11px] text-[#71717A] leading-snug">
                Saved immediately to this browser and exportable as portable `.kaize.json` files.
              </p>
            </form>

            {/* Preset List */}
            <div className="space-y-2">
              {allPresets.map((p) => {
                const isLocal = p.id.startsWith('local_preset_');
                const isOwnCloud = !isLocal && p.ownerId === profile?.uid;
                const canManage = isLocal || isOwnCloud;
                return (
                  <div
                    key={p.id}
                    className="bg-[#16161D] border border-[#262632] rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{p.name}</div>
                        <div className="text-[11px] text-[#8E8E99] capitalize">
                          {p.category} · {p.effects.length} fx ·{' '}
                          {isLocal ? 'Saved Local' : p.isBuiltIn ? 'Studio' : `@${p.ownerUsername}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onChange(p.effects.map((fx) => createEffect(fx.type, fx.params)));
                          notify(`Applied "${p.name}".`, 'success');
                          setTab('chain');
                        }}
                        className="min-h-[30px] px-3 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {p.description && <p className="text-[11px] text-[#8E8E99]">{p.description}</p>}
                    <div className="flex items-center gap-3 pt-1 text-[11px] text-[#8E8E99]">
                      <button
                        type="button"
                        onClick={() => exportPresetKaizeFile(p)}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Export .kaize.json
                      </button>
                      {canManage && (
                        <>
                          {renamingPresetId === p.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!renamingPresetName.trim()) return;
                                if (isLocal) {
                                  setLocalPresets(renameLocalCustomPreset(p.id, renamingPresetName));
                                } else {
                                  await renameAudioPreset(p.id, renamingPresetName.trim());
                                  onRefreshPresets();
                                }
                                setRenamingPresetId(null);
                                notify('Preset renamed.', 'success');
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                autoFocus
                                value={renamingPresetName}
                                onChange={(e) => setRenamingPresetName(e.target.value)}
                                maxLength={80}
                                className="h-7 px-2 bg-[#111116] border border-orange-500 rounded text-[11px] outline-none w-28"
                              />
                              <button
                                type="submit"
                                className="px-2 h-7 rounded bg-orange-500 text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Save
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingPresetId(p.id);
                                setRenamingPresetName(p.name);
                              }}
                              className="hover:text-white cursor-pointer"
                            >
                              Rename
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              if (isLocal) {
                                setLocalPresets(deleteLocalCustomPreset(p.id));
                              } else {
                                await deleteAudioPreset(p.id);
                                onRefreshPresets();
                              }
                              notify('Preset deleted.', 'info');
                            }}
                            className="hover:text-red-400 cursor-pointer"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'vst' && (
          <div className="space-y-4">
            <div className="bg-[#16161D] border border-[#2A2A35] rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Cpu className="w-4 h-4 text-orange-400" />
                <span>Native VST3, AU &amp; AUv3 Architecture</span>
              </div>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Standard web browsers cannot directly execute native desktop plugin binaries. KAIZE connects over localhost to the native KAIZE Plugin Host Companion for Windows/macOS VST3 &amp; AU.
              </p>
              <button
                type="button"
                onClick={downloadHostArchitectureSpec}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[#202029] hover:bg-[#292935] border border-[#323240] text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-orange-400" />
                Download host spec (JSON)
              </button>
            </div>

            <div className="bg-[#16161D] border border-[#2A2A35] rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Plug className="w-3.5 h-3.5 text-orange-400" />
                Connect Local Desktop Host Daemon
              </div>
              <input
                value={vstUrl}
                onChange={(e) => setVstUrl(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-[#111116] border border-[#2A2A35] rounded-lg text-xs font-mono outline-none"
              />
              <button
                type="button"
                disabled={vstStatus === 'checking'}
                onClick={handleConnectVstBridge}
                className="w-full min-h-[38px] rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {vstStatus === 'checking' ? 'Probing localhost bridge...' : 'Connect & scan plugins'}
              </button>
              {vstMessage && (
                <p
                  className={`text-xs leading-relaxed ${
                    vstStatus === 'connected' ? 'text-emerald-300' : 'text-[#A1A1AA]'
                  }`}
                >
                  {vstMessage}
                </p>
              )}
              {scannedPlugins.length > 0 && (
                <ul className="divide-y divide-[#22222A] text-xs">
                  {scannedPlugins.map((pl, idx) => (
                    <li key={idx} className="py-1.5">
                      {pl}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
