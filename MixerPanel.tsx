import React, { useState } from 'react';
import { Power, Star } from 'lucide-react';
import { createEffect, EFFECT_CATALOG } from '../lib/audioEffects';
import { AudioEffect, EffectType, Track } from '../types/kaize';
import { RotaryKnob } from './RotaryKnob';

interface MixerPanelProps {
  tracks: Track[];
  selectedTrackId: string;
  masterVolume: number;
  masterEffects: AudioEffect[];
  trackLevels: Record<string, number>;
  masterLevelL: number;
  masterLevelR: number;
  masterClipped: boolean;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, patch: Partial<Track>) => void;
  onUpdateMasterVolume: (vol: number) => void;
  onUpdateTrackEffects: (trackId: string, effects: AudioEffect[]) => void;
  onOpenFxDrawer: (target: 'master' | string) => void;
  onResetClip: () => void;
}

type QuickTab = 'fx' | 'eq' | 'comp' | 'reverb' | 'delay';

const TAB_DEFAULT_TYPE: Record<QuickTab, EffectType> = {
  fx: 'pitch_correction',
  eq: 'eq',
  comp: 'compressor',
  reverb: 'reverb',
  delay: 'delay',
};

const VerticalLedMeter: React.FC<{ level: number; clipped?: boolean }> = ({ level, clipped }) => {
  const pct = Math.min(100, Math.max(0, Math.round(level * 100)));
  return (
    <div className="w-2.5 h-[88px] rounded-[2px] bg-[#0B0B0F] border border-[#22222A] overflow-hidden relative flex flex-col justify-end">
      <div
        className="w-full transition-all duration-75"
        style={{
          height: `${pct}%`,
          background:
            clipped || pct > 94
              ? 'linear-gradient(to top, #22C55E 0%, #84CC16 55%, #FACC15 80%, #EF4444 100%)'
              : 'linear-gradient(to top, #16A34A 0%, #4ADE80 68%, #FACC15 100%)',
        }}
      />
    </div>
  );
};

const VerticalFader: React.FC<{
  value: number;
  max?: number;
  defaultValue?: number;
  onChange: (val: number) => void;
  ariaLabel: string;
}> = ({ value, max = 1.5, defaultValue = 1, onChange, ariaLabel }) => {
  const [dragging, setDragging] = useState(false);
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const dbLabel =
    value <= 0.01 ? '-∞ dB' : `${value >= 1 ? '+' : ''}${(20 * Math.log10(value)).toFixed(1)} dB`;

  const updateFromClientY = (rect: DOMRect, clientY: number) => {
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    onChange(Number((ratio * max).toFixed(2)));
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      title="Double-click to reset to 0.0 dB"
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChange(defaultValue);
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        updateFromClientY(e.currentTarget.getBoundingClientRect(), e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 1) return;
        updateFromClientY(e.currentTarget.getBoundingClientRect(), e.clientY);
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(max, Number((value + 0.05).toFixed(2))));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(0, Number((value - 0.05).toFixed(2))));
        }
      }}
      className="relative w-6 h-[88px] flex items-center justify-center cursor-ns-resize touch-none select-none"
    >
      {dragging && (
        <span className="absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0E0E14] border border-[#FF6A00]/65 text-[9px] font-mono font-bold text-[#FF8C3B] shadow-xl whitespace-nowrap pointer-events-none z-30">
          {dbLabel}
        </span>
      )}
      <div className="w-[3px] h-full bg-[#25252F] rounded-full relative overflow-hidden">
        <div
          className="absolute bottom-0 left-0 right-0 bg-[#FF6A00]/80 rounded-full"
          style={{ height: `${pct}%` }}
        />
      </div>
      <div
        className="absolute w-5 h-2.5 rounded-[2px] bg-gradient-to-b from-[#E4E4E9] to-[#8C8C99] border border-[#141418] shadow-md pointer-events-none"
        style={{ bottom: `calc(${pct}% - 5px)` }}
      />
    </div>
  );
};

export const MixerPanel: React.FC<MixerPanelProps> = ({
  tracks,
  selectedTrackId,
  masterVolume,
  trackLevels,
  masterLevelL,
  masterLevelR,
  masterClipped,
  onSelectTrack,
  onUpdateTrack,
  onUpdateMasterVolume,
  onUpdateTrackEffects,
  onOpenFxDrawer,
  onResetClip,
}) => {
  const [quickTab, setQuickTab] = useState<QuickTab>('fx');
  const [selectedFxType, setSelectedFxType] = useState<EffectType>('pitch_correction');

  const activeTrack = tracks.find((t) => t.id === selectedTrackId) || tracks[0];
  const activeType = quickTab === 'fx' ? selectedFxType : TAB_DEFAULT_TYPE[quickTab];
  const activeFxSpec = EFFECT_CATALOG.find((e) => e.type === activeType) || EFFECT_CATALOG[0];
  const existingFx = activeTrack?.effects.find((f) => f.type === activeType);
  const currentParams = existingFx?.params || activeFxSpec.defaults;
  const fxEnabled = existingFx ? existingFx.enabled : false;

  const ensureAndPatchFx = (patchParams?: Record<string, number>, toggleEnabled?: boolean) => {
    if (!activeTrack) return;
    if (existingFx) {
      const next = activeTrack.effects.map((f) =>
        f.id === existingFx.id
          ? {
              ...f,
              enabled: toggleEnabled !== undefined ? toggleEnabled : true,
              params: patchParams ? { ...f.params, ...patchParams } : f.params,
            }
          : f
      );
      onUpdateTrackEffects(activeTrack.id, next);
    } else {
      const created = createEffect(activeType, patchParams);
      created.enabled = toggleEnabled !== undefined ? toggleEnabled : true;
      onUpdateTrackEffects(activeTrack.id, [...activeTrack.effects, created]);
    }
  };

  const knobSpecs = activeFxSpec.params.slice(0, 3);

  return (
    <div className="bg-[#0C0C10] border-t border-[#22222B] px-3 py-2.5 flex flex-col lg:flex-row items-stretch gap-2.5 overflow-x-auto shrink-0">
      {/* Left: Channel Strips Console */}
      <div className="flex items-stretch gap-2 flex-1 min-w-max studio-panel border border-[#24242F] rounded-xl p-2">
        {tracks.slice(0, 6).map((tr) => {
          const isSelected = tr.id === activeTrack?.id;
          const level = tr.muted ? 0 : trackLevels[tr.id] ?? 0;
          const dbText = tr.volume <= 0.01 ? '-∞' : `${(20 * Math.log10(tr.volume)).toFixed(1)}`;
          return (
            <div
              key={tr.id}
              onClick={() => onSelectTrack(tr.id)}
              className={`w-[86px] rounded-lg overflow-hidden border transition-all cursor-pointer shrink-0 flex flex-col justify-between ${
                isSelected
                  ? 'bg-[#191923] border-[#3E3E50] shadow-lg'
                  : 'bg-[#121218] border-[#22222B] hover:border-[#343444]'
              }`}
            >
              <div className="h-[2.5px] w-full shrink-0" style={{ backgroundColor: tr.color, opacity: isSelected ? 1 : 0.6 }} />
              <div className="px-2 py-1.5 flex flex-col items-center justify-between gap-1 flex-1">
                <div className="w-full text-center">
                  <div className="text-[11px] font-semibold text-[#EAEAF0] truncate">{tr.name}</div>
                  <div className="text-[9px] font-mono tabular-nums text-[#787886] leading-tight">{dbText} dB</div>
                </div>

                <RotaryKnob
                  value={tr.pan}
                  min={-1}
                  max={1}
                  step={0.04}
                  defaultValue={0}
                  size={28}
                  showArc={false}
                  ariaLabel={`${tr.name} pan`}
                  onChange={(val) => onUpdateTrack(tr.id, { pan: val })}
                />

                <div className="flex items-center justify-center gap-2 py-0.5">
                  <VerticalLedMeter level={level} clipped={level > 0.96} />
                  <VerticalFader
                    value={tr.volume}
                    ariaLabel={`${tr.name} volume`}
                    onChange={(val) => onUpdateTrack(tr.id, { volume: val })}
                  />
                </div>

                <div className="flex items-center gap-1 w-full justify-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack(tr.id, { solo: !tr.solo });
                    }}
                    className={`w-7 h-5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      tr.solo ? 'bg-amber-400 text-[#0A0A0C]' : 'bg-[#202029] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrack(tr.id, { muted: !tr.muted });
                    }}
                    className={`w-7 h-5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      tr.muted ? 'bg-red-500 text-white' : 'bg-[#202029] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    M
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Master Strip */}
        <div className="w-[92px] rounded-lg px-2 py-2 flex flex-col items-center justify-between gap-1.5 bg-[#17171F] border border-[#2E2E3B] shrink-0">
          <button
            type="button"
            onClick={onResetClip}
            title={masterClipped ? 'Peak clipped — click to reset' : 'Master output'}
            className={`text-[11px] font-semibold truncate w-full text-center cursor-pointer ${
              masterClipped ? 'text-red-400' : 'text-[#F5F5F7]'
            }`}
          >
            {masterClipped ? 'Master!' : 'Master'}
          </button>

          <RotaryKnob
            value={masterVolume}
            min={0}
            max={1.5}
            step={0.02}
            defaultValue={0.9}
            size={30}
            showArc={false}
            ariaLabel="Master gain trim"
            onChange={onUpdateMasterVolume}
          />

          <div className="flex items-center justify-center gap-1.5 py-0.5">
            <VerticalLedMeter level={masterLevelL} clipped={masterClipped} />
            <VerticalLedMeter level={masterLevelR} clipped={masterClipped} />
          </div>

          <div className="flex items-center gap-1 w-full justify-center">
            <button
              type="button"
              onClick={() => onOpenFxDrawer('master')}
              className="w-full h-5 rounded bg-[#24242F] hover:bg-[#FF6A00] text-[10px] font-semibold text-[#D4D4DC] hover:text-white cursor-pointer transition-colors"
            >
              FX
            </button>
          </div>
        </div>
      </div>

      {/* Right: Interactive FX Rotary Module (matching screenshot!) */}
      <div className="w-full lg:w-[270px] xl:w-[292px] bg-[#111115] border border-[#22222B] rounded-xl p-2.5 flex flex-col justify-between gap-2 shrink-0">
        {/* Tabs */}
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'fx', label: 'FX' },
              { id: 'eq', label: 'EQ' },
              { id: 'comp', label: 'Comp' },
              { id: 'reverb', label: 'Reverb' },
              { id: 'delay', label: 'Delay' },
            ] as { id: QuickTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setQuickTab(t.id)}
              className={`flex-1 h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                quickTab === t.id
                  ? 'bg-[#FF6A00] text-white'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-[#1B1B23]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Processor Selector & Power Toggle */}
        <div className="flex items-center gap-2 bg-[#16161C] border border-[#262632] rounded-lg px-2 py-1">
          <button
            type="button"
            onClick={() => ensureAndPatchFx(undefined, !fxEnabled)}
            aria-label={fxEnabled ? 'Bypass effect' : 'Enable effect'}
            className={`w-6 h-6 rounded flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              fxEnabled ? 'text-[#FF6A00] bg-orange-500/15' : 'text-[#6B6B76] hover:text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
          </button>
          <select
            value={activeType}
            onChange={(e) => {
              const next = e.target.value as EffectType;
              setQuickTab('fx');
              setSelectedFxType(next);
            }}
            aria-label="Select effect processor"
            className="flex-1 bg-transparent text-xs font-medium text-[#E4E4EC] outline-none truncate cursor-pointer"
          >
            {EFFECT_CATALOG.map((item) => (
              <option key={item.type} value={item.type} className="bg-[#141418] text-white">
                {item.type === 'pitch_correction' ? 'Auto-Tune' : item.name}
              </option>
            ))}
          </select>
        </div>

        {/* 3 Tactile Orange-Arc Rotary Knobs */}
        <div className="flex items-center justify-around py-1">
          {knobSpecs.map((spec) => {
            const val = Number(currentParams[spec.key] ?? activeFxSpec.defaults[spec.key] ?? 0);
            const shortLabel =
              spec.key === 'shiftCents'
                ? 'Pitch'
                : spec.key === 'speed'
                ? 'Speed'
                : spec.key === 'mix'
                ? 'Mix'
                : spec.label.split(' ')[0];
            return (
              <RotaryKnob
                key={spec.key}
                value={val}
                min={spec.min}
                max={spec.max}
                step={spec.step}
                size={46}
                label={shortLabel}
                accentColor="#FF6A00"
                ariaLabel={`${activeFxSpec.name} ${spec.label}`}
                onChange={(nextVal) => ensureAndPatchFx({ [spec.key]: nextVal }, true)}
              />
            );
          })}
        </div>

        {/* Presets Button */}
        <button
          type="button"
          onClick={() => onOpenFxDrawer(activeTrack?.id || 'master')}
          className="w-full h-8 rounded-lg bg-[#1A1A22] hover:bg-[#24242F] border border-[#2C2C38] text-xs font-semibold text-[#F5F5F7] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Star className="w-3.5 h-3.5 text-[#FBBF24] fill-[#FBBF24]" />
          Presets
        </button>
      </div>
    </div>
  );
};
