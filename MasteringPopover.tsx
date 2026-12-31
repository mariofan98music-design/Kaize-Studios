import React, { useEffect, useRef, useState } from 'react';
import { Check, Power, Sliders, Sparkles, X } from 'lucide-react';
import {
  MASTERING_CATEGORIES,
  MASTERING_PRESETS,
  MasteringCategory,
  MasteringPreset,
} from '../lib/masteringPresets';

interface MasteringPopoverProps {
  activePresetId: string | null;
  bypassed: boolean;
  hasCustomChain: boolean;
  gainReductionDb: number;
  isPlaying: boolean;
  onSelectPreset: (preset: MasteringPreset) => void;
  onToggleBypass: () => void;
  onOpenRack: () => void;
  onClose: () => void;
}

export const MasteringPopover: React.FC<MasteringPopoverProps> = ({
  activePresetId,
  bypassed,
  hasCustomChain,
  gainReductionDb,
  isPlaying,
  onSelectPreset,
  onToggleBypass,
  onOpenRack,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const activePreset = MASTERING_PRESETS.find((p) => p.id === activePresetId) || null;
  const [tab, setTab] = useState<MasteringCategory>(activePreset?.category || 'universal');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [onClose]);

  const presetsInTab = MASTERING_PRESETS.filter((p) => p.category === tab);
  const displayPreset = activePreset || presetsInTab[0];
  const eqPoints = displayPreset?.eqCurve || [0, 0, 0, 0, 0];

  // Map 5 dB points (-6..+6 dB) to smooth SVG curve
  const buildCurvePath = (pts: number[]) => {
    const coords = pts.map((db, i) => ({
      x: 10 + i * 50,
      y: 34 - Math.max(-6, Math.min(6, db)) * 4.2,
    }));
    let d = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 1; i < coords.length; i++) {
      const prev = coords[i - 1];
      const curr = coords[i];
      const cx = (prev.x + curr.x) / 2;
      d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
    }
    return {
      line: d,
      fill: `${d} L ${coords[coords.length - 1].x} 64 L ${coords[0].x} 64 Z`,
    };
  };

  const curve = buildCurvePath(bypassed ? [0, 0, 0, 0, 0] : eqPoints);
  const grPct = Math.min(100, Math.max(0, (Math.abs(gainReductionDb) / 10) * 100));

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Mastering Presets"
      className="fixed top-[98px] right-3 sm:right-6 z-[80] w-[356px] max-w-[calc(100vw-24px)] rounded-2xl daw-glass border border-[#323244]/90 shadow-[0_24px_70px_-10px_rgba(0,0,0,0.9)] overflow-hidden daw-menu-in"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[#FF6A00]/18 border border-[#FF6A00]/35 flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-[#FF8C3B]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white leading-tight">Master Bus Processing</div>
            <div className="text-[10px] text-[#8E8E99] truncate">
              {bypassed
                ? 'Bypassed — hearing raw mix'
                : activePreset
                ? `${activePreset.name} · ${activePreset.targetLufs}`
                : hasCustomChain
                ? 'Custom mastering chain'
                : 'Select a mastering preset'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleBypass}
            title="Instant A/B Bypass Comparison"
            className={`daw-btn h-6 px-2.5 rounded-full text-[10px] font-bold flex items-center gap-1 border cursor-pointer ${
              bypassed
                ? 'bg-[#1F1F2B] border-[#343446] text-[#A1A1AA] hover:text-white'
                : 'bg-[#FF6A00]/20 border-[#FF6A00]/60 text-[#FF8C3B] orange-glow'
            }`}
          >
            <Power className="w-2.5 h-2.5" />
            {bypassed ? 'A/B OFF' : 'A/B ON'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mastering panel"
            className="daw-btn w-6 h-6 rounded-lg hover:bg-white/[0.08] text-[#8E8E99] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Visual EQ Curve & Real-Time Limiter Gain Reduction Meter */}
      <div className="px-3.5 py-2.5 bg-[#09090D]/75 border-b border-white/[0.06] space-y-2">
        <div className="relative h-[68px] rounded-xl bg-[#0D0D13] border border-white/[0.06] overflow-hidden">
          <svg viewBox="0 0 220 68" preserveAspectRatio="none" className="w-full h-full">
            <defs>
              <linearGradient id="masterEqFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={bypassed ? '#6B7280' : displayPreset?.accent || '#FF6A00'} stopOpacity="0.32" />
                <stop offset="100%" stopColor={bypassed ? '#6B7280' : displayPreset?.accent || '#FF6A00'} stopOpacity="0.0" />
              </linearGradient>
            </defs>
            {/* Reference grid lines */}
            <line x1="0" y1="34" x2="220" y2="34" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
            <line x1="60" y1="0" x2="60" y2="68" stroke="rgba(255,255,255,0.04)" />
            <line x1="110" y1="0" x2="110" y2="68" stroke="rgba(255,255,255,0.04)" />
            <line x1="160" y1="0" x2="160" y2="68" stroke="rgba(255,255,255,0.04)" />
            <path d={curve.fill} fill="url(#masterEqFill)" className="transition-all duration-200 ease-out" />
            <path
              d={curve.line}
              fill="none"
              stroke={bypassed ? '#6B7280' : displayPreset?.accent || '#FF6A00'}
              strokeWidth="2"
              strokeLinecap="round"
              className="transition-all duration-200 ease-out"
            />
          </svg>
          <div className="absolute left-2 bottom-1 text-[8px] font-mono text-[#6B6B78]">60Hz</div>
          <div className="absolute left-1/2 -translate-x-1/2 bottom-1 text-[8px] font-mono text-[#6B6B78]">1kHz</div>
          <div className="absolute right-2 bottom-1 text-[8px] font-mono text-[#6B6B78]">14kHz</div>
          {displayPreset && !bypassed && (
            <div className="absolute right-2 top-1.5 text-[9px] font-mono text-[#C4C4CC] bg-black/55 px-1.5 py-0.5 rounded">
              Width {Math.round(displayPreset.stereoWidth * 100)}%
            </div>
          )}
        </div>

        {/* Live Gain Reduction Meter */}
        <div className="flex items-center gap-2.5">
          <span className="text-[9px] font-mono uppercase tracking-wider text-[#7D7D89] w-14 shrink-0">
            GR Meter
          </span>
          <div className="flex-1 h-2 rounded-full bg-[#15151E] border border-white/[0.06] overflow-hidden relative">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-[#FF6A00] transition-[width] duration-75 ease-out ml-auto"
              style={{ width: `${isPlaying && !bypassed ? grPct : 0}%` }}
            />
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#D4D4DC] w-14 text-right shrink-0">
            {isPlaying && !bypassed ? `${gainReductionDb.toFixed(1)} dB` : '0.0 dB'}
          </span>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="px-3 pt-2.5 pb-1.5 flex items-center gap-1 border-b border-white/[0.05]">
        {MASTERING_CATEGORIES.map((cat) => {
          const active = tab === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setTab(cat.id)}
              className={`daw-btn flex-1 h-7 rounded-lg text-[10px] font-semibold cursor-pointer whitespace-nowrap border ${
                active
                  ? 'bg-[#FF6A00]/18 border-[#FF6A00]/55 text-[#FF8C3B]'
                  : 'bg-transparent border-transparent text-[#8E8E99] hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Preset List */}
      <div className="p-2.5 space-y-1.5 max-h-[268px] overflow-y-auto">
        {presetsInTab.map((preset) => {
          const isSelected = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              className={`daw-btn w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2.5 cursor-pointer ${
                isSelected
                  ? 'bg-[#FF6A00]/14 border-[#FF6A00]/60 shadow-[0_0_20px_-6px_rgba(255,106,0,0.45)]'
                  : 'bg-[#13131B]/80 border-white/[0.06] hover:bg-[#1A1A25] hover:border-white/[0.14]'
              }`}
            >
              <div className="min-w-0 flex items-center gap-2.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: preset.accent,
                    boxShadow: isSelected ? `0 0 10px ${preset.accent}` : undefined,
                  }}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                    <span>{preset.name}</span>
                  </div>
                  <div className="text-[10px] text-[#8E8E99] truncate">{preset.tagline}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[9px] font-mono text-[#7D7D89]">{preset.targetLufs.split(' ')[0]}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#FF8C3B]" />}
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-white/[0.06] bg-[#0B0B10]/80 flex items-center justify-between gap-2">
        <span className="text-[9px] text-[#71717A] font-mono">
          Multiband · EQ · Exciter · Width · Limiter
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenRack();
          }}
          className="daw-btn h-6 px-2.5 rounded-lg bg-[#1A1A24] hover:bg-[#252533] border border-white/[0.08] text-[10px] font-semibold text-[#E4E4EC] flex items-center gap-1 cursor-pointer"
        >
          <Sliders className="w-3 h-3" />
          Edit Chain
        </button>
      </div>
    </div>
  );
};
